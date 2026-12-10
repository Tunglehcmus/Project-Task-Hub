import { createMiddleware } from "hono/factory";
import { ApiError } from "./errors";
import type { AppContext, Actor } from "./types";
import { readAuthToken, readBearerToken } from "./session";
import { resolveGAuthSharingIdentity } from "./sharing-auth";

/** Constant-time-ish string compare (avoid trivial timing oracle). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Resolve the bearer token to an actor.
 * - TASK_API_TOKEN  -> dashboard/owner   (actor: user)
 * - TASK_AGENT_KEY  -> agent / cron       (actor: agent)
 * Returns null if the token matches neither (or no token configured).
 */
function resolveActor(
  token: string | null,
  apiToken?: string,
  agentKey?: string,
): Actor | null {
  if (!token) return null;
  if (apiToken && safeEqual(token, apiToken)) return { type: "user" };
  if (agentKey && safeEqual(token, agentKey))
    return { type: "agent", id: "talent-task-de" };
  return null;
}

async function resolveGAuthActor(c: Parameters<typeof readAuthToken>[0]) {
  try {
    const identity = await resolveGAuthSharingIdentity(c);
    if (!identity) return null;
    return {
      type: "user",
      id:
        identity.user.username ??
        identity.user.email ??
        identity.user.id ??
        identity.principalId,
    } satisfies Actor;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

/**
 * Require a valid bearer token (PRD §7). Accepts either the dashboard token or
 * the agent key; records the matched actor for task_events attribution.
 */
export const requireAuth = createMiddleware<AppContext>(async (c, next) => {
  const actor = resolveActor(
    readAuthToken(c),
    c.env.TASK_API_TOKEN,
    c.env.TASK_AGENT_KEY,
  ) ?? (await resolveGAuthActor(c));
  if (!actor) throw new ApiError(401, "Unauthorized");
  c.set("actor", actor);
  await next();
});

/**
 * MCP / agent surface: accept the agent key (or the owner token as a superset)
 * but always attribute the write to the agent. Least-privilege per PRD §6.3.
 */
export const requireAgentAuth = createMiddleware<AppContext>(async (c, next) => {
  const token = readBearerToken(c);
  const okAgent =
    !!c.env.TASK_AGENT_KEY && !!token && safeEqual(token, c.env.TASK_AGENT_KEY);
  const okOwner =
    !!c.env.TASK_API_TOKEN && !!token && safeEqual(token, c.env.TASK_API_TOKEN);
  if (!okAgent && !okOwner) throw new ApiError(401, "Unauthorized");
  c.set("actor", { type: "agent", id: "talent-task-de" });
  await next();
});

/**
 * Owner-only gate (must follow requireAuth). The agent key is least-privilege
 * (PRD §6.3): it may read + mutate tasks (cron read-surface §8) but MUST NOT
 * manage master data or settings. Applied to those write routes.
 */
export const requireOwner = createMiddleware<AppContext>(async (c, next) => {
  if (c.var.actor?.type !== "user")
    throw new ApiError(403, "Owner-only operation");
  await next();
});
