import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppContext } from "../lib/types";
import { ok } from "../lib/response";
import { badRequest } from "../lib/errors";
import { toggleChecklistItem, deleteChecklistItem } from "../services/tasks";
import { checklistPatchSchema } from "../validators/schemas";

const idParam = (raw: string): number => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`Invalid id: ${raw}`);
  return n;
};

export const checklistRoute = new Hono<AppContext>();

checklistRoute.patch("/:id", zValidator("json", checklistPatchSchema), async (c) => {
  const { done, text } = c.req.valid("json");
  const row = await toggleChecklistItem(
    c.var.db,
    idParam(c.req.param("id")),
    done,
    text,
  );
  return ok(c, row);
});

checklistRoute.delete("/:id", async (c) => {
  const id = idParam(c.req.param("id"));
  await deleteChecklistItem(c.var.db, id);
  return ok(c, { id, deleted: true });
});
