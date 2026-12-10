import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { badRequest } from "../lib/errors";
import { created, list, ok } from "../lib/response";
import {
  getSharingSession,
  requireSharingIdentity,
} from "../lib/sharing-auth";
import type { AppContext } from "../lib/types";
import {
  acknowledgeSharedTask,
  addSharedComment,
  claimSharedTask,
  createSharedProposal,
  getSharedTaskDetail,
  listSharedNotifications,
  listSharedInbox,
  markSharedNotificationsRead,
  respondToSharedTask,
  toggleSharedChecklist,
  updateSharedWorkStatus,
  withdrawSharedProposal,
} from "../services/task-sharing";

const commentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  kind: z.enum(["comment", "blocker"]).default("comment"),
});

const responseSchema = z.object({ response: z.enum(["accepted", "declined"]) });
const statusSchema = z.object({ status: z.enum(["in_progress", "done"]) });
const checklistSchema = z.object({ done: z.boolean() });
const proposalSchema = z.object({
  field: z.enum(["status_category", "due_at"]),
  proposedValue: z.string().trim().max(255).nullable(),
  reason: z.string().trim().min(1).max(2000),
  idempotencyKey: z.string().trim().min(1).max(255).nullable().optional(),
});

const idParam = (raw: string) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`Invalid id: ${raw}`);
  return id;
};

export const sharedRoute = new Hono<AppContext>();

sharedRoute.get("/session", async (c) => ok(c, await getSharingSession(c)));

sharedRoute.get("/", async (c) => {
  const identity = await requireSharingIdentity(c);
  const rows = await listSharedInbox(c.var.db, identity);
  return list(c, rows, rows.length, 100, 0);
});

sharedRoute.get("/notifications", async (c) => {
  const identity = await requireSharingIdentity(c);
  const rows = await listSharedNotifications(c.var.db, identity);
  return list(c, rows, rows.length, 100, 0);
});

sharedRoute.post("/notifications/read", async (c) => {
  const identity = await requireSharingIdentity(c);
  return ok(c, await markSharedNotificationsRead(c.var.db, identity));
});

sharedRoute.get("/tasks/:id", async (c) => {
  const identity = await requireSharingIdentity(c);
  return ok(c, await getSharedTaskDetail(c.var.db, identity, idParam(c.req.param("id"))));
});

sharedRoute.post("/tasks/:id/ack", async (c) => {
  const identity = await requireSharingIdentity(c);
  return ok(c, await acknowledgeSharedTask(c.var.db, identity, idParam(c.req.param("id"))));
});

sharedRoute.post(
  "/tasks/:id/respond",
  zValidator("json", responseSchema),
  async (c) => {
    const identity = await requireSharingIdentity(c);
    return ok(
      c,
      await respondToSharedTask(
        c.var.db,
        identity,
        idParam(c.req.param("id")),
        c.req.valid("json").response,
      ),
    );
  },
);

sharedRoute.post("/tasks/:id/claim", async (c) => {
  const identity = await requireSharingIdentity(c);
  return ok(c, await claimSharedTask(c.var.db, identity, idParam(c.req.param("id"))));
});

sharedRoute.patch(
  "/tasks/:id/status",
  zValidator("json", statusSchema),
  async (c) => {
    const identity = await requireSharingIdentity(c);
    return ok(
      c,
      await updateSharedWorkStatus(
        c.var.db,
        identity,
        idParam(c.req.param("id")),
        c.req.valid("json").status,
      ),
    );
  },
);

sharedRoute.patch(
  "/tasks/:id/checklist/:itemId",
  zValidator("json", checklistSchema),
  async (c) => {
    const identity = await requireSharingIdentity(c);
    return ok(
      c,
      await toggleSharedChecklist(
        c.var.db,
        identity,
        idParam(c.req.param("id")),
        idParam(c.req.param("itemId")),
        c.req.valid("json").done,
      ),
    );
  },
);

sharedRoute.post(
  "/tasks/:id/proposals",
  zValidator("json", proposalSchema),
  async (c) => {
    const identity = await requireSharingIdentity(c);
    return created(
      c,
      await createSharedProposal(
        c.var.db,
        identity,
        idParam(c.req.param("id")),
        c.req.valid("json"),
      ),
    );
  },
);

sharedRoute.post("/tasks/:id/proposals/:proposalId/withdraw", async (c) => {
  const identity = await requireSharingIdentity(c);
  return ok(
    c,
    await withdrawSharedProposal(
      c.var.db,
      identity,
      idParam(c.req.param("id")),
      idParam(c.req.param("proposalId")),
    ),
  );
});

sharedRoute.post(
  "/tasks/:id/comments",
  zValidator("json", commentSchema),
  async (c) => {
    const identity = await requireSharingIdentity(c);
    const { body, kind } = c.req.valid("json");
    const comment = await addSharedComment(
      c.var.db,
      identity,
      idParam(c.req.param("id")),
      body,
      kind,
    );
    return created(c, comment);
  },
);
