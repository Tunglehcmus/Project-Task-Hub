/**
 * Workflow / Ops Console types. These shapes match what the Worker returns from
 * `GET /api/workflows/activity` (persisted manual-intake runs merged with the
 * live read-back of task-de's agent writes) and what `POST /api/workflows/intake`
 * accepts. See `.agent/DECISIONS.md` (2026-06-22).
 */
import type { Priority } from "./task";

export type WorkflowRunStatus =
  | "pending"
  | "running"
  | "needs_review"
  | "succeeded"
  | "failed"
  | "cancelled";

export type WorkflowItemAction = "create" | "update" | "complete" | "cancel";

export type WorkflowTone =
  | "info"
  | "success"
  | "warning"
  | "destructive"
  | "muted";

/** A single canvas node: Input → Review → task-de → Task. */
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
  /** where action items come from: "agentbrain" | "manual" | "webhook" */
  source: string;
  /** who actually writes tasks, e.g. "goclaw:task-de" — never a browser */
  writeBoundary: string;
  steps: WorkflowStep[];
  createdAt: string;
  updatedAt: string;
}

/** One action item processed within a run. */
export interface WorkflowRunItem {
  id: number;
  runId: number;
  itemKey: string;
  /** dedupe key — resending the same item must not create a duplicate task */
  idempotencyKey: string;
  action: WorkflowItemAction;
  title: string;
  status: WorkflowRunStatus;
  /** the real task this item produced, once read-back confirms it */
  taskHumanId: string | null;
  goclawRunId: string | null;
  goclawTraceId: string | null;
  /** why this row is parked in needs_review (ambiguous master data, etc.) */
  reviewReason: string | null;
  error: string | null;
}

export type WorkflowLogLevel = "info" | "warn" | "error";

/** Short, secret-scrubbed activity line. */
export interface WorkflowEvent {
  id: number;
  runId: number;
  level: WorkflowLogLevel;
  message: string;
  createdAt: string;
}

export interface WorkflowRun {
  id: number;
  workflowId: number;
  status: WorkflowRunStatus;
  source: string;
  /** "owner" | "agentbrain" | "webhook" */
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

/** Options for an AgentBrain sync (M8/M9). */
export interface WorkflowSyncOpts {
  dryRun: boolean;
  limit?: number;
  from?: string | null; // YYYY-MM-DD
  to?: string | null; // YYYY-MM-DD
  excludeProcessed?: boolean;
  phase?: "extract" | "drain"; // M8: "extract" tách → queue, "drain" tạo qua task-de
  meetingId?: string; // M9: tách đúng meeting này
  stage?: boolean; // M9: xếp vào needs_review (chờ duyệt) thay vì tạo luôn
}

/** Result of one conversational "Trợ lý" turn (M10). */
export interface WorkflowChatResult {
  reply: string;
  intent: string;
  meetings?: { id: string; title: string; date: string }[];
  staged?: WorkflowStagedItem[];
}

/** A staged action item awaiting the owner's approval (M9 review gate). */
export interface WorkflowStagedItem {
  id: number;
  meetingId: string | null;
  meeting: string | null;
  title: string;
  owner: string | null;
  deadline: string | null;
  note: string | null;
}

/** Result of an AgentBrain meeting sync (M8/M9). */
export interface WorkflowSyncResult {
  scanned: number;
  inWindow: number;
  alreadyExists: number;
  created: number;
  failed: number;
  dryRun: boolean;
  runId: number | null;
  dataFrom: string | null;
  dataTo: string | null;
  meetings?: {
    id?: string;
    meeting: string | null;
    date: string | null;
    total: number;
    fresh: number;
  }[];
  // M8 two-phase
  phase?: "extract" | "drain";
  enqueued?: number; // Phase A: action items tách + đưa vào hàng đợi
  needsReview?: number; // Phase B: item task-de hỏi lại
  pendingTotal?: number; // số item còn chờ trong hàng đợi sau thao tác
  staged?: WorkflowStagedItem[]; // M9: việc đã tách, chờ duyệt
}

/** Result of delegating an NL note to GoClaw task-de (M4). */
export interface WakeResult {
  content: string;
  runId: string | null;
  taskHumanId: string | null;
}

/** One parsed action-item line submitted to the manual-intake endpoint. */
export interface WorkflowIntakeItem {
  rawText: string;
  title: string;
  project?: string | null;
  department?: string | null;
  assignee?: string | null;
  labels?: string[];
  priority?: Priority;
  dueAt?: string | null;
}

/** Aggregate for the status cards (run count + item outcomes in a window). */
export interface WorkflowStats {
  runs: number;
  succeeded: number;
  failed: number;
  needsReview: number;
  windowHours: number;
}
