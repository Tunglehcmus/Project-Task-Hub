import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  CornerLeftUp,
  GripVertical,
  Trash2,
  X,
} from "lucide-react";
import { useRef } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/cn";
import type { DropIntent } from "@/lib/dnd-helpers";
import type { Priority, StatusCategory, TaskView } from "@/types/task";
import { Combobox, type ComboboxOption } from "@/components/ui";
import {
  AssigneePill,
  BinaryStatusToggle,
  DueBadge,
  IdentityTag,
  identityTone,
  LabelChips,
  PriorityFlag,
  TaskHoverCard,
} from "@/components/task";
import { useTaskDrawer } from "@/stores/task-drawer.store";
import {
  nextBinaryStatus,
  PRIORITY_META,
  PRIORITY_ORDER,
  toBinaryStatus,
} from "@/lib/colors";

export const INDENT = 28; // px per nesting level (matches pl-7)

/** Shared grid — header + rows must match. Title and labels are separate lanes;
 *  the page owns vertical scrolling so only the list header sticks. */
export const ROW_GRID =
  "grid items-center gap-2 grid-cols-[1.25rem_5.75rem_minmax(25rem,3fr)_minmax(5.5rem,0.45fr)_minmax(6rem,0.55fr)_minmax(7rem,0.65fr)_6.5rem_minmax(7rem,0.55fr)_minmax(7rem,0.55fr)_1.75rem]";

export interface Row {
  task: TaskView;
  depth: number;
  isOrphan: boolean;
  hasChildrenInView: boolean;
  collapsed: boolean;
}

const PRIORITY_OPTS: ComboboxOption[] = PRIORITY_ORDER.map((p) => ({
  value: p,
  label: PRIORITY_META[p].label,
  icon: PRIORITY_META[p].color ? <PriorityFlag priority={p} /> : undefined,
}));

function dateInputValue(dueAt: string | null) {
  return dueAt ? dueAt.slice(0, 10) : "";
}

function dateValueToIso(value: string) {
  return value ? new Date(value + "T17:00:00+07:00").toISOString() : null;
}

