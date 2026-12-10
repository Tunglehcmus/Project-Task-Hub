import { api } from "@/lib/api";
import type {
  ApiTaskDetail,
  ListResult,
  TaskView,
  TaskComment,
  StatusCategory,
  Priority,
} from "@/types/task";
import type { TaskFilters } from "@/hooks/use-filters";

function toQuery(f: TaskFilters): string {
  const q = new URLSearchParams();
  if (f.status) q.set("status", f.status);
  if (f.projectId) q.set("project_id", String(f.projectId));
  if (f.departmentId) q.set("department_id", String(f.departmentId));
  if (f.assigneeId) q.set("assignee_id", String(f.assigneeId));
  if (f.label) q.set("label", f.label);
  if (f.q) q.set("q", f.q);
  if (f.dueBefore) q.set("due_before", f.dueBefore);
  if (f.filter) q.set("filter", f.filter);
  q.set("limit", "500");
  const s = q.toString();
  return s ? `?${s}` : "";
}

export interface CreateTaskInput {
  title: string;
  project?: string | number;
  department?: string | number;
  assignee?: string | number;
  labels?: (string | number)[];
  priority?: Priority;
  dueAt?: string;
  status?: StatusCategory;
}

export const taskService = {
  list: (f: TaskFilters) =>
    api.get<ListResult<TaskView>>(`/api/tasks${toQuery(f)}`),
  detail: (id: number) => api.get<ApiTaskDetail>(`/api/tasks/${id}`),
  create: (input: CreateTaskInput) => api.post<TaskView>("/api/tasks", input),
  patch: (id: number, patch: Record<string, unknown>) =>
    api.patch<TaskView>(`/api/tasks/${id}`, patch),
  remove: (id: number) =>
    api.del<{ id: number; deleted: true; subtasks: number }>(`/api/tasks/${id}`),
  complete: (id: number, force?: boolean) =>
    api.post<TaskView>(`/api/tasks/${id}/complete${force ? "?force=true" : ""}`),
  cancel: (id: number, reason?: string) =>
    api.post<TaskView>(`/api/tasks/${id}/cancel`, { reason }),
  setStatus: (id: number, status: StatusCategory) =>
    status === "done"
      ? api.post<TaskView>(`/api/tasks/${id}/complete`)
      : status === "cancelled"
        ? api.post<TaskView>(`/api/tasks/${id}/cancel`, {})
        : api.patch<TaskView>(`/api/tasks/${id}`, { status }),
  // drag-to-reparent: null promotes to top-level, an id (re)parents
  setParent: (id: number, parentTaskId: number | null) =>
    api.patch<TaskView>(`/api/tasks/${id}`, { parentTaskId }),
  // batch manual-order rewrite (drag-to-reorder)
  reorder: (items: { id: number; sortOrder: number }[]) =>
    api.post<{ updated: number }>("/api/tasks/reorder", { items }),
  addSubtasks: (id: number, subjects: string[]) =>
    api.post<TaskView[]>(`/api/tasks/${id}/subtasks`, { subjects }),
  // comments (notes thread) — owner-only on the server
  addComment: (
    id: number,
    body: string,
    visibility: "owner" | "shared" = "owner",
  ) => visibility === "shared"
    ? api.post<TaskComment>(`/api/tasks/${id}/collaboration/comments`, { body })
    : api.post<TaskComment>(`/api/tasks/${id}/comments`, { body, visibility }),
  resolveBlocker: (taskId: number, commentId: number) =>
    api.post<TaskComment>(`/api/tasks/${taskId}/collaboration/blockers/${commentId}/resolve`),
  editComment: (commentId: number, body: string) =>
    api.patch<TaskComment>(`/api/comments/${commentId}`, { body }),
  deleteComment: (commentId: number) =>
    api.del<{ id: number; deleted: true }>(`/api/comments/${commentId}`),
};
