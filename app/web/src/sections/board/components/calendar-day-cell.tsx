import { useDroppable } from "@dnd-kit/core";
import { cn } from "@/lib/cn";
import type { TaskView } from "@/types/task";
import { CalendarChip } from "./calendar-chip";

export function CalendarDayCell({
  date,
  inMonth,
  items,
  isToday,
  isWeekStart,
}: {
  date: Date;
  inMonth: boolean;
  items: TaskView[];
  isToday: boolean;
  isWeekStart: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `day:${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
  });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-h-32 border-b border-r border-border p-1 align-top transition-colors",
        !inMonth && "bg-muted/30 text-muted-foreground",
        isToday && "bg-primary/5 ring-1 ring-inset ring-primary/40",
        isWeekStart && "border-l",
        isOver && "bg-primary/10 ring-1 ring-inset ring-primary/40",
      )}
    >
      <div className="mb-1 flex justify-end">
        <span
          className={cn(
            "inline-flex h-5 w-5 items-center justify-center rounded-full text-xs",
            isToday && "bg-primary font-semibold text-primary-foreground",
          )}
        >
          {date.getDate()}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {items.slice(0, 3).map((t) => (
          <CalendarChip key={t.id} task={t} />
        ))}
        {items.length > 3 && (
          <span className="px-1 text-[10px] text-muted-foreground">
            +{items.length - 3} nữa
          </span>
        )}
      </div>
    </div>
  );
}
