import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  like,
  ne,
  notLike,
  or,
  sql,
} from "drizzle-orm";
import {
  tasks,
  taskEvents,
  workflowRuns,
  workflowRunItems,
  workflowRunEvents,
} from "../db/schema";
import type { DB, Actor, Env } from "../lib/types";
import { createTask } from "./tasks";
import {
  fetchTrackerMarkdown,
  parseTracker,
  trackerIdemKey,
  listMeetingKnowledge,
  readKnowledgeMarkdown,
  meetingIdemKey,
  meetingItemIdemKey,
  meetingIdOfItemKey,
  parseExtractedItems,
  consolidateMeetingItems,
  distillKnowledge,
  type TrackerItem,
  type MeetingItem,
  type ExtractedItem,
} from "./agentbrain";
import {
  wakeTaskDe,
  wakeExtractor,
  goclawConfigured,
  EXTRACT_TIMEOUT_MS,
} from "./goclaw";

/** idempotency_key LIKE pattern matching every queued meeting action item. */
const QUEUE_ITEM_LIKE = "agentbrain:meeting:%:item:%";

const NOW = sql`(datetime('now'))`;

// Read-back (agent) run/item/event ids are derived from task_event ids, which
// collide with the small autoincrement ids of persisted intake runs. Offset the
// read-back ids into a high range so the two sources never share a React key.
const READBACK_ID_BASE = 1_000_000_000;

/**
 * Workflow / Ops Console — REAL read-back of task-de's agent writes.
 *
 * There is no dedicated run-log table (M2 deferred). Instead this surfaces the
 * actual agent activity already recorded in `task_events` (+ `tasks`): every
 * task the agent created/updated/completed is read back here, grouped into
 * "runs" by time-burst. This embodies the read-back rule — a row only shows a
 * task id because the task genuinely exists in the DB.
 *
 * The returned shapes mirror app/web/src/types/workflow.ts so the frontend
 * consumes them unchanged.
 */

export type WorkflowRunStatus =
  | "pending"
  | "running"
  | "needs_review"
  | "succeeded"
  | "failed"
  | "cancelled";
export type WorkflowItemAction = "create" | "update" | "complete" | "cancel";

export interface WorkflowStep {
  key: string;
  label: string;
  kind: "input" | "review" | "agent" | "output";
}
export interface WorkflowDefinition {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  enabled: boolean;
  source: string;
  writeBoundary: string;
  steps: WorkflowStep[];
  createdAt: string;
  updatedAt: string;
}
export interface WorkflowRunItem {
  id: number;
  runId: number;
  itemKey: string;
  idempotencyKey: string;
  action: WorkflowItemAction;
  title: string;
  status: WorkflowRunStatus;
  taskHumanId: string | null;
  goclawRunId: string | null;
  goclawTraceId: string | null;
  reviewReason: string | null;
  error: string | null;
}
export interface WorkflowEvent {
  id: number;
  runId: number;
  level: "info" | "warn" | "error";
  message: string;
  createdAt: string;
}
export interface WorkflowRun {
  id: number;
  workflowId: number;
  status: WorkflowRunStatus;
  source: string;
  triggeredBy: string;
  startedAt: string;
  finishedAt: string | null;
  itemsTotal: number;
  itemsSucceeded: number;
  itemsFailed: number;
  itemsNeedsReview: number;
  error: string | null;
  items: WorkflowRunItem[];
  events: WorkflowEvent[];
}

/** One agent-attributed `task_events` row joined to its task. */
export interface AgentEventRow {
  eventId: number;
  eventType: string;
  actorId: string | null;
  newStatus: string | null;
  createdAt: string;
  taskId: number | null;
  humanId: string | null;
  title: string | null;
  statusCategory: string | null;
  idempotencyKey: string | null;
}

const SLUG = "action-items-task-de";
const STEPS: WorkflowStep[] = [
  { key: "input", label: "Action Items", kind: "input" },
  { key: "review", label: "Duyệt dòng mơ hồ", kind: "review" },
  { key: "task-de", label: "GoClaw task-de", kind: "agent" },
  { key: "task", label: "Task Management", kind: "output" },
];

const DEFAULT_GAP_MS = 5 * 60_000; // bursts ≤5min apart = one run/session
const DEFAULT_LIMIT = 300;

/** SQLite datetime('now') → epoch ms (UTC, regardless of zone marker). */
function parseDbMs(s: string): number {
  const hasZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(s);
  return Date.parse(hasZone ? s : s.replace(" ", "T") + "Z");
}
function toIso(s: string): string {
  const ms = parseDbMs(s);
  return Number.isNaN(ms) ? s : new Date(ms).toISOString();
}

/**
 * Hide the Telegram chat-id in a `tg:<chatId>:slug:date` dedupe key before it
 * reaches the UI. Group/supergroup ids are NEGATIVE (e.g. -100123…), so allow a
 * leading minus; accept the `telegram:` spelling and any case; and mask the id
 * whether or not a trailing segment follows (fail safe on the PII choke point).
 */
function maskIdem(key: string | null, eventId: number): string {
  if (!key) return `event-${eventId}`;
  return key.replace(/^(t(?:g|elegram):)-?\d+/i, "$1•••");
}

function mapAction(row: AgentEventRow): WorkflowItemAction {
  if (row.eventType === "created") return "create";
  if (row.eventType === "status_changed") {
    const s = row.newStatus ?? row.statusCategory;
    if (s === "done") return "complete";
    if (s === "cancelled") return "cancel";
  }
  return "update";
}

const ACTION_VERB: Record<WorkflowItemAction, string> = {
  create: "Tạo",
  update: "Cập nhật",
  complete: "Hoàn thành",
  cancel: "Huỷ",
};

/**
 * Best-effort intake channel for a run, inferred from the related task's
 * ORIGINAL creation idempotency key (task_events carries no key of its own). A
 * status-change-only burst therefore inherits the task's creation channel — a
 * human-facing hint, not a guarantee this run was triggered that way. Prefixes
 * are kept in sync with maskIdem().
 */
function detectSource(rows: AgentEventRow[]): string {
  const keys = rows.map((r) => r.idempotencyKey ?? "");
  if (keys.some((k) => /^t(?:g|elegram):/i.test(k))) return "telegram";
  if (keys.some((k) => /^codex/i.test(k))) return "codex";
  return "agent";
}

function toItem(row: AgentEventRow, runId: number): WorkflowRunItem {
  const action = mapAction(row);
  const title =
    row.title ??
    (row.eventType === "merged" ? "Gộp dữ liệu master" : "(task đã xoá)");
  return {
    id: READBACK_ID_BASE + row.eventId,
    runId,
    itemKey: `ev-${row.eventId}`,
    idempotencyKey: maskIdem(row.idempotencyKey, row.eventId),
    action,
    title,
    // read-back: the agent write landed (the task row exists), so the pipeline
    // item is a success. needs_review/failed states will appear once the intake
    // pipeline (M3+) records them; the task system has no failure log today.
    status: "succeeded",
    taskHumanId: row.humanId,
    goclawRunId: null,
    goclawTraceId: null,
    reviewReason: null,
    error: null,
  };
}

function toEvent(row: AgentEventRow, runId: number): WorkflowEvent {
  const action = mapAction(row);
  const label = row.humanId ? `${row.humanId} — ` : "";
  const title =
    row.title ?? (row.eventType === "merged" ? "gộp dữ liệu master" : "");
  return {
    id: READBACK_ID_BASE + row.eventId,
    runId,
    level: "info",
    message: `${ACTION_VERB[action]} ${label}${title}`.trim(),
    createdAt: toIso(row.createdAt),
  };
}

