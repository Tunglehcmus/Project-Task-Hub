import { useDraggable } from "@dnd-kit/core";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { useTaskDrawer } from "@/stores/task-drawer.store";
import type { TaskView } from "@/types/task";
import {
  AssigneePill,
  BinaryStatusToggle,
  DueBadge,
  LabelChips,
  PriorityFlag,
  TaskHoverCard,
} from "@/components/task";

export function KanbanCard({
  task,
  parentHumanId,
  onStatusToggle,
  onDelete,
  deleting,
}: {
  task: TaskView;
  parentHumanId?: string | null;
  onStatusToggle: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const openTask = useTaskDrawer((s) => s.open);
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: task.id });
  const isSubtask = task.parentTaskId != null;
  const total = task.subtasks.total;
  const openDetails = () => {
    if (!isDragging) openTask(task.id);
  };

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={
        transform
          ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
          : undefined
      }
      onClick={openDetails}
      title={`Mở chi tiết: ${task.title}`}
      className={cn(
        // touch-manipulation (NOT touch-none): a swipe must scroll the page;
        // drag only starts via TouchSensor long-press. select-none stops iOS
        // text-selection/callout while holding.
        "group/card cursor-grab touch-manipulation select-none rounded-lg border border-border bg-card px-2.5 py-2 shadow-sm transition-colors hover:border-primary/40 active:cursor-grabbing",
        isDragging && "opacity-50",
        isSubtask && "border-l-2 border-l-primary/40",
      )}
    >
      {isSubtask && (
        <div className="mb-0.5 truncate text-[10px] text-muted-foreground">
          ↳ {parentHumanId ?? "việc con"}
        </div>
      )}
      <div className="flex min-w-0 items-start gap-1.5">
        <BinaryStatusToggle
          status={task.statusCategory}
          onClick={onStatusToggle}
          showLabel={false}
          stopPropagation
          className="-ml-1 -mt-1 px-1"
        />
        <TaskHoverCard
          task={task}
          className="block min-w-0 flex-1 line-clamp-2 text-sm font-semibold leading-snug"
        >
          {task.title}
        </TaskHoverCard>
        <button
          type="button"
          title="Xóa task"
          aria-label={`Xóa ${task.humanId ?? "task"}`}
          disabled={deleting}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="shrink-0 rounded p-1 text-muted-foreground opacity-60 transition-colors hover:bg-destructive/10 hover:text-destructive hover:opacity-100 focus-visible:opacity-100 disabled:opacity-40 sm:opacity-0 sm:group-hover/card:opacity-100"
        >
          <Trash2 size={13} />
        </button>
      </div>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
        <PriorityFlag priority={task.priority} />
        {task.priority === "none" && <span>—</span>}
        <DueBadge dueAt={task.dueAt} dueText={task.dueText} />
        <AssigneePill name={task.assigneeName} />
        {total > 0 && (
          <span
            className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium"
            title="Việc con đã xong / tổng"
          >
            {task.subtasks.done}/{total}
          </span>
        )}
      </div>
      <div className="mt-1">
        <LabelChips labels={task.labels} />
      </div>
      {(task.projectShortName || task.projectName) && (
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {task.projectShortName ?? task.projectName}
        </div>
      )}
    </div>
  );
}
