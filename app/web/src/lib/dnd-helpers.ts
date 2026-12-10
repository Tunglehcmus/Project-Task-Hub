export interface ReorderItem {
  id: number;
  sortOrder: number;
}

const GAP = 1000;

/**
 * Integer sortOrder to place an item between `prev` and `next` neighbours.
 * Returns null when there is no integer room (gap exhausted) — the caller must
 * then renumber the whole sibling group instead of sending a fractional value
 * (the column + the reorder Zod schema are INTEGER-only).
 */
export function midpointSortOrder(
  prev: number | null,
  next: number | null,
): number | null {
  if (prev == null && next == null) return GAP;
  if (prev == null) return (next as number) - GAP; // moved to front
  if (next == null) return prev + GAP; // moved to end
  if (next - prev <= 1) return null; // no integer between them
  return Math.floor((prev + next) / 2);
}

/**
 * Given a sibling group already in its NEW visual order and the id that moved,
 * return the minimal sortOrder writes: a single midpoint update when there's
 * integer room, otherwise a full even-spaced renumber of the group. The result
 * doubles as both the API batch payload and the optimistic delta set.
 */
export function planReorder(
  ordered: ReorderItem[],
  movedId: number,
): ReorderItem[] {
  const i = ordered.findIndex((x) => x.id === movedId);
  if (i < 0) return [];
  const prev = i > 0 ? ordered[i - 1].sortOrder : null;
  const next = i < ordered.length - 1 ? ordered[i + 1].sortOrder : null;
  const mid = midpointSortOrder(prev, next);
  if (mid != null) return [{ id: movedId, sortOrder: mid }];
  return ordered.map((x, idx) => ({ id: x.id, sortOrder: (idx + 1) * GAP }));
}

/* ---------------- multi-level drag-tree projection ---------------- */

export interface FlatRow {
  id: number;
  parentTaskId: number | null;
  depth: number;
  hasChildren: boolean;
}
export interface Projection {
  depth: number;
  parentId: number | null;
}
export type DropIntent = "before" | "inside" | "after";

interface VerticalRect {
  top: number;
  height: number;
}

export function dropIntentFromRects(
  activeRect: VerticalRect,
  overRect: VerticalRect,
): DropIntent {
  const center = activeRect.top + activeRect.height / 2;
  const upper = overRect.top + overRect.height * 0.28;
  const lower = overRect.top + overRect.height * 0.72;
  if (center < upper) return "before";
  if (center > lower) return "after";
  return "inside";
}

function isVisibleDescendant(items: FlatRow[], activeIndex: number, overIndex: number) {
  if (overIndex <= activeIndex) return false;
  const activeDepth = items[activeIndex].depth;
  for (let i = activeIndex + 1; i < items.length; i += 1) {
    if (items[i].depth <= activeDepth) return false;
    if (i === overIndex) return true;
  }
  return false;
}

/**
 * Where would the dragged row land in the visible multi-level tree?
 * Parent changes are explicit: only the middle "inside" zone of a target row
 * can make the dragged row a child of that target. Before/after zones preserve
 * the current parent and are handled as sibling reorder only.
 */
export function getProjection(
  items: FlatRow[],
  activeId: number,
  overId: number,
  intent: DropIntent,
): Projection {
  const overIndex = items.findIndex((i) => i.id === overId);
  const activeIndex = items.findIndex((i) => i.id === activeId);
  if (overIndex < 0 || activeIndex < 0) return { depth: 0, parentId: null };

  const active = items[activeIndex];
  const current = { depth: active.depth, parentId: active.parentTaskId };

  if (
    intent !== "inside" ||
    activeId === overId ||
    isVisibleDescendant(items, activeIndex, overIndex)
  ) {
    return current;
  }

  const over = items[overIndex];
  return { depth: over.depth + 1, parentId: over.id };
}