function toRun(rows: AgentEventRow[]): WorkflowRun {
  // Key the run on the burst's NEWEST event id: in a newest-first LIMIT window
  // the newest event is the last to fall out, so the run id (and the React key
  // derived from it) stays stable across refetches even as older events scroll
  // past the window. (`rows` is ascending here, so the last element is newest.)
  const runId = READBACK_ID_BASE + rows[rows.length - 1].eventId;
  const items = rows.map((r) => toItem(r, runId));
  const events = rows.map((r) => toEvent(r, runId));
  const triggeredBy = rows[0].actorId ?? "agent";
  return {
    id: runId,
    workflowId: 1,
    status: "succeeded",
    source: detectSource(rows),
    triggeredBy,
    startedAt: toIso(rows[0].createdAt),
    finishedAt: toIso(rows[rows.length - 1].createdAt),
    itemsTotal: items.length,
    itemsSucceeded: items.length,
    itemsFailed: 0,
    itemsNeedsReview: 0,
    error: null,
    items,
    events,
  };
}

/**
 * Pure transform: a flat list of agent events (any order) → workflow runs
 * grouped by time-burst, newest run first. Exported for unit testing.
 */
export function buildWorkflowActivity(
  rows: AgentEventRow[],
  opts: { gapMs?: number } = {},
): { workflows: WorkflowDefinition[]; runs: WorkflowRun[] } {
  const gap = opts.gapMs ?? DEFAULT_GAP_MS;
  const asc = [...rows].sort(
    (a, b) => parseDbMs(a.createdAt) - parseDbMs(b.createdAt),
  );

  const runs: WorkflowRun[] = [];
  let cur: AgentEventRow[] = [];
  let lastMs = Number.NEGATIVE_INFINITY;
  for (const row of asc) {
    const ms = parseDbMs(row.createdAt);
    if (cur.length && ms - lastMs > gap) {
      runs.push(toRun(cur));
      cur = [];
    }
    cur.push(row);
    lastMs = ms;
  }
  if (cur.length) runs.push(toRun(cur));
  runs.reverse(); // newest run first

  if (asc.length === 0) return { workflows: [], runs: [] };

  return {
    workflows: [
      makeWorkflowDef(
        detectSource(asc),
        toIso(asc[0].createdAt),
        toIso(asc[asc.length - 1].createdAt),
      ),
    ],
    runs,
  };
}

/** The single Ops Console workflow definition (canvas + metadata). */
function makeWorkflowDef(
  source: string,
  createdAt: string,
  updatedAt: string,
): WorkflowDefinition {
  return {
    id: 1,
    slug: SLUG,
    name: "Action Items → task-de",
    description:
      "Action item (Telegram/agent hoặc dán tay) → kiểm + ghi task vào Task " +
      "Management. Mỗi dòng có idempotency key chống trùng; chỉ tính thành công " +
      "khi đọc lại được task trong D1. Hiển thị hoạt động THẬT (read-back).",
    enabled: true,
    source,
    writeBoundary: "goclaw:task-de",
    steps: STEPS,
    createdAt,
    updatedAt,
  };
}

/** Read recent agent task-writes and shape them into read-back runs. */
async function getAgentReadbackRuns(
  db: DB,
  limit: number,
): Promise<{ workflows: WorkflowDefinition[]; runs: WorkflowRun[] }> {
  const rows = await db
    .select({
      eventId: taskEvents.id,
      eventType: taskEvents.eventType,
      actorId: taskEvents.actorId,
      newStatus: taskEvents.newStatus,
      createdAt: taskEvents.createdAt,
      taskId: taskEvents.taskId,
      humanId: tasks.humanId,
      title: tasks.title,
      statusCategory: tasks.statusCategory,
      idempotencyKey: tasks.idempotencyKey,
    })
    .from(taskEvents)
    .leftJoin(tasks, eq(tasks.id, taskEvents.taskId))
    .where(
      and(
        eq(taskEvents.actorType, "agent"),
        // Exclude tasks that the console pipeline already tracks in a persisted
        // run (AgentBrain meeting / manual intake) — otherwise every such task
        // appears twice: once in its run (#6) and once in this read-back
        // (#1000…). Only genuinely ad-hoc agent writes (Telegram, etc.) remain.
        or(
          isNull(tasks.idempotencyKey),
          and(
            notLike(tasks.idempotencyKey, "agentbrain:%"),
            notLike(tasks.idempotencyKey, "wf-intake:%"),
          ),
        ),
      ),
    )
    .orderBy(desc(taskEvents.createdAt))
    .limit(limit);

  return buildWorkflowActivity(rows as AgentEventRow[]);
}

/**
 * The Ops Console feed = persisted owner intake runs (this run-log) MERGED with
 * the live read-back of task-de's agent writes, newest run first. Both map to
 * the same WorkflowRun shape; intake runs use small db ids, read-back ids are
 * offset (READBACK_ID_BASE) so React keys never collide.
 */
export async function getWorkflowActivity(
  db: DB,
  opts: { limit?: number } = {},
): Promise<{ workflows: WorkflowDefinition[]; runs: WorkflowRun[] }> {
  const limit = opts.limit ?? DEFAULT_LIMIT;
  const [readback, intakeRuns] = await Promise.all([
    getAgentReadbackRuns(db, limit),
    listIntakeRuns(db, Math.min(limit, 50)), // keep inArray(runIds) under D1's ~100 param cap
  ]);

  const runs = [...intakeRuns, ...readback.runs]
    // Hide empty runs (e.g. an extract that enqueued nothing) — they are noise.
    .filter((r) => r.itemsTotal > 0)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));

  let workflows = readback.workflows;
  if (workflows.length === 0 && runs.length > 0) {
    // intake-only (no agent read-back yet) — synthesise the def from the runs.
    const times = runs.map((r) => Date.parse(r.startedAt));
    workflows = [
      makeWorkflowDef(
        runs[0].source,
        new Date(Math.min(...times)).toISOString(),
        new Date(Math.max(...times)).toISOString(),
      ),
    ];
  }
  return { workflows, runs };
}

/* ===================== Manual intake (M3 + M5) ===================== */

export interface IntakeItemInput {
  rawText?: string;
  title: string;
  project?: string | null;
  department?: string | null;
  assignee?: string | null;
  labels?: string[];
  priority?: string | null;
  dueAt?: string | null;
}

interface ParsedFields {
  project: string | null;
  department: string | null;
  assignee: string | null;
  labels: string[];
  priority: string | null;
  dueAt: string | null;
}

function fieldsOf(it: IntakeItemInput): ParsedFields {
  return {
    project: it.project ?? null,
    department: it.department ?? null,
    assignee: it.assignee ?? null,
    labels: it.labels ?? [],
    priority: it.priority ?? null,
    dueAt: it.dueAt ?? null,
  };
}

function parseFields(json: string | null): ParsedFields {
  try {
    const o = json ? (JSON.parse(json) as Partial<ParsedFields>) : {};
    return {
      project: o.project ?? null,
      department: o.department ?? null,
      assignee: o.assignee ?? null,
      labels: o.labels ?? [],
      priority: o.priority ?? null,
      dueAt: o.dueAt ?? null,
    };
  } catch {
    return { project: null, department: null, assignee: null, labels: [], priority: null, dueAt: null };
  }
}

async function logRunEvent(
  db: DB,
  runId: number,
  level: "info" | "warn" | "error",
  message: string,
): Promise<void> {
  await db
    .insert(workflowRunEvents)
    .values({ runId, level, message: message.slice(0, 500) });
}

/** Recompute a run's rollup status from its items (failed › pending › needs_review › succeeded). */
async function recomputeRunStatus(db: DB, runId: number): Promise<void> {
  const items = await db
    .select({ status: workflowRunItems.status })
    .from(workflowRunItems)
    .where(eq(workflowRunItems.runId, runId));
  const has = (s: string) => items.some((i) => i.status === s);
  let status: WorkflowRunStatus;
  if (has("failed")) status = "failed";
  else if (has("pending")) status = "pending";
  else if (has("needs_review")) status = "needs_review";
  else if (items.length > 0 && items.every((i) => i.status === "cancelled"))
    status = "cancelled";
  else status = "succeeded";
  const settled = !has("pending");
  await db
    .update(workflowRuns)
    .set({ status, finishedAt: settled ? NOW : null })
    .where(eq(workflowRuns.id, runId));
}