function formatDateShort(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value.slice(0, 10);
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

function subtaskProgressTone(done: number, total: number, visible: boolean) {
  if (!visible) {
    return "border-warning/25 bg-warning/15 text-warning";
  }
  if (done >= total) {
    return "border-success/25 bg-success/15 text-success";
  }
  if (done === 0) {
    return "border-destructive/25 bg-destructive/10 text-destructive";
  }
  return "border-warning/25 bg-warning/15 text-warning";
}

function subtaskProgressLabel(done: number, total: number, visible: boolean) {
  if (!visible) return `${total} việc con`;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return `${done}/${total} · ${percent}%`;
}

export function SortableTaskRow({
  row,
  dragging,
  dropIntent,
  onToggle,
  onStatus,
  onPromote,
  onPatch,
  onDelete,
  deleting,
  projectOptions,
  peopleOptions,
}: {
  row: Row;
  dragging: boolean;
  dropIntent?: DropIntent | null;
  onToggle: () => void;
  onStatus: (s: StatusCategory) => void;
  onPromote: () => void;
  onPatch: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
  deleting: boolean;
  projectOptions: ComboboxOption[];
  peopleOptions: ComboboxOption[];
}) {
  const { task, depth, isOrphan, hasChildrenInView, collapsed } = row;
  const openDrawer = useTaskDrawer((s) => s.open);
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: task.id });
  const total = task.subtasks.total;
  const isChild = depth > 0;
  const isDone = toBinaryStatus(task.statusCategory) === "done";
  const startInputRef = useRef<HTMLInputElement>(null);
  const dueInputRef = useRef<HTMLInputElement>(null);

  const openDatePicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    // Chromium focuses a date input's inner shadow field and scrolls it into
    // view IGNORING preventScroll — which used to slam the horizontal list to
    // its max scroll. Pre-scroll the cell minimally into view ourselves; once
    // the input is fully visible the browser has nothing left to scroll.
    input.scrollIntoView({ block: "nearest", inline: "nearest" });
    input.focus({ preventScroll: true });
    const pickerInput = input as HTMLInputElement & { showPicker?: () => void };
    if (pickerInput.showPicker) {
      try {
        pickerInput.showPicker();
      } catch {
        input.click();
      }
    } else {
      input.click();
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group border-b border-l-2 border-border px-3 py-2 text-sm transition-colors",
        ROW_GRID,
        isDone
          ? "border-l-[var(--status-done)] bg-[color-mix(in_srgb,var(--status-done)_7%,transparent)] hover:bg-[color-mix(in_srgb,var(--status-done)_11%,transparent)]"
          : "border-l-[var(--status-not-started)] bg-[color-mix(in_srgb,var(--status-not-started)_5%,transparent)] hover:bg-[color-mix(in_srgb,var(--status-not-started)_9%,transparent)]",
        dragging && "bg-primary/5 opacity-70",
        dropIntent === "inside" &&
          "relative z-10 ring-2 ring-primary/35 shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.35)]",
        dropIntent === "before" &&
          "relative before:absolute before:left-3 before:right-3 before:top-0 before:h-0.5 before:rounded-full before:bg-primary before:content-['']",
        dropIntent === "after" &&
          "relative after:absolute after:bottom-0 after:left-3 after:right-3 after:h-0.5 after:rounded-full after:bg-primary after:content-['']",
        isChild && !isDone && "bg-[color-mix(in_srgb,var(--status-not-started)_8%,transparent)]",
        isChild && isDone && "bg-[color-mix(in_srgb,var(--status-done)_10%,transparent)]",
      )}
    >
      {/* touch-none is safe on the grip only: a tiny dedicated handle never
          competes with page scroll (dnd-kit recommendation for drag handles). */}
      <button
        {...attributes}
        {...listeners}
        aria-label="Kéo để sắp xếp / chuyển cấp"
        className="cursor-grab touch-none text-muted-foreground/50 hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical size={14} />
      </button>

      {/* status — one click toggles Todo/Done */}
      <div
        className="flex min-w-0 items-center"
        style={{ paddingLeft: isChild ? Math.min(depth, 3) * 14 : 0 }}
      >
        <BinaryStatusToggle
          status={task.statusCategory}
          onClick={() => onStatus(nextBinaryStatus(task.statusCategory))}
          showLabel={!isChild}
          className={cn(
            isChild &&
              "h-6 w-6 justify-center rounded-full p-0 opacity-80 hover:bg-transparent hover:opacity-100 [&>span:first-child]:h-3.5 [&>span:first-child]:w-3.5 [&_svg]:h-2.5 [&_svg]:w-2.5",
          )}
        />
      </div>

      <div
        className="flex min-w-0 items-center gap-1.5 overflow-hidden"
        style={{ paddingLeft: Math.min(depth, 6) * INDENT }}
      >
        {isChild && (
          <CornerDownRight size={13} className="shrink-0 text-muted-foreground/50" />
        )}
        {/* parent disclosure / rollup */}
        {!isChild && total > 0 && hasChildrenInView && (
          <button
            onClick={onToggle}
            aria-label={collapsed ? "Mở việc con" : "Thu gọn việc con"}
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
        <button
          onClick={() => openDrawer(task.id)}
          className={cn(
            "min-w-0 flex-1 text-left font-medium hover:text-primary hover:underline",
            isChild && "font-normal",
          )}
        >
          <TaskHoverCard task={task} className="block line-clamp-2 leading-snug">
            {task.title}
          </TaskHoverCard>
        </button>
        {/* rollup pill (whole-tree, server truth) */}
        {!isChild && total > 0 && (
          <span
            className={cn(
              "ml-1 inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
              subtaskProgressTone(task.subtasks.done, total, hasChildrenInView),
            )}
            title={
              hasChildrenInView
                ? `${task.subtasks.done}/${total} việc con đã xong`
                : "Có việc con nhưng không khớp bộ lọc hiện tại"
            }
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {subtaskProgressLabel(task.subtasks.done, total, hasChildrenInView)}
          </span>
        )}
        {isOrphan && (
          <span className="shrink-0 text-[10px] text-muted-foreground/70">
            ↳ việc con (cha ngoài bộ lọc)
          </span>
        )}
        {isChild && (
          <button
            onClick={onPromote}
            aria-label="Tách ra thành việc chính"
            title="Tách ra thành việc chính"
            className="ml-1 shrink-0 rounded p-0.5 text-muted-foreground/60 opacity-0 hover:bg-muted hover:text-foreground group-hover:opacity-100"
          >
            <CornerLeftUp size={12} />
          </button>
        )}
      </div>

      {/* priority — click to quick-pick */}
      <Combobox
        title="Đổi ưu tiên"
        value={task.priority}
        options={PRIORITY_OPTS}
        onChange={(v) => v && onPatch({ priority: v as Priority })}
        triggerClassName="min-w-0"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm text-muted-foreground hover:bg-muted">
          <PriorityFlag priority={task.priority} />
          <span className="truncate">{PRIORITY_META[task.priority].label}</span>
          <ChevronDown size={11} className="shrink-0 opacity-50" />
        </span>
      </Combobox>

      <div
        className="min-w-0 overflow-hidden"
        title={task.labels.map((l) => l.name).join(", ")}
      >
        {task.labels.length > 0 ? (
          <LabelChips labels={task.labels} />
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        )}
      </div>

      {/* project — click to quick-pick */}
      <Combobox
        title="Đổi dự án"
        value={task.projectId}
        options={projectOptions}
        allowClear
        placeholder="Tìm dự án…"
        onChange={(v) => onPatch({ project: v })}
        triggerClassName="min-w-0"
      >
        <span
          className="inline-flex max-w-full rounded-md px-1 py-0.5 hover:bg-muted"
          title={task.projectName ?? task.projectHumanId ?? undefined}
        >
          <IdentityTag
            label={task.projectShortName ?? task.projectName}
            tone={identityTone({
              color: task.projectColor,
              seed: `project:${task.projectId}:${task.projectName}`,
            })}
            empty="—"
            className="border-0 px-1.5 py-0"
          />
        </span>
      </Combobox>

      {/* assignee — click to quick-pick */}
      <Combobox
        title="Đổi người phụ trách"
        value={task.assigneeId}
        options={peopleOptions}
        allowClear
        placeholder="Tìm người…"
        onChange={(v) => onPatch({ assignee: v })}
        triggerClassName="min-w-0"
      >
        <span className="block rounded-md px-1 py-0.5 hover:bg-muted">
          <AssigneePill name={task.assigneeName} />
        </span>
      </Combobox>

      <div className="relative flex min-w-0 items-center gap-1">
        <button
          type="button"
          className={cn(
            "inline-flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-muted-foreground hover:bg-muted",
            task.startAt && "text-foreground",
          )}
          title="Chọn ngày bắt đầu"
          onClick={() => openDatePicker(startInputRef.current)}
        >
          <CalendarDays size={13} className="shrink-0" />
          <span className="truncate text-sm">
            {task.startAt ? formatDateShort(task.startAt) : "Bắt đầu"}
          </span>
        </button>
        <input
          ref={startInputRef}
          type="date"
          value={dateInputValue(task.startAt)}
          aria-label={`Chọn ngày bắt đầu cho ${task.title}`}
          onChange={(e) => onPatch({ startAt: dateValueToIso(e.target.value) })}
          // Overlay the visible cell (NOT sr-only): the native date picker
          // anchors to this input's rect, so it must match the tapped button —
          // a 1px clipped rect makes the picker pop far outside the viewport
          // when the list is scrolled horizontally (iPad/phone).
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          tabIndex={-1}
        />
        {task.startAt && (
          <button
            type="button"
            aria-label="Bỏ ngày bắt đầu"
            title="Bỏ ngày bắt đầu"
            onClick={() => onPatch({ startAt: null })}
            className="rounded p-0.5 text-muted-foreground/70 hover:bg-muted hover:text-foreground"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="relative flex min-w-0 items-center gap-1">
        <button
          type="button"
          className={cn(
            "inline-flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left hover:bg-muted",
            !task.dueAt && !task.dueText && "text-muted-foreground",
          )}
          title="Chọn hạn"
          onClick={() => openDatePicker(dueInputRef.current)}
        >
          {task.dueAt || task.dueText ? (
            <DueBadge dueAt={task.dueAt} dueText={task.dueText} />
          ) : (
            <>
              <CalendarDays size={13} className="shrink-0" />
              <span className="truncate text-sm">Chọn ngày</span>
            </>
          )}
        </button>
        <input
          ref={dueInputRef}
          type="date"
          value={dateInputValue(task.dueAt)}
          aria-label={`Chọn hạn cho ${task.title}`}
          onChange={(e) => onPatch({ dueAt: dateValueToIso(e.target.value) })}
          // Overlay the visible cell (NOT sr-only): the native date picker
          // anchors to this input's rect, so it must match the tapped button —
          // a 1px clipped rect makes the picker pop far outside the viewport
          // when the list is scrolled horizontally (iPad/phone).
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          tabIndex={-1}
        />
        {task.dueAt && (
          <button
            type="button"
            aria-label="Bỏ hạn"
            title="Bỏ hạn"
            onClick={() => onPatch({ dueAt: null })}
            className="rounded p-0.5 text-muted-foreground/70 hover:bg-muted hover:text-foreground"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onDelete}
        disabled={deleting}
        aria-label={`Xóa ${task.title}`}
        title="Xóa task"
        className="justify-self-end rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-40"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}
