import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { queryKeys } from "@/config/query-keys";
import { taskService, type CreateTaskInput } from "@/services/task.service";
import type { ReorderItem } from "@/lib/dnd-helpers";
import type { ListResult, StatusCategory, TaskView } from "@/types/task";

/* ------------------------ optimistic cache helpers ------------------------ */
/**
 * useTasks stores the raw ListResult ({rows,total,…}) — `select` only changes
 * the OBSERVED value, not the cache — so optimistic writes must map `data.rows`,
 * never treat the cache as a bare array. These helpers centralize that (the
 * snapshot/rollback/envelope-preserve dance) so every mutation shares one,
 * correct implementation keyed off `queryKeys.tasks.lists`.
 */
function patchListRows(qc: QueryClient, mapRow: (t: TaskView) => TaskView) {
  const snapshots = qc.getQueriesData<ListResult<TaskView>>({
    queryKey: queryKeys.tasks.lists,
  });
  for (const [key, data] of snapshots) {
    if (!data || !Array.isArray(data.rows)) continue;
    qc.setQueryData<ListResult<TaskView>>(key, {
      ...data,
      rows: data.rows.map(mapRow),
    });
  }
  return snapshots;
}

function rollbackLists(
  qc: QueryClient,
  snapshots: ReturnType<typeof patchListRows>,
) {
  for (const [key, data] of snapshots) qc.setQueryData(key, data);
}

function removeListRows(qc: QueryClient, id: number) {
  const snapshots = qc.getQueriesData<ListResult<TaskView>>({
    queryKey: queryKeys.tasks.lists,
  });
  for (const [key, data] of snapshots) {
    if (!data || !Array.isArray(data.rows)) continue;
    const rows = data.rows.filter(
      (t) => t.id !== id && (t.parentTaskId ?? null) !== id,
    );
    qc.setQueryData<ListResult<TaskView>>(key, {
      ...data,
      rows,
      total: Math.max(0, data.total - (data.rows.length - rows.length)),
    });
  }
  return snapshots;
}

/** Row-level status transform — shared by the exported pure fn + useSetStatus. */
const setStatusRow =
  (id: number, status: StatusCategory) =>
  (t: TaskView): TaskView =>
    t.id === id
      ? {
          ...t,
          statusCategory: status,
          completedAt: status === "done" ? new Date().toISOString() : null,
        }
      : t;

/** Pure transform over the cached ListResult (regression-tested in optimistic.test.ts). */
export function optimisticSetStatus(
  data: ListResult<TaskView> | undefined,
  id: number,
  status: StatusCategory,
): ListResult<TaskView> | undefined {
  if (!data || !Array.isArray(data.rows)) return data;
  return { ...data, rows: data.rows.map(setStatusRow(id, status)) };
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
    qc.invalidateQueries({ queryKey: queryKeys.summary });
  };
}

/* --------------------------------- writes -------------------------------- */

export function useCreateTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => taskService.create(input),
    onSuccess: (t) => {
      toast.success(`Đã tạo ${t.humanId ?? "task"}`);
      invalidate();
    },
    onError: (e: Error) => toast.error(`Tạo task lỗi: ${e.message}`),
  });
}

/** Optimistic status change across every cached task list. */
export function useSetStatus() {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: StatusCategory }) =>
      taskService.setStatus(id, status),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: queryKeys.tasks.all });
      return { snapshots: patchListRows(qc, setStatusRow(id, status)) };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx) rollbackLists(qc, ctx.snapshots);
      toast.error(`Đổi trạng thái lỗi: ${e.message}`);
    },
    onSettled: invalidate,
  });
}

export function usePatchTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Record<string, unknown> }) =>
      taskService.patch(id, patch),
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(`Cập nhật lỗi: ${e.message}`),
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id }: { id: number }) => taskService.remove(id),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: queryKeys.tasks.all });
      const detail = qc.getQueryData(queryKeys.tasks.detail(id));
      qc.removeQueries({ queryKey: queryKeys.tasks.detail(id) });
      return { detail, snapshots: removeListRows(qc, id) };
    },
    onSuccess: (res) =>
      toast.success(
        res.subtasks > 0
          ? `Đã xóa task và ${res.subtasks} việc con`
          : "Đã xóa task",
      ),
    onError: (e: Error, { id }, ctx) => {
      if (ctx) {
        rollbackLists(qc, ctx.snapshots);
        qc.setQueryData(queryKeys.tasks.detail(id), ctx.detail);
      }
      toast.error(`Xóa task lỗi: ${e.message}`);
    },
    onSettled: invalidate,
  });
}

/**
 * Optimistic batch reorder. Writes only the moved rows' sortOrder; views
 * re-derive order via group-tasks `bySort`, so the optimistic order is
 * byte-identical to a refetch. No summary invalidation — order isn't counted.
 */
export function useReorderTasks() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: ReorderItem[]) => taskService.reorder(items),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: queryKeys.tasks.all });
      const next = new Map(items.map((i) => [i.id, i.sortOrder]));
      return {
        snapshots: patchListRows(qc, (t) =>
          next.has(t.id) ? { ...t, sortOrder: next.get(t.id)! } : t,
        ),
      };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx) rollbackLists(qc, ctx.snapshots);
      toast.error(`Sắp xếp lỗi: ${e.message}`);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });
}

/**
 * Optimistic reparent (drag promote/demote). Flips parentTaskId on the moved
 * row; grouping re-nests immediately. Parent rollup counts refresh on settle.
 */