/**
 * Process every still-pending item in a run: create the task (idempotent +
 * read-back via createTask) and record per-item succeeded/failed. needs_review
 * items are skipped. Safe to re-run — the idempotency key dedupes.
 */
export async function processRun(
  db: DB,
  actor: Actor,
  runId: number,
): Promise<void> {
  const items = await db
    .select()
    .from(workflowRunItems)
    .where(
      and(eq(workflowRunItems.runId, runId), eq(workflowRunItems.status, "pending")),
    );

  for (const item of items) {
    const f = parseFields(item.parsed);
    const idem = `wf-intake:run-${runId}:item-${item.id}`;
    try {
      const { task } = await createTask(db, actor, {
        title: item.title,
        project: f.project ?? undefined,
        department: f.department ?? undefined,
        assignee: f.assignee ?? undefined,
        labels: f.labels.length ? f.labels : undefined,
        priority: f.priority ?? undefined,
        dueAt: f.dueAt ?? undefined,
        source: "manual",
        sourceRef: `workflow-intake:run-${runId}`,
        idempotencyKey: idem,
      });
      await db
        .update(workflowRunItems)
        .set({
          status: "succeeded",
          // TaskView is Record<string, unknown>; these columns are concrete.
          taskId: task.id as number,
          taskHumanId: (task.humanId as string | null) ?? null,
          idempotencyKey: idem,
          error: null,
          updatedAt: NOW,
        })
        .where(eq(workflowRunItems.id, item.id));
      await logRunEvent(db, runId, "info", `Tạo ${task.humanId} — ${item.title}`);
    } catch (err) {
      // createTask commits the task INSERT before its later steps (labels /
      // event / read-back). If one of those threw, the task EXISTS — recover by
      // looking it up by idempotency key so we never report 'failed' for a real
      // task (which would tempt a re-paste → duplicate).
      const [existing] = await db
        .select({ id: tasks.id, humanId: tasks.humanId })
        .from(tasks)
        .where(eq(tasks.idempotencyKey, idem))
        .limit(1);
      if (existing) {
        await db
          .update(workflowRunItems)
          .set({
            status: "succeeded",
            taskId: existing.id,
            taskHumanId: existing.humanId,
            idempotencyKey: idem,
            error: null,
            updatedAt: NOW,
          })
          .where(eq(workflowRunItems.id, item.id));
        await logRunEvent(
          db,
          runId,
          "warn",
          `Đã tạo ${existing.humanId} (gặp lỗi phụ, vẫn tính thành công) — ${item.title}`,
        );
      } else {
        const msg = (err as Error)?.message ?? "Tạo task thất bại";
        await db
          .update(workflowRunItems)
          .set({ status: "failed", error: msg.slice(0, 500), idempotencyKey: idem, updatedAt: NOW })
          .where(eq(workflowRunItems.id, item.id));
        await logRunEvent(db, runId, "error", `Lỗi dòng "${item.title}": ${msg}`);
      }
    }
  }
  await recomputeRunStatus(db, runId);
}

/**
 * Create a manual-intake run from parsed action items. Items with no title are
 * parked as needs_review; the rest are `pending`. When `process` is true (the
 * default for the "Tạo & xử lý" button) ready items are created immediately.
 */
export async function createIntakeRun(
  db: DB,
  actor: Actor,
  items: IntakeItemInput[],
  opts: { process?: boolean } = {},
): Promise<WorkflowRun> {
  const [run] = await db
    .insert(workflowRuns)
    .values({
      slug: "manual-intake",
      status: "pending",
      source: "manual",
      triggeredBy: actor.id ?? "owner",
    })
    .returning({ id: workflowRuns.id });
  const runId = run.id;

  await db.insert(workflowRunItems).values(
    items.map((it, i) => {
      const title = (it.title ?? "").trim();
      return {
        runId,
        lineNo: i + 1,
        rawText: (it.rawText ?? title).slice(0, 2000),
        action: "create" as const,
        title: title || (it.rawText ?? "").trim() || "(trống)",
        parsed: JSON.stringify(fieldsOf(it)),
        status: title ? ("pending" as const) : ("needs_review" as const),
        reviewReason: title ? null : "Thiếu tiêu đề",
      };
    }),
  );
  await logRunEvent(db, runId, "info", `Nhận ${items.length} dòng action item`);

  if (opts.process ?? true) await processRun(db, actor, runId);
  else await recomputeRunStatus(db, runId);

  const result = await getIntakeRun(db, runId);
  if (!result) throw new Error("Read-back failed after intake create");
  return result;
}

/** Map a persisted run + its items/events to the web WorkflowRun shape. */
function mapPersistedRun(
  run: typeof workflowRuns.$inferSelect,
  itemRows: (typeof workflowRunItems.$inferSelect)[],
  eventRows: (typeof workflowRunEvents.$inferSelect)[],
): WorkflowRun {
  const items: WorkflowRunItem[] = itemRows.map((it) => ({
    id: it.id,
    runId: run.id,
    itemKey: `wf-${it.id}`,
    idempotencyKey: maskIdem(it.idempotencyKey, it.id),
    action: it.action as WorkflowItemAction,
    title: it.title,
    status: it.status as WorkflowRunStatus,
    taskHumanId: it.taskHumanId,
    goclawRunId: null,
    goclawTraceId: null,
    reviewReason: it.reviewReason,
    error: it.error,
  }));
  const count = (s: WorkflowRunStatus) => items.filter((i) => i.status === s).length;
  return {
    id: run.id,
    workflowId: 1,
    status: run.status as WorkflowRunStatus,
    source: run.source,
    triggeredBy: run.triggeredBy ?? "owner",
    startedAt: toIso(run.startedAt),
    finishedAt: run.finishedAt ? toIso(run.finishedAt) : null,
    itemsTotal: items.length,
    itemsSucceeded: count("succeeded"),
    itemsFailed: count("failed"),
    itemsNeedsReview: count("needs_review"),
    error: run.error,
    items,
    events: eventRows.map((e) => ({
      id: e.id,
      runId: run.id,
      level: e.level as "info" | "warn" | "error",
      message: e.message,
      createdAt: toIso(e.createdAt),
    })),
  };
}

export async function getIntakeRun(
  db: DB,
  runId: number,
): Promise<WorkflowRun | null> {
  const [run] = await db
    .select()
    .from(workflowRuns)
    .where(eq(workflowRuns.id, runId))
    .limit(1);
  if (!run) return null;
  const [itemRows, eventRows] = await Promise.all([
    db
      .select()
      .from(workflowRunItems)
      .where(eq(workflowRunItems.runId, runId))
      .orderBy(asc(workflowRunItems.lineNo), asc(workflowRunItems.id)),
    db
      .select()
      .from(workflowRunEvents)
      .where(eq(workflowRunEvents.runId, runId))
      .orderBy(asc(workflowRunEvents.createdAt), asc(workflowRunEvents.id)),
  ]);
  return mapPersistedRun(run, itemRows, eventRows);
}

/** Recent persisted intake runs, newest first — 3 bounded queries (no N+1). */
async function listIntakeRuns(db: DB, limit: number): Promise<WorkflowRun[]> {
  const runRows = await db
    .select()
    .from(workflowRuns)
    .orderBy(desc(workflowRuns.startedAt))
    .limit(limit);
  if (runRows.length === 0) return [];

  const ids = runRows.map((r) => r.id);
  const [itemRows, eventRows] = await Promise.all([
    db
      .select()
      .from(workflowRunItems)
      .where(inArray(workflowRunItems.runId, ids))
      .orderBy(asc(workflowRunItems.lineNo), asc(workflowRunItems.id)),
    db
      .select()
      .from(workflowRunEvents)
      .where(inArray(workflowRunEvents.runId, ids))
      .orderBy(asc(workflowRunEvents.createdAt), asc(workflowRunEvents.id)),
  ]);

  const itemsByRun = new Map<number, (typeof itemRows)[number][]>();
  for (const it of itemRows)
    (itemsByRun.get(it.runId) ?? itemsByRun.set(it.runId, []).get(it.runId)!).push(it);
  const eventsByRun = new Map<number, (typeof eventRows)[number][]>();
  for (const ev of eventRows)
    (eventsByRun.get(ev.runId) ?? eventsByRun.set(ev.runId, []).get(ev.runId)!).push(ev);

  return runRows.map((run) =>
    mapPersistedRun(run, itemsByRun.get(run.id) ?? [], eventsByRun.get(run.id) ?? []),
  );
}

