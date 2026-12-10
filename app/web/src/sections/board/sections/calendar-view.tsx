import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useBoardSensors } from "@/lib/dnd-sensors";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  bucketTasksByDay,
  dayKey,
  localKeyOf,
  monthMatrix,
} from "@/lib/calendar";
import type { TaskView } from "@/types/task";
import { useRescheduleTask } from "@/hooks/queries/use-task-mutations";
import { chipLabel, chipStyle } from "../components/calendar-chip";
import { CalendarDayCell } from "../components/calendar-day-cell";

const WD = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

/**
 * Month-grid calendar (PRD §10.2). Tasks show on their due date, colored by
 * status; drag a chip onto another day to reschedule (PATCH dueAt, optimistic).
 * dueAt is written as that day's LOCAL midnight so the chip lands on the exact
 * cell it was dropped on (bucketing uses local date — lib/calendar).
 */
export function CalendarView({ tasks }: { tasks: TaskView[] }) {
  const today = new Date();
  const [cursor, setCursor] = useState({
    y: today.getFullYear(),
    m: today.getMonth(),
  });
  const [activeId, setActiveId] = useState<number | null>(null);
  const reschedule = useRescheduleTask();
  // Mouse: drag after 5px. Touch: long-press 250ms (swipe = scroll).
  const sensors = useBoardSensors();

  const byDay = useMemo(() => bucketTasksByDay(tasks), [tasks]);
  const noDue = tasks.filter((t) => !t.dueAt).length;
  const cells = useMemo(() => monthMatrix(cursor.y, cursor.m), [cursor]);
  const activeTask = activeId != null ? tasks.find((t) => t.id === activeId) : null;

  const monthLabel = new Date(cursor.y, cursor.m, 1).toLocaleDateString("vi-VN", {
    month: "long",
    year: "numeric",
  });
  const shift = (delta: number) =>
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  const isToday = (d: Date) =>
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();

  const onDragStart = (e: DragStartEvent) =>
    setActiveId(Number(String(e.active.id).replace("cal:", "")));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (!e.over) return;
    const id = Number(String(e.active.id).replace("cal:", ""));
    const over = String(e.over.id);
    if (!over.startsWith("day:")) return;
    const [y, m, d] = over.slice(4).split("-").map(Number);
    const task = tasks.find((t) => t.id === id);
    if (!task || (task.dueAt && localKeyOf(task.dueAt) === dayKey(y, m, d)))
      return; // same day → no write
    // local midnight → bucketing (local date) puts it on the dropped cell
    const dueAt = new Date(y, m, d, 0, 0, 0).toISOString();
    reschedule.mutate({ id, dueAt });
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <div className="min-w-[56rem]">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <button
              onClick={() => shift(-1)}
              aria-label="Tháng trước"
              className="rounded-md p-1 transition-colors hover:bg-muted"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="min-w-40 text-center text-sm font-medium capitalize">
              {monthLabel}
            </span>
            <button
              onClick={() => shift(1)}
              aria-label="Tháng sau"
              className="rounded-md p-1 transition-colors hover:bg-muted"
            >
              <ChevronRight size={16} />
            </button>
            <button
              onClick={() =>
                setCursor({ y: today.getFullYear(), m: today.getMonth() })
              }
              className="rounded-md border border-border px-2 py-1 text-xs transition-colors hover:bg-muted"
            >
              Hôm nay
            </button>
            {noDue > 0 && (
              <span className="ml-auto text-xs text-muted-foreground">
                {noDue} task không hạn (không hiển thị)
              </span>
            )}
          </div>

          <div className="grid grid-cols-7 border-b border-border text-center text-xs text-muted-foreground">
            {WD.map((w) => (
              <div key={w} className="py-1.5 font-medium">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {cells.map(({ date, inMonth }, i) => (
              <CalendarDayCell
                key={i}
                date={date}
                inMonth={inMonth}
                isToday={isToday(date)}
                isWeekStart={i % 7 === 0}
                items={
                  byDay.get(
                    dayKey(date.getFullYear(), date.getMonth(), date.getDate()),
                  ) ?? []
                }
              />
            ))}
          </div>
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <div
            className="truncate rounded-md px-1.5 py-0.5 text-[11px] shadow-md"
            style={chipStyle(activeTask)}
          >
            {chipLabel(activeTask)}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
