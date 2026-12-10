import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { AppContext } from "../lib/types";
import { ok } from "../lib/response";
import { badRequest } from "../lib/errors";
import { requireOwner } from "../lib/auth";
import { updateComment, deleteComment } from "../services/tasks";
import { commentPatchSchema } from "../validators/schemas";

const idParam = (raw: string): number => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`Invalid id: ${raw}`);
  return n;
};

// Comments are owner-only (least-privilege: the agent key may not author/edit
// notes). requireOwner follows the route group's requireAuth.
export const commentsRoute = new Hono<AppContext>();

commentsRoute.patch(
  "/:id",
  requireOwner,
  zValidator("json", commentPatchSchema),
  async (c) => {
    const { body } = c.req.valid("json");
    const row = await updateComment(c.var.db, idParam(c.req.param("id")), body);
    return ok(c, row);
  },
);

commentsRoute.delete("/:id", requireOwner, async (c) => {
  const id = idParam(c.req.param("id"));
  await deleteComment(c.var.db, id);
  return ok(c, { id, deleted: true });
});
