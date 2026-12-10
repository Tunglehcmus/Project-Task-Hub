import { CalendarDays } from "lucide-react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTaskDrawer } from "@/stores/task-drawer.store";
import {
  useRescheduleSpan,
  useSetStatus,
} from "@/hooks/queries/use-task-mutations";
import { BinaryStatusToggle, TaskHoverCard } from "@/components/task";
import { cn } from "@/lib/cn";
import { nextBinaryStatus } from "@/lib/colors";
import type { TaskView } from "@/types/task";
import {
  COL_W,
  addDays,
  barGeometry,
  buildTimeline,
  diffDays,
  groupByProject,
  startOfDay,
  taskSpan,
  todayFocusScrollLeft,
  type TaskSpan,
} from "@/lib/gantt";
import { GANTT_ROW_H, GanttBar } from "../components/gantt-bar";

const LEFT_W = 320; // sticky task-label column width

/** Local-midnight ISO so the day a bar lands on matches what was dropped (= Calendar). */
const toMidnightISO = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).toISOString();

interface DraftRange {
  taskId: number;
  anchor: Date;
  current: Date;
  moved: boolean;
}

const orderedSpan = (a: Date, b: Date): TaskSpan =>
  a.getTime() <= b.getTime()
    ? { kind: "bar", start: a, end: b }
    : { kind: "bar", start: b, end: a };

/**
 * Gantt / timeline view (PRD §10.2). Bars run start→due, grouped by project and
 * laid over a day-column grid; due-only tasks render as milestones. Drag a bar
 * body to shift start+due, drag its left/right edges to change start/due
 * (optimistic PATCH, like the Calendar); click a bar to open the task drawer. Undated tasks and
 * tasks outside the clamped window are summarised, not drawn.
 */