/* =============== M6: AgentBrain meeting-action-items sync =============== */

export interface SyncResult {
  scanned: number; // total pending items in the tracker
  inWindow: number; // items remaining after the date/exclude filters
  alreadyExists: number; // in-window items whose task already exists
  created: number;
  failed: number;
  dryRun: boolean;
  runId: number | null;
  dataFrom: string | null; // earliest meeting date across ALL items (for UI hint)
  dataTo: string | null; // latest meeting date across ALL items
  meetings?: {
    id?: string; // AgentBrain knowledge id (so the UI can pick one to extract)
    meeting: string | null;
    date: string | null;
    total: number;
    fresh: number;
  }[];
  sample?: TrackerItem[];
  // M8 two-phase (extract → queue → drain):
  phase?: "extract" | "drain";
  enqueued?: number; // Phase A: new action items extracted + queued
  needsReview?: number; // Phase B: items task-de asked back on
  pendingTotal?: number; // pending action items remaining in the queue after the op
  // M9 review gate: the items extracted for THIS meeting, staged for approval
  staged?: StagedItem[];
}

/** A staged (needs_review) action item awaiting the owner's approval. */
export interface StagedItem {
  id: number;
  meetingId: string | null;
  meeting: string | null;
  title: string;
  owner: string | null;
  deadline: string | null;
  note: string | null;
}

export interface SyncOpts {
  limit?: number;
  dryRun?: boolean;
  from?: string | null; // YYYY-MM-DD inclusive (meeting date ≥ from)
  to?: string | null; // YYYY-MM-DD inclusive (meeting date ≤ to)
  excludeProcessed?: boolean; // skip meetings that already have ≥1 created item
  viaTaskDe?: boolean; // informational (whether the run wrote through task-de)
  triggeredBy?: string;
  phase?: "extract" | "drain"; // M8: which half of the pipeline to run
  // M9 review gate:
  meetingId?: string; // extract ONLY this meeting (owner picked it)
  stage?: boolean; // queue items as needs_review (await approval) not pending
}

// Dedupe ledger. A tracker item is "already processed" if (a) a task carries its
// content idempotency key (direct-create path) OR (b) a non-failed
// workflow_run_item recorded it — task-de writes the task under ITS OWN key, so
// the run-log is the ledger for that path. D1 caps bound params at ~100, so the
// IN(...) is chunked (local SQLite allows 999 → only the remote DB failed).
async function selectProcessedKeys(
  db: DB,
  keys: string[],
): Promise<Set<string | null>> {
  const found = new Set<string | null>();
  for (let i = 0; i < keys.length; i += 40) {
    const chunk = keys.slice(i, i + 40);
    const [fromTasks, fromLedger] = await Promise.all([
      db
        .select({ k: tasks.idempotencyKey })
        .from(tasks)
        .where(inArray(tasks.idempotencyKey, chunk)),
      db
        .select({ k: workflowRunItems.idempotencyKey })
        .from(workflowRunItems)
        .where(
          and(
            inArray(workflowRunItems.idempotencyKey, chunk),
            ne(workflowRunItems.status, "failed"),
          ),
        ),
    ]);
    for (const r of fromTasks) found.add(r.k);
    for (const r of fromLedger) found.add(r.k);
  }
  return found;
}

interface WriteOutcome {
  status: "succeeded" | "needs_review" | "failed" | "cancelled";
  taskHumanId: string | null;
  reviewReason: string | null;
  error: string | null;
}
type ItemWriter = (item: TrackerItem, idemKey: string) => Promise<WriteOutcome>;

/** Direct write via the Worker's idempotent createTask (no agent rules). */
function directWriter(db: DB): ItemWriter {
  const actor: Actor = { type: "cron", id: "agentbrain-cron" };
  return async (it, idem) => {
    const { task, reused } = await createTask(db, actor, {
      title: it.title,
      ownerRaw: it.owner,
      dueText: it.deadline,
      description: it.source ? `Nguồn: ${it.source}` : null,
      source: "cron",
      sourceRef: "agentbrain:tracker",
      idempotencyKey: idem,
    });
    return {
      status: reused ? "cancelled" : "succeeded",
      taskHumanId: (task.humanId as string | null) ?? null,
      reviewReason: reused ? "đã tồn tại" : null,
      error: null,
    };
  };
}

/** The NL instruction sent to task-de for one tracker action item. */
export function buildTaskDeActionMessage(it: TrackerItem, idem: string): string {
  const parts = [`Tạo task từ biên bản họp.`, `Tiêu đề: "${it.title}".`];
  if (it.owner) parts.push(`Phụ trách: ${it.owner}.`);
  if (it.deadline) parts.push(`Hạn: ${it.deadline}.`);
  if (it.source) parts.push(`Nguồn: ${it.source}.`);
  parts.push(`Dùng idempotency_key="${idem}" để chống trùng.`);
  parts.push(`Chọn đúng 1 nhãn impact (Operations/Revenue/Profit).`);
  parts.push(`Chỉ tạo 1 task và báo lại human_id.`);
  return parts.join(" ");
}

/**
 * Write via GoClaw task-de so the agent's skills + rules (master-data QC, impact
 * label, write contract) apply. ~26s/item, so callers cap small. A reply without
 * a TASK id means task-de asked a question → needs_review.
 */
function taskDeWriter(env: Env): ItemWriter {
  return async (it, idem) => {
    const r = await wakeTaskDe(env, buildTaskDeActionMessage(it, idem));
    if (r.taskHumanId)
      return { status: "succeeded", taskHumanId: r.taskHumanId, reviewReason: null, error: null };
    return {
      status: "needs_review",
      taskHumanId: null,
      reviewReason: r.content.slice(0, 500),
      error: null,
    };
  };
}

/**
 * Read the AgentBrain "Meeting Action Items Tracker" and sync pending items into
 * tasks. Writes THROUGH GoClaw task-de when configured (so the agent's skills +
 * rules apply) — capped small because each wake is ~26s — otherwise falls back to
 * a direct idempotent createTask.
 */
export async function syncAgentBrain(
  db: DB,
  env: Env,
  opts: SyncOpts = {},
): Promise<SyncResult> {
  const md = await fetchTrackerMarkdown(env);
  const all = parseTracker(md);
  const viaTaskDe = goclawConfigured(env);
  const writer = viaTaskDe ? taskDeWriter(env) : directWriter(db);
  const cap = viaTaskDe ? 5 : 100; // task-de ~26s/item → small batches
  const limit = Math.min(Math.max(opts.limit ?? (viaTaskDe ? 3 : 25), 1), cap);
  return syncTrackerItems(db, all, { ...opts, limit, viaTaskDe }, writer);
}

/**
 * Core sync (testable, no network — pass a stub `writer`). Filters by meeting
 * date window and optionally excludes meetings that already ran, then writes each
 * NEW item via `writer` (default: direct createTask), capped per run. `dryRun`
 * reports the plan (incl. a per-meeting breakdown) without writing.
 */
