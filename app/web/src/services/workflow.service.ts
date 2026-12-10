import { api } from "@/lib/api";
import type {
  WorkflowDefinition,
  WorkflowRun,
  WorkflowIntakeItem,
  WakeResult,
  WorkflowSyncResult,
  WorkflowSyncOpts,
  WorkflowStagedItem,
  WorkflowChatResult,
} from "@/types/workflow";

type ChatMeetingRef = { id: string; title: string; date: string };

export interface WorkflowActivity {
  workflows: WorkflowDefinition[];
  runs: WorkflowRun[];
}

/**
 * Ops Console data. `activity` is the read feed (persisted intake runs merged
 * with the live read-back of task-de's agent writes). `intake` POSTs parsed
 * action items; the Worker creates a task per ready item (idempotent +
 * read-back) and returns the resulting run.
 */
export const workflowService = {
  activity: () => api.get<WorkflowActivity>("/api/workflows/activity"),
  intake: (items: WorkflowIntakeItem[], process = true) =>
    api.post<WorkflowRun>("/api/workflows/intake", { items, process }),
  capabilities: () =>
    api.get<{ taskDe: boolean; agentbrain: boolean }>(
      "/api/workflows/capabilities",
    ),
  askTaskDe: (message: string) =>
    api.post<WakeResult>("/api/workflows/ask-task-de", { message }),
  syncAgentBrain: (opts: WorkflowSyncOpts) =>
    api.post<WorkflowSyncResult>("/api/workflows/sync-agentbrain", opts),
  staged: () =>
    api.get<{ staged: WorkflowStagedItem[] }>("/api/workflows/sync-agentbrain/staged"),
  clearStaged: () =>
    api.del<{ discarded: number }>("/api/workflows/sync-agentbrain/staged"),
  chat: (message: string, meetings?: ChatMeetingRef[]) =>
    api.post<WorkflowChatResult>("/api/workflows/chat", { message, meetings }),
};
