import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";
import {
  checklistItems,
  collaborationNotifications,
  people,
  taskComments,
  taskEvents,
  taskShareProposals,
  taskShareReceipts,
  taskShareRecipients,
  taskShareRules,
  tasks,
} from "../db/schema";
import { ApiError, badRequest, conflict, notFound } from "../lib/errors";
import { logEvent } from "../lib/events";
import type { SharingIdentity } from "../lib/sharing-auth";
import type { Actor, DB } from "../lib/types";
import {
  fetchTaskViewById,
  fetchTaskViews,
  type TaskView,
} from "./task-view";
import { toggleChecklistItem, updateTask } from "./tasks";

export type ShareScope = "task" | "subtree";
export type SharePermission = "viewer" | "commenter";
export type ParticipationState = "pending" | "accepted" | "declined";
export type ProposalField = "status_category" | "due_at";

export type ShareRecipientInput = {
  personId: number;
  permission: SharePermission;
  principalId?: string | null;
};

const NOW = sql`(datetime('now'))`;
const SAFE_EVENT_TYPES = [
  "created",
  "updated",
  "status_changed",
  "completed",
  "cancelled",
  "shared_comment_added",
  "share_accepted",
  "share_declined",
  "shared_task_claimed",
  "share_proposal_created",
  "shared_blocker_resolved",
] as const;

const normalizedPrincipal = (value: string) => value.trim().toLowerCase();
const identityCandidates = (identity: SharingIdentity) => [
  ...new Set(
    [identity.principalId, ...identity.aliases]
      .map(normalizedPrincipal)
      .filter(Boolean),
  ),
];

const numericId = (value: unknown) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

function safeTask(task: TaskView) {
  const row = task as unknown as Record<string, unknown>;
  return {
    id: Number(row.id),
    humanId: (row.humanId as string | null) ?? null,
    title: String(row.title ?? ""),
    description: (row.description as string | null) ?? null,
    statusCategory: String(row.statusCategory ?? "not_started"),
    statusLabel: (row.statusLabel as string | null) ?? null,
    priority: String(row.priority ?? "none"),
    projectName: (row.projectName as string | null) ?? null,
    projectShortName: (row.projectShortName as string | null) ?? null,
    projectColor: (row.projectColor as string | null) ?? null,
    assigneeName: (row.assigneeName as string | null) ?? null,
    assigneeId: numericId(row.assigneeId),
    departmentName: (row.departmentName as string | null) ?? null,
    parentTaskId: numericId(row.parentTaskId),
    startAt: (row.startAt as string | null) ?? null,
    dueAt: (row.dueAt as string | null) ?? null,
    updatedAt: String(row.updatedAt ?? ""),
    completedAt: (row.completedAt as string | null) ?? null,
    labels: task.labels,
    checklist: task.checklist,
    subtasks: task.subtasks,
  };
}

async function requireTask(db: DB, taskId: number) {
  const task = await fetchTaskViewById(db, taskId);
  if (!task) throw notFound("Task");
  return task;
}