export async function syncTrackerItems(
  db: DB,
  all: TrackerItem[],
  opts: SyncOpts = {},
  writer?: ItemWriter,
): Promise<SyncResult> {
  const write = writer ?? directWriter(db);
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const dryRun = opts.dryRun ?? false;

  // Processed-state is computed over ALL items (so the per-meeting "already ran"
  // check + counts are accurate even when a window hides part of a meeting).
  const existing = await selectProcessedKeys(db, all.map(trackerIdemKey));
  const isExisting = (it: TrackerItem) => existing.has(trackerIdemKey(it));

  // available meeting-date range across ALL items (so the UI can explain an
  // empty window, e.g. "no meetings in your filter — data spans X→Y").
  const allDates = all
    .map((i) => i.meetingDate)
    .filter((d): d is string => d != null)
    .sort();
  const dataFrom = allDates[0] ?? null;
  const dataTo = allDates[allDates.length - 1] ?? null;

  // 1. date window (items with no parseable meeting date are dropped when a
  //    window is set, since they can't be confirmed to fall inside it).
  let items = all;
  if (opts.from)
    items = items.filter((i) => i.meetingDate != null && i.meetingDate >= opts.from!);
  if (opts.to)
    items = items.filter((i) => i.meetingDate != null && i.meetingDate <= opts.to!);

  // 2. exclude meetings that already had ≥1 item created
  if (opts.excludeProcessed) {
    const ran = new Set(all.filter(isExisting).map((i) => i.meeting ?? "?"));
    items = items.filter((i) => !ran.has(i.meeting ?? "?"));
  }

  const inWindow = items.length;
  const fresh = items.filter((i) => !isExisting(i));
  const alreadyExists = inWindow - fresh.length;
  const toCreate = fresh.slice(0, limit);

  // per-meeting breakdown (in-window), newest meeting first
  const byMeeting = new Map<
    string,
    { meeting: string | null; date: string | null; total: number; fresh: number }
  >();
  for (const it of items) {
    const k = `${it.meeting ?? ""}|${it.meetingDate ?? ""}`;
    let row = byMeeting.get(k);
    if (!row) {
      row = { meeting: it.meeting, date: it.meetingDate, total: 0, fresh: 0 };
      byMeeting.set(k, row);
    }
    row.total++;
    if (!isExisting(it)) row.fresh++;
  }
  const meetings = [...byMeeting.values()].sort((a, b) =>
    (b.date ?? "").localeCompare(a.date ?? ""),
  );

  if (dryRun) {
    return {
      scanned: all.length,
      inWindow,
      alreadyExists,
      created: 0,
      failed: 0,
      dryRun: true,
      runId: null,
      dataFrom,
      dataTo,
      meetings,
      sample: toCreate.slice(0, 10),
    };
  }

  const [run] = await db
    .insert(workflowRuns)
    .values({
      slug: "agentbrain-sync",
      status: "pending",
      source: "agentbrain",
      triggeredBy: opts.triggeredBy ?? "cron",
    })
    .returning({ id: workflowRuns.id });
  const runId = run.id;

  await logRunEvent(
    db,
    runId,
    "info",
    `${opts.viaTaskDe ? "Qua task-de · " : ""}Quét ${all.length} dòng · ${inWindow} trong khung · ${alreadyExists} đã có · xử lý tối đa ${limit}`,
  );

  let created = 0;
  let failed = 0;
  let line = 0;
  for (const it of toCreate) {
    line++;
    const idem = trackerIdemKey(it);
    try {
      const o = await write(it, idem);
      if (o.status === "succeeded") created++;
      else if (o.status === "failed") failed++;
      await db.insert(workflowRunItems).values({
        runId,
        lineNo: line,
        rawText: it.title.slice(0, 2000),
        title: it.title,
        status: o.status,
        taskHumanId: o.taskHumanId,
        idempotencyKey: idem,
        reviewReason: o.reviewReason,
        error: o.error,
      });
    } catch (err) {
      failed++;
      await db.insert(workflowRunItems).values({
        runId,
        lineNo: line,
        rawText: it.title.slice(0, 2000),
        title: it.title,
        status: "failed",
        idempotencyKey: idem,
        error: ((err as Error)?.message ?? "lỗi").slice(0, 500),
      });
    }
  }

  await logRunEvent(db, runId, "info", `Tạo ${created} task mới, ${failed} lỗi`);
  await recomputeRunStatus(db, runId);
  return {
    scanned: all.length,
    inWindow,
    alreadyExists,
    created,
    failed,
    dryRun: false,
    runId,
    dataFrom,
    dataTo,
    meetings,
  };
}


/* ===== M7: meeting transcripts → task-de extraction ===== */

export interface MeetingProcessResult {
  status: "succeeded" | "needs_review" | "failed";
  taskHumanId: string | null;
  createdCount: number;
  reviewReason: string | null;
  error: string | null;
}
type MeetingProcessor = (m: MeetingItem) => Promise<MeetingProcessResult>;

/** Instruction sent to task-de: extract action items from a meeting transcript
 *  and create one task per item (with the agent's rules). */
export function buildMeetingExtractMessage(m: MeetingItem, md: string): string {
  const transcript = md.length > 14000 ? md.slice(0, 14000) + "\n…(cắt bớt)" : md;
  return [
    `Đây là biên bản họp "${m.title}" (ngày ${m.date}).`,
    `Hãy TÁCH các action item / việc cần làm và TẠO TASK cho từng việc:`,
    `tiêu đề ngắn gọn rõ ràng; gắn người phụ trách + hạn nếu biên bản có nêu;`,
    `mỗi task chọn đúng 1 nhãn impact (Operations/Revenue/Profit);`,
    `dùng idempotency_key dạng "agentbrain:meeting:${m.id}:<số thứ tự>" để chống trùng.`,
    `Bỏ qua phần tán gẫu. Cuối cùng liệt kê danh sách human_id đã tạo.`,
    ``,
    `--- BIÊN BẢN ---`,
    transcript,
  ].join("\n");
}

/** Core meeting sync (testable — pass a stub `processMeeting`). Dedup is by
 *  meeting id via the run-log ledger (task-de writes tasks under its own keys). */
export async function syncMeetingCore(
  db: DB,
  meetings: MeetingItem[],
  opts: SyncOpts = {},
  processMeeting: MeetingProcessor = async () => ({
    status: "failed",
    taskHumanId: null,
    createdCount: 0,
    reviewReason: null,
    error: "no processor",
  }),
): Promise<SyncResult> {
  const limit = Math.min(Math.max(opts.limit ?? 2, 1), 5);
  const dryRun = opts.dryRun ?? false;

  const processed = await selectProcessedKeys(
    db,
    meetings.map((m) => meetingIdemKey(m.id)),
  );
  const isProcessed = (m: MeetingItem) => processed.has(meetingIdemKey(m.id));

  // date window on the meeting's createdAt date
  let windowed = meetings;
  if (opts.from) windowed = windowed.filter((m) => m.date >= opts.from!);
  if (opts.to) windowed = windowed.filter((m) => m.date <= opts.to!);

  const fresh = windowed.filter((m) => !isProcessed(m));
  const toProcess = fresh.slice(0, limit);

  // data range over ALL meetings (so the UI can explain an empty window)
  const dates = meetings.map((m) => m.date).filter(Boolean).sort();
  const dataFrom = dates[0] ?? null;
  const dataTo = dates[dates.length - 1] ?? null;
  const breakdown = windowed
    .map((m) => ({
      meeting: m.title,
      date: m.date,
      total: 1,
      fresh: isProcessed(m) ? 0 : 1,
    }))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  if (dryRun) {
    return {
      scanned: meetings.length,
      inWindow: windowed.length,
      alreadyExists: windowed.length - fresh.length,
      created: 0,
      failed: 0,
      dryRun: true,
      runId: null,
      dataFrom,
      dataTo,
      meetings: breakdown,
    };
  }

  const [run] = await db
    .insert(workflowRuns)
    .values({
      slug: "agentbrain-meetings",
      status: "pending",
      source: "agentbrain",
      triggeredBy: opts.triggeredBy ?? "cron",
    })
    .returning({ id: workflowRuns.id });
  const runId = run.id;
  await logRunEvent(
    db,
    runId,
    "info",
    `Qua task-de · ${meetings.length} meeting trong khung · xử lý tối đa ${limit}`,
  );

  let created = 0;
  let failed = 0;
  let line = 0;
  for (const m of toProcess) {
    line++;
    const idem = meetingIdemKey(m.id);
    try {
      const o = await processMeeting(m);
      if (o.status === "succeeded") created += o.createdCount;
      else if (o.status === "failed") failed++;
      await db.insert(workflowRunItems).values({
        runId,
        lineNo: line,
        rawText: m.title.slice(0, 2000),
        title: `${m.date} · ${m.title}`,
        status: o.status,
        taskHumanId: o.taskHumanId,
        idempotencyKey: idem,
        reviewReason:
          o.reviewReason ??
          (o.status === "succeeded" ? `task-de tạo ${o.createdCount} task` : null),
        error: o.error,
      });
      await logRunEvent(
        db,
        runId,
        o.status === "failed" ? "error" : "info",
        `${m.date} · ${m.title} → ${o.status === "succeeded" ? `${o.createdCount} task` : o.status}`,
      );
    } catch (err) {
      failed++;
      await db.insert(workflowRunItems).values({
        runId,
        lineNo: line,
        rawText: m.title.slice(0, 2000),
        title: `${m.date} · ${m.title}`,
        status: "failed",
        idempotencyKey: idem,
        error: ((err as Error)?.message ?? "lỗi").slice(0, 500),
      });
    }
  }
  await logRunEvent(
    db,
    runId,
    "info",
    `Xong: ${created} task (từ ${toProcess.length} meeting), ${failed} lỗi`,
  );
  await recomputeRunStatus(db, runId);
  return {
    scanned: meetings.length,
    inWindow: windowed.length,
    alreadyExists: windowed.length - fresh.length,
    created,
    failed,
    dryRun: false,
    runId,
    dataFrom,
    dataTo,
    meetings: breakdown,
  };
}

