import { useMemo } from "react";
import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { useBoardSensors } from "@/lib/dnd-sensors";
import {
  BINARY_STATUS_ORDER,
  toBinaryStatus,
  type BinaryStatusCategory,
} from "@/lib/colors";
import type { TaskView } from "@/types/task";
import { bySort } from "@/lib/group-tasks";
import {
  useDeleteTask,
  useSetStatus,
} from "@/hooks/queries/use-task-mutations";
import { KanbanColumn } from "../components/kanban-column";

export function KanbanView({ tasks }: { tasks: TaskView[] }) {
  const setStatus = useSetStatus();
  const deleteTask = useDeleteTask();
  // Mouse: drag after 5px. Touch: long-press 250ms (swipe = scroll).
  const sensors = useBoardSensors();

  const { grouped, humanById } = useMemo(() => {
    const grouped: Record<BinaryStatusCategory, TaskView[]> = {
      not_started: [],
      done: [],
    };
    // guard against an unexpected status (defense-in-depth — backend enforces it)
    for (const t of tasks)
      grouped[toBinaryStatus(t.statusCategory)].push(t);
    for (const s of BINARY_STATUS_ORDER) grouped[s].sort(bySort);
    const humanById = new Map<number, string | null>(
      tasks.map((t) => [t.id, t.humanId]),
    );
    return { grouped, humanById };
  }, [tasks]);

  const onDragEnd = (e: DragEndEvent) => {
    const id = Number(e.active.id);
    const target = e.over?.id as BinaryStatusCategory | undefined;
    if (!target) return;
    const task = tasks.find((t) => t.id === id);
    if (task && toBinaryStatus(task.statusCategory) !== target)
      setStatus.mutate({ id, status: target });
  };
  const onDelete = (task: TaskView) => {
    const childText =
      task.subtasks.total > 0 ? ` và ${task.subtasks.total} việc con` : "";
    if (!confirm(`Xóa "${task.title}"${childText}?`)) return;
    deleteTask.mutate({ id: task.id });
  };

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[38rem] grid-cols-2 gap-3">
          {BINARY_STATUS_ORDER.map((s) => (
            <KanbanColumn
              key={s}
              status={s}
              tasks={grouped[s]}
              humanById={humanById}
              onStatusToggle={(task) =>
                setStatus.mutate({
                  id: task.id,
                  status:
                    toBinaryStatus(task.statusCategory) === "done"
                      ? "not_started"
                      : "done",
                })
              }
              onDelete={onDelete}
              deleting={deleteTask.isPending}
            />
          ))}
        </div>
      </div>
    </DndContext>
  );
}
