import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  sql,
  type SQL,
} from "drizzle-orm";
import type { SQLiteUpdateSetSource } from "drizzle-orm/sqlite-core";
import {
  tasks,
  taskLabels,
  checklistItems,
  taskComments,
  taskEvents,
  labels,
} from "../db/schema";
import { reserveHumanId } from "../lib/ids";
import { logEvent, eventValues } from "../lib/events";
import { badRequest, conflict, notFound } from "../lib/errors";
import type { Actor, DB } from "../lib/types";
import {
  resolveProject,
  resolveDepartment,
  resolvePerson,
  resolveLabels,
  type Ref,
} from "./masterdata";
import {
  fetchTaskViewById,
  fetchTaskViews,
  countTaskViews,
  type TaskView,
} from "./task-view";

const STATUS = ["not_started", "in_progress", "done", "cancelled"] as const;
type StatusCategory = (typeof STATUS)[number];
const PRIORITY = ["none", "low", "medium", "high", "urgent"] as const;

const NOW = sql`(datetime('now'))`;
const priorityRank = sql`CASE ${tasks.priority} WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END`;
const IMPACT_LABEL_NAMES = new Set(["Revenue", "Profit", "Operations"]);
const IMPACT_LABEL_MESSAGE =
  'Agent task writes require exactly one impact label: Revenue, Profit, or Operations. Call find_master{kind:"label"} if needed, then pass labels including exactly one impact label.';

const isStatus = (s: string): s is StatusCategory =>
  (STATUS as readonly string[]).includes(s);

const isOpen = (status: string): boolean =>
  status === "not_started" || status === "in_progress";

const isAgentTaskWrite = (actor: Actor, source?: string | null): boolean =>
  actor.type === "agent" || source === "agent";

async function assertExactlyOneImpactLabel(db: DB, labelIds: number[]) {
  if (!labelIds.length) throw badRequest(IMPACT_LABEL_MESSAGE);

  const rows = await db
    .select({ name: labels.name })
    .from(labels)
    .where(inArray(labels.id, labelIds));
  const impactCount = rows.filter((row) =>
    IMPACT_LABEL_NAMES.has(row.name),
  ).length;
  if (impactCount !== 1) throw badRequest(IMPACT_LABEL_MESSAGE);
}

/**
 * PRD §5.2 invariant: a `done`/`cancelled` parent must never gain an OPEN
 * child. Call from every write-path that attaches an open child to a parent
 * (createTask{parentTaskId}, addSubtasks, updateTask reparent) so the single
 * write-boundary enforces a single invariant.
 */
function assertParentAcceptsOpenChild(parentStatus: string) {
  if (parentStatus === "done" || parentStatus === "cancelled")
    throw conflict(
      "Parent is already done/cancelled — reopen it or finish this task first (PRD §5.2).",
      { parentStatus },
    );
}

/* ------------------------------------------------------------------ */
/* Filtering (PRD §7 + §8 read-surface)                                */
/* ------------------------------------------------------------------ */

export type ListParams = {
  status?: string; // single or comma-separated categories
  projectId?: number;
  departmentId?: number;
  assigneeId?: number;
  label?: string | number;
  dueBefore?: string;
  parentId?: number;
  q?: string;
  sourceRefPrefix?: string;
  filter?: "overdue" | "stale";
  staleDays?: number;
  limit?: number;
  offset?: number;
};