const MEETING_WAKE_TIMEOUT_MS = 110_000;

/** Read recent meeting transcripts in the date window and have task-de extract
 *  + create their action items. */
export async function syncMeetings(
  db: DB,
  env: Env,
  opts: SyncOpts = {},
): Promise<SyncResult> {
  const meetings = await listMeetingKnowledge(env);
  const processMeeting: MeetingProcessor = async (m) => {
    const md = await readKnowledgeMarkdown(env, m.id);
    const r = await wakeTaskDe(
      env,
      buildMeetingExtractMessage(m, md),
      MEETING_WAKE_TIMEOUT_MS,
    );
    const ids = [...new Set(r.content.match(/TASK-\d{4}-\d{4}/g) ?? [])];
    if (ids.length > 0)
      return {
        status: "succeeded",
        taskHumanId: ids[0],
        createdCount: ids.length,
        reviewReason: `task-de tạo ${ids.length} task: ${ids.join(", ")}`,
        error: null,
      };
    return {
      status: "needs_review",
      taskHumanId: null,
      createdCount: 0,
      reviewReason: r.content.slice(0, 500),
      error: null,
    };
  };
  return syncMeetingCore(db, meetings, opts, processMeeting);
}

/* =========== M8: extract → queue → drain (the optimal pipeline) ===========
 *
 * Separates the slow/unreliable EXTRACT step from the WRITE step so neither
 * blocks a synchronous request past the edge timeout, and so the agent's rules
 * apply per item (not on a whole raw transcript):
 *
 *   Phase A (extract): meeting-extract agent tách transcript → structured action
 *     items, queued as `pending` workflow_run_items (parsed = item JSON). The
 *     run-log IS the durable queue; the meeting id in each item key is the
 *     "already extracted" ledger.
 *   Phase B (drain): each pending item → task-de (one clean item, its QC/rules
 *     apply) → succeeded / needs_review. Capped per call; cron drains the rest.
 */

type ExtractFn = (m: MeetingItem) => Promise<ExtractedItem[]>;
type QueueWriter = (
  it: ExtractedItem,
  idem: string,
  meetingTitle: string | null,
) => Promise<WriteOutcome>;

/** Meeting ids that already have queued items (any status) — the extract ledger. */
async function extractedMeetingIds(db: DB): Promise<Set<string>> {
  const rows = await db
    .select({ k: workflowRunItems.idempotencyKey })
    .from(workflowRunItems)
    .where(like(workflowRunItems.idempotencyKey, QUEUE_ITEM_LIKE));
  const ids = new Set<string>();
  for (const r of rows) {
    const mid = meetingIdOfItemKey(r.k);
    if (mid) ids.add(mid);
  }
  return ids;
}

/** Count of action items still waiting in the queue. */
export async function countPendingQueue(db: DB): Promise<number> {
  const rows = await db
    .select({ id: workflowRunItems.id })
    .from(workflowRunItems)
    .where(
      and(
        like(workflowRunItems.idempotencyKey, QUEUE_ITEM_LIKE),
        eq(workflowRunItems.status, "pending"),
      ),
    );
  return rows.length;
}

/** Instruction sent to task-de for ONE clean extracted action item. */
export function buildTaskDeMeetingItemMessage(
  it: ExtractedItem,
  idem: string,
  meetingTitle?: string | null,
): string {
  const parts = [
    `Tạo task từ một action item của cuộc họp${meetingTitle ? ` "${meetingTitle}"` : ""}.`,
    `Tiêu đề: "${it.title}".`,
  ];
  if (it.owner) parts.push(`Phụ trách: ${it.owner}.`);
  if (it.deadline) parts.push(`Hạn: ${it.deadline}.`);
  if (it.project) parts.push(`Dự án/chủ đề: ${it.project}.`);
  if (it.note) parts.push(`Ngữ cảnh: ${it.note}.`);
  parts.push(`Dùng idempotency_key="${idem}" để chống trùng.`);
  parts.push(`Chọn đúng 1 nhãn impact (Operations/Revenue/Profit) theo rule.`);
  parts.push(`Chỉ tạo 1 task và báo lại human_id.`);
  return parts.join(" ");
}

/**
 * Phase A core (testable — pass a stub `extract`). For each NEW meeting in the
 * date window, extract its action items and queue them as `pending`. A meeting
 * with zero items gets a `cancelled` marker so it is not re-extracted forever.
 */
