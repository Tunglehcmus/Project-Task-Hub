import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { binaryStatusMeta, PRIORITY_META } from "@/lib/colors";
import type { TaskView } from "@/types/task";
import { StatusChip } from "./status-chip";
import { PriorityFlag } from "./priority-flag";
import { DueBadge } from "./due-badge";
import { LabelChips } from "./label-chips";

const OPEN_DELAY = 320; // ms hover before the preview appears
const CLOSE_DELAY = 120; // ms grace so the mouse can travel onto the card
const CARD_W = 320;
const EST_H = 240; // rough height used only to decide above/below placement

interface Pos {
  left: number;
  top: number;
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </div>
  );
}

/**
 * Wraps a task name (in any view) so hovering it shows a quick preview card with
 * the task's key info — rendered from the TaskView already in hand, no fetch.
 * Renders an inline <span> (layout-neutral) plus a portal card; the card hides
 * on pointer-down (drag) and on scroll/resize to avoid stale positioning.
 */
export function TaskHoverCard({
  task,
  children,
  className,
}: {
  task: TaskView;
  children: ReactNode;
  className?: string;
}) {
  const [pos, setPos] = useState<Pos | null>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const openT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeT = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (openT.current) clearTimeout(openT.current);
    if (closeT.current) clearTimeout(closeT.current);
  }, []);

  const place = useCallback((): Pos | null => {
    const el = triggerRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const m = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.min(r.left, vw - m - CARD_W);
    if (left < m) left = m;
    let top = r.bottom + 6;
    if (top + EST_H > vh - m) top = Math.max(m, r.top - 6 - EST_H);
    return { left, top };
  }, []);

  const open = useCallback(() => {
    clearTimers();
    openT.current = setTimeout(() => {
      const p = place();
      if (p) setPos(p);
    }, OPEN_DELAY);
  }, [clearTimers, place]);

  const close = useCallback(() => {
    clearTimers();
    closeT.current = setTimeout(() => setPos(null), CLOSE_DELAY);
  }, [clearTimers]);

  const hideNow = useCallback(() => {
    clearTimers();
    setPos(null);
  }, [clearTimers]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  // close on scroll/resize — the card is position:fixed so it would otherwise
  // float away from its (now-moved) trigger
  useEffect(() => {
    if (!pos) return;
    window.addEventListener("scroll", hideNow, true);
    window.addEventListener("resize", hideNow);
    return () => {
      window.removeEventListener("scroll", hideNow, true);
      window.removeEventListener("resize", hideNow);
    };
  }, [pos, hideNow]);

  return (
    <span
      ref={triggerRef}
      className={className}
      onMouseEnter={open}
      onMouseLeave={close}
      onPointerDown={hideNow}
    >
      {children}
      {pos &&
        createPortal(
          <div
            role="tooltip"
            onMouseEnter={clearTimers}
            onMouseLeave={close}
            style={{ left: pos.left, top: pos.top, width: CARD_W }}
            className="fixed z-[60] rounded-xl border border-border bg-card p-3 text-left shadow-xl"
          >
            <div className="flex items-start gap-2">
              <span
                className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                style={{ background: binaryStatusMeta(task.statusCategory).color }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold leading-snug">
                  {task.title}
                </div>
                {task.humanId && (
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {task.humanId}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusChip status={task.statusCategory} />
              {task.priority !== "none" && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <PriorityFlag priority={task.priority} />
                  {PRIORITY_META[task.priority].label}
                </span>
              )}
              <DueBadge dueAt={task.dueAt} dueText={task.dueText} />
            </div>

            {((task.projectShortName || task.projectName) || task.assigneeName || task.departmentName) && (
              <div className="mt-2 space-y-1 text-xs">
                {(task.projectShortName || task.projectName) && (
                  <MetaRow label="Dự án">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      {task.projectColor && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: task.projectColor }}
                        />
                      )}
                      <span className="truncate">{task.projectShortName ?? task.projectName}</span>
                    </span>
                  </MetaRow>
                )}
                {task.assigneeName && (
                  <MetaRow label="Người">{task.assigneeName}</MetaRow>
                )}
                {task.departmentName && (
                  <MetaRow label="Bộ phận">{task.departmentName}</MetaRow>
                )}
              </div>
            )}

            {task.labels.length > 0 && (
              <div className="mt-2">
                <LabelChips labels={task.labels} />
              </div>
            )}

            {task.description && (
              <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground">
                {task.description}
              </p>
            )}

            {(task.subtasks.total > 0 || task.checklist.total > 0) && (
              <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">
                {task.subtasks.total > 0 && (
                  <span>
                    Việc con {task.subtasks.done}/{task.subtasks.total}
                  </span>
                )}
                {task.checklist.total > 0 && (
                  <span>
                    Checklist {task.checklist.done}/{task.checklist.total}
                  </span>
                )}
              </div>
            )}

            <div className="mt-2 border-t border-border pt-1.5 text-[10px] text-muted-foreground">
              Bấm để mở chi tiết
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}
