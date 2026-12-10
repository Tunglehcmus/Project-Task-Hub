/**
 * Drizzle schema for Task Management — Cloudflare D1 (SQLite dialect).
 * Mirrors PRD §4.1 DDL exactly: ~8 core tables + task_events (audit) +
 * counters (human-id) + app_settings (config).
 *
 * Conventions (PRD §4): enum = TEXT + CHECK; dates = ISO TEXT; bool = INTEGER 0/1.
 */
import { sql } from "drizzle-orm";
import {
  sqliteTable,
  integer,
  text,
  primaryKey,
  index,
  uniqueIndex,
  check,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

const now = sql`(datetime('now'))`;

/* ===== Master data ===== */

export const departments = sqliteTable(
  "departments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    color: text("color"), // palette name (e.g. 'blue')
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [uniqueIndex("ux_departments_name").on(t.name)],
);

export const people = sqliteTable(
  "people",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    // internal teammate | external partner/brand | role placeholder (e.g. PM).
    // Partners stay 'people' (usable as PIC) but are taggable for filter/report.
    kind: text("kind").notNull().default("internal"),
    departmentId: integer("department_id").references(() => departments.id, {
      onDelete: "set null",
    }),
    telegramChatId: text("telegram_chat_id"), // for follow-up cron to reach the right person
    principalId: text("principal_id"), // canonical G-Auth user.id (alias allowed until first login canonicalises it)
    isActive: integer("is_active").notNull().default(1),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [
    check(
      "people_kind_ck",
      sql`${t.kind} IN ('internal','partner','role')`,
    ),
    uniqueIndex("ux_people_name").on(t.name),
    uniqueIndex("ux_people_principal")
      .on(t.principalId)
      .where(sql`${t.principalId} IS NOT NULL`),
  ],
);

export const projects = sqliteTable(
  "projects",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    humanId: text("human_id").unique(), // PRJ-2026-001
    shortName: text("short_name"),
    name: text("name").notNull(),
    description: text("description"),
    departmentId: integer("department_id").references(() => departments.id, {
      onDelete: "set null",
    }),
    ownerId: integer("owner_id").references(() => people.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("active"),
    color: text("color"),
    startDate: text("start_date"),
    dueDate: text("due_date"),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    check(
      "projects_status_ck",
      sql`${t.status} IN ('active','on_hold','done','archived')`,
    ),
    uniqueIndex("ux_projects_name").on(t.name),
    uniqueIndex("ux_projects_short_name").on(t.shortName),
  ],
);

export const labels = sqliteTable("labels", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  color: text("color").notNull().default("gray"), // Notion 10-color palette name
});

/* ===== Task core ===== */

export const tasks = sqliteTable(
  "tasks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    humanId: text("human_id").unique(), // TASK-2026-0042
    title: text("title").notNull(),
    description: text("description"),
    statusCategory: text("status_category").notNull().default("not_started"),
    statusLabel: text("status_label"), // display label (defaults map from category)
    priority: text("priority").notNull().default("none"),
    projectId: integer("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    departmentId: integer("department_id").references(() => departments.id, {
      onDelete: "set null",
    }),
    assigneeId: integer("assignee_id").references(() => people.id, {
      onDelete: "set null",
    }),
    ownerRaw: text("owner_raw"), // raw owner text preserved on import (e.g. 'Việt + Nam')
    parentTaskId: integer("parent_task_id").references(
      (): AnySQLiteColumn => tasks.id,
      { onDelete: "cascade" },
    ), // single-level subtask
    startAt: text("start_at"),
    dueAt: text("due_at"), // ISO after parsing
    dueText: text("due_text"), // raw deadline when unparseable (e.g. 'T3/Q3-2026')
    nextReminderAt: text("next_reminder_at"), // owner's goclaw cron reads/writes (Snooze)
    reminderCount: integer("reminder_count").notNull().default(0), // owner's cron updates
    sortOrder: integer("sort_order").notNull().default(1000),
    source: text("source").notNull().default("manual"),
    sourceRef: text("source_ref"), // origin on import (e.g. meeting-note filename)
    idempotencyKey: text("idempotency_key"), // dedupe agent/import writes
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
    completedAt: text("completed_at"),
  },
  (t) => [
    check(
      "tasks_status_ck",
      sql`${t.statusCategory} IN ('not_started','in_progress','done','cancelled')`,
    ),
    check(
      "tasks_priority_ck",
      sql`${t.priority} IN ('none','low','medium','high','urgent')`,
    ),
    check(
      "tasks_source_ck",
      sql`${t.source} IN ('manual','agent','cron','import')`,
    ),
    // done ⇒ completed_at must be set (PRD §5.2)
    check(
      "tasks_done_completed_ck",
      sql`${t.statusCategory} <> 'done' OR ${t.completedAt} IS NOT NULL`,
    ),
    uniqueIndex("ux_tasks_idem")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index("ix_tasks_status").on(t.statusCategory),
    index("ix_tasks_due").on(t.dueAt),
    index("ix_tasks_assignee").on(t.assigneeId),
    index("ix_tasks_project").on(t.projectId),
    index("ix_tasks_parent").on(t.parentTaskId),
    index("ix_tasks_sort_created").on(t.sortOrder, t.createdAt),
    index("ix_tasks_reminder").on(t.nextReminderAt),
  ],
);

