import { useDraggable } from "@dnd-kit/core";
import { cn } from "@/lib/cn";
import { binaryStatusMeta } from "@/lib/colors";
import { useTaskDrawer } from "@/stores/task-drawer.store";
import { TaskHoverCard } from "@/components/task";
import type { TaskView } from "@/types/task";

export const chipStyle = (t: TaskView) => ({
  background: `${binaryStatusMeta(t.statusCategory).color}1a`,
  color: binaryStatusMeta(t.statusCategory).color,
});
export const chipLabel = (t: TaskView) =>
  `${t.parentTaskId != null ? "↳ " : ""}${t.title}`;

export function CalendarChip({ task }: { task: TaskView }) {
  const openTask = useTaskDrawer((s) => s.open);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `cal:${task.id}`,
  });
  const label = chipLabel(task);
  const openDetails = () => {
    if (!isDragging) openTask(task.id);
  };

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      title={`Mở chi tiết: ${label}${task.assigneeName ? " · " + task.assigneeName : ""}`}
      onClick={openDetails}
      className={cn(
        // touch-manipulation (not touch-none): swipe scrolls the page; drag
        // starts via TouchSensor long-press. select-none stops iOS callout.
        "cursor-grab touch-manipulation select-none rounded-md px-1.5 py-1 text-left text-[11px] leading-tight transition-colors active:cursor-grabbing",
        isDragging && "opacity-30",
      )}
      style={chipStyle(task)}
    >
      <TaskHoverCard task={task} className="block line-clamp-2">
        {label}
      </TaskHoverCard>
    </div>
  );
}
