import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppContext } from "../lib/types";
import { ok, created, list, clampLimit, clampOffset } from "../lib/response";
import { badRequest } from "../lib/errors";
import { requireOwner } from "../lib/auth";
import { requireSharingIdentity } from "../lib/sharing-auth";
import {
  listTasks,
  getTaskDetail,
  createTask,
  updateTask,
  completeTask,
  cancelTask,
  deleteTask,
  addSubtasks,
  addChecklist,
  addComment,
  reorderTasks,
  getNextTask,
  type ListParams,
} from "../services/tasks";
import {
  addOwnerSharedComment,
  decideSharedProposal,
  getTaskShareState,
  listOwnerCollaborationRequests,
  listSharedNotifications,
  markSharedNotificationsRead,
  resolveSharedBlocker,
  revokeTaskShare,
  saveTaskShare,
} from "../services/task-sharing";
import {
  createTaskSchema,
  updateTaskSchema,
  subtasksSchema,
  cancelSchema,
  checklistSchema,
  commentCreateSchema,
  reorderSchema,
} from "../validators/schemas";

const idParam = (raw: string): number => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`Invalid id: ${raw}`);
  return n;
};

const numOrUndef = (v: string | undefined): number | undefined => {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const isForce = (c: { req: { query: (k: string) => string | undefined } }) =>
  c.req.query("force") === "true" || c.req.query("force") === "1";

const taskShareSchema = z.object({
  scope: z.enum(["task", "subtree"]).default("subtree"),
  recipients: z
    .array(
      z.object({
        personId: z.number().int().positive(),
        permission: z.enum(["viewer", "commenter"]).default("viewer"),
        principalId: z.string().trim().min(1).max(255).nullable().optional(),
      }),
    )
    .min(1)
    .max(50),
});

const proposalDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(2000).nullable().optional(),
});

function parseListParams(
  q: Record<string, string>,
  staleDays: number,
): ListParams {
  const filter =
    q.filter === "overdue" || q.filter === "stale" ? q.filter : undefined;
  // label may be an id or a name
  let label: string | number | undefined;
  if (q.label) label = /^\d+$/.test(q.label) ? Number(q.label) : q.label;
  return {
    status: q.status || undefined,
    projectId: numOrUndef(q.project_id ?? q.projectId),
    departmentId: numOrUndef(q.department_id ?? q.departmentId),
    assigneeId: numOrUndef(q.assignee_id ?? q.assigneeId),
    parentId: numOrUndef(q.parent_id ?? q.parentId),
    label,
    dueBefore: q.due_before ?? q.dueBefore ?? undefined,
    q: q.q || undefined,
    filter,
    staleDays,
    limit: clampLimit(q.limit),
    offset: clampOffset(q.offset),
  };
}

export const tasksRoute = new Hono<AppContext>();

// static routes before /:id so "next"/"reorder" aren't captured as an id
tasksRoute.get("/next", async (c) => {
  const assignee = numOrUndef(c.req.query("assignee_id") ?? c.req.query("assignee"));
  const task = await getNextTask(c.var.db, assignee);
  return ok(c, task);
});

tasksRoute.post("/reorder", zValidator("json", reorderSchema), async (c) => {
  const { items } = c.req.valid("json");
  const res = await reorderTasks(c.var.db, c.var.actor, items);
  return ok(c, res);
});

tasksRoute.get("/collaboration/requests", requireOwner, async (c) => {
  const rows = await listOwnerCollaborationRequests(c.var.db);
  return list(c, rows, rows.length, 100, 0);
});

tasksRoute.get("/collaboration/notifications", requireOwner, async (c) => {
  const identity = await requireSharingIdentity(c);
  const rows = await listSharedNotifications(c.var.db, identity);
  return list(c, rows, rows.length, 100, 0);
});

tasksRoute.post("/collaboration/notifications/read", requireOwner, async (c) => {
  const identity = await requireSharingIdentity(c);
  return ok(c, await markSharedNotificationsRead(c.var.db, identity));
});

tasksRoute.post(
  "/collaboration/proposals/:proposalId/decision",
  requireOwner,
  zValidator("json", proposalDecisionSchema),
  async (c) => {
    return ok(
      c,
      await decideSharedProposal(
        c.var.db,
        c.var.actor,
        idParam(c.req.param("proposalId")),
        c.req.valid("json"),
      ),
    );
  },
);