/** Current task first, then nearest parent up to the root. */
async function lineageIds(db: DB, taskId: number) {
  const ids: number[] = [];
  const seen = new Set<number>();
  let cursor: number | null = taskId;
  while (cursor != null && !seen.has(cursor) && ids.length < 50) {
    seen.add(cursor);
    const [row] = await db
      .select({ id: tasks.id, parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(eq(tasks.id, cursor))
      .limit(1);
    if (!row) break;
    ids.push(row.id);
    cursor = row.parentTaskId;
  }
  if (!ids.length) throw notFound("Task");
  return ids;
}

type AccessGrant = {
  recipientId: number;
  personId: number;
  principalId: string;
  permission: SharePermission;
  participationState: ParticipationState;
  personName: string;
  ownerPrincipal: string;
  scope: ShareScope;
  rootTaskId: number;
  direct: boolean;
  acknowledgedAt: string | null;
};

async function canonicalizePerson(
  db: DB,
  personId: number,
  currentPrincipal: string,
  identity: SharingIdentity,
) {
  const canonical = normalizedPrincipal(identity.principalId);
  if (!canonical || currentPrincipal === canonical || identity.source !== "gauth") return;
  try {
    await db
      .update(people)
      .set({ principalId: canonical })
      .where(eq(people.id, personId));
  } catch {
    // A unique canonical mapping already wins. Access remains valid for this
    // request, while the owner can resolve the conflicting person mapping.
  }
}

export async function resolveShareAccess(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
): Promise<AccessGrant> {
  const lineage = await lineageIds(db, taskId);
  const candidates = identityCandidates(identity);
  if (!candidates.length) throw notFound("Shared resource");

  const rows = await db
    .select({
      recipientId: taskShareRecipients.id,
      personId: people.id,
      principalId: people.principalId,
      permission: taskShareRecipients.permission,
      participationState: taskShareRecipients.participationState,
      personName: people.name,
      ownerPrincipal: taskShareRules.createdByPrincipal,
      scope: taskShareRules.scope,
      rootTaskId: taskShareRules.rootTaskId,
      acknowledgedAt: taskShareReceipts.acknowledgedAt,
    })
    .from(taskShareRecipients)
    .innerJoin(taskShareRules, eq(taskShareRules.id, taskShareRecipients.shareRuleId))
    .innerJoin(people, eq(people.id, taskShareRecipients.personId))
    .leftJoin(
      taskShareReceipts,
      eq(taskShareReceipts.shareRecipientId, taskShareRecipients.id),
    )
    .where(
      and(
        inArray(taskShareRules.rootTaskId, lineage),
        eq(taskShareRules.state, "active"),
        isNull(taskShareRecipients.revokedAt),
        inArray(people.principalId, candidates),
      ),
    );

  const byRoot = new Map(rows.map((row) => [row.rootTaskId, row]));
  const direct = byRoot.get(taskId);
  const selected =
    direct ?? lineage.slice(1).map((id) => byRoot.get(id)).find((row) => row?.scope === "subtree");
  if (!selected || !selected.principalId) throw notFound("Shared resource");

  await canonicalizePerson(
    db,
    selected.personId,
    normalizedPrincipal(selected.principalId),
    identity,
  );
  return {
    recipientId: selected.recipientId,
    personId: selected.personId,
    principalId: selected.principalId,
    permission: selected.permission as SharePermission,
    participationState: selected.participationState as ParticipationState,
    personName: selected.personName,
    ownerPrincipal: selected.ownerPrincipal,
    scope: selected.scope as ShareScope,
    rootTaskId: selected.rootTaskId,
    direct: selected.rootTaskId === taskId,
    acknowledgedAt: selected.acknowledgedAt,
  };
}

async function recipientsForRules(db: DB, ruleIds: number[]) {
  if (!ruleIds.length) return [];
  return db
    .select({
      id: taskShareRecipients.id,
      ruleId: taskShareRecipients.shareRuleId,
      personId: people.id,
      personName: people.name,
      principalId: people.principalId,
      permission: taskShareRecipients.permission,
      participationState: taskShareRecipients.participationState,
      respondedAt: taskShareRecipients.respondedAt,
      acknowledgedAt: taskShareReceipts.acknowledgedAt,
      lastViewedAt: taskShareReceipts.lastViewedAt,
    })
    .from(taskShareRecipients)
    .innerJoin(people, eq(people.id, taskShareRecipients.personId))
    .leftJoin(
      taskShareReceipts,
      eq(taskShareReceipts.shareRecipientId, taskShareRecipients.id),
    )
    .where(
      and(
        inArray(taskShareRecipients.shareRuleId, ruleIds),
        isNull(taskShareRecipients.revokedAt),
      ),
    )
    .orderBy(asc(people.name));
}

export async function getTaskShareState(db: DB, taskId: number) {
  await requireTask(db, taskId);
  const lineage = await lineageIds(db, taskId);
  const rules = await db
    .select()
    .from(taskShareRules)
    .where(
      and(
        inArray(taskShareRules.rootTaskId, lineage),
        eq(taskShareRules.state, "active"),
      ),
    );
  const recipientRows = await recipientsForRules(
    db,
    rules.map((rule) => rule.id),
  );
  const directRule = rules.find((rule) => rule.rootTaskId === taskId) ?? null;
  const inheritedRules = rules.filter(
    (rule) => rule.rootTaskId !== taskId && rule.scope === "subtree",
  );
  const forRule = (ruleId: number) =>
    recipientRows.filter((recipient) => recipient.ruleId === ruleId);
  return {
    taskId,
    active: Boolean(directRule),
    scope: (directRule?.scope as ShareScope | undefined) ?? "subtree",
    recipients: directRule ? forRule(directRule.id) : [],
    inherited: inheritedRules.map((rule) => ({
      rootTaskId: rule.rootTaskId,
      scope: rule.scope,
      recipients: forRule(rule.id),
    })),
    sharePath: `/shared/tasks/${taskId}`,
  };
}

export async function saveTaskShare(
  db: DB,
  actor: Actor,
  principalId: string,
  taskId: number,
  input: { scope: ShareScope; recipients: ShareRecipientInput[] },
) {
  await requireTask(db, taskId);
  if (!input.recipients.length) throw badRequest("Select at least one recipient");
  if (input.recipients.length > 50) throw badRequest("Too many recipients (max 50)");

  const deduped = new Map<number, ShareRecipientInput>();
  for (const recipient of input.recipients) {
    if (deduped.has(recipient.personId)) throw badRequest("Duplicate recipient");
    deduped.set(recipient.personId, recipient);
  }
  const personRows = await db
    .select()
    .from(people)
    .where(inArray(people.id, [...deduped.keys()]));
  if (personRows.length !== deduped.size) throw badRequest("Unknown recipient");

  for (const person of personRows) {
    const recipient = deduped.get(person.id)!;
    if (!person.isActive || person.kind !== "internal")
      throw badRequest(`${person.name} must be an active internal person`);
    const mapped = recipient.principalId?.trim() || person.principalId?.trim();
    if (!mapped) throw badRequest(`${person.name} needs a G-Auth principal ID`);
    const normalized = normalizedPrincipal(mapped);
    if (normalized !== person.principalId) {
      try {
        await db
          .update(people)
          .set({ principalId: normalized })
          .where(eq(people.id, person.id));
      } catch (error) {
        if (/unique/i.test(String((error as Error)?.message))) {
          throw badRequest(
            `G-Auth principal ${mapped} is already mapped to another person`,
          );
        }
        throw error;
      }
    }
  }

  const [existingRule] = await db
    .select()
    .from(taskShareRules)
    .where(eq(taskShareRules.rootTaskId, taskId))
    .limit(1);
  const [rule] = existingRule
    ? await db
        .update(taskShareRules)
        .set({ scope: input.scope, state: "active", revokedAt: null, updatedAt: NOW })
        .where(eq(taskShareRules.id, existingRule.id))
        .returning()
    : await db
        .insert(taskShareRules)
        .values({
          rootTaskId: taskId,
          scope: input.scope,
          createdByPrincipal: principalId,
        })
        .returning();

  const keepPersonIds = [...deduped.keys()];
  const existingRecipients = await db
    .select()
    .from(taskShareRecipients)
    .where(eq(taskShareRecipients.shareRuleId, rule.id));
  const existingRecipientByPerson = new Map(
    existingRecipients.map((recipient) => [recipient.personId, recipient]),
  );
  await db
    .update(taskShareRecipients)
    .set({ revokedAt: NOW })
    .where(
      and(
        eq(taskShareRecipients.shareRuleId, rule.id),
        keepPersonIds.length
          ? sql`${taskShareRecipients.personId} NOT IN (${sql.join(
              keepPersonIds.map((id) => sql`${id}`),
              sql`,`,
            )})`
          : sql`1 = 1`,
        isNull(taskShareRecipients.revokedAt),
      ),
    );

  for (const recipient of input.recipients) {
    const existingRecipient = existingRecipientByPerson.get(recipient.personId);
    const resetParticipation =
      Boolean(existingRecipient?.revokedAt) ||
      (existingRecipient != null && existingRecipient.permission !== recipient.permission);
    await db
      .insert(taskShareRecipients)
      .values({
        shareRuleId: rule.id,
        personId: recipient.personId,
        permission: recipient.permission,
        addedByPrincipal: principalId,
      })
      .onConflictDoUpdate({
        target: [taskShareRecipients.shareRuleId, taskShareRecipients.personId],
        set: {
          permission: recipient.permission,
          addedByPrincipal: principalId,
          addedAt: NOW,
          revokedAt: null,
          ...(resetParticipation
            ? { participationState: "pending", respondedAt: null }
            : {}),
        },
      });
  }

  await logEvent(db, {
    taskId,
    eventType: existingRule ? "share_updated" : "share_created",
    actor,
    payload: { ruleId: rule.id, scope: input.scope, recipientCount: input.recipients.length },
  });
  return getTaskShareState(db, taskId);
}

export async function revokeTaskShare(
  db: DB,
  actor: Actor,
  taskId: number,
) {
  const [rule] = await db
    .select()
    .from(taskShareRules)
    .where(eq(taskShareRules.rootTaskId, taskId))
    .limit(1);
  if (!rule) return { taskId, revoked: false };
  if (rule.state !== "revoked") {
    await db
      .update(taskShareRules)
      .set({ state: "revoked", revokedAt: NOW, updatedAt: NOW })
      .where(eq(taskShareRules.id, rule.id));
    await db
      .update(taskShareRecipients)
      .set({ revokedAt: NOW })
      .where(
        and(
          eq(taskShareRecipients.shareRuleId, rule.id),
          isNull(taskShareRecipients.revokedAt),
        ),
      );
    await db
      .update(taskShareProposals)
      .set({ state: "superseded", decisionReason: "Share access revoked", decidedAt: NOW, updatedAt: NOW })
      .where(
        and(
          eq(taskShareProposals.state, "pending"),
          sql`${taskShareProposals.shareRecipientId} IN (
            SELECT id FROM task_share_recipients WHERE share_rule_id = ${rule.id}
          )`,
        ),
      );
    await logEvent(db, {
      taskId,
      eventType: "share_revoked",
      actor,
      payload: { ruleId: rule.id },
    });
  }
  return { taskId, revoked: true };
}

export async function listSharedInbox(db: DB, identity: SharingIdentity) {
  const candidates = identityCandidates(identity);
  if (!candidates.length) return [];
  const rows = await db
    .select({
      recipientId: taskShareRecipients.id,
      personId: people.id,
      mappedPrincipal: people.principalId,
      permission: taskShareRecipients.permission,
      participationState: taskShareRecipients.participationState,
      respondedAt: taskShareRecipients.respondedAt,
      scope: taskShareRules.scope,
      rootTaskId: taskShareRules.rootTaskId,
      acknowledgedAt: taskShareReceipts.acknowledgedAt,
      lastViewedAt: taskShareReceipts.lastViewedAt,
    })
    .from(taskShareRecipients)
    .innerJoin(taskShareRules, eq(taskShareRules.id, taskShareRecipients.shareRuleId))
    .innerJoin(people, eq(people.id, taskShareRecipients.personId))
    .leftJoin(
      taskShareReceipts,
      eq(taskShareReceipts.shareRecipientId, taskShareRecipients.id),
    )
    .where(
      and(
        inArray(people.principalId, candidates),
        eq(taskShareRules.state, "active"),
        isNull(taskShareRecipients.revokedAt),
      ),
    )
    .orderBy(desc(taskShareRules.updatedAt));

  const rootIds = [...new Set(rows.map((row) => row.rootTaskId))];
  const taskRows = rootIds.length
    ? await fetchTaskViews(db, { where: inArray(tasks.id, rootIds) })
    : [];
  const tasksById = new Map(taskRows.map((task) => [Number((task as unknown as Record<string, unknown>).id), task]));
  const items = [];
  for (const row of rows) {
    const task = tasksById.get(row.rootTaskId);
    if (!task) continue;
    if (row.mappedPrincipal) {
      await canonicalizePerson(
        db,
        row.personId,
        normalizedPrincipal(row.mappedPrincipal),
        identity,
      );
    }
    items.push({
      recipientId: row.recipientId,
      permission: row.permission as SharePermission,
      participationState: row.participationState as ParticipationState,
      respondedAt: row.respondedAt,
      scope: row.scope as ShareScope,
      acknowledgedAt: row.acknowledgedAt,
      lastViewedAt: row.lastViewedAt,
      task: safeTask(task),
    });
  }
  return items;
}

type SafeTree = ReturnType<typeof safeTask> & { children: SafeTree[] };

async function safeSubtree(
  db: DB,
  parentId: number,
): Promise<SafeTree[]> {
  const descendants = await db.all<{ id: number }>(sql`
    WITH RECURSIVE subtree(id, depth) AS (
      SELECT ${tasks.id}, 1 FROM ${tasks} WHERE ${tasks.parentTaskId} = ${parentId}
      UNION ALL
      SELECT child.id, subtree.depth + 1
      FROM ${tasks} child
      JOIN subtree ON child.parent_task_id = subtree.id
      WHERE subtree.depth < 50
    )
    SELECT id FROM subtree LIMIT 500
  `);
  const ids = descendants.map((row) => Number(row.id)).filter((id) => Number.isInteger(id));
  if (!ids.length) return [];
  const rows = await fetchTaskViews(db, {
    where: inArray(tasks.id, ids),
    orderBy: [asc(tasks.sortOrder), desc(tasks.createdAt)],
  });
  const byParent = new Map<number, SafeTree[]>();
  for (const row of rows) {
    const safe: SafeTree = { ...safeTask(row), children: [] };
    const key = safe.parentTaskId ?? 0;
    byParent.set(key, [...(byParent.get(key) ?? []), safe]);
  }
  const attach = (parent: number, seen = new Set<number>()): SafeTree[] =>
    (byParent.get(parent) ?? []).map((node) => {
      if (seen.has(node.id)) return node;
      return { ...node, children: attach(node.id, new Set(seen).add(node.id)) };
    });
  return attach(parentId);
}

export async function getSharedTaskDetail(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
) {
  const access = await resolveShareAccess(db, identity, taskId);
  const task = await requireTask(db, taskId);
  const lineage = await lineageIds(db, taskId);
  const visibleAncestorIds = lineage
    .slice(1)
    .reverse()
    .filter((id) => id === access.rootTaskId || lineage.indexOf(id) < lineage.indexOf(access.rootTaskId));
  const ancestors: ReturnType<typeof safeTask>[] = [];
  for (const id of visibleAncestorIds) {
    const row = await fetchTaskViewById(db, id);
    if (row) ancestors.push(safeTask(row));
  }

  const [checklist, comments, events, children] = await Promise.all([
    db
      .select({
        id: checklistItems.id,
        taskId: checklistItems.taskId,
        text: checklistItems.text,
        done: checklistItems.done,
        sortOrder: checklistItems.sortOrder,
      })
      .from(checklistItems)
      .where(eq(checklistItems.taskId, taskId))
      .orderBy(asc(checklistItems.sortOrder)),
    db
      .select({
        id: taskComments.id,
        taskId: taskComments.taskId,
        body: taskComments.body,
        authorId: taskComments.authorId,
        kind: taskComments.kind,
        resolvedAt: taskComments.resolvedAt,
        resolvedBy: taskComments.resolvedBy,
        createdAt: taskComments.createdAt,
        updatedAt: taskComments.updatedAt,
      })
      .from(taskComments)
      .where(
        and(
          eq(taskComments.taskId, taskId),
          eq(taskComments.visibility, "shared"),
        ),
      )
      .orderBy(asc(taskComments.createdAt), asc(taskComments.id)),
    db
      .select({
        id: taskEvents.id,
        eventType: taskEvents.eventType,
        oldStatus: taskEvents.oldStatus,
        newStatus: taskEvents.newStatus,
        createdAt: taskEvents.createdAt,
      })
      .from(taskEvents)
      .where(
        and(
          eq(taskEvents.taskId, taskId),
          inArray(taskEvents.eventType, [...SAFE_EVENT_TYPES]),
        ),
      )
      .orderBy(desc(taskEvents.createdAt))
      .limit(50),
    access.scope === "subtree" ? safeSubtree(db, taskId) : Promise.resolve([]),
  ]);

  await db
    .insert(taskShareReceipts)
    .values({ shareRecipientId: access.recipientId, lastViewedAt: NOW })
    .onConflictDoUpdate({
      target: taskShareReceipts.shareRecipientId,
      set: { lastViewedAt: NOW, updatedAt: NOW },
    });

  const commentAuthors = comments
    .map((comment) => comment.authorId)
    .filter((id): id is string => Boolean(id));
  const authorRows = commentAuthors.length
    ? await db
        .select({ principalId: people.principalId, name: people.name })
        .from(people)
        .where(inArray(people.principalId, [...new Set(commentAuthors)]))
    : [];
  const authorNames = new Map(authorRows.map((row) => [row.principalId, row.name]));

  return {
    access: {
      permission: access.permission,
      participationState: access.participationState,
      scope: access.scope,
      rootTaskId: access.rootTaskId,
      direct: access.direct,
      acknowledgedAt: access.acknowledgedAt,
      personId: access.personId,
      assignedToMe: numericId((task as unknown as Record<string, unknown>).assigneeId) === access.personId,
      capabilities: shareCapabilities(access),
    },
    task: { ...safeTask(task), children },
    ancestors,
    checklist: checklist.map((item) => ({ ...item, done: Boolean(item.done) })),
    comments: comments.map((comment) => ({
      ...comment,
      authorName: comment.authorId ? authorNames.get(comment.authorId) ?? null : null,
    })),
    events,
    proposals: await listRecipientProposals(db, access.recipientId, taskId),
  };
}

export async function acknowledgeSharedTask(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
) {
  const access = await resolveShareAccess(db, identity, taskId);
  if (access.acknowledgedAt)
    return { taskId, acknowledgedAt: access.acknowledgedAt, created: false };
  await db
    .insert(taskShareReceipts)
    .values({
      shareRecipientId: access.recipientId,
      lastViewedAt: NOW,
      acknowledgedAt: NOW,
    })
    .onConflictDoUpdate({
      target: taskShareReceipts.shareRecipientId,
      set: { acknowledgedAt: NOW, lastViewedAt: NOW, updatedAt: NOW },
    });
  const [receipt] = await db
    .select({ acknowledgedAt: taskShareReceipts.acknowledgedAt })
    .from(taskShareReceipts)
    .where(eq(taskShareReceipts.shareRecipientId, access.recipientId))
    .limit(1);
  await logEvent(db, {
    taskId,
    eventType: "share_acknowledged",
    actor: { type: "user", id: identity.principalId },
    payload: { shareRecipientId: access.recipientId },
  });
  return { taskId, acknowledgedAt: receipt?.acknowledgedAt ?? null, created: true };
}

export async function addSharedComment(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
  body: string,
  kind: "comment" | "blocker" = "comment",
) {
  const access = await resolveShareAccess(db, identity, taskId);
  if (access.permission !== "commenter")
    throw new ApiError(403, "Comment permission required");
  if (access.participationState === "declined")
    throw new ApiError(403, "Collaboration was declined");
  const text = body.trim();
  if (!text) throw badRequest("comment body is required");
  const [comment] = await db
    .insert(taskComments)
    .values({
      taskId,
      body: text,
      authorType: "user",
      authorId: identity.principalId,
      visibility: "shared",
      kind,
    })
    .returning();
  await logEvent(db, {
    taskId,
    eventType: "shared_comment_added",
    actor: { type: "user", id: identity.principalId },
    payload: { commentId: comment.id, shareRecipientId: access.recipientId },
  });
  await notify(db, {
    principalId: access.ownerPrincipal,
    type: kind === "blocker" ? "blocker_added" : "comment_added",
    entityType: "comment",
    entityId: comment.id,
    taskId,
    message: `${access.personName}: ${text.slice(0, 180)}`,
    dedupeKey: `comment:${comment.id}`,
  });
  return {
    id: comment.id,
    taskId: comment.taskId,
    body: comment.body,
    authorId: comment.authorId,
    authorName: access.personName,
    kind: comment.kind,
    resolvedAt: comment.resolvedAt,
    resolvedBy: comment.resolvedBy,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}

function shareCapabilities(access: AccessGrant) {
  const collaborator = access.permission === "commenter";
  const active = collaborator && access.participationState === "accepted";
  return {
    canComment: collaborator && access.participationState !== "declined",
    canRespond: collaborator && access.participationState === "pending",
    canClaimSubtask: active,
    canUpdateOwnWork: active,
    canToggleOwnChecklist: active,
    canPropose: active,
  };
}

async function notify(
  db: DB,
  input: {
    principalId: string;
    type: string;
    entityType: string;
    entityId?: number | null;
    taskId?: number | null;
    message: string;
    dedupeKey?: string | null;
  },
) {
  if (!input.principalId) return;
  await db
    .insert(collaborationNotifications)
    .values(input)
    .onConflictDoNothing();
}

function requireCollaborator(access: AccessGrant, accepted = true) {
  if (access.permission !== "commenter")
    throw new ApiError(403, "Collaboration permission required");
  if (accepted && access.participationState !== "accepted")
    throw new ApiError(403, "Accept the collaboration before doing this action");
}

export async function respondToSharedTask(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
  response: "accepted" | "declined",
) {
  const access = await resolveShareAccess(db, identity, taskId);
  requireCollaborator(access, false);
  await db
    .update(taskShareRecipients)
    .set({ participationState: response, respondedAt: NOW })
    .where(eq(taskShareRecipients.id, access.recipientId));
  await logEvent(db, {
    taskId,
    eventType: response === "accepted" ? "share_accepted" : "share_declined",
    actor: { type: "user", id: identity.principalId },
    payload: { shareRecipientId: access.recipientId },
  });
  await notify(db, {
    principalId: access.ownerPrincipal,
    type: response === "accepted" ? "share_accepted" : "share_declined",
    entityType: "share_recipient",
    entityId: access.recipientId,
    taskId,
    message: `${access.personName} ${response === "accepted" ? "đã nhận phối hợp" : "đã từ chối phối hợp"}`,
    dedupeKey: `share-response:${access.recipientId}:${response}`,
  });
  return { taskId, participationState: response, respondedAt: new Date().toISOString() };
}

export async function claimSharedTask(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
) {
  const access = await resolveShareAccess(db, identity, taskId);
  requireCollaborator(access);
  const [current] = await db
    .select({ id: tasks.id, parentTaskId: tasks.parentTaskId, assigneeId: tasks.assigneeId, status: tasks.statusCategory })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!current) throw notFound("Task");
  if (current.parentTaskId == null) throw badRequest("Only a subtask can be claimed");
  if (current.status === "done" || current.status === "cancelled")
    throw conflict("Closed task cannot be claimed");
  if (current.assigneeId === access.personId) return { taskId, claimed: false };
  if (current.assigneeId != null) throw conflict("Task was already claimed");
  const rows = await db
    .update(tasks)
    .set({ assigneeId: access.personId, updatedAt: NOW })
    .where(and(eq(tasks.id, taskId), isNull(tasks.assigneeId)))
    .returning({ id: tasks.id });
  if (!rows.length) throw conflict("Task was claimed by someone else");
  await logEvent(db, {
    taskId,
    eventType: "shared_task_claimed",
    actor: { type: "user", id: identity.principalId },
    payload: { personId: access.personId, shareRecipientId: access.recipientId },
  });
  await notify(db, {
    principalId: access.ownerPrincipal,
    type: "task_claimed",
    entityType: "task",
    entityId: taskId,
    taskId,
    message: `${access.personName} đã nhận việc`,
    dedupeKey: `claim:${taskId}:${access.personId}`,
  });
  return { taskId, claimed: true };
}

export async function updateSharedWorkStatus(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
  status: "in_progress" | "done",
) {
  const access = await resolveShareAccess(db, identity, taskId);
  requireCollaborator(access);
  const [current] = await db
    .select({ assigneeId: tasks.assigneeId, status: tasks.statusCategory })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!current) throw notFound("Task");
  if (current.assigneeId !== access.personId)
    throw new ApiError(403, "Only the assigned collaborator can update this work item");
  if (status === "in_progress" && current.status !== "not_started")
    throw conflict("Only a todo task can be started");
  if (status === "done" && current.status !== "in_progress")
    throw conflict("Start the task before marking it done");
  const task = await updateTask(
    db,
    { type: "user", id: identity.principalId },
    taskId,
    { status },
  );
  await notify(db, {
    principalId: access.ownerPrincipal,
    type: "work_status_changed",
    entityType: "task",
    entityId: taskId,
    taskId,
    message: `${access.personName} đã chuyển việc sang ${status === "done" ? "Hoàn tất" : "Đang làm"}`,
    dedupeKey: `work-status:${taskId}:${status}:${task.updatedAt}`,
  });
  return safeTask(task);
}

export async function toggleSharedChecklist(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
  itemId: number,
  done: boolean,
) {
  const access = await resolveShareAccess(db, identity, taskId);
  requireCollaborator(access);
  const [item] = await db
    .select({ taskId: checklistItems.taskId, assigneeId: tasks.assigneeId })
    .from(checklistItems)
    .innerJoin(tasks, eq(tasks.id, checklistItems.taskId))
    .where(eq(checklistItems.id, itemId))
    .limit(1);
  if (!item || item.taskId !== taskId) throw notFound("Checklist item");
  if (item.assigneeId !== access.personId)
    throw new ApiError(403, "Only the assigned collaborator can update this checklist");
  return toggleChecklistItem(db, itemId, done);
}

async function listRecipientProposals(db: DB, recipientId: number, taskId?: number) {
  return db
    .select()
    .from(taskShareProposals)
    .where(
      taskId == null
        ? eq(taskShareProposals.shareRecipientId, recipientId)
        : and(
            eq(taskShareProposals.shareRecipientId, recipientId),
            eq(taskShareProposals.taskId, taskId),
          ),
    )
    .orderBy(desc(taskShareProposals.createdAt))
    .limit(50);
}

export async function createSharedProposal(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
  input: {
    field: ProposalField;
    proposedValue: string | null;
    reason: string;
    idempotencyKey?: string | null;
  },
) {
  const access = await resolveShareAccess(db, identity, taskId);
  requireCollaborator(access);
  const [task] = await db
    .select({ status: tasks.statusCategory, dueAt: tasks.dueAt })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!task) throw notFound("Task");
  if (input.field === "status_category" && !["not_started", "in_progress", "done", "cancelled"].includes(input.proposedValue ?? ""))
    throw badRequest("Invalid proposed status");
  if (input.field === "due_at" && input.proposedValue && Number.isNaN(Date.parse(input.proposedValue)))
    throw badRequest("Invalid proposed due date");
  const reason = input.reason.trim();
  if (!reason) throw badRequest("Proposal reason is required");
  const baseValue = input.field === "status_category" ? task.status : task.dueAt;
  const [proposal] = await db
    .insert(taskShareProposals)
    .values({
      taskId,
      shareRecipientId: access.recipientId,
      field: input.field,
      baseValue,
      proposedValue: input.proposedValue,
      reason,
      idempotencyKey: input.idempotencyKey ?? null,
    })
    .onConflictDoNothing()
    .returning();
  if (!proposal && input.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(taskShareProposals)
      .where(
        and(
          eq(taskShareProposals.shareRecipientId, access.recipientId),
          eq(taskShareProposals.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) return existing;
  }
  if (!proposal) throw conflict("Proposal already exists");
  await logEvent(db, {
    taskId,
    eventType: "share_proposal_created",
    actor: { type: "user", id: identity.principalId },
    payload: { proposalId: proposal.id, field: input.field },
  });
  await notify(db, {
    principalId: access.ownerPrincipal,
    type: "proposal_created",
    entityType: "proposal",
    entityId: proposal.id,
    taskId,
    message: `${access.personName} đề xuất đổi ${input.field === "due_at" ? "hạn" : "trạng thái"}`,
    dedupeKey: `proposal:${proposal.id}`,
  });
  return proposal;
}

export async function withdrawSharedProposal(
  db: DB,
  identity: SharingIdentity,
  taskId: number,
  proposalId: number,
) {
  const access = await resolveShareAccess(db, identity, taskId);
  requireCollaborator(access);
  const [proposal] = await db
    .update(taskShareProposals)
    .set({ state: "withdrawn", updatedAt: NOW })
    .where(
      and(
        eq(taskShareProposals.id, proposalId),
        eq(taskShareProposals.taskId, taskId),
        eq(taskShareProposals.shareRecipientId, access.recipientId),
        eq(taskShareProposals.state, "pending"),
      ),
    )
    .returning();
  if (!proposal) throw conflict("Proposal is no longer pending");
  return proposal;
}

export async function listOwnerCollaborationRequests(db: DB) {
  return db
    .select({
      id: taskShareProposals.id,
      taskId: taskShareProposals.taskId,
      taskHumanId: tasks.humanId,
      taskTitle: tasks.title,
      personName: people.name,
      field: taskShareProposals.field,
      baseValue: taskShareProposals.baseValue,
      proposedValue: taskShareProposals.proposedValue,
      reason: taskShareProposals.reason,
      state: taskShareProposals.state,
      createdAt: taskShareProposals.createdAt,
    })
    .from(taskShareProposals)
    .innerJoin(taskShareRecipients, eq(taskShareRecipients.id, taskShareProposals.shareRecipientId))
    .innerJoin(people, eq(people.id, taskShareRecipients.personId))
    .innerJoin(tasks, eq(tasks.id, taskShareProposals.taskId))
    .where(eq(taskShareProposals.state, "pending"))
    .orderBy(desc(taskShareProposals.createdAt))
    .limit(100);
}

export async function decideSharedProposal(
  db: DB,
  actor: Actor,
  proposalId: number,
  input: { decision: "approved" | "rejected"; reason?: string | null },
) {
  const [proposal] = await db
    .select()
    .from(taskShareProposals)
    .where(eq(taskShareProposals.id, proposalId))
    .limit(1);
  if (!proposal) throw notFound("Proposal");
  if (proposal.state !== "pending") throw conflict("Proposal is no longer pending");
  if (input.decision === "approved") {
    const [task] = await db
      .select({ status: tasks.statusCategory, dueAt: tasks.dueAt })
      .from(tasks)
      .where(eq(tasks.id, proposal.taskId))
      .limit(1);
    if (!task) throw notFound("Task");
    const current = proposal.field === "status_category" ? task.status : task.dueAt;
    if ((current ?? null) !== (proposal.baseValue ?? null)) {
      await db
        .update(taskShareProposals)
        .set({ state: "superseded", decidedBy: actor.id ?? null, decisionReason: "Task changed since proposal", decidedAt: NOW, updatedAt: NOW })
        .where(and(eq(taskShareProposals.id, proposalId), eq(taskShareProposals.state, "pending")));
      throw conflict("Task changed since this proposal was created", { current, baseValue: proposal.baseValue });
    }
    const [claimed] = await db
      .update(taskShareProposals)
      .set({
        state: "approved",
        decidedBy: actor.id ?? null,
        decisionReason: input.reason?.trim() || null,
        decidedAt: NOW,
        updatedAt: NOW,
      })
      .where(and(eq(taskShareProposals.id, proposalId), eq(taskShareProposals.state, "pending")))
      .returning();
    if (!claimed) throw conflict("Proposal was already decided");
    try {
      await updateTask(
        db,
        actor,
        proposal.taskId,
        proposal.field === "status_category"
          ? { status: proposal.proposedValue ?? undefined }
          : { dueAt: proposal.proposedValue },
      );
    } catch (error) {
      await db
        .update(taskShareProposals)
        .set({ state: "pending", decidedBy: null, decisionReason: null, decidedAt: null, updatedAt: NOW })
        .where(and(eq(taskShareProposals.id, proposalId), eq(taskShareProposals.state, "approved")));
      throw error;
    }
  } else {
    const [rejected] = await db
      .update(taskShareProposals)
      .set({
        state: "rejected",
        decidedBy: actor.id ?? null,
        decisionReason: input.reason?.trim() || null,
        decidedAt: NOW,
        updatedAt: NOW,
      })
      .where(and(eq(taskShareProposals.id, proposalId), eq(taskShareProposals.state, "pending")))
      .returning();
    if (!rejected) throw conflict("Proposal was already decided");
  }
  const [decided] = await db
    .select()
    .from(taskShareProposals)
    .where(eq(taskShareProposals.id, proposalId))
    .limit(1);
  const [recipient] = await db
    .select({ principalId: people.principalId })
    .from(taskShareRecipients)
    .innerJoin(people, eq(people.id, taskShareRecipients.personId))
    .where(eq(taskShareRecipients.id, proposal.shareRecipientId))
    .limit(1);
  if (recipient?.principalId) {
    await notify(db, {
      principalId: recipient.principalId,
      type: `proposal_${input.decision}`,
      entityType: "proposal",
      entityId: proposalId,
      taskId: proposal.taskId,
      message: `Đề xuất của bạn đã được ${input.decision === "approved" ? "duyệt" : "từ chối"}`,
      dedupeKey: `proposal-decision:${proposalId}`,
    });
  }
  return decided;
}

export async function listSharedNotifications(db: DB, identity: SharingIdentity) {
  const candidates = identityCandidates(identity);
  if (!candidates.length) return [];
  return db
    .select()
    .from(collaborationNotifications)
    .where(inArray(collaborationNotifications.principalId, candidates))
    .orderBy(desc(collaborationNotifications.createdAt))
    .limit(100);
}

export async function markSharedNotificationsRead(db: DB, identity: SharingIdentity) {
  const candidates = identityCandidates(identity);
  if (!candidates.length) return { updated: 0 };
  const rows = await db
    .update(collaborationNotifications)
    .set({ readAt: NOW })
    .where(
      and(
        inArray(collaborationNotifications.principalId, candidates),
        isNull(collaborationNotifications.readAt),
      ),
    )
    .returning({ id: collaborationNotifications.id });
  return { updated: rows.length };
}

export async function addOwnerSharedComment(
  db: DB,
  actor: Actor,
  taskId: number,
  body: string,
) {
  await requireTask(db, taskId);
  const text = body.trim();
  if (!text) throw badRequest("comment body is required");
  const [comment] = await db
    .insert(taskComments)
    .values({
      taskId,
      body: text,
      authorType: actor.type,
      authorId: actor.id ?? null,
      visibility: "shared",
      kind: "comment",
    })
    .returning();
  const lineage = await lineageIds(db, taskId);
  const recipientRows = await db
    .select({
      principalId: people.principalId,
      rootTaskId: taskShareRules.rootTaskId,
      scope: taskShareRules.scope,
    })
    .from(taskShareRecipients)
    .innerJoin(taskShareRules, eq(taskShareRules.id, taskShareRecipients.shareRuleId))
    .innerJoin(people, eq(people.id, taskShareRecipients.personId))
    .where(
      and(
        inArray(taskShareRules.rootTaskId, lineage),
        eq(taskShareRules.state, "active"),
        isNull(taskShareRecipients.revokedAt),
      ),
    );
  for (const recipient of recipientRows) {
    if (!recipient.principalId) continue;
    if (recipient.rootTaskId !== taskId && recipient.scope !== "subtree") continue;
    await notify(db, {
      principalId: recipient.principalId,
      type: "owner_comment_added",
      entityType: "comment",
      entityId: comment.id,
      taskId,
      message: text.slice(0, 180),
      dedupeKey: `owner-comment:${comment.id}:${recipient.principalId}`,
    });
  }
  await logEvent(db, {
    taskId,
    eventType: "shared_comment_added",
    actor,
    payload: { commentId: comment.id, via: "owner" },
  });
  return comment;
}

export async function resolveSharedBlocker(
  db: DB,
  actor: Actor,
  taskId: number,
  commentId: number,
) {
  const [blocker] = await db
    .select()
    .from(taskComments)
    .where(
      and(
        eq(taskComments.id, commentId),
        eq(taskComments.taskId, taskId),
        eq(taskComments.visibility, "shared"),
        eq(taskComments.kind, "blocker"),
      ),
    )
    .limit(1);
  if (!blocker) throw notFound("Shared blocker");
  if (blocker.resolvedAt) return blocker;
  const [resolved] = await db
    .update(taskComments)
    .set({ resolvedAt: NOW, resolvedBy: actor.id ?? null, updatedAt: NOW })
    .where(and(eq(taskComments.id, commentId), isNull(taskComments.resolvedAt)))
    .returning();
  if (!resolved) throw conflict("Blocker was already resolved");
  if (blocker.authorId) {
    await notify(db, {
      principalId: blocker.authorId,
      type: "blocker_resolved",
      entityType: "comment",
      entityId: commentId,
      taskId,
      message: "Blocker của bạn đã được owner đánh dấu đã xử lý",
      dedupeKey: `blocker-resolved:${commentId}`,
    });
  }
  await logEvent(db, {
    taskId,
    eventType: "shared_blocker_resolved",
    actor,
    payload: { commentId },
  });
  return resolved;
}
