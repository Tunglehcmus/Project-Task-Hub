import { sql } from "drizzle-orm";
import { counters } from "../db/schema";
import type { DB } from "./types";

const pad = (n: number, width: number) => String(n).padStart(width, "0");

/**
 * Reserve the next human-readable id (PRD §4.3) via the `counters` table.
 * The increment is a single atomic UPSERT-RETURNING statement, so ids are
 * monotonic and unique even under concurrency (D1 has no interactive
 * transaction — see HANDOFF §5). A failed downstream insert leaves a harmless
 * numbering gap, never a duplicate.
 *
 *   reserveHumanId(db, "TASK")  -> "TASK-2026-0042"
 *   reserveHumanId(db, "PRJ", 3) -> "PRJ-2026-001"
 */
export async function reserveHumanId(
  db: DB,
  prefix: string,
  width = 4,
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const key = `${prefix.toLowerCase()}:${year}`;
  const rows = await db
    .insert(counters)
    .values({ key, value: 1 })
    .onConflictDoUpdate({
      target: counters.key,
      set: { value: sql`${counters.value} + 1` },
    })
    .returning({ value: counters.value });
  return `${prefix}-${year}-${pad(rows[0].value, width)}`;
}
