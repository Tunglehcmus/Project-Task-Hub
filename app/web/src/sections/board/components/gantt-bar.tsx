import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { binaryStatusMeta, toBinaryStatus } from "@/lib/colors";
import type { TaskView } from "@/types/task";
import { COL_W, type BarGeometry, type SpanKind } from "@/lib/gantt";

type DragMode = "move" | "resize-start" | "resize-end";
interface DragState {
  mode: DragMode;
  dx: number;
  moved: boolean;
}

const MOVE_THRESHOLD = 4; // px before a press counts as a drag, not a click
export const GANTT_ROW_H = 44;
const BAR_H = 22;

export interface GanttBarProps {
  task: TaskView;
  geom: BarGeometry;
  kind: SpanKind;
  onOpen: (id: number) => void;
  /** shift start+due (whichever the task has) by `dayDelta` days */
  onMove: (task: TaskView, dayDelta: number) => void;
  /** change start only by `dayDelta` days (left-edge resize) */
  onResizeStart: (task: TaskView, dayDelta: number) => void;
  /** change due only by `dayDelta` days (right-edge resize) */
  onResizeEnd: (task: TaskView, dayDelta: number) => void;
}

/**
 * One task on the Gantt timeline. Any dated task can be dragged by its body
 * (shifts whichever endpoint exists). Edge resize appears only where it has a
 * concrete opposite endpoint: left edge when dueAt exists, right edge when
 * startAt exists.
 */
export function GanttBar({
  task,
  geom,
  kind,
  onOpen,
  onMove,
  onResizeStart,
  onResizeEnd,
}: GanttBarProps) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const startX = useRef(0);
  const meta = binaryStatusMeta(task.statusCategory);
  const dim = toBinaryStatus(task.statusCategory) === "done";
  const canMove = task.startAt != null || task.dueAt != null;
  const canResizeStart = kind === "bar" && task.dueAt != null;
  const canResizeEnd = kind === "bar" && task.startAt != null;

  const begin = (mode: DragMode) => (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!canMove) {
      onOpen(task.id);
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    startX.current = e.clientX;
    setDrag({ mode, dx: 0, moved: false });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    e.stopPropagation(); // resize handle captures; don't double-fire on the bar
    const dx = e.clientX - startX.current;
    setDrag((d) =>
      d ? { ...d, dx, moved: d.moved || Math.abs(dx) > MOVE_THRESHOLD } : d,
    );
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag) return;
    e.stopPropagation();
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    const { mode, dx, moved } = drag;
    setDrag(null);
    if (!moved) {
      onOpen(task.id);
      return;
    }
    const dayDelta = Math.round(dx / COL_W);
    if (dayDelta === 0) return;
    if (mode === "move") onMove(task, dayDelta);
    else if (mode === "resize-start") onResizeStart(task, dayDelta);
    else onResizeEnd(task, dayDelta);
  };
  // pointer cancelled (system gesture, context menu, OS reclaim) → drop the drag,
  // never commit; the bar snaps back to its committed geometry on next render
  const onPointerCancel = () => setDrag(null);
  const onActivate = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault(); // a div[role=button] must suppress Space's page scroll
      onOpen(task.id);
    }
  };

  // live, day-snapped preview while dragging
  const snap = drag ? Math.round(drag.dx / COL_W) * COL_W : 0;
  const maxStartSnap = geom.width - COL_W;
  const startSnap =
    drag?.mode === "resize-start"
      ? Math.max(-geom.left, Math.min(snap, maxStartSnap))
      : 0;
  const endSnap =
    drag?.mode === "resize-end" ? Math.max(COL_W - geom.width, snap) : 0;
  const previewLeft = geom.left + (drag?.mode === "move" ? snap : startSnap);
  const previewWidth =
    drag?.mode === "resize-start"
      ? geom.width - startSnap
      : drag?.mode === "resize-end"
        ? geom.width + endSnap
        : geom.width;

  const top = (GANTT_ROW_H - BAR_H) / 2;
  const label = task.title;
  const title = task.humanId ? `${task.humanId} — ${task.title}` : task.title;

  if (kind === "milestone") {
    const size = BAR_H - 4;
    return (
      <div
        role="button"
        tabIndex={0}
        title={title}
        onPointerDown={begin("move")}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onActivate}
        className={cn(
          "absolute z-10 touch-none cursor-grab rounded-[3px] shadow-sm outline-none ring-offset-1 transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing",
          drag?.moved && "opacity-80 shadow-md",
          dim && "opacity-60",
        )}
        style={{
          left: previewLeft + (COL_W - size) / 2,
          top: (GANTT_ROW_H - size) / 2,
          width: size,
          height: size,
          transform: "rotate(45deg)",
          background: meta.color,
        }}
      />
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      title={title}
      onPointerDown={begin("move")}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={onActivate}
      className={cn(
        "group/bar absolute z-10 flex items-center overflow-hidden rounded-md px-1.5 shadow-sm outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary",
        canMove
          ? "touch-none cursor-grab active:cursor-grabbing"
          : "cursor-pointer",
        drag?.moved && "opacity-90 shadow-md",
        dim && "opacity-60",
      )}
      style={{
        left: previewLeft,
        top,
        width: previewWidth,
        height: BAR_H,
        background: `${meta.color}26`,
        borderLeft: `3px solid ${meta.color}`,
      }}
    >
      <span
        className={cn(
          "truncate text-[11px] font-medium leading-none text-foreground/90",
          dim && "line-through",
        )}
      >
        {label}
      </span>
      {(canResizeStart || canResizeEnd) && (
        <>
          {canResizeStart && (
          <span
            onPointerDown={begin("resize-start")}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            title="Kéo để đổi ngày bắt đầu"
            className="absolute inset-y-0 left-0 w-2 cursor-ew-resize touch-none opacity-0 transition-opacity group-hover/bar:opacity-100"
            style={{ background: meta.color }}
          />
          )}
          {canResizeEnd && (
          <span
            onPointerDown={begin("resize-end")}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            title="Kéo để đổi hạn"
            className="absolute inset-y-0 right-0 w-2 cursor-ew-resize touch-none opacity-0 transition-opacity group-hover/bar:opacity-100"
            style={{ background: meta.color }}
          />
          )}
        </>
      )}
    </div>
  );
}