export function GanttView({ tasks }: { tasks: TaskView[] }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const autoScrollKey = useRef<string | null>(null);
  const openTask = useTaskDrawer((s) => s.open);
  const reschedule = useRescheduleSpan();
  const setStatus = useSetStatus();
  const [draft, setDraft] = useState<DraftRange | null>(null);

  const dated = useMemo(
    () => tasks.filter((t) => taskSpan(t).kind !== "none"),
    [tasks],
  );

  const today = useMemo(() => new Date(), []);
  const timeline = useMemo(() => buildTimeline(dated, today), [dated, today]);
  const groups = useMemo(() => groupByProject(tasks), [tasks]);

  const trackW = timeline.totalDays * COL_W;
  const todayLeft = diffDays(timeline.start, startOfDay(today)) * COL_W;
  const timelineKey = `${timeline.start.getTime()}:${timeline.totalDays}`;

  const scrollToToday = useCallback(
    (behavior: ScrollBehavior = "auto") => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      scroller.scrollTo({
        left: todayFocusScrollLeft({
          todayLeft,
          viewportWidth: scroller.clientWidth,
          leftWidth: LEFT_W,
          scrollWidth: scroller.scrollWidth,
        }),
        behavior,
      });
    },
    [todayLeft],
  );

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || autoScrollKey.current === timelineKey) return;
    autoScrollKey.current = timelineKey;
    scrollToToday();
  }, [scrollToToday, timelineKey]);

  // month bands across the header (one div per consecutive same-month run)
  const bands = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    for (const d of timeline.days) {
      const label = d.toLocaleDateString("vi-VN", {
        month: "short",
        year: "numeric",
      });
      const last = out[out.length - 1];
      if (last && last.label === label) last.span++;
      else out.push({ label, span: 1 });
    }
    return out;
  }, [timeline]);

  const onMove = useCallback(
    (task: TaskView, dayDelta: number) => {
      const patch: { id: number; startAt?: string; dueAt?: string } = {
        id: task.id,
      };
      if (task.startAt)
        patch.startAt = toMidnightISO(
          addDays(startOfDay(new Date(task.startAt)), dayDelta),
        );
      if (task.dueAt)
        patch.dueAt = toMidnightISO(
          addDays(startOfDay(new Date(task.dueAt)), dayDelta),
        );
      reschedule.mutate(patch);
    },
    [reschedule],
  );

  const onResizeStart = useCallback(
    (task: TaskView, dayDelta: number) => {
      const sp = taskSpan(task);
      const base = task.startAt
        ? startOfDay(new Date(task.startAt))
        : (sp.start ?? startOfDay(today));
      let next = addDays(base, dayDelta);
      if (sp.end && next.getTime() > sp.end.getTime()) next = sp.end; // start ≤ due/end
      reschedule.mutate({ id: task.id, startAt: toMidnightISO(next) });
    },
    [reschedule, today],
  );

  const onResizeEnd = useCallback(
    (task: TaskView, dayDelta: number) => {
      const sp = taskSpan(task);
      const base = task.dueAt
        ? startOfDay(new Date(task.dueAt))
        : (sp.start ?? startOfDay(today));
      let next = addDays(base, dayDelta);
      if (sp.start && next.getTime() < sp.start.getTime()) next = sp.start; // due ≥ start
      reschedule.mutate({ id: task.id, dueAt: toMidnightISO(next) });
    },
    [reschedule, today],
  );

  const dayFromPointer = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const raw = Math.floor((e.clientX - rect.left) / COL_W);
      const idx = Math.max(0, Math.min(timeline.days.length - 1, raw));
      return timeline.days[idx];
    },
    [timeline.days],
  );

  const beginCreateRange = useCallback(
    (task: TaskView) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget) return;
      if (task.startAt && task.dueAt) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const picked = dayFromPointer(e);
      const anchor = task.startAt
        ? startOfDay(new Date(task.startAt))
        : task.dueAt
          ? startOfDay(new Date(task.dueAt))
          : picked;
      setDraft({ taskId: task.id, anchor, current: picked, moved: false });
    },
    [dayFromPointer],
  );

  const moveCreateRange = useCallback(
    (task: TaskView) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draft || draft.taskId !== task.id) return;
      e.preventDefault();
      e.stopPropagation();
      const current = dayFromPointer(e);
      setDraft((d) =>
        d && d.taskId === task.id
          ? { ...d, current, moved: d.moved || current.getTime() !== d.current.getTime() }
          : d,
      );
    },
    [dayFromPointer, draft],
  );

  const finishCreateRange = useCallback(
    (task: TaskView) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draft || draft.taskId !== task.id) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      const span = orderedSpan(draft.anchor, draft.current);
      setDraft(null);
      if (!span.start || !span.end) return;
      reschedule.mutate({
        id: task.id,
        startAt: toMidnightISO(span.start),
        dueAt: toMidnightISO(span.end),
      });
    },
    [draft, reschedule],
  );

  const cancelCreateRange = useCallback(
    (task: TaskView) => () =>
      setDraft((d) => (d?.taskId === task.id ? null : d)),
    [],
  );

  const grid = {
    backgroundImage: `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${COL_W}px)`,
  } as const;

  return (
    <div
      ref={scrollerRef}
      data-testid="gantt-scroll"
      className="overflow-x-auto rounded-xl border border-border bg-card"
    >
      <div style={{ width: LEFT_W + trackW }}>
        {/* header: task | month bands + day numbers */}
        <div className="flex border-b border-border bg-muted/40">
          <div
            className="sticky left-0 z-30 flex shrink-0 items-end gap-2 border-r border-border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground"
            style={{ width: LEFT_W }}
          >
            <span>Task</span>
            <button
              type="button"
              data-testid="gantt-today-button"
              onClick={() => scrollToToday("smooth")}
              className="ml-auto inline-flex h-6 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground shadow-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <CalendarDays size={12} aria-hidden="true" />
              Hôm nay
            </button>
          </div>
          <div className="relative" style={{ width: trackW }}>
            <div className="flex">
              {bands.map((b, i) => (
                <div
                  key={i}
                  className="shrink-0 truncate border-r border-border px-2 py-1 text-xs font-medium capitalize"
                  style={{ width: b.span * COL_W }}
                >
                  {b.label}
                </div>
              ))}
            </div>
            <div className="flex">
              {timeline.days.map((d, i) => {
                const wd = d.getDay();
                const weekend = wd === 0 || wd === 6;
                const isToday = d.getTime() === startOfDay(today).getTime();
                return (
                  <div
                    key={i}
                    data-testid={isToday ? "gantt-today-day" : undefined}
                    className={cn(
                      "shrink-0 text-center text-[10px] leading-5 text-muted-foreground",
                      weekend && "bg-muted/60",
                      isToday && "font-semibold text-primary",
                    )}
                    style={{ width: COL_W }}
                  >
                    {d.getDate()}
                  </div>
                );
              })}
            </div>
            {todayLeft >= 0 && todayLeft <= trackW && (
              <div
                className="pointer-events-none absolute bottom-0 top-0 w-px bg-primary/60"
                style={{ left: todayLeft }}
              />
            )}
          </div>
        </div>

        {/* groups + rows */}
        {groups.map((g) => (
          <div key={g.key}>
            <div className="flex border-b border-border bg-muted/20">
              <div
                className="sticky left-0 z-20 flex shrink-0 items-center gap-1.5 bg-muted/40 px-3 py-1 text-xs font-semibold"
                style={{ width: LEFT_W }}
              >
                {g.color && (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: g.color }}
                  />
                )}
                <span className="truncate">{g.name}</span>
                <span className="ml-auto shrink-0 font-normal text-muted-foreground">
                  {g.tasks.length}
                </span>
              </div>
              <div className="shrink-0" style={{ width: trackW }} />
            </div>

            {g.tasks.map((task) => {
              const sp = taskSpan(task);
              const geom = barGeometry(timeline, sp);
              return (
                <div key={task.id} className="flex border-b border-border/60">
                  <div
                    className="sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-border bg-card px-3 text-left text-xs"
                    style={{ width: LEFT_W, height: GANTT_ROW_H }}
                  >
                    <BinaryStatusToggle
                      status={task.statusCategory}
                      onClick={() =>
                        setStatus.mutate({
                          id: task.id,
                          status: nextBinaryStatus(task.statusCategory),
                        })
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 font-medium transition-colors hover:bg-muted"
                    />
                    <button
                      type="button"
                      onClick={() => openTask(task.id)}
                      className="min-w-0 flex-1 text-left hover:text-primary"
                    >
                      <TaskHoverCard task={task} className="block line-clamp-2 leading-tight">
                        {task.title}
                      </TaskHoverCard>
                    </button>
                  </div>
                  <div
                    className="relative shrink-0"
                    onPointerDown={beginCreateRange(task)}
                    onPointerMove={moveCreateRange(task)}
                    onPointerUp={finishCreateRange(task)}
                    onPointerCancel={cancelCreateRange(task)}
                    title={
                      task.startAt && task.dueAt
                        ? undefined
                        : "Kéo trên dòng này để tạo ngày bắt đầu/hạn"
                    }
                    style={{ width: trackW, height: GANTT_ROW_H, ...grid }}
                  >
                    {geom && (
                      <GanttBar
                        task={task}
                        geom={geom}
                        kind={sp.kind}
                        onOpen={openTask}
                        onMove={onMove}
                        onResizeStart={onResizeStart}
                        onResizeEnd={onResizeEnd}
                      />
                    )}
                    {draft?.taskId === task.id &&
                      (() => {
                        const draftGeom = barGeometry(
                          timeline,
                          orderedSpan(draft.anchor, draft.current),
                        );
                        if (!draftGeom) return null;
                        return (
                          <div
                            className="pointer-events-none absolute top-[11px] z-0 h-[22px] rounded-md border border-dashed border-primary/70 bg-primary/15"
                            style={{
                              left: draftGeom.left,
                              width: draftGeom.width,
                            }}
                          />
                        );
                      })()}
                    {todayLeft >= 0 && todayLeft <= trackW && (
                      <div
                        className="pointer-events-none absolute bottom-0 top-0 w-px bg-primary/30"
                        style={{ left: todayLeft }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}

        {timeline.outOfRange > 0 && (
          <div className="flex items-center gap-3 px-3 py-2 text-xs text-muted-foreground">
            <span>{timeline.outOfRange} task ngoài khoảng hiển thị</span>
          </div>
        )}
      </div>
    </div>
  );
}