export function buildWhere(p: ListParams): SQL | undefined {
  const conds: SQL[] = [];

  if (p.status) {
    const cats = p.status
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => isStatus(s));
    if (!cats.length)
      throw badRequest(
        `Invalid status filter: ${p.status} (use not_started|in_progress|done|cancelled)`,
      );
    if (cats.length === 1) conds.push(eq(tasks.statusCategory, cats[0]));
    else conds.push(inArray(tasks.statusCategory, cats));
  }
  if (p.projectId != null) conds.push(eq(tasks.projectId, p.projectId));
  if (p.departmentId != null)
    conds.push(eq(tasks.departmentId, p.departmentId));
  if (p.assigneeId != null) conds.push(eq(tasks.assigneeId, p.assigneeId));
  if (p.parentId != null) conds.push(eq(tasks.parentTaskId, p.parentId));

  if (p.label != null && p.label !== "") {
    conds.push(
      typeof p.label === "number"
        ? sql`EXISTS (SELECT 1 FROM task_labels tl WHERE tl.task_id = ${tasks.id} AND tl.label_id = ${p.label})`
        : sql`EXISTS (SELECT 1 FROM task_labels tl JOIN labels l ON l.id = tl.label_id WHERE tl.task_id = ${tasks.id} AND lower(l.name) = lower(${p.label}))`,
    );
  }
  if (p.q && p.q.trim()) {
    conds.push(sql`lower(${tasks.title}) LIKE lower(${"%" + p.q.trim() + "%"})`);
  }
  if (p.sourceRefPrefix && p.sourceRefPrefix.trim()) {
    conds.push(sql`${tasks.sourceRef} LIKE ${p.sourceRefPrefix.trim() + "%"}`);
  }
  if (p.dueBefore) {
    if (Number.isNaN(Date.parse(p.dueBefore)))
      throw badRequest(`Invalid due_before (expected ISO datetime): ${p.dueBefore}`);
    conds.push(
      sql`${tasks.dueAt} IS NOT NULL AND datetime(${tasks.dueAt}) < datetime(${p.dueBefore})`,
    );
  }
  if (p.filter === "overdue") {
    conds.push(
      sql`${tasks.statusCategory} IN ('not_started','in_progress') AND ${tasks.dueAt} IS NOT NULL AND datetime(${tasks.dueAt}) < datetime('now')`,
    );
  } else if (p.filter === "stale") {
    const days = Math.max(1, p.staleDays ?? 5);
    conds.push(
      sql`${tasks.statusCategory} = 'in_progress' AND datetime(${tasks.updatedAt}) < datetime('now', ${`-${days} days`})`,
    );
  }

  if (!conds.length) return undefined;
  return conds.length === 1 ? conds[0] : and(...conds);
}