tasksRoute.post(
  "/:id/collaboration/comments",
  requireOwner,
  zValidator("json", commentCreateSchema),
  async (c) => {
    return created(
      c,
      await addOwnerSharedComment(
        c.var.db,
        c.var.actor,
        idParam(c.req.param("id")),
        c.req.valid("json").body,
      ),
    );
  },
);

tasksRoute.post(
  "/:id/collaboration/blockers/:commentId/resolve",
  requireOwner,
  async (c) => {
    return ok(
      c,
      await resolveSharedBlocker(
        c.var.db,
        c.var.actor,
        idParam(c.req.param("id")),
        idParam(c.req.param("commentId")),
      ),
    );
  },
);

tasksRoute.get("/", async (c) => {
  const staleDays = Number(c.env.STALE_DAYS ?? "5") || 5;
  const params = parseListParams(c.req.query(), staleDays);
  const { rows, total, limit, offset } = await listTasks(c.var.db, params);
  return list(c, rows, total, limit, offset);
});

tasksRoute.get("/:id", async (c) => {
  const detail = await getTaskDetail(c.var.db, idParam(c.req.param("id")));
  return ok(c, detail);
});

tasksRoute.get("/:id/share", requireOwner, async (c) => {
  return ok(c, await getTaskShareState(c.var.db, idParam(c.req.param("id"))));
});

tasksRoute.put(
  "/:id/share",
  requireOwner,
  zValidator("json", taskShareSchema),
  async (c) => {
    const identity = await requireSharingIdentity(c);
    const state = await saveTaskShare(
      c.var.db,
      c.var.actor,
      identity.principalId,
      idParam(c.req.param("id")),
      c.req.valid("json"),
    );
    return ok(c, state);
  },
);

tasksRoute.post("/:id/share/revoke", requireOwner, async (c) => {
  return ok(
    c,
    await revokeTaskShare(
      c.var.db,
      c.var.actor,
      idParam(c.req.param("id")),
    ),
  );
});

tasksRoute.post("/", zValidator("json", createTaskSchema), async (c) => {
  const body = c.req.valid("json");
  const { task, reused } = await createTask(c.var.db, c.var.actor, body);
  return reused ? ok(c, task) : created(c, task);
});

tasksRoute.patch("/:id", zValidator("json", updateTaskSchema), async (c) => {
  const task = await updateTask(
    c.var.db,
    c.var.actor,
    idParam(c.req.param("id")),
    c.req.valid("json"),
    { force: isForce(c) },
  );
  return ok(c, task);
});

tasksRoute.delete("/:id", requireOwner, async (c) => {
  const res = await deleteTask(
    c.var.db,
    c.var.actor,
    idParam(c.req.param("id")),
  );
  return ok(c, res);
});

tasksRoute.post("/:id/complete", async (c) => {
  const task = await completeTask(
    c.var.db,
    c.var.actor,
    idParam(c.req.param("id")),
    isForce(c),
  );
  return ok(c, task);
});

tasksRoute.post("/:id/cancel", zValidator("json", cancelSchema), async (c) => {
  const body = c.req.valid("json");
  const task = await cancelTask(
    c.var.db,
    c.var.actor,
    idParam(c.req.param("id")),
    body?.reason,
  );
  return ok(c, task);
});

tasksRoute.post("/:id/subtasks", zValidator("json", subtasksSchema), async (c) => {
  const { subjects } = c.req.valid("json");
  const rows = await addSubtasks(
    c.var.db,
    c.var.actor,
    idParam(c.req.param("id")),
    subjects,
  );
  return created(c, rows);
});

tasksRoute.post("/:id/checklist", zValidator("json", checklistSchema), async (c) => {
  const { items } = c.req.valid("json");
  const rows = await addChecklist(c.var.db, idParam(c.req.param("id")), items);
  return created(c, rows);
});

// Comments are an owner/dashboard feature (least-privilege: the agent key may
// not author notes). requireOwner gates the write; reads come via GET /:id.
tasksRoute.post(
  "/:id/comments",
  requireOwner,
  zValidator("json", commentCreateSchema),
  async (c) => {
    const { body, visibility, kind } = c.req.valid("json");
    const row = await addComment(
      c.var.db,
      c.var.actor,
      idParam(c.req.param("id")),
      body,
      { visibility, kind },
    );
    return created(c, row);
  },
);
