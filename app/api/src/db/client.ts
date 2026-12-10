import { drizzle } from "drizzle-orm/d1";
import { schema } from "./schema";
import type { DB } from "../lib/types";

/**
 * Build a Drizzle client PER REQUEST (D1 caveat — never cache a global client;
 * see HANDOFF §5). Call inside a Hono handler/middleware with c.env.DB.
 */
export function getDb(d1: D1Database): DB {
  return drizzle(d1, { schema });
}
