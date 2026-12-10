import type { TaskView } from "@/types/task";

/**
 * Manual order comparator — `sortOrder` asc, then newest first. Byte-identical
 * to the server's default `orderBy` (api/services/tasks.ts listTasks:
 * `[asc(sortOrder), desc(createdAt)]`). Still used by KanbanView columns; the
 * List view orders by recent activity instead (see `groupByParent`).
 */
export const bySort = (a: TaskView, b: TaskView): number =>
  (a.sortOrder ?? 1000) - (b.sortOrder ?? 1000) ||
  (b.createdAt ?? "").localeCompare(a.createdAt ?? "");

/**
 * Latest activity of a single task: the more recent of its creation and
 * last-update time. `updatedAt` is usually >= `createdAt`, but imported rows
 * can carry a historical `createdAt`, so take the max of both. ISO-8601 strings
 * compare correctly as plain strings.
 */
export const lastActivity = (t: TaskView): string => {
  const created = t.createdAt ?? "";
  const updated = t.updatedAt ?? "";
  return updated > created ? updated : created;
};

export interface TaskNode {
  task: TaskView;
  /** descendant tasks present in the current (filtered) row set */
  children: TaskNode[];
  /** a subtask whose parent is NOT in the row set (filtered/truncated away) */
  isOrphan: boolean;
}

/**
 * Group a flat task list into a multi-level tree in O(n). A child whose parent
 * is absent from the set surfaces at root as an orphan so nothing silently
 * vanishes under a filter; the UI shows a "↳ thuộc …" breadcrumb.
 *
 * Ordering: groups (and their children) are sorted by the most recent activity
 * of the whole subtree — the latest create/update of the parent OR any
 * descendant — newest first, so a group bubbles up when any subtask is touched.
 * Ties fall back to newest creation, then id, for a stable order.
 */
export function groupByParent(rows: TaskView[]): TaskNode[] {
  const nodeById = new Map<number, TaskNode>();
  for (const r of rows)
    nodeById.set(r.id, { task: r, children: [], isOrphan: false });

  const roots: TaskNode[] = [];
  for (const r of rows) {
    const node = nodeById.get(r.id)!;
    if (r.parentTaskId == null) {
      roots.push(node);
    } else if (nodeById.has(r.parentTaskId)) {
      nodeById.get(r.parentTaskId)!.children.push(node);
    } else {
      node.isOrphan = true;
      roots.push(node);
    }
  }

  // Newest-activity first; `key` is the subtree's latest activity timestamp.
  const byActivity = (
    a: { key: string; task: TaskView },
    b: { key: string; task: TaskView },
  ): number =>
    b.key.localeCompare(a.key) ||
    (b.task.createdAt ?? "").localeCompare(a.task.createdAt ?? "") ||
    b.task.id - a.task.id;

  const decorate = (
    node: TaskNode,
  ): { node: TaskNode; key: string; task: TaskView } => {
    const kids = node.children.map(decorate).sort(byActivity);
    let key = lastActivity(node.task);
    for (const k of kids) if (k.key > key) key = k.key;
    return { node: { ...node, children: kids.map((k) => k.node) }, key, task: node.task };
  };

  return roots.map(decorate).sort(byActivity).map((d) => d.node);
}