export async function listTasks(
  db: DB,
  p: ListParams,
): Promise<{ rows: TaskView[]; total: number; limit: number; offset: number }> {
  const where = buildWhere(p);
  const limit = p.limit ?? 100;
  const offset = p.offset ?? 0;
  const orderBy: SQL[] =
    p.filter === "overdue" || p.filter === "stale"
      ? [desc(priorityRank), asc(tasks.dueAt)]
      : [asc(tasks.sortOrder), desc(tasks.createdAt)];

  const [rows, total] = await Promise.all([
    fetchTaskViews(db, { where, orderBy, limit, offset }),
    countTaskViews(db, where),
  ]);
  return { rows, total, limit, offset };
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */

type TaskTreeView = TaskView & { children: TaskTreeView[] };

function asOptionalId(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function fetchTaskAncestors(db: DB, task: TaskView): Promise<TaskView[]> {
  const ancestors: TaskView[] = [];
  const seen = new Set<number>();
  let parentId = asOptionalId(task.parentTaskId);

  while (parentId != null && !seen.has(parentId) && ancestors.length < 20) {
    seen.add(parentId);
    const parent = await fetchTaskViewById(db, parentId);
    if (!parent) break;
    ancestors.unshift(parent);
    parentId = asOptionalId(parent.parentTaskId);
  }
  return ancestors;
}

async function fetchSubtaskTree(
  db: DB,
  parentId: number,
  seen = new Set<number>(),
): Promise<TaskTreeView[]> {
  if (seen.has(parentId) || seen.size >= 20) return [];
  const nextSeen = new Set(seen).add(parentId);
  const children = await fetchTaskViews(db, {
    where: eq(tasks.parentTaskId, parentId),
    orderBy: [asc(tasks.sortOrder)],
  });

  const tree: TaskTreeView[] = [];
  for (const child of children) {
    const childId = asOptionalId(child.id);
    tree.push({
      ...child,
      children: childId == null ? [] : await fetchSubtaskTree(db, childId, nextSeen),
    });
  }
  return tree;
}

async function assertNotParentingUnderDescendant(
  db: DB,
  taskId: number,
  nextParentId: number,
) {
  const seen = new Set<number>();
  let cursor: number | null = nextParentId;

  while (cursor != null && !seen.has(cursor) && seen.size < 50) {
    if (cursor === taskId) {
      throw badRequest("Cannot parent a task under itself or its descendant");
    }
    seen.add(cursor);
    const [row] = await db
      .select({ parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(eq(tasks.id, cursor))
      .limit(1);
    cursor = row ? row.parentTaskId : null;
  }
}

export async function getTaskDetail(db: DB, id: number) {
  const task = await fetchTaskViewById(db, id);
  if (!task) throw notFound("Task");
  const [subtasks, ancestors, checklist, comments, events] = await Promise.all([
    fetchSubtaskTree(db, id),
    fetchTaskAncestors(db, task),
    db
      .select()
      .from(checklistItems)
      .where(eq(checklistItems.taskId, id))
      .orderBy(asc(checklistItems.sortOrder)),
    db
      .select()
      .from(taskComments)
      .where(eq(taskComments.taskId, id))
      .orderBy(asc(taskComments.createdAt), asc(taskComments.id)),
    db
      .select()
      .from(taskEvents)
      .where(eq(taskEvents.taskId, id))
      .orderBy(desc(taskEvents.createdAt))
      .limit(100),
  ]);
  return { ...task, ancestors, subtasks, checklist, comments, events };
}

/* ------------------------------------------------------------------ */
/* Create (idempotent + read-back, PRD §6.3)                           */
/* ------------------------------------------------------------------ */

export type CreateTaskInput = {
  title: string;
  description?: string | null;
  status?: string;
  statusLabel?: string | null;
  priority?: string;
  project?: Ref;
  department?: Ref;
  assignee?: Ref;
  labels?: Ref[];
  parentTaskId?: number | null;
  startAt?: string | null;
  dueAt?: string | null;
  dueText?: string | null;
  ownerRaw?: string | null;
  sortOrder?: number;
  source?: "manual" | "agent" | "cron" | "import";
  sourceRef?: string | null;
  idempotencyKey?: string | null;
  completedAt?: string | null;
};

export async function createTask(
  db: DB,
  actor: Actor,
  input: CreateTaskInput,
): Promise<{ task: TaskView; reused: boolean }> {
  const title = input.title?.trim();
  if (!title) throw badRequest("title is required");

  // Idempotency pre-check (PRD §6.3): return the existing row, don't re-create.
  if (input.idempotencyKey) {
    const [dup] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (dup) {
      const existing = await fetchTaskViewById(db, dup.id);
      if (existing) return { task: existing, reused: true };
    }
  }

  const status = (input.status ?? "not_started") as StatusCategory;
  if (!isStatus(status)) throw badRequest(`Invalid status: ${input.status}`);
  if (input.priority && !(PRIORITY as readonly string[]).includes(input.priority))
    throw badRequest(`Invalid priority: ${input.priority}`);

  const [projectId, departmentId, assigneeId, labelIds] = await Promise.all([
    resolveProject(db, input.project),
    resolveDepartment(db, input.department),
    resolvePerson(db, input.assignee),
    // agent/cron writes are locked to the standardized vocabulary (no auto-create)
    resolveLabels(db, input.labels ?? [], actor.type === "user"),
  ]);
  if (isAgentTaskWrite(actor, input.source))
    await assertExactlyOneImpactLabel(db, labelIds);

  if (input.parentTaskId != null) {
    const [parent] = await db
      .select({
        id: tasks.id,
        parentTaskId: tasks.parentTaskId,
        statusCategory: tasks.statusCategory,
      })
      .from(tasks)
      .where(eq(tasks.id, input.parentTaskId))
      .limit(1);
    if (!parent) throw notFound("Parent task");
    if (parent.parentTaskId != null)
      throw badRequest("Subtasks are single-level (PRD §4): parent is already a subtask");
    // A freshly-created subtask is open (not_started) → §5.2 guard applies.
    if (status !== "done" && status !== "cancelled")
      assertParentAcceptsOpenChild(parent.statusCategory);
  }

  // done ⇒ completed_at must be set (DB CHECK); else null.
  const completedAt: string | SQL | null =
    status === "done" ? (input.completedAt ?? NOW) : null;
  const source =
    input.source ?? (actor.type === "agent" ? "agent" : "manual");

  const humanId = await reserveHumanId(db, "TASK", 4);
  let id: number;
  try {
    const inserted = await db
      .insert(tasks)
      .values({
        humanId,
        title,
        description: input.description ?? null,
        statusCategory: status,
        statusLabel: input.statusLabel ?? null,
        priority: input.priority ?? "none",
        projectId,
        departmentId,
        assigneeId,
        ownerRaw: input.ownerRaw ?? null,
        parentTaskId: input.parentTaskId ?? null,
        startAt: input.startAt ?? null,
        dueAt: input.dueAt ?? null,
        dueText: input.dueText ?? null,
        sortOrder: input.sortOrder ?? 1000,
        source,
        sourceRef: input.sourceRef ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        completedAt,
      })
      .returning({ id: tasks.id });
    id = inserted[0].id;
  } catch (err) {
    // Lost an idempotency race against the unique index — return the existing row.
    if (
      input.idempotencyKey &&
      /unique/i.test(String((err as Error)?.message))
    ) {
      const [dup] = await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (dup) {
        const existing = await fetchTaskViewById(db, dup.id);
        if (existing) return { task: existing, reused: true };
      }
    }
    throw err;
  }
  const writes: Promise<unknown>[] = [
    logEvent(db, {
      taskId: id,
      eventType: "created",
      actor,
      newStatus: status,
      payload: { humanId, source },
    }),
  ];
  if (labelIds.length) {
    writes.push(
      db.insert(taskLabels).values(labelIds.map((labelId) => ({ taskId: id, labelId }))),
    );
  }
  await Promise.all(writes);

  const task = await fetchTaskViewById(db, id);
  if (!task) throw new Error("Read-back failed after create");
  return { task, reused: false };
}

/* ------------------------------------------------------------------ */
/* Update (whitelist patch; status -> completed_at + event)            */
/* ------------------------------------------------------------------ */

export type UpdateTaskInput = {
  title?: string;
  description?: string | null;
  status?: string;
  statusLabel?: string | null;
  priority?: string;
  project?: Ref;
  department?: Ref;
  assignee?: Ref;
  labels?: Ref[];
  parentTaskId?: number | null;
  startAt?: string | null;
  dueAt?: string | null;
  dueText?: string | null;
  sortOrder?: number;
  nextReminderAt?: string | null;
  reminderCount?: number;
};

export async function updateTask(
  db: DB,
  actor: Actor,
  id: number,
  patch: UpdateTaskInput,
  opts: { force?: boolean } = {},
): Promise<TaskView> {
  const [current] = await db
    .select({
      statusCategory: tasks.statusCategory,
      completedAt: tasks.completedAt,
    })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);
  if (!current) throw notFound("Task");

  const set: SQLiteUpdateSetSource<typeof tasks> = { updatedAt: NOW };
  let statusChanged = false;
  let newStatus: StatusCategory | undefined;

  if (patch.title !== undefined) {
    const t = patch.title.trim();
    if (!t) throw badRequest("title cannot be empty");
    set.title = t;
  }
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.statusLabel !== undefined) set.statusLabel = patch.statusLabel;
  if (patch.priority !== undefined) {
    if (!(PRIORITY as readonly string[]).includes(patch.priority))
      throw badRequest(`Invalid priority: ${patch.priority}`);
    set.priority = patch.priority;
  }
  if (patch.startAt !== undefined) set.startAt = patch.startAt;
  if (patch.dueAt !== undefined) set.dueAt = patch.dueAt;
  if (patch.dueText !== undefined) set.dueText = patch.dueText;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  if (patch.nextReminderAt !== undefined)
    set.nextReminderAt = patch.nextReminderAt;
  if (patch.reminderCount !== undefined) set.reminderCount = patch.reminderCount;

  if (patch.project !== undefined)
    set.projectId = await resolveProject(db, patch.project);
  if (patch.department !== undefined)
    set.departmentId = await resolveDepartment(db, patch.department);
  if (patch.assignee !== undefined)
    set.assigneeId = await resolvePerson(db, patch.assignee);

  // Reparent (drag promote/demote). One guarded entry-point for all callers.
  if (patch.parentTaskId !== undefined) {
    const next = patch.parentTaskId;
    if (next === null) {
      set.parentTaskId = null; // promote subtask → top-level
    } else {
      // (a) a task cannot be its own parent
      if (next === id) throw badRequest("A task cannot be its own parent");
      const [parent] = await db
        .select({
          id: tasks.id,
          parentTaskId: tasks.parentTaskId,
          statusCategory: tasks.statusCategory,
        })
        .from(tasks)
        .where(eq(tasks.id, next))
        .limit(1);
      // (b) target must exist
      if (!parent) throw notFound("Parent task");
      // (c) multi-level trees are allowed, but cycles are not.
      await assertNotParentingUnderDescendant(db, id, next);
      // (d) PRD §5.2: a done/cancelled parent must not gain an open child.
      //     Use the EFFECTIVE status — a status change in the SAME patch applies
      //     here too (else PATCH {parentTaskId, status:'in_progress'} on a done
      //     row would slip an open child under a done parent).
      const effectiveStatus =
        patch.status !== undefined && isStatus(patch.status)
          ? patch.status
          : current.statusCategory;
      if (isOpen(effectiveStatus))
        assertParentAcceptsOpenChild(parent.statusCategory);
      set.parentTaskId = next;
    }
  }

  if (patch.status !== undefined) {
    if (!isStatus(patch.status))
      throw badRequest(`Invalid status: ${patch.status}`);
    if (patch.status !== current.statusCategory) {
      statusChanged = true;
      newStatus = patch.status;
      set.statusCategory = patch.status;
      if (patch.status === "done") {
        await assertCanComplete(db, id, opts.force); // PRD §5.2 parent-done guard
        set.completedAt = current.completedAt ?? NOW;
      } else {
        set.completedAt = null; // leaving terminal-done clears completion
      }
    }
  }

  await db.update(tasks).set(set).where(eq(tasks.id, id));

  if (patch.labels !== undefined) {
    const labelIds = await resolveLabels(db, patch.labels, actor.type === "user");
    if (isAgentTaskWrite(actor)) await assertExactlyOneImpactLabel(db, labelIds);
    await db.delete(taskLabels).where(eq(taskLabels.taskId, id));
    if (labelIds.length)
      await db
        .insert(taskLabels)
        .values(labelIds.map((labelId) => ({ taskId: id, labelId })));
  }

  await logEvent(db, {
    taskId: id,
    eventType: statusChanged ? "status_changed" : "updated",
    actor,
    oldStatus: statusChanged ? current.statusCategory : undefined,
    newStatus,
    payload: { fields: Object.keys(patch) },
  });

  const task = await fetchTaskViewById(db, id);
  if (!task) throw new Error("Read-back failed after update");
  return task;
}

/* ------------------------------------------------------------------ */
/* Complete / Cancel                                                   */
/* ------------------------------------------------------------------ */

/** Open children = subtasks/checklist not yet resolved (PRD §5.2 parent-done guard). */
async function countOpenChildren(db: DB, id: number) {
  const [sub] = await db
    .select({ n: count() })
    .from(tasks)
    .where(
      and(
        eq(tasks.parentTaskId, id),
        sql`${tasks.statusCategory} NOT IN ('done','cancelled')`,
      ),
    );
  const [chk] = await db
    .select({ n: count() })
    .from(checklistItems)
    .where(and(eq(checklistItems.taskId, id), eq(checklistItems.done, 0)));
  return { openSubtasks: Number(sub.n), openChecklist: Number(chk.n) };
}

async function assertCanComplete(db: DB, id: number, force?: boolean) {
  if (force) return;
  const { openSubtasks, openChecklist } = await countOpenChildren(db, id);
  if (openSubtasks > 0 || openChecklist > 0)
    throw conflict(
      `Cannot mark done: ${openSubtasks} open subtask(s), ${openChecklist} open checklist item(s). Pass force=true to override (PRD §5.2).`,
      { openSubtasks, openChecklist },
    );
}

async function transition(
  db: DB,
  actor: Actor,
  id: number,
  target: StatusCategory,
  opts: { reason?: string; force?: boolean } = {},
): Promise<TaskView> {
  const [current] = await db
    .select({ status: tasks.statusCategory, completedAt: tasks.completedAt })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);
  if (!current) throw notFound("Task");

  // no-op: same status → don't write a spurious status_changed event (PRD §5.2)
  if (current.status === target) {
    const same = await fetchTaskViewById(db, id);
    if (!same) throw new Error("Read-back failed after transition");
    return same;
  }

  if (target === "done") await assertCanComplete(db, id, opts.force);

  await db
    .update(tasks)
    .set({
      statusCategory: target,
      updatedAt: NOW,
      // done ⇒ completed_at set; leaving done (incl. cancel) clears it
      completedAt: target === "done" ? (current.completedAt ?? NOW) : null,
    })
    .where(eq(tasks.id, id));

  await logEvent(db, {
    taskId: id,
    eventType: "status_changed",
    actor,
    oldStatus: current.status,
    newStatus: target,
    payload: {
      via: target === "done" ? "complete" : "cancel",
      reason: opts.reason,
    },
  });

  const task = await fetchTaskViewById(db, id);
  if (!task) throw new Error("Read-back failed after transition");
  return task;
}

export const completeTask = (
  db: DB,
  actor: Actor,
  id: number,
  force?: boolean,
) => transition(db, actor, id, "done", { force });

export const cancelTask = (
  db: DB,
  actor: Actor,
  id: number,
  reason?: string,
) => transition(db, actor, id, "cancelled", { reason });

export async function deleteTask(
  db: DB,
  actor: Actor,
  id: number,
): Promise<{ id: number; deleted: true; subtasks: number }> {
  const [current] = await db
    .select({
      id: tasks.id,
      humanId: tasks.humanId,
      title: tasks.title,
      parentTaskId: tasks.parentTaskId,
    })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);
  if (!current) throw notFound("Task");

  const [{ n }] = await db
    .select({ n: count() })
    .from(tasks)
    .where(eq(tasks.parentTaskId, id));
  const subtasks = Number(n);

  await logEvent(db, {
    taskId: null,
    eventType: "deleted",
    actor,
    payload: {
      id: current.id,
      humanId: current.humanId,
      title: current.title,
      parentTaskId: current.parentTaskId,
      subtasks,
    },
  });
  await db.delete(tasks).where(eq(tasks.id, id));

  return { id, deleted: true, subtasks };
}

