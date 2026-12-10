import {
  useEffect,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  CheckCircle2,
  ChevronLeft,
  CalendarDays,
  CornerDownRight,
  Loader2,
  Trash2,
  UserRound,
  Share2,
} from "lucide-react";
import {
  BinaryStatusToggle,
  IdentityDot,
  IdentityOptionTag,
  IdentityTag,
  identityTone,
} from "@/components/task";
import { Combobox, type ComboboxOption } from "@/components/ui";
import { useTask } from "@/hooks/queries/use-tasks";
import {
  usePatchTask,
  useSetStatus,
  useCompleteTask,
  useAddSubtasks,
  useDeleteTask,
} from "@/hooks/queries/use-task-mutations";
import {
  useProjects,
  usePeople,
  useDepartments,
  useLabels,
} from "@/hooks/queries/use-masters";
import { useTaskDrawer } from "@/stores/task-drawer.store";
import { TaskComments } from "./task-comments";
import { ShareSheet } from "@/sections/sharing/share-sheet";
import { useTaskShareState } from "@/hooks/queries/use-sharing";
import {
  nextBinaryStatus,
  PRIORITY_META,
  PRIORITY_ORDER,
  labelColor,
  toBinaryStatus,
} from "@/lib/colors";
import { cn } from "@/lib/cn";
import { personComboboxOptions } from "@/lib/person-options";
import { projectDisplayName, projectSearchKeywords } from "@/lib/project-display";
import type { Priority, TaskTreeNode, TaskView } from "@/types/task";

function Dot({ color }: { color: string }) {
  return <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />;
}

const priorityOptions: ComboboxOption[] = PRIORITY_ORDER.map((p) => ({
  value: p,
  label: PRIORITY_META[p].label,
  icon: <Dot color={PRIORITY_META[p].color ?? "#9ca3af"} />,
}));

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-center gap-2 py-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Inline pill shown as a Combobox trigger inside the drawer. */
function PickerCell({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm hover:border-border hover:bg-muted">
      {children}
    </span>
  );
}

function SubtaskChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-transparent px-2 text-xs text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground">
      {children}
    </span>
  );
}

const DRAWER_WIDTH_KEY = "task-drawer-width";
const DEFAULT_DRAWER_WIDTH = 448;
const MIN_DRAWER_WIDTH = 420;
const MAX_DRAWER_WIDTH = 896;
const VIEWPORT_MARGIN = 48;

type SubtaskRow = { task: TaskTreeNode; depth: number };

function flattenSubtasks(items: TaskTreeNode[], depth = 0): SubtaskRow[] {
  return items.flatMap((item) => [
    { task: item, depth },
    ...flattenSubtasks(item.children ?? [], depth + 1),
  ]);
}

const clampDrawerWidth = (width: number) => {
  if (typeof window === "undefined") {
    return Math.min(MAX_DRAWER_WIDTH, Math.max(MIN_DRAWER_WIDTH, width));
  }
  const viewportMax = Math.max(320, window.innerWidth - VIEWPORT_MARGIN);
  const maxWidth = Math.min(MAX_DRAWER_WIDTH, viewportMax);
  const minWidth = Math.min(MIN_DRAWER_WIDTH, maxWidth);
  return Math.min(maxWidth, Math.max(minWidth, Math.round(width)));
};

const readStoredDrawerWidth = () => {
  if (typeof window === "undefined") return DEFAULT_DRAWER_WIDTH;
  const stored = Number(window.localStorage.getItem(DRAWER_WIDTH_KEY));
  return Number.isFinite(stored) ? clampDrawerWidth(stored) : DEFAULT_DRAWER_WIDTH;
};

