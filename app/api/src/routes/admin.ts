import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppContext } from "../lib/types";
import { ok } from "../lib/response";
import { requireOwner } from "../lib/auth";
import { mergeEntity, bulkAssign, findDuplicates, type DupEntity } from "../services/admin";
import { mergeSchema, bulkAssignSchema } from "../validators/schemas";
import { badRequest } from "../lib/errors";

const DUP_ENTITIES: DupEntity[] = ["project", "person", "department", "label"];

/**
 * Owner-only master-data admin (PRD §6.3 least-privilege — agent key gets 403).
 * Both endpoints default to dryRun: pass { dryRun: false } to actually write.
 */
export const adminRoute = new Hono<AppContext>();
adminRoute.use("*", requireOwner);

adminRoute.get("/duplicates/:entity", async (c) => {
  const entity = c.req.param("entity") as DupEntity;
  if (!DUP_ENTITIES.includes(entity))
    throw badRequest(`entity must be one of ${DUP_ENTITIES.join(", ")}`);
  return ok(c, await findDuplicates(c.var.db, entity));
});

adminRoute.post("/merge", zValidator("json", mergeSchema), async (c) =>
  ok(c, await mergeEntity(c.var.db, c.var.actor, c.req.valid("json"))),
);

adminRoute.post("/bulk-assign", zValidator("json", bulkAssignSchema), async (c) =>
  ok(c, await bulkAssign(c.var.db, c.var.actor, c.req.valid("json"))),
);