/* ------------------------------------------------------------------ */
/* Subtasks / Checklist / Next                                         */
/* ------------------------------------------------------------------ */

export async function addSubtasks(
  db: DB,
  actor: Actor,
  parentId: number,
  subjects: string[],
): Promise<TaskView[]> {
  const [parent] = await db
    .select({
      parentTaskId: tasks.parentTaskId,
      statusCategory: tasks.statusCategory,
      projectId: tasks.projectId,
      departmentId: tasks.departmentId,
    })
    .from(tasks)
    .where(eq(tasks.id, parentId))
    .limit(1);
  if (!parent) throw notFound("Parent task");
  // New subtasks are open (not_started) → §5.2 guard applies.
  assertParentAcceptsOpenChild(parent.statusCategory);
  const clean = subjects.map((s) => s.trim()).filter(Boolean);
  if (!clean.length) throw badRequest("subjects[] is empty");

  const created: TaskView[] = [];
  for (const title of clean) {
    const humanId = await reserveHumanId(db, "TASK", 4);
    const [{ id }] = await db
      .insert(tasks)
      .values({
        humanId,
        title,
        parentTaskId: parentId,
        projectId: parent.projectId,
        departmentId: parent.departmentId,
        source: actor.type === "agent" ? "agent" : "manual",
      })
      .returning({ id: tasks.id });
    await logEvent(db, {
      taskId: id,
      eventType: "created",
      actor,
      newStatus: "not_started",
      payload: { parentId, humanId },
    });
    const view = await fetchTaskViewById(db, id);
    if (view) created.push(view);
  }
  return created;
}

