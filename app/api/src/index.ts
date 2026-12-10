import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { appSettings } from "./db/schema";
import {
  extractMeetingsToQueue,
  drainMeetingTaskQueue,
} from "./services/workflow";
import { ApiError } from "./lib/errors";
import { fail } from "./lib/response";
import { requireAuth, requireAgentAuth } from "./lib/auth";
import { requireWorkspaceAccess } from "./lib/sharing-auth";
import type { AppContext, Env } from "./lib/types";
import { tasksRoute } from "./routes/tasks";
import { checklistRoute } from "./routes/checklist";
import { commentsRoute } from "./routes/comments";
import { authRoute } from "./routes/auth";
import {
  departmentsRoute,
  peopleRoute,
  projectsRoute,
  labelsRoute,
} from "./routes/masterdata";
import { metaRoute } from "./routes/meta";
import { mcpRoute } from "./routes/mcp";
import { adminRoute } from "./routes/admin";
import { workflowsRoute } from "./routes/workflows";
import { sharedRoute } from "./routes/shared";

/** Build a per-request Drizzle client and stash it on the context. */
const withDb = createMiddleware<AppContext>(async (c, next) => {
  c.set("db", getDb(c.env.DB));
  await next();
});

const app = new Hono<AppContext>();

function resolveCorsOrigin(
  requestOrigin: string | undefined,
  configuredOrigin: string | undefined,
  environment: string | undefined,
) {
  const allowed = (configuredOrigin ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowed.includes("*")) return requestOrigin ?? "*";
  if (requestOrigin && allowed.includes(requestOrigin)) return requestOrigin;
  if (!configuredOrigin)
    return environment === "production" ? "" : (requestOrigin ?? "*");
  return "";
}

app.use(
  "*",
  cors({
    // explicit allow-list via CORS_ORIGIN; fail closed in prod, permissive in dev
    origin: (origin, c) =>
      resolveCorsOrigin(origin, c.env.CORS_ORIGIN, c.env.ENVIRONMENT),
    allowHeaders: ["Authorization", "Content-Type"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
    maxAge: 86400,
  }),
);

/* --------------------------- /api ------------------------------- */
const api = new Hono<AppContext>();
api.use("*", withDb);

// public health check (no auth)
api.get("/health", (c) =>
  c.json({
    data: { ok: true, service: "talent-task-api", env: c.env.ENVIRONMENT ?? "unknown" },
    error: null,
  }),
);

api.route("/auth", authRoute);

// agent / cron surface — agent key (least-privilege, PRD §6.3)
api.use("/mcp/*", requireAgentAuth);
api.route("/mcp", mcpRoute);

// Authenticated recipient surface. It intentionally sits outside the owner
// workspace gate and exposes only the redacted sharing DTO.
const shared = new Hono<AppContext>();
shared.use("*", requireAuth);
shared.route("/", sharedRoute);
api.route("/shared", shared);

// everything else — owner or agent bearer token
const authed = new Hono<AppContext>();
authed.use("*", requireAuth);
authed.use("*", requireWorkspaceAccess);
authed.route("/tasks", tasksRoute);
authed.route("/checklist", checklistRoute);
authed.route("/comments", commentsRoute);
authed.route("/projects", projectsRoute);
authed.route("/departments", departmentsRoute);
authed.route("/people", peopleRoute);
authed.route("/labels", labelsRoute);
authed.route("/admin", adminRoute); // owner-only merge / bulk-assign
authed.route("/workflows", workflowsRoute); // Ops Console activity (read-back)
authed.route("/", metaRoute); // /summary, /settings
api.route("/", authed);

app.route("/api", api);

/* --------------- dashboard SPA (same-origin assets) ------------- */
app.notFound((c) => {
  const url = new URL(c.req.url);
  if (url.pathname.startsWith("/api/")) return fail(c, "Not found", 404);
  const assets = (c.env as typeof c.env & { ASSETS?: Fetcher }).ASSETS;
  if (!assets) return fail(c, "Dashboard assets are not configured", 404);
  url.pathname = "/index.html";
  return assets.fetch(
    new Request(url.toString(), { headers: c.req.raw.headers }),
  );
});

/* ----------------------- error handling ------------------------- */

app.onError((err, c) => {
  if (err instanceof ApiError)
    return fail(c, err.message, err.status, err.details);
  console.error("Unhandled error:", err);
  return fail(c, "Internal Server Error", 500);
});

/* --------------------------- export ----------------------------- */
export default {
  fetch: app.fetch,
  /**
   * Cron Trigger (M8). Gated OFF by default: only runs the AgentBrain meeting
   * pipeline when app_settings `agentbrain_cron_enabled` = 'true', so deploying
   * the cron never auto-creates tasks until the owner opts in. Each tick extracts
   * ONE new meeting → queues its action items, then drains a couple of queued
   * items through task-de (so the queue empties gradually within time budget).
   * Idempotent. Manual trigger: POST /api/workflows/sync-agentbrain.
   */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        try {
          const db = getDb(env.DB);
          const [flag] = await db
            .select({ v: appSettings.value })
            .from(appSettings)
            .where(eq(appSettings.key, "agentbrain_cron_enabled"))
            .limit(1);
          if (flag?.v !== "true") return; // disabled until the owner opts in
          await extractMeetingsToQueue(db, env, { limit: 1, triggeredBy: "cron" });
          await drainMeetingTaskQueue(db, env, { limit: 4, triggeredBy: "cron" });
        } catch (err) {
          console.error("scheduled agentbrain sync failed:", err);
        }
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
