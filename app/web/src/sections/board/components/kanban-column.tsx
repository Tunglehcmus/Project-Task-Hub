import { useDroppable } from "@dnd-kit/core";
import { cn } from "@/lib/cn";
import { binaryStatusMeta, type BinaryStatusCategory } from "@/lib/colors";
import type { TaskView } from "@/types/task";
import { StatusDot } from "@/components/task";
import { KanbanCard } from "./kanban-card";

export function KanbanColumn({
  status,
  tasks,
  humanById,
  onStatusToggle,
  onDelete,
  deleting,
}: {
  status: BinaryStatusCategory;
  tasks: TaskView[];
  humanById: Map<number, string | null>;
  onStatusToggle: (task: TaskView) => void;
  onDelete: (task: TaskView) => void;
  deleting: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const m = binaryStatusMeta(status);
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-w-0 flex-col rounded-lg border border-border bg-muted/25 transition-colors",
        isOver && "ring-2 ring-primary/40",
      )}
    >
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-sm font-medium">
        <StatusDot status={status} />
        {m.label}
        <span className="ml-auto text-xs text-muted-foreground">
          {tasks.length}
        </span>
      </div>
      <div className="flex flex-col gap-1.5 overflow-y-auto p-1.5">
        {tasks.map((t) => (
          <KanbanCard
            key={t.id}
            task={t}
            parentHumanId={
              t.parentTaskId != null
                ? (humanById.get(t.parentTaskId) ?? null)
                : null
            }
            onStatusToggle={() => onStatusToggle(t)}
            onDelete={() => onDelete(t)}
            deleting={deleting}
          />
        ))}
      </div>
    </div>
  );
}