export function TaskDrawer({ tasksForPersonSort = [] }: { tasksForPersonSort?: TaskView[] }) {
  const openId = useTaskDrawer((s) => s.openId);
  const close = useTaskDrawer((s) => s.close);
  const open = useTaskDrawer((s) => s.open);
  const [shown, setShown] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(readStoredDrawerWidth);
  const [shareOpen, setShareOpen] = useState(false);

  const { data: task, isLoading } = useTask(openId);
  const { data: shareState } = useTaskShareState(openId);
  const { data: projects } = useProjects();
  const { data: people } = usePeople();
  const { data: departments } = useDepartments();
  const { data: labels } = useLabels();

  const patch = usePatchTask();
  const setStatus = useSetStatus();
  const complete = useCompleteTask();
  const addSubtasks = useAddSubtasks();
  const deleteTask = useDeleteTask();

  const [subject, setSubject] = useState("");

  // slide-in: mount → next frame → translate to 0
  useEffect(() => {
    if (openId == null) {
      setShown(false);
      return;
    }
    const r = requestAnimationFrame(() => setShown(true));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(r);
      document.removeEventListener("keydown", onKey);
    };
  }, [openId, close]);

  if (openId == null) return null;

  const departmentById = new Map((departments ?? []).map((d) => [d.id, d]));
  const peopleById = new Map((people ?? []).map((p) => [p.id, p]));
  const projectById = new Map((projects ?? []).map((p) => [p.id, p]));
  const projectOptions: ComboboxOption[] =
    projects?.map((p) => {
      const tone = identityTone({ color: p.color, seed: `project:${p.id}:${p.name}` });
      return {
        value: p.id,
        label: projectDisplayName(p),
        keywords: projectSearchKeywords(p),
        icon: <IdentityDot tone={tone} />,
      };
    }) ?? [];
  const peopleOptions: ComboboxOption[] =
    personComboboxOptions({
      people,
      departmentById,
      tasks: tasksForPersonSort,
    });
  const deptOptions: ComboboxOption[] =
    departments?.map((d) => {
      const tone = identityTone({ color: d.color, seed: `department:${d.id}:${d.name}` });
      return {
        value: d.id,
        label: d.name,
        icon: <IdentityDot tone={tone} />,
        tag: <IdentityOptionTag label="Bộ phận" tone={tone} />,
      };
    }) ?? [];

  const setField = (p: Record<string, unknown>) =>
    task && patch.mutate({ id: task.id, patch: p });
  const setSubtaskField = (id: number, p: Record<string, unknown>) =>
    patch.mutate({ id, patch: p });

  // grow the title textarea to fit the full task name (runs on mount via the
  // ref callback — re-keyed per task — and on each keystroke)
  const autoSizeTitle = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };

  const handleDelete = () => {
    if (!task) return;
    const childText =
      task.subtasks.length > 0 ? ` và ${task.subtasks.length} việc con` : "";
    if (!confirm(`Xóa "${task.title}"${childText}?`)) return;
    deleteTask.mutate({ id: task.id }, { onSuccess: close });
  };
  const handleDeleteSubtask = (subtask: TaskView) => {
    const childText =
      subtask.subtasks.total > 0 ? ` và ${subtask.subtasks.total} việc con` : "";
    if (!confirm(`Xóa "${subtask.title}"${childText}?`)) return;
    deleteTask.mutate({ id: subtask.id });
  };

  const labelIds = new Set((task?.labels ?? []).map((l) => l.id));
  const labelAddOptions: ComboboxOption[] =
    labels
      ?.filter((l) => !labelIds.has(l.id))
      .map((l) => ({
        value: l.id,
        label: l.name,
        icon: <Dot color={labelColor(l.color).dot} />,
      })) ?? [];

  const startDate = task?.startAt ? task.startAt.slice(0, 10) : "";
  const dueDate = task?.dueAt ? task.dueAt.slice(0, 10) : "";
  const subtaskRows = task ? flattenSubtasks(task.subtasks) : [];
  const doneSubtasks = subtaskRows.filter(
    ({ task: st }) => st.statusCategory === "done",
  ).length;
  const subtaskProgress =
    subtaskRows.length > 0
      ? Math.round((doneSubtasks / subtaskRows.length) * 100)
      : 0;
  const ancestors = task?.ancestors ?? [];
  const parentTask = ancestors[ancestors.length - 1];
  const shareCount = new Set([
    ...(shareState?.recipients.map((recipient) => recipient.personId) ?? []),
    ...(shareState?.inherited.flatMap((rule) =>
      rule.recipients.map((recipient) => recipient.personId),
    ) ?? []),
  ]).size;
  const dateValueToIso = (value: string) =>
    value ? new Date(value + "T17:00:00+07:00").toISOString() : null;
  const openDatePicker = (id: string) => {
    const input = document.getElementById(id) as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!input) return;
    // Pre-scroll minimally: Chromium scrolls a date input's inner shadow field
    // into view ignoring preventScroll, so make it fully visible first.
    input.scrollIntoView({ block: "nearest", inline: "nearest" });
    input.focus({ preventScroll: true });
    try {
      input.showPicker?.();
    } catch {
      input.click();
    }
  };
  const drawerStyle = {
    width: `${drawerWidth}px`,
    maxWidth: "100vw",
  } satisfies CSSProperties;
  const resizeDrawer = (width: number) => {
    const nextWidth = clampDrawerWidth(width);
    setDrawerWidth(nextWidth);
    window.localStorage.setItem(DRAWER_WIDTH_KEY, String(nextWidth));
  };
  const beginResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";

    const onPointerMove = (moveEvent: PointerEvent) => {
      resizeDrawer(window.innerWidth - moveEvent.clientX);
    };
    const onPointerUp = () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  };

  return createPortal(
    <div className="fixed inset-0 z-40">
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity",
          shown ? "opacity-100" : "opacity-0",
        )}
        onClick={close}
      />
      <aside
        className={cn(
          "absolute right-0 top-0 flex h-full flex-col border-l border-border bg-card shadow-2xl transition-transform duration-200",
          shown ? "translate-x-0" : "translate-x-full",
        )}
        style={drawerStyle}
      >
        <div
          role="separator"
          aria-label="Kéo để đổi rộng sidebar"
          aria-orientation="vertical"
          tabIndex={0}
          title="Kéo để đổi rộng sidebar"
          onPointerDown={beginResize}
          onDoubleClick={() => resizeDrawer(DEFAULT_DRAWER_WIDTH)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              resizeDrawer(drawerWidth + 40);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              resizeDrawer(drawerWidth - 40);
            } else if (e.key === "Home") {
              e.preventDefault();
              resizeDrawer(DEFAULT_DRAWER_WIDTH);
            }
          }}
          className="group absolute left-0 top-0 hidden h-full w-3 -translate-x-full cursor-ew-resize touch-none items-center justify-center outline-none sm:flex"
        >
          <span className="h-12 w-0.5 rounded-full bg-border/80 transition-colors group-hover:bg-primary group-focus-visible:bg-primary" />
        </div>
        {/* header */}
        <div className="flex items-start gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            {task && ancestors.length > 0 && (
              <div className="mb-1.5 space-y-1">
                {parentTask && (
                  <button
                    type="button"
                    onClick={() => open(parentTask.id)}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <ChevronLeft size={14} />
                    Về task cha
                  </button>
                )}
                <div className="flex min-w-0 flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                  {ancestors.map((ancestor, index) => (
                    <span
                      key={ancestor.id}
                      className="inline-flex min-w-0 items-center gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => open(ancestor.id)}
                        className="max-w-[9rem] truncate rounded px-1 py-0.5 hover:bg-muted hover:text-foreground"
                        title={ancestor.title}
                      >
                        {index === 0 ? "Task chính" : ancestor.title}
                      </button>
                      <span className="text-muted-foreground/50">/</span>
                    </span>
                  ))}
                  <span className="min-w-0 truncate px-1 py-0.5" title={task.title}>
                    Đang mở
                  </span>
                </div>
              </div>
            )}
            {task && (
              <textarea
                ref={autoSizeTitle}
                defaultValue={task.title}
                key={task.id + task.title}
                rows={1}
                onInput={(e) => autoSizeTitle(e.currentTarget)}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== task.title) setField({ title: v });
                }}
                onKeyDown={(e) => {
                  // titles are single-string — Enter saves (blur), never inserts a newline
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                className="w-full resize-none break-words bg-transparent text-lg font-semibold leading-snug outline-none"
              />
            )}
            {isLoading && <div className="text-xs text-muted-foreground">Đang tải…</div>}
          </div>
          {task && (
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Chia sẻ task"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Share2 size={15} />
              <span className="hidden sm:inline">Chia sẻ</span>
              {shareCount > 0 && (
                <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">
                  {shareCount}
                </span>
              )}
            </button>
          )}
          <button
            onClick={close}
            aria-label="Đóng"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X size={18} />
          </button>
        </div>

        {/* body */}
        {!task ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2 className="animate-spin" size={20} />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 py-3">
            <div className="divide-y divide-border/60">
              <Field label="Trạng thái">
                <BinaryStatusToggle
                  status={task.statusCategory}
                  onClick={() =>
                    setStatus.mutate({
                      id: task.id,
                      status: nextBinaryStatus(task.statusCategory),
                    })
                  }
                  className="text-sm"
                />
              </Field>

              <Field label="Ưu tiên">
                <Combobox
                  title="Ưu tiên"
                  value={task.priority}
                  options={priorityOptions}
                  onChange={(v) => v && setField({ priority: v as Priority })}
                >
                  <PickerCell>
                    {PRIORITY_META[task.priority].color && (
                      <Dot color={PRIORITY_META[task.priority].color!} />
                    )}
                    {PRIORITY_META[task.priority].label}
                  </PickerCell>
                </Combobox>
              </Field>

              <Field label="Dự án">
                <Combobox
                  title="Dự án"
                  value={task.projectId}
                  options={projectOptions}
                  allowClear
                  placeholder="Tìm dự án…"
                  onChange={(v) => setField({ project: v })}
                >
                  <PickerCell>
                    <IdentityTag
                      label={
                        projectDisplayName(
                          task.projectId != null ? projectById.get(task.projectId) : null,
                        ) || task.projectName
                      }
                      tone={identityTone({
                        color: task.projectColor,
                        seed: `project:${task.projectId}:${task.projectName}`,
                      })}
                      empty="— Chọn dự án —"
                    />
                  </PickerCell>
                </Combobox>
              </Field>

              <Field label="Người">
                <Combobox
                  title="Người phụ trách"
                  value={task.assigneeId}
                  options={peopleOptions}
                  allowClear
                  placeholder="Tìm người…"
                  onChange={(v) => setField({ assignee: v })}
                >
                  <PickerCell>
                    <IdentityTag
                      label={task.assigneeName}
                      tone={identityTone({
                        color:
                          task.assigneeId != null
                            ? departmentById.get(peopleById.get(task.assigneeId)?.departmentId ?? -1)
                                ?.color
                            : null,
                        seed: `person:${task.assigneeId}:${task.assigneeName}`,
                      })}
                      hint={
                        task.assigneeId != null
                          ? departmentById.get(peopleById.get(task.assigneeId)?.departmentId ?? -1)
                              ?.name
                          : null
                      }
                      empty="— Chưa giao —"
                    />
                  </PickerCell>
                </Combobox>
              </Field>

              <Field label="Bộ phận">
                <Combobox
                  title="Bộ phận"
                  value={task.departmentId}
                  options={deptOptions}
                  allowClear
                  placeholder="Tìm bộ phận…"
                  onChange={(v) => setField({ department: v })}
                >
                  <PickerCell>
                    <IdentityTag
                      label={task.departmentName}
                      tone={identityTone({
                        color:
                          task.departmentId != null
                            ? departmentById.get(task.departmentId)?.color
                            : null,
                        seed: `department:${task.departmentId}:${task.departmentName}`,
                      })}
                      empty="—"
                    />
                  </PickerCell>
                </Combobox>
              </Field>

              <Field label="Bắt đầu">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setField({ startAt: dateValueToIso(e.target.value) })}
                  className="rounded-md border border-border bg-card px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </Field>

              <Field label="Hạn">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setField({ dueAt: dateValueToIso(e.target.value) })}
                  className="rounded-md border border-border bg-card px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </Field>

              <Field label="Nhãn">
                <div className="flex flex-wrap items-center gap-1">
                  {task.labels.map((l) => {
                    const c = labelColor(l.color);
                    return (
                      <button
                        key={l.id}
                        onClick={() =>
                          setField({
                            labels: task.labels.filter((x) => x.id !== l.id).map((x) => x.id),
                          })
                        }
                        title="Bỏ nhãn"
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium"
                        style={{ background: `color-mix(in srgb, ${c.dot} 13.33%, transparent)`, color: c.text }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.dot }} />
                        {l.name}
                        <X size={10} className="opacity-60" />
                      </button>
                    );
                  })}
                  <Combobox
                    title="Thêm nhãn"
                    value={null}
                    options={labelAddOptions}
                    placeholder="Thêm nhãn…"
                    onChange={(v) =>
                      v != null &&
                      setField({ labels: [...task.labels.map((x) => x.id), v] })
                    }
                  >
                    <span className="inline-flex items-center gap-1 rounded border border-dashed border-border px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted">
                      <Plus size={11} /> Nhãn
                    </span>
                  </Combobox>
                </div>
              </Field>
            </div>

            {/* description */}
            <div className="mt-3">
              <div className="mb-1 text-xs font-medium text-muted-foreground">Mô tả</div>
              <textarea
                key={task.id}
                defaultValue={task.description ?? ""}
                onBlur={(e) => {
                  const v = e.target.value;
                  if (v !== (task.description ?? "")) setField({ description: v || null });
                }}
                rows={3}
                placeholder="Thêm mô tả…"
                className="w-full rounded-md border border-border bg-card px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30"
              />
            </div>

            {/* subtasks */}
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Việc con {subtaskRows.length > 0 && `(${subtaskRows.length})`}
                </div>
                {subtaskRows.length > 0 && (
                  <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground">
                    <span className="shrink-0">
                      {doneSubtasks}/{subtaskRows.length}
                    </span>
                    <div className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-success"
                        style={{ width: `${subtaskProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                {subtaskRows.map(({ task: st, depth }) => (
                  (() => {
                    const isDone = toBinaryStatus(st.statusCategory) === "done";
                    const assignee = st.assigneeId != null ? peopleById.get(st.assigneeId) : undefined;
                    const assigneeDepartment =
                      assignee?.departmentId != null
                        ? departmentById.get(assignee.departmentId)
                        : undefined;
                    const assigneeTone = identityTone({
                      color: assigneeDepartment?.color,
                      seed: `person:${st.assigneeId}:${st.assigneeName}`,
                    });
                    const dueDate = st.dueAt ? st.dueAt.slice(0, 10) : null;
                    return (
                  <div
                    key={st.id}
                    className={cn(
                      "group grid min-w-0 grid-cols-[minmax(0,1fr)_1.75rem] items-start gap-x-2 gap-y-1 border-b border-l-2 border-border/70 px-2.5 py-2.5 text-sm transition-colors last:border-b-0",
                      isDone
                        ? "border-l-[var(--status-done)] bg-[color-mix(in_srgb,var(--status-done)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--status-done)_12%,transparent)]"
                        : "border-l-[var(--status-not-started)] bg-[color-mix(in_srgb,var(--status-not-started)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--status-not-started)_10%,transparent)]",
                    )}
                  >
                    <div
                      className="min-w-0 space-y-1"
                      style={{ paddingLeft: Math.min(depth, 6) * 18 }}
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        <BinaryStatusToggle
                          status={st.statusCategory}
                          onClick={() =>
                            setStatus.mutate({
                              id: st.id,
                              status: nextBinaryStatus(st.statusCategory),
                            })
                          }
                          className="shrink-0"
                        />

                        {depth > 0 && (
                          <CornerDownRight
                            size={14}
                            className="mt-0.5 shrink-0 text-muted-foreground/50"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => open(st.id)}
                          className="min-w-0 flex-1 text-left font-medium leading-snug text-foreground hover:text-primary hover:underline"
                        >
                          <span className="block break-words">{st.title}</span>
                        </button>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 pl-7 text-xs text-muted-foreground">
                        <Combobox
                          title="PIC việc con"
                          value={st.assigneeId}
                          options={peopleOptions}
                          allowClear
                          placeholder="Tìm PIC..."
                          onChange={(v) => setSubtaskField(st.id, { assignee: v })}
                        >
                          <SubtaskChip>
                            <span
                              className={cn(
                                "inline-flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium",
                                !st.assigneeName &&
                                  "border-muted bg-muted/50 text-muted-foreground",
                              )}
                              style={
                                st.assigneeName
                                  ? ({
                                      background: assigneeTone.bg,
                                      color: assigneeTone.text,
                                      borderColor: `color-mix(in srgb, ${assigneeTone.dot} 32%, transparent)`,
                                    } satisfies CSSProperties)
                                  : undefined
                              }
                            >
                              <UserRound
                                size={13}
                                className="shrink-0"
                                style={st.assigneeName ? { color: assigneeTone.dot } : undefined}
                              />
                              <span className="truncate">{st.assigneeName ?? "PIC"}</span>
                            </span>
                          </SubtaskChip>
                        </Combobox>

                        {(() => {
                          const inputId = `subtask-due-${st.id}`;
                          return (
                            // relative wrapper: the hidden date input overlays
                            // the button so the native picker anchors here.
                            <span className="relative inline-flex">
                              <button
                                type="button"
                                onClick={() => openDatePicker(inputId)}
                                className={cn(
                                  "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                                  dueDate
                                    ? "border-warning/30 bg-warning/10 text-warning hover:bg-warning/15"
                                    : "border-transparent bg-muted/40 text-muted-foreground hover:border-border hover:bg-card hover:text-foreground",
                                )}
                              >
                                <CalendarDays size={13} className="shrink-0" />
                                <span>{dueDate ? `Hạn ${dueDate}` : "Chưa có hạn"}</span>
                              </button>
                              <input
                                id={inputId}
                                type="date"
                                aria-label={`Deadline ${st.title}`}
                                value={st.dueAt ? st.dueAt.slice(0, 10) : ""}
                                onChange={(e) =>
                                  setSubtaskField(st.id, { dueAt: dateValueToIso(e.target.value) })
                                }
                                className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
                                tabIndex={-1}
                              />
                            </span>
                          );
                        })()}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteSubtask(st)}
                      disabled={deleteTask.isPending}
                      aria-label={`Xóa ${st.title}`}
                      title="Xóa việc con"
                      className="col-start-2 row-start-1 justify-self-end rounded p-1 text-muted-foreground opacity-70 transition-colors hover:bg-destructive/10 hover:text-destructive hover:opacity-100 focus-visible:opacity-100 disabled:opacity-40 sm:col-start-auto sm:row-start-auto sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                    );
                  })()
                ))}
              </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const s = subject.trim();
                    if (!s) return;
                    addSubtasks.mutate({ id: task.id, subjects: [s] });
                    setSubject("");
                  }}
                  className="mt-1.5 flex items-center gap-1.5"
                >
                  <Plus size={14} className="text-muted-foreground" />
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Thêm việc con… (Enter)"
                    className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  />
                </form>
              </div>

            {/* comments (notes thread) — keyed per task so the unsent new-note
                draft resets on task switch (matches the keyed description field);
                without it the draft would post against the wrong task */}
            <TaskComments key={task.id} taskId={task.id} comments={task.comments} />
          </div>
        )}

        {/* actions */}
        {task && (
          <div className="flex gap-2 border-t border-border px-4 py-3">
            <button
              onClick={() => complete.mutate({ id: task.id })}
              disabled={task.statusCategory === "done"}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-success/10 px-3 py-2 text-sm font-medium text-success transition-colors hover:bg-success/20 disabled:opacity-40"
            >
              <CheckCircle2 size={15} /> Hoàn tất
            </button>
            <button
              onClick={handleDelete}
              disabled={deleteTask.isPending}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-destructive/30 px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-40"
            >
              <Trash2 size={15} /> Xóa
            </button>
          </div>
        )}
      </aside>
      {task && (
        <ShareSheet
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          task={task}
          people={people ?? []}
        />
      )}
    </div>,
    document.body,
  );
}