export const taskLabels = sqliteTable(
  "task_labels",
  {
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    labelId: integer("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.labelId] })],
);

export const checklistItems = sqliteTable(
  "checklist_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    done: integer("done").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(1000),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [
    index("ix_checklist_task").on(t.taskId),
    index("ix_checklist_task_done").on(t.taskId, t.done),
  ],
);

// Free-text notes thread on a task (PRD §4.1). Distinct from `description`
// (single field) and `task_events` (system audit): a comment is an authored,
// timestamped note. author_type/author_id mirror task_events attribution so a
// later agent write-path is captured without a schema change.
export const taskComments = sqliteTable(
  "task_comments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    authorType: text("author_type").notNull().default("user"), // user|agent|cron
    authorId: text("author_id"), // username/email (user) or agent id
    visibility: text("visibility").notNull().default("owner"), // owner|shared
    kind: text("kind").notNull().default("comment"), // comment|blocker
    resolvedAt: text("resolved_at"),
    resolvedBy: text("resolved_by"),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    check(
      "comments_author_ck",
      sql`${t.authorType} IN ('user','agent','cron')`,
    ),
    check(
      "comments_visibility_ck",
      sql`${t.visibility} IN ('owner','shared')`,
    ),
    check("comments_kind_ck", sql`${t.kind} IN ('comment','blocker')`),
    index("ix_comments_task").on(t.taskId, t.createdAt),
    index("ix_comments_task_visibility").on(
      t.taskId,
      t.visibility,
      t.createdAt,
    ),
  ],
);

/* ===== Internal task sharing ===== */

export const taskShareRules = sqliteTable(
  "task_share_rules",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    rootTaskId: integer("root_task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("subtree"),
    state: text("state").notNull().default("active"),
    createdByPrincipal: text("created_by_principal").notNull(),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
    revokedAt: text("revoked_at"),
  },
  (t) => [
    check("share_rules_scope_ck", sql`${t.scope} IN ('task','subtree')`),
    check("share_rules_state_ck", sql`${t.state} IN ('active','revoked')`),
    uniqueIndex("ux_task_share_rules_root").on(t.rootTaskId),
    index("ix_task_share_rules_root_state").on(t.rootTaskId, t.state),
  ],
);

export const taskShareRecipients = sqliteTable(
  "task_share_recipients",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shareRuleId: integer("share_rule_id")
      .notNull()
      .references(() => taskShareRules.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    permission: text("permission").notNull().default("viewer"),
    participationState: text("participation_state").notNull().default("pending"),
    respondedAt: text("responded_at"),
    addedByPrincipal: text("added_by_principal").notNull(),
    addedAt: text("added_at").notNull().default(now),
    revokedAt: text("revoked_at"),
  },
  (t) => [
    check(
      "share_recipients_permission_ck",
      sql`${t.permission} IN ('viewer','commenter')`,
    ),
    check(
      "share_recipients_participation_ck",
      sql`${t.participationState} IN ('pending','accepted','declined')`,
    ),
    uniqueIndex("ux_task_share_recipients_rule_person").on(
      t.shareRuleId,
      t.personId,
    ),
    index("ix_task_share_recipients_person_active").on(
      t.personId,
      t.revokedAt,
      t.shareRuleId,
    ),
  ],
);

export const taskShareReceipts = sqliteTable("task_share_receipts", {
  shareRecipientId: integer("share_recipient_id")
    .primaryKey()
    .references(() => taskShareRecipients.id, { onDelete: "cascade" }),
  lastViewedAt: text("last_viewed_at"),
  acknowledgedAt: text("acknowledged_at"),
  createdAt: text("created_at").notNull().default(now),
  updatedAt: text("updated_at").notNull().default(now),
});