/**
 * Batch manual-order rewrite (drag-to-reorder). Atomic via db.batch (same
 * pattern as services/admin.ts). Only touches sortOrder; one audit event.
 * UPDATEs on a since-deleted id silently no-op, so `updated` reflects reality.
 */
export async function reorderTasks(
  db: DB,
  actor: Actor,
  items: { id: number; sortOrder: number }[],
): Promise<{ updated: number }> {
  if (!items.length) throw badRequest("items[] is empty");
  // de-dup by id (last write wins) so a repeated id can't double-count `updated`
  // or list a row twice in the audit payload.
  const rows = [...new Map(items.map((it) => [it.id, it.sortOrder]))].map(
    ([id, sortOrder]) => ({ id, sortOrder }),
  );
  const ids = rows.map((it) => it.id);
  const ops: unknown[] = rows.map((it) =>
    db
      .update(tasks)
      .set({ sortOrder: it.sortOrder, updatedAt: NOW })
      .where(eq(tasks.id, it.id)),
  );
  ops.push(
    db.insert(taskEvents).values(
      eventValues({
        taskId: null,
        eventType: "reordered",
        actor,
        payload: { reordered: ids },
      }),
    ),
  );
  const res = (await db.batch(
    ops as unknown as Parameters<typeof db.batch>[0],
  )) as unknown as Array<{ meta?: { changes?: number } }>;
  const updated = res
    .slice(0, rows.length)
    .reduce((s, r) => s + Number(r?.meta?.changes ?? 0), 0);
  return { updated };
}