export async function enqueueMeetingItemsCore(
  db: DB,
  meetings: MeetingItem[],
  opts: SyncOpts = {},
  extract: ExtractFn = async () => [],
): Promise<SyncResult> {
  const meetingLimit = Math.min(Math.max(opts.limit ?? 1, 1), 3);
  const dryRun = opts.dryRun ?? false;
  const stage = opts.stage ?? false;
  const itemStatus = stage ? ("needs_review" as const) : ("pending" as const);

  const extracted = await extractedMeetingIds(db);
  const isExtracted = (m: MeetingItem) => extracted.has(m.id);

  let windowed = meetings;
  if (opts.from) windowed = windowed.filter((m) => m.date >= opts.from!);
  if (opts.to) windowed = windowed.filter((m) => m.date <= opts.to!);
  const fresh = windowed.filter((m) => !isExtracted(m));

  const dates = meetings.map((m) => m.date).filter(Boolean).sort();
  const dataFrom = dates[0] ?? null;
  const dataTo = dates[dates.length - 1] ?? null;
  const breakdown = windowed
    .map((m) => ({
      id: m.id,
      meeting: m.title,
      date: m.date,
      total: 1,
      fresh: isExtracted(m) ? 0 : 1,
    }))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  // Which meeting(s) to extract: a specific one the owner picked (re-extractable),
  // else the next un-extracted in the window (legacy auto path).
  const toExtract = opts.meetingId
    ? meetings.filter((m) => m.id === opts.meetingId)
    : fresh.slice(0, meetingLimit);

  if (dryRun || toExtract.length === 0) {
    return {
      scanned: meetings.length,
      inWindow: windowed.length,
      alreadyExists: windowed.length - fresh.length,
      created: 0,
      failed: 0,
      dryRun,
      runId: null,
      dataFrom,
      dataTo,
      meetings: breakdown,
      phase: "extract",
      enqueued: 0,
      pendingTotal: await countPendingQueue(db),
      staged: [],
    };
  }

  // Re-extract: drop the target meeting's existing queue items first (so a
  // re-pick replaces, not duplicates). D1's LIKE chokes on the full uuid, so
  // filter the item keys in JS and delete by id.
  if (opts.meetingId) {
    const rows = await db
      .select({ id: workflowRunItems.id, k: workflowRunItems.idempotencyKey })
      .from(workflowRunItems)
      .where(like(workflowRunItems.idempotencyKey, QUEUE_ITEM_LIKE));
    const delIds = rows
      .filter((r) => meetingIdOfItemKey(r.k) === opts.meetingId)
      .map((r) => r.id);
    for (let i = 0; i < delIds.length; i += 40)
      await db
        .delete(workflowRunItems)
        .where(inArray(workflowRunItems.id, delIds.slice(i, i + 40)));
  }

  const [run] = await db
    .insert(workflowRuns)
    .values({
      slug: "agentbrain-extract",
      status: "pending",
      source: "agentbrain",
      triggeredBy: opts.triggeredBy ?? "owner",
    })
    .returning({ id: workflowRuns.id });
  const runId = run.id;
  await logRunEvent(db, runId, "info", `Tách action items từ ${toExtract.length} meeting`);

  const staged: StagedItem[] = [];
  let enqueued = 0;
  let failed = 0;
  let line = 0;
  for (const m of toExtract) {
    let items: ExtractedItem[];
    try {
      items = await extract(m);
    } catch (err) {
      failed++;
      await db.insert(workflowRunItems).values({
        runId,
        lineNo: ++line,
        rawText: m.title.slice(0, 2000),
        title: `${m.date} · ${m.title}`,
        status: "failed",
        idempotencyKey: meetingIdemKey(m.id),
        error: ((err as Error)?.message ?? "tách lỗi").slice(0, 500),
      });
      await logRunEvent(db, runId, "error", `Tách lỗi "${m.title}": ${(err as Error)?.message}`);
      continue;
    }
    let mItems = 0;
    for (const it of items) {
      const lineNo = ++line;
      // include the line index so two items with the SAME title in one meeting
      // get distinct keys (else the 2nd can never verify as created).
      const idem = meetingItemIdemKey(m.id, `${lineNo}:${it.title}`);
      const [row] = await db
        .insert(workflowRunItems)
        .values({
          runId,
          lineNo,
          rawText: it.title.slice(0, 2000),
          title: it.title,
          parsed: JSON.stringify({
            ...it,
            _meeting: m.title,
            _meetingDate: m.date,
            _meetingId: m.id,
          }),
          status: itemStatus,
          idempotencyKey: idem,
        })
        .returning({ id: workflowRunItems.id });
      enqueued++;
      mItems++;
      if (stage)
        staged.push({
          id: row.id,
          meetingId: m.id,
          meeting: m.title,
          title: it.title,
          owner: it.owner,
          deadline: it.deadline,
          note: it.note,
        });
    }
    if (mItems === 0) {
      await db.insert(workflowRunItems).values({
        runId,
        lineNo: ++line,
        rawText: m.title.slice(0, 2000),
        title: `${m.date} · ${m.title} (0 action item)`,
        status: "cancelled",
        idempotencyKey: meetingItemIdemKey(m.id, "__none__"),
        reviewReason: "Không có action item",
      });
    }
    await logRunEvent(db, runId, "info", `${m.date} · ${m.title} → ${mItems} action item`);
  }
  await recomputeRunStatus(db, runId);
  return {
    scanned: meetings.length,
    inWindow: windowed.length,
    alreadyExists: windowed.length - fresh.length,
    created: 0,
    failed,
    dryRun: false,
    runId,
    dataFrom,
    dataTo,
    meetings: breakdown,
    phase: "extract",
    enqueued,
    pendingTotal: await countPendingQueue(db),
    staged,
  };
}

/**
 * Phase B core (testable — pass a stub `writer`). Drain up to `limit` pending
 * queue items through the writer (task-de), updating each in place. Safe to
 * re-run; the idempotency key dedupes any task task-de actually created.
 */
export interface DrainItemEvent {
  title: string;
  status: WorkflowRunStatus;
  taskHumanId: string | null;
  reviewReason: string | null; // task-de's question when it didn't create a task
  index: number; // 1-based within this batch
  total: number; // items in this batch
}
export type DrainItemListener = (e: DrainItemEvent) => void | Promise<void>;

export async function drainMeetingQueueCore(
  db: DB,
  opts: SyncOpts = {},
  writer: QueueWriter = async () => ({
    status: "failed",
    taskHumanId: null,
    reviewReason: null,
    error: "no writer",
  }),
  onItem?: DrainItemListener,
): Promise<SyncResult> {
  // The synchronous path caps at 8 (edge timeout); a streaming caller keeps the
  // connection alive with progress bytes, so it may drain a larger batch.
  const drainLimit = Math.min(Math.max(opts.limit ?? 3, 1), onItem ? 60 : 8);
  const dryRun = opts.dryRun ?? false;
  const pendingTotal = await countPendingQueue(db);

  if (dryRun) {
    return {
      scanned: pendingTotal,
      inWindow: pendingTotal,
      alreadyExists: 0,
      created: 0,
      failed: 0,
      dryRun: true,
      runId: null,
      dataFrom: null,
      dataTo: null,
      phase: "drain",
      pendingTotal,
    };
  }

  const pending = await db
    .select()
    .from(workflowRunItems)
    .where(
      and(
        like(workflowRunItems.idempotencyKey, QUEUE_ITEM_LIKE),
        eq(workflowRunItems.status, "pending"),
      ),
    )
    .orderBy(asc(workflowRunItems.id))
    .limit(drainLimit);

  let created = 0;
  let needsReview = 0;
  let failed = 0;
  const affectedRuns = new Set<number>();
  const str = (x: unknown): string | null =>
    typeof x === "string" && x.trim() ? x : null;

  // Process one queued item: wake the writer (task-de) and record the outcome.
  // Counter mutations between awaits are safe — JS is single-threaded.
  const processOne = async (item: (typeof pending)[number]) => {
    affectedRuns.add(item.runId);
    let p: Record<string, unknown> = {};
    try {
      if (item.parsed) p = JSON.parse(item.parsed) as Record<string, unknown>;
    } catch {
      /* malformed queue payload — fall back to title only */
    }
    const it: ExtractedItem = {
      title: item.title,
      owner: str(p.owner),
      deadline: str(p.deadline ?? p.dueAt),
      project: str(p.project),
      impact: str(p.impact),
      note: str(p.note),
    };
    const meetingTitle = str(p._meeting);
    const idem = item.idempotencyKey ?? meetingItemIdemKey("x", item.title);
    try {
      const o = await writer(it, idem, meetingTitle);
      // Verify by the DB, NOT by parsing task-de's reply: task-de echoes
      // unreliable ids (it once "reported" 14 tasks when only 4 existed). The
      // task genuinely exists iff a row carries this exact idempotency_key
      // (task-de is instructed to write it). Real → succeeded; otherwise the
      // wake produced no task (a question / silent miss) → needs_review.
      const [real] = await db
        .select({ humanId: tasks.humanId })
        .from(tasks)
        .where(eq(tasks.idempotencyKey, idem))
        .limit(1);
      const status: WorkflowRunStatus = real
        ? "succeeded"
        : o.status === "succeeded"
          ? "needs_review"
          : o.status;
      const humanId = real?.humanId ?? null;
      if (status === "succeeded") created++;
      else if (status === "needs_review") needsReview++;
      else if (status === "failed") failed++;
      await db
        .update(workflowRunItems)
        .set({
          status,
          taskHumanId: humanId,
          reviewReason: real ? null : o.reviewReason,
          error: o.error,
          updatedAt: NOW,
        })
        .where(eq(workflowRunItems.id, item.id));
      await logRunEvent(
        db,
        item.runId,
        status === "failed" ? "error" : "info",
        `${real ? `Tạo ${humanId}` : status} — ${item.title}`,
      );
      doneCount++;
      await onItem?.({
        title: item.title,
        status,
        taskHumanId: humanId,
        reviewReason: real ? null : o.reviewReason,
        index: doneCount,
        total: pending.length,
      });
    } catch (err) {
      // wakeTaskDe only throws on a transient wake error (timeout / HTTP) — and
      // task-de may even have created the task already (the abort raced its
      // reply). Leave the item PENDING so the next drain retries it; the content
      // idempotency_key makes that safe (task-de returns the existing task). The
      // caller's no-progress guard stops an endless retry if task-de stays down.
      const msg = ((err as Error)?.message ?? "lỗi").slice(0, 500);
      await db
        .update(workflowRunItems)
        .set({ status: "pending", error: msg, updatedAt: NOW })
        .where(eq(workflowRunItems.id, item.id));
      await logRunEvent(db, item.runId, "warn", `Tạm hoãn "${item.title}" (sẽ thử lại): ${msg}`);
      doneCount++;
      await onItem?.({
        title: item.title,
        status: "pending",
        taskHumanId: null,
        reviewReason: null,
        index: doneCount,
        total: pending.length,
      });
    }
  };

  // Drain with bounded concurrency. A streaming caller wants ORDERED per-item
  // events (and sequential wakes also dodge the task-de concurrency aborts), so
  // run 1 at a time when streaming; otherwise 2 (≈ slowest of two, under the
  // edge timeout). task-de slows badly past ~2 concurrent sessions.
  let doneCount = 0;
  const CONCURRENCY = onItem ? 1 : 2;
  for (let i = 0; i < pending.length; i += CONCURRENCY)
    await Promise.all(pending.slice(i, i + CONCURRENCY).map(processOne));
  for (const rid of affectedRuns) await recomputeRunStatus(db, rid);

  const remaining = await countPendingQueue(db);
  return {
    scanned: pendingTotal,
    inWindow: pending.length,
    alreadyExists: 0,
    created,
    failed,
    dryRun: false,
    runId: pending[0]?.runId ?? null,
    dataFrom: null,
    dataTo: null,
    phase: "drain",
    needsReview,
    pendingTotal: remaining,
  };
}