export function useReparentTask() {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      parentTaskId,
    }: {
      id: number;
      parentTaskId: number | null;
    }) => taskService.setParent(id, parentTaskId),
    onMutate: async ({ id, parentTaskId }) => {
      await qc.cancelQueries({ queryKey: queryKeys.tasks.all });
      return {
        snapshots: patchListRows(qc, (t) =>
          t.id === id ? { ...t, parentTaskId } : t,
        ),
      };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx) rollbackLists(qc, ctx.snapshots);
      toast.error(`Chuyển cấp lỗi: ${e.message}`);
    },
    onSettled: invalidate,
  });
}

/** Optimistic drag-to-reschedule on the Calendar (PATCH dueAt). */
export function useRescheduleTask() {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, dueAt }: { id: number; dueAt: string | null }) =>
      taskService.patch(id, { dueAt }),
    onMutate: async ({ id, dueAt }) => {
      await qc.cancelQueries({ queryKey: queryKeys.tasks.all });
      return {
        snapshots: patchListRows(qc, (t) => (t.id === id ? { ...t, dueAt } : t)),
      };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx) rollbackLists(qc, ctx.snapshots);
      toast.error(`Đổi hạn lỗi: ${e.message}`);
    },
    onSettled: invalidate,
  });
}

/**
 * Optimistic drag-to-reschedule on the Gantt (PATCH startAt and/or dueAt in one
 * write). `undefined` fields are left untouched — moving a bar shifts both ends,
 * resizing the right edge changes only dueAt. Same cache dance as Calendar.
 */
export function useRescheduleSpan() {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      startAt,
      dueAt,
    }: {
      id: number;
      startAt?: string | null;
      dueAt?: string | null;
    }) => {
      const patch: Record<string, unknown> = {};
      if (startAt !== undefined) patch.startAt = startAt;
      if (dueAt !== undefined) patch.dueAt = dueAt;
      return taskService.patch(id, patch);
    },
    onMutate: async ({ id, startAt, dueAt }) => {
      await qc.cancelQueries({ queryKey: queryKeys.tasks.all });
      return {
        snapshots: patchListRows(qc, (t) =>
          t.id === id
            ? {
                ...t,
                startAt: startAt !== undefined ? startAt : t.startAt,
                dueAt: dueAt !== undefined ? dueAt : t.dueAt,
              }
            : t,
        ),
      };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx) rollbackLists(qc, ctx.snapshots);
      toast.error(`Đổi lịch lỗi: ${e.message}`);
    },
    onSettled: invalidate,
  });
}

export function useAddSubtasks() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, subjects }: { id: number; subjects: string[] }) =>
      taskService.addSubtasks(id, subjects),
    onSuccess: (rows) => {
      toast.success(`Đã thêm ${rows.length} việc con`);
      invalidate();
    },
    onError: (e: Error) => toast.error(`Thêm việc con lỗi: ${e.message}`),
  });
}

/**
 * Complete with optional force (PRD §5.2 override). Errors are NOT toasted here
 * so the quick-command bar can read the 409 and offer an "Enter to force" retry.
 */
export function useCompleteTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, force }: { id: number; force?: boolean }) =>
      taskService.complete(id, force),
    onSuccess: invalidate,
  });
}

export function useCancelTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason?: string }) =>
      taskService.cancel(id, reason),
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(`Hủy task lỗi: ${e.message}`),
  });
}

/* -------------------------------- comments ------------------------------- */
/**
 * Comments live only in the task drawer (no list/board count), so these
 * mutations refetch just the affected task's detail — not every list. Each
 * carries `taskId` so edit/delete (keyed by commentId) invalidate the right
 * detail query.
 */
function useInvalidateDetail() {
  const qc = useQueryClient();
  return (taskId: number) =>
    qc.invalidateQueries({ queryKey: queryKeys.tasks.detail(taskId) });
}

export function useAddComment() {
  const invalidateDetail = useInvalidateDetail();
  return useMutation({
    mutationFn: ({
      taskId,
      body,
      visibility = "owner",
    }: {
      taskId: number;
      body: string;
      visibility?: "owner" | "shared";
    }) => taskService.addComment(taskId, body, visibility),
    onSuccess: (_r, { taskId }) => invalidateDetail(taskId),
    onError: (e: Error) => toast.error(`Thêm ghi chú lỗi: ${e.message}`),
  });
}

export function useEditComment() {
  const invalidateDetail = useInvalidateDetail();
  return useMutation({
    mutationFn: ({
      commentId,
      body,
    }: {
      taskId: number;
      commentId: number;
      body: string;
    }) => taskService.editComment(commentId, body),
    onSuccess: (_r, { taskId }) => invalidateDetail(taskId),
    onError: (e: Error) => toast.error(`Sửa ghi chú lỗi: ${e.message}`),
  });
}

export function useResolveSharedBlocker() {
  const invalidateDetail = useInvalidateDetail();
  return useMutation({
    mutationFn: ({ taskId, commentId }: { taskId: number; commentId: number }) =>
      taskService.resolveBlocker(taskId, commentId),
    onSuccess: (_row, { taskId }) => {
      invalidateDetail(taskId);
      toast.success("Đã đánh dấu blocker được xử lý");
    },
    onError: (error: Error) => toast.error(`Xử lý blocker lỗi: ${error.message}`),
  });
}

export function useDeleteComment() {
  const invalidateDetail = useInvalidateDetail();
  return useMutation({
    mutationFn: ({ commentId }: { taskId: number; commentId: number }) =>
      taskService.deleteComment(commentId),
    onSuccess: (_r, { taskId }) => invalidateDetail(taskId),
    onError: (e: Error) => toast.error(`Xóa ghi chú lỗi: ${e.message}`),
  });
}
