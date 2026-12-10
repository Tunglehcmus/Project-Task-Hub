import { useMemo, useState } from "react";
import {
  DndContext,
  closestCenter,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useBoardSensors } from "@/lib/dnd-sensors";
import type { TaskView } from "@/types/task";
import { groupByParent } from "@/lib/group-tasks";
import {
  dropIntentFromRects,
  getProjection,
  planReorder,
  type DropIntent,
  type FlatRow,
} from "@/lib/dnd-helpers";
import {
  IdentityDot,
  identityTone,
} from "@/components/task";
import {
  useDeleteTask,
  usePatchTask,
  useReorderTasks,
  useReparentTask,
  useSetStatus,
} from "@/hooks/queries/use-task-mutations";
import { useDepartments, useProjects, usePeople } from "@/hooks/queries/use-masters";
import type { ComboboxOption } from "@/components/ui";
import { personComboboxOptions } from "@/lib/person-options";
import { projectDisplayName, projectSearchKeywords } from "@/lib/project-display";
import {
  ROW_GRID,
  SortableTaskRow,
  type Row,
} from "../components/sortable-task-row";

export function ListView({ tasks }: { tasks: TaskView[] }) {
  const setStatus = useSetStatus();
  const reorder = useReorderTasks();
  const reparent = useReparentTask();
  const patch = usePatchTask();
  const deleteTask = useDeleteTask();
  const { data: projects } = useProjects();
  const { data: people } = usePeople();
  const { data: departments } = useDepartments();
  const departmentById = useMemo(
    () => new Map((departments ?? []).map((d) => [d.id, d])),
    [departments],
  );
  const projectOptions = useMemo<ComboboxOption[]>(
    () =>
      projects?.map((p) => {
        const tone = identityTone({ color: p.color, seed: `project:${p.id}:${p.name}` });
        return {
          value: p.id,
          label: projectDisplayName(p),
          keywords: projectSearchKeywords(p),
          icon: <IdentityDot tone={tone} />,
        };
      }) ?? [],
    [projects],
  );
  const peopleOptions = useMemo<ComboboxOption[]>(
    () =>
      personComboboxOptions({
        people,
        departmentById,
        tasks,
      }),
    [people, departmentById, tasks],
  );
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [activeId, setActiveId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    overId: number;
    intent: DropIntent;
  } | null>(null);

  const nodes = useMemo(() => groupByParent(tasks), [tasks]);

  // visible rows in render order (root, then recursive children unless collapsed)
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const pushNode = (n: (typeof nodes)[number], depth: number) => {
      const isCollapsed = collapsed.has(n.task.id);
      const rowDepth = n.isOrphan ? Math.max(1, depth) : depth;
      out.push({
        task: n.task,
        depth: rowDepth,
        isOrphan: n.isOrphan,
        hasChildrenInView: n.children.length > 0,
        collapsed: isCollapsed,
      });
      if (!isCollapsed) {
        for (const child of n.children) pushNode(child, rowDepth + 1);
      }
    };
    for (const n of nodes) pushNode(n, 0);
    return out;
  }, [nodes, collapsed]);

  const flatRows = useMemo<FlatRow[]>(
    () =>
      rows.map((r) => ({
        id: r.task.id,
        parentTaskId: r.task.parentTaskId ?? null,
        depth: r.depth,
        hasChildren: r.task.subtasks.total > 0,
      })),
    [rows],
  );

  // Mouse: drag after 5px. Touch: long-press 250ms on the grip (swipe = scroll).
  const sensors = useBoardSensors(sortableKeyboardCoordinates);

  const toggle = (id: number) =>
    setCollapsed((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const onDelete = (task: TaskView) => {
    const childText =
      task.subtasks.total > 0 ? ` và ${task.subtasks.total} việc con` : "";
    if (!confirm(`Xóa "${task.title}"${childText}?`)) return;
    deleteTask.mutate({ id: task.id });
  };

  const intentFromEvent = (e: DragMoveEvent | DragEndEvent): DropIntent | null => {
    if (!e.over) return null;
    const activeRect =
      e.active.rect.current.translated ?? e.active.rect.current.initial;
    if (!activeRect) return null;
    return dropIntentFromRects(activeRect, e.over.rect);
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(Number(e.active.id));
  const onDragMove = (e: DragMoveEvent) => {
    if (!e.over) {
      setDropTarget(null);
      return;
    }
    const overId = Number(e.over.id);
    const intent = intentFromEvent(e);
    setDropTarget(intent ? { overId, intent } : null);
  };
  const reset = () => {
    setActiveId(null);
    setDropTarget(null);
  };

  const onDragEnd = (e: DragEndEvent) => {
    const id = Number(e.active.id);
    const overId = e.over ? Number(e.over.id) : null;
    const intent =
      dropTarget?.overId === overId ? dropTarget.intent : intentFromEvent(e);
    reset();
    if (overId == null || intent == null) return;

    const proj = getProjection(flatRows, id, overId, intent);
    const active = tasks.find((t) => t.id === id);
    const over = tasks.find((t) => t.id === overId);
    if (!active) return;
    const currentParent = active.parentTaskId ?? null;

    // parent changes are explicit: only dropping in the middle of a target row
    // makes the dragged task a child of that target.
    if (intent === "inside" && proj.parentId !== currentParent) {
      const newSiblings = rows
        .map((r) => r.task)
        .filter((t) => t.id !== id && (t.parentTaskId ?? null) === proj.parentId)
        .map((t) => ({ id: t.id, sortOrder: t.sortOrder }));
      const plan = planReorder(
        [...newSiblings, { id, sortOrder: active.sortOrder }],
        id,
      );
      reparent.mutate({ id, parentTaskId: proj.parentId });
      if (plan.length) reorder.mutate(plan);
      return;
    }
    if (overId === id || intent === "inside" || !over) return;

    // Pure reorder only within the unchanged sibling group. Dropping above/below
    // a row from another parent is ignored so tree level never changes by accident.
    const overParent = over.parentTaskId ?? null;
    if (overParent !== currentParent) return;
    const siblings = rows
      .map((r) => r.task)
      .filter((t) => (t.parentTaskId ?? null) === currentParent);
    const from = siblings.findIndex((t) => t.id === id);
    const to = siblings.findIndex((t) => t.id === overId);
    if (from < 0 || to < 0) return;
    const withoutActive = siblings.filter((t) => t.id !== id);
    const targetIndex = withoutActive.findIndex((t) => t.id === overId);
    if (targetIndex < 0) return;
    const insertAt = intent === "after" ? targetIndex + 1 : targetIndex;
    const movedOrder = withoutActive.slice();
    movedOrder.splice(insertAt, 0, active);
    const plan = planReorder(
      movedOrder.map((t) => ({ id: t.id, sortOrder: t.sortOrder })),
      id,
    );
    if (plan.length) reorder.mutate(plan);
  };

  return (
    <div className="flex min-w-0 max-w-full flex-col overflow-hidden rounded-xl border border-border bg-card lg:min-h-0 lg:flex-1">
      {/* lg+: fixed-height card with its own vertical+horizontal scroll. Below lg
          the card grows to its natural height (rows flow inline) and only scrolls
          horizontally for the wide grid — the page scrolls via `main`. */}
      <div className="overflow-auto lg:min-h-0 lg:flex-1 lg:overscroll-contain">
        {/* Keep row actions in the last grid lane even when the date cell is empty. */}
        <div className="min-w-[82rem] [&>.group>:last-child]:col-start-10">
          <div
            className={`${ROW_GRID} sticky top-0 z-20 border-b border-border bg-muted px-3 py-2 text-xs font-medium text-muted-foreground`}
          >
            <span />
            <span>Trạng thái</span>
            <span>Tiêu đề</span>
            <span>Ưu tiên</span>
            <span>Nhãn</span>
            <span>Dự án</span>
            <span>Người</span>
            <span>Bắt đầu</span>
            <span>Hạn</span>
            <span />
          </div>

          {rows.length === 0 ? (
            <div className="px-3 py-10 text-center text-sm text-muted-foreground">
              Không có task khớp bộ lọc.
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={onDragStart}
              onDragMove={onDragMove}
              onDragEnd={onDragEnd}
              onDragCancel={reset}
            >
              <SortableContext
                items={rows.map((r) => r.task.id)}
                strategy={verticalListSortingStrategy}
              >
                {rows.map((r) => (
                  <SortableTaskRow
                    key={r.task.id}
                    row={r}
                    dragging={activeId === r.task.id}
                    dropIntent={
                      activeId != null &&
                      activeId !== r.task.id &&
                      dropTarget?.overId === r.task.id
                        ? dropTarget.intent
                        : null
                    }
                    onToggle={() => toggle(r.task.id)}
                    onStatus={(s) =>
                      setStatus.mutate({ id: r.task.id, status: s })
                    }
                    onPromote={() =>
                      reparent.mutate({ id: r.task.id, parentTaskId: null })
                    }
                    onPatch={(p) => patch.mutate({ id: r.task.id, patch: p })}
                    onDelete={() => onDelete(r.task)}
                    deleting={deleteTask.isPending}
                    projectOptions={projectOptions}
                    peopleOptions={peopleOptions}
                  />
                ))}
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>
    </div>
  );
}
