import { eq } from "drizzle-orm";
import { appSettings } from "../db/schema";
import type { DB } from "../lib/types";

/** Keys whose values are masked on read (secrets stored in app_settings KV). */
const SECRET_HINT = /(token|secret|key|password)/i;

export async function getSettings(
  db: DB,
  { unmask = false } = {},
): Promise<Record<string, string | null>> {
  const rows = await db.select().from(appSettings);
  const out: Record<string, string | null> = {};
  for (const r of rows) {
    out[r.key] =
      !unmask && r.value && SECRET_HINT.test(r.key) ? "***set***" : r.value;
  }
  return out;
}

/**
 * Upsert settings. A null value deletes the key. Returns the (masked) settings.
 */
export async function patchSettings(
  db: DB,
  patch: Record<string, string | null>,
): Promise<Record<string, string | null>> {
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      await db.delete(appSettings).where(eq(appSettings.key, key));
    } else {
      await db
        .insert(appSettings)
        .values({ key, value })
        .onConflictDoUpdate({ target: appSettings.key, set: { value } });
    }
  }
  return getSettings(db);
}