export async function addChecklist(
  db: DB,
  taskId: number,
  items: string[],
) {
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!task) throw notFound("Task");
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (!clean.length) throw badRequest("items[] is empty");

  const [{ maxSort }] = await db
    .select({ maxSort: sql<number>`coalesce(max(${checklistItems.sortOrder}), 0)` })
    .from(checklistItems)
    .where(eq(checklistItems.taskId, taskId));

  const rows = await db
    .insert(checklistItems)
    .values(
      clean.map((text, i) => ({
        taskId,
        text,
        sortOrder: Number(maxSort) + (i + 1) * 10,
      })),
    )
    .returning();
  return rows;
}

export async function toggleChecklistItem(
  db: DB,
  itemId: number,
  done?: boolean,
  text?: string,
) {
  const [item] = await db
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.id, itemId))
    .limit(1);
  if (!item) throw notFound("Checklist item");
  const [row] = await db
    .update(checklistItems)
    .set({
      ...(done !== undefined ? { done: done ? 1 : 0 } : { done: item.done ? 0 : 1 }),
      ...(text !== undefined ? { text: text.trim() } : {}),
    })
    .where(eq(checklistItems.id, itemId))
    .returning();
  return row;
}

export async function deleteChecklistItem(db: DB, itemId: number) {
  const [item] = await db
    .select({ id: checklistItems.id })
    .from(checklistItems)
    .where(eq(checklistItems.id, itemId))
    .limit(1);
  if (!item) throw notFound("Checklist item");
  await db.delete(checklistItems).where(eq(checklistItems.id, itemId));
}

