import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { schema } from "../db/schema";

/** Cloudflare bindings + env vars available on c.env. */
export interface Env {
  DB: D1Database;
  // secrets (wrangler secret put / .dev.vars) — never committed
  TASK_API_TOKEN?: string; // dashboard + REST writes
  TASK_AGENT_KEY?: string; // agent (MCP) + follow-up cron
  // M4 — delegate NL intake to GoClaw task-de (server-side only, never browser)
  GOCLAW_TASK_DE_WAKE_TOKEN?: string; // GoClaw API key (wrangler secret)
  GOCLAW_HTTP_BASE?: string; // default https://goclaw-mcp.nta7.net
  GOCLAW_USER_ID?: string; // default "system"
  // M6 — scheduled/manual sync of meeting action items from AgentBrain
  AGENTBRAIN_API_KEY?: string; // AgentBrain MCP key (wrangler secret)
  AGENTBRAIN_MCP_URL?: string; // default https://agent-brain-mcp.hi.gearvn.xyz/mcp
  AGENTBRAIN_TRACKER_ID?: string; // knowledge id of the action-items tracker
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
