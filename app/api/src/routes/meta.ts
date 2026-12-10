import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppContext } from "../lib/types";
import { ok } from "../lib/response";
import { requireOwner } from "../lib/auth";
import { getSummary } from "../services/summary";
import { getSettings, patchSettings } from "../services/settings";
import { settingsPatchSchema } from "../validators/schemas";

/** Mounted at /api — exposes /api/summary and /api/settings. */
export const metaRoute = new Hono<AppContext>();

metaRoute.get("/summary", async (c) => ok(c, await getSummary(c.var.db)));

metaRoute.get("/settings", async (c) => {
  const unmask =
    c.req.query("unmask") === "true" && c.var.actor.type === "user";
  return ok(c, await getSettings(c.var.db, { unmask }));
});

metaRoute.patch(
  "/settings",
  requireOwner,
  zValidator("json", settingsPatchSchema),
  async (c) => ok(c, await patchSettings(c.var.db, c.req.valid("json"))),
);