export const taskShareProposals = sqliteTable(
  "task_share_proposals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    shareRecipientId: integer("share_recipient_id")
      .notNull()
      .references(() => taskShareRecipients.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    baseValue: text("base_value"),
    proposedValue: text("proposed_value"),
    reason: text("reason").notNull(),
    state: text("state").notNull().default("pending"),
    idempotencyKey: text("idempotency_key"),
    decidedBy: text("decided_by"),
    decisionReason: text("decision_reason"),
    decidedAt: text("decided_at"),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    check("share_proposals_field_ck", sql`${t.field} IN ('status_category','due_at')`),
    check(
      "share_proposals_state_ck",
      sql`${t.state} IN ('pending','approved','rejected','withdrawn','superseded')`,
    ),
    uniqueIndex("ux_task_share_proposals_idem")
      .on(t.shareRecipientId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index("ix_task_share_proposals_task_state").on(t.taskId, t.state, t.createdAt),
    index("ix_task_share_proposals_recipient_state").on(
      t.shareRecipientId,
      t.state,
      t.createdAt,
    ),
  ],
);

export const collaborationNotifications = sqliteTable(
  "collaboration_notifications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    principalId: text("principal_id").notNull(),
    type: text("type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id"),
    taskId: integer("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    dedupeKey: text("dedupe_key"),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("ux_collaboration_notifications_dedupe")
      .on(t.principalId, t.dedupeKey)
      .where(sql`${t.dedupeKey} IS NOT NULL`),
    index("ix_collaboration_notifications_inbox").on(
      t.principalId,
      t.readAt,
      t.createdAt,
    ),
  ],
);

/* ===== Audit & infra ===== */

export const taskEvents = sqliteTable(
  "task_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    taskId: integer("task_id").references(() => tasks.id, {
      onDelete: "cascade",
    }),
    eventType: text("event_type").notNull(), // created|status_changed|updated|reminder_sent|...
    actorType: text("actor_type").notNull().default("user"),
    actorId: text("actor_id"),
    oldStatus: text("old_status"),
    newStatus: text("new_status"),
    payload: text("payload"), // JSON
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [
    check(
      "events_actor_ck",
      sql`${t.actorType} IN ('user','agent','cron')`,
    ),
    index("ix_events_task").on(t.taskId, t.createdAt),
  ],
);

/* ===== Workflow / Ops Console (manual intake run-log) ===== */

// A manual-intake run: the owner pastes action items, the console parses +
// reviews them, then creates a task per ready item (idempotent + read-back).
// Distinct from the agent read-back the Ops Console also shows (that is derived
// live from task_events; this table persists owner-driven intake runs).
export const workflowRuns = sqliteTable(
  "workflow_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().default("manual-intake"),
    status: text("status").notNull().default("pending"),
    source: text("source").notNull().default("manual"),
    triggeredBy: text("triggered_by"), // owner username/email
    startedAt: text("started_at").notNull().default(now),
    finishedAt: text("finished_at"),
    error: text("error"),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [
    check(
      "wf_runs_status_ck",
      sql`${t.status} IN ('pending','needs_review','succeeded','failed','cancelled')`,
    ),
    index("ix_wf_runs_created").on(t.createdAt),
  ],
);

export const workflowRunItems = sqliteTable(
  "workflow_run_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    lineNo: integer("line_no").notNull().default(0),
    rawText: text("raw_text").notNull(),
    idempotencyKey: text("idempotency_key"),
    action: text("action").notNull().default("create"),
    title: text("title").notNull(),
    parsed: text("parsed"), // JSON of detected fields (project/assignee/...)
    status: text("status").notNull().default("pending"),
    taskId: integer("task_id").references(() => tasks.id, {
      onDelete: "set null",
    }),
    taskHumanId: text("task_human_id"),
    reviewReason: text("review_reason"),
    error: text("error"),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    check(
      "wf_items_action_ck",
      sql`${t.action} IN ('create','update','complete','cancel')`,
    ),
    check(
      "wf_items_status_ck",
      sql`${t.status} IN ('pending','needs_review','succeeded','failed','cancelled')`,
    ),
    index("ix_wf_items_run").on(t.runId),
  ],
);

export const workflowRunEvents = sqliteTable(
  "workflow_run_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    level: text("level").notNull().default("info"),
    message: text("message").notNull(),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [
    check("wf_events_level_ck", sql`${t.level} IN ('info','warn','error')`),
    index("ix_wf_events_run").on(t.runId, t.createdAt),
  ],
);

export const counters = sqliteTable("counters", {
  key: text("key").primaryKey(),
  value: integer("value").notNull().default(0),
});

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value"),
});

/* ===== Inferred types ===== */
export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type Person = typeof people.$inferSelect;
export type Department = typeof departments.$inferSelect;
export type Label = typeof labels.$inferSelect;
export type ChecklistItem = typeof checklistItems.$inferSelect;
export type TaskComment = typeof taskComments.$inferSelect;
export type TaskEvent = typeof taskEvents.$inferSelect;
export type TaskShareRule = typeof taskShareRules.$inferSelect;
export type TaskShareRecipient = typeof taskShareRecipients.$inferSelect;
export type TaskShareReceipt = typeof taskShareReceipts.$inferSelect;
export type TaskShareProposal = typeof taskShareProposals.$inferSelect;
export type CollaborationNotification = typeof collaborationNotifications.$inferSelect;
export type WorkflowRun = typeof workflowRuns.$inferSelect;
export type WorkflowRunItem = typeof workflowRunItems.$inferSelect;
export type WorkflowRunEvent = typeof workflowRunEvents.$inferSelect;

export const schema = {
  departments,
  people,
  projects,
  labels,
  tasks,
  taskLabels,
  checklistItems,
  taskComments,
  taskEvents,
  taskShareRules,
  taskShareRecipients,
  taskShareReceipts,
  taskShareProposals,
  collaborationNotifications,
  workflowRuns,
  workflowRunItems,
  workflowRunEvents,
  counters,
  appSettings,
};
