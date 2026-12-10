import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { schema } from "../db/schema";

/** Cloudflare bindings + env vars available on c.env. */
export interface Env {
  DB: D1Database;
  // secrets (wrangler secret put / .dev.vars) — never committed
  TASK_API_TOKEN?: string; // dashboard + REST writes
  TASK_AGENT_KEY?: string; // agent (MCP) + follow-up cron
  // G-Auth integration (non-secret except optional allow-list policy).
  GAUTH_BASE_URL?: string;
  GAUTH_FALLBACK_BASE_URL?: string;
  GAUTH_LOGIN_PATH?: string;
  GAUTH_ME_PATH?: string;
  GAUTH_TENANT_ID?: string;
  GAUTH_ALLOWED_USERS?: string;
  // non-secret vars (wrangler.jsonc)
  ENVIRONMENT?: string;
  STALE_DAYS?: string;
  CORS_ORIGIN?: string;
}

export type DB = DrizzleD1Database<typeof schema>;

/** Who performed a write — recorded on task_events. */
export type ActorType = "user" | "agent" | "cron";
export interface Actor {
  type: ActorType;
  id?: string;
}

export interface AuthUser {
  id?: string;
  username?: string;
  name?: string;
  email?: string;
  avatarUrl?: string;
  roles?: string[];
}

/** Hono context variables set by middleware. */
export type Variables = {
  db: DB;
  actor: Actor;
};

export type AppContext = { Bindings: Env; Variables: Variables };