/** Drain writer: each clean item → task-de (its QC + impact-label rules apply). */
function taskDeItemWriter(env: Env): QueueWriter {
  return async (it, idem, meetingTitle) => {
    const r = await wakeTaskDe(env, buildTaskDeMeetingItemMessage(it, idem, meetingTitle));
    if (r.taskHumanId)
      return { status: "succeeded", taskHumanId: r.taskHumanId, reviewReason: null, error: null };
    return {
      status: "needs_review",
      taskHumanId: null,
      reviewReason: r.content.slice(0, 500),
      error: null,
    };
  };
}

/** Phase A (public): list recent meeting transcripts → meeting-extract tách →
 *  queue action items. One meeting/call by default (~60s extraction). */
export async function extractMeetingsToQueue(
  db: DB,
  env: Env,
  opts: SyncOpts = {},
): Promise<SyncResult> {
  const meetings = await listMeetingKnowledge(env);
  const extract: ExtractFn = async (m) => {
    const md = await readKnowledgeMarkdown(env, m.id);
    // read the DISTILLED knowledge (Summary+Topics), not the raw verbatim quotes
    const distilled = distillKnowledge(md);
    const transcript =
      distilled.length > 16000
        ? distilled.slice(0, 16000) + "\n…(cắt bớt)"
        : distilled;
    const r = await wakeExtractor(
      env,
      `Trích xuất từ BIÊN BẢN HỌP "${m.title}" (ngày ${m.date}). ` +
        `Trả CHỈ một JSON array theo schema (mỗi mục có kind).\n\n=== BIÊN BẢN ===\n${transcript}`,
      EXTRACT_TIMEOUT_MS,
    );
    // model labels each item action/decision; CODE collapses the decisions of a
    // single-document meeting into one "draft the document" task (no 22-task spam)
    return consolidateMeetingItems(parseExtractedItems(r.content), m.title);
  };
  return enqueueMeetingItemsCore(db, meetings, opts, extract);
}

/** Phase B (public): drain queued action items through task-de. Pass `onItem`
 *  to stream each task as task-de finishes it (realtime). */
export async function drainMeetingTaskQueue(
  db: DB,
  env: Env,
  opts: SyncOpts = {},
  onItem?: DrainItemListener,
): Promise<SyncResult> {
  return drainMeetingQueueCore(db, opts, taskDeItemWriter(env), onItem);
}

/* ===== M9 review gate: stage → approve → create ===== */

const str = (x: unknown): string | null =>
  typeof x === "string" && x.trim() ? x : null;

/** Action items staged (needs_review) awaiting the owner's approval. */
export async function listStagedItems(db: DB): Promise<StagedItem[]> {
  const rows = await db
    .select()
    .from(workflowRunItems)
    .where(
      and(
        like(workflowRunItems.idempotencyKey, QUEUE_ITEM_LIKE),
        eq(workflowRunItems.status, "needs_review"),
      ),
    )
    .orderBy(asc(workflowRunItems.id));
  return rows.map((it) => {
    let p: Record<string, unknown> = {};
    try {
      if (it.parsed) p = JSON.parse(it.parsed) as Record<string, unknown>;
    } catch {
      /* malformed payload */
    }
    return {
      id: it.id,
      meetingId: str(p._meetingId),
      meeting: str(p._meeting),
      title: it.title,
      owner: str(p.owner),
      deadline: str(p.deadline ?? p.dueAt),
      note: str(p.note),
    };
  });
}

/** Discard specific staged items (→ cancelled), keeping the rest needs_review.
 *  (approveStagedItems discards the COMPLEMENT; this discards exactly `ids`.) */
export async function cancelStagedItems(db: DB, ids: number[]): Promise<number> {
  if (ids.length === 0) return 0;
  let n = 0;
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    await db
      .update(workflowRunItems)
      .set({ status: "cancelled", reviewReason: "Bỏ qua khi duyệt", updatedAt: NOW })
      .where(
        and(
          inArray(workflowRunItems.id, chunk),
          eq(workflowRunItems.status, "needs_review"),
        ),
      );
    n += chunk.length;
  }
  return n;
}

/** Approve the selected staged items (→ pending, ready for task-de). By default
 *  DISCARDS the rest (→ cancelled) — the M9 "create the ticked ones" semantics.
 *  Pass `discardRest=false` (chat selective "tạo việc 1 và 2") to leave the
 *  unselected items staged. Returns the number now pending. */
export async function approveStagedItems(
  db: DB,
  approveIds: number[],
  discardRest = true,
): Promise<number> {
  const set = new Set(approveIds);
  const staged = await db
    .select({ id: workflowRunItems.id })
    .from(workflowRunItems)
    .where(
      and(
        like(workflowRunItems.idempotencyKey, QUEUE_ITEM_LIKE),
        eq(workflowRunItems.status, "needs_review"),
      ),
    );
  const approve = staged.filter((r) => set.has(r.id)).map((r) => r.id);
  const discard = discardRest
    ? staged.filter((r) => !set.has(r.id)).map((r) => r.id)
    : [];
  for (let i = 0; i < approve.length; i += 40)
    await db
      .update(workflowRunItems)
      .set({ status: "pending", updatedAt: NOW })
      .where(inArray(workflowRunItems.id, approve.slice(i, i + 40)));
  for (let i = 0; i < discard.length; i += 40)
    await db
      .update(workflowRunItems)
      .set({ status: "cancelled", reviewReason: "Bỏ qua khi duyệt", updatedAt: NOW })
      .where(inArray(workflowRunItems.id, discard.slice(i, i + 40)));
  return approve.length;
}