/* ------------------------------------------------------------------ */
/* Comments (authored notes thread, PRD §4.1)                          */
/* ------------------------------------------------------------------ */

/** Append a note to a task. Author = the authenticated actor (attribution). */
export async function addComment(
  db: DB,
  actor: Actor,
  taskId: number,
  body: string,
  options: { visibility?: "owner" | "shared"; kind?: "comment" | "blocker" } = {},
) {
  const text = body?.trim();
  if (!text) throw badRequest("comment body is required");

  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!task) throw notFound("Task");

  const [row] = await db
    .insert(taskComments)
    .values({
      taskId,
      body: text,
      authorType: actor.type,
      authorId: actor.id ?? null,
      visibility: options.visibility ?? "owner",
      kind: options.kind ?? "comment",
    })
    .returning();
  return row;
}

/** Edit a note's body (bumps updated_at). */
export async function updateComment(
  db: DB,
  commentId: number,
  body: string,
) {
  const text = body?.trim();
  if (!text) throw badRequest("comment body is required");

  const [item] = await db
    .select({ id: taskComments.id })
    .from(taskComments)
    .where(eq(taskComments.id, commentId))
    .limit(1);
  if (!item) throw notFound("Comment");

  const [row] = await db
    .update(taskComments)
    .set({ body: text, updatedAt: NOW })
    .where(eq(taskComments.id, commentId))
    .returning();
  return row;
}

export async function deleteComment(db: DB, commentId: number) {
  const [item] = await db
    .select({ id: taskComments.id })
    .from(taskComments)
    .where(eq(taskComments.id, commentId))
    .limit(1);
  if (!item) throw notFound("Comment");
  await db.delete(taskComments).where(eq(taskComments.id, commentId));
}

export async function getNextTask(
  db: DB,
  assigneeId?: number,
): Promise<TaskView | null> {
  const conds: SQL[] = [
    inArray(tasks.statusCategory, ["not_started", "in_progress"]),
  ];
  if (assigneeId != null) conds.push(eq(tasks.assigneeId, assigneeId));
  const where = conds.length === 1 ? conds[0] : and(...conds);
  const rows = await fetchTaskViews(db, {
    where,
    orderBy: [desc(priorityRank), asc(tasks.dueAt), asc(tasks.sortOrder)],
    limit: 1,
  });
  return rows[0] ?? null;
}
