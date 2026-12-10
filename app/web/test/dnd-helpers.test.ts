import { describe, it, expect } from "vitest";
import {
  dropIntentFromRects,
  midpointSortOrder,
  planReorder,
  getProjection,
  type FlatRow,
} from "@/lib/dnd-helpers";

describe("midpointSortOrder", () => {
  it("returns a gap when both neighbours are absent", () => {
    expect(midpointSortOrder(null, null)).toBe(1000);
  });
  it("places before the first / after the last", () => {
    expect(midpointSortOrder(null, 500)).toBe(-500);
    expect(midpointSortOrder(500, null)).toBe(1500);
  });
  it("returns an integer midpoint", () => {
    expect(midpointSortOrder(1000, 2000)).toBe(1500);
  });
  it("returns null when there is no integer room (forces a renumber)", () => {
    expect(midpointSortOrder(1000, 1001)).toBeNull();
    expect(midpointSortOrder(1000, 1000)).toBeNull();
  });
});

describe("planReorder", () => {
  it("emits a single midpoint update when there is room", () => {
    const ordered = [
      { id: 1, sortOrder: 1000 },
      { id: 9, sortOrder: 1000 }, // moved here, between 1000 and 3000
      { id: 2, sortOrder: 3000 },
    ];
    const plan = planReorder(ordered, 9);
    expect(plan).toEqual([{ id: 9, sortOrder: 2000 }]);
  });

  it("renumbers the whole group on gap exhaustion — never a fractional value", () => {
    const ordered = [
      { id: 1, sortOrder: 1000 },
      { id: 9, sortOrder: 1000 }, // between 1000 and 1001 → no room
      { id: 2, sortOrder: 1001 },
    ];
    const plan = planReorder(ordered, 9);
    expect(plan).toEqual([
      { id: 1, sortOrder: 1000 },
      { id: 9, sortOrder: 2000 },
      { id: 2, sortOrder: 3000 },
    ]);
    expect(plan.every((p) => Number.isInteger(p.sortOrder))).toBe(true);
  });
});

describe("dropIntentFromRects", () => {
  it("uses the target row middle band as the only inside zone", () => {
    const over = { top: 100, height: 50 };
    expect(dropIntentFromRects({ top: 90, height: 10 }, over)).toBe("before");
    expect(dropIntentFromRects({ top: 118, height: 20 }, over)).toBe("inside");
    expect(dropIntentFromRects({ top: 145, height: 20 }, over)).toBe("after");
  });
});

describe("getProjection (explicit drop intent tree)", () => {
  const rows: FlatRow[] = [
    { id: 1, parentTaskId: null, depth: 0, hasChildren: false },
    { id: 2, parentTaskId: null, depth: 0, hasChildren: false },
    { id: 3, parentTaskId: null, depth: 0, hasChildren: true },
  ];

  it("keeps the current parent when dropped before or after a row", () => {
    expect(getProjection(rows, 2, 1, "before")).toEqual({
      depth: 0,
      parentId: null,
    });
    expect(getProjection(rows, 2, 3, "after")).toEqual({
      depth: 0,
      parentId: null,
    });
  });

  it("nests a row only when dropped inside the target row", () => {
    const p = getProjection(rows, 2, 1, "inside");
    expect(p).toEqual({ depth: 1, parentId: 1 });
  });

  it("does not promote a subtask from before or after intent", () => {
    const tree: FlatRow[] = [
      { id: 10, parentTaskId: null, depth: 0, hasChildren: true },
      { id: 11, parentTaskId: 10, depth: 1, hasChildren: false },
    ];
    expect(getProjection(tree, 11, 10, "before")).toEqual({
      depth: 1,
      parentId: 10,
    });
    expect(getProjection(tree, 11, 10, "after")).toEqual({
      depth: 1,
      parentId: 10,
    });
  });

  it("allows moving a branch inside another non-descendant task", () => {
    const p = getProjection(rows, 3, 1, "inside");
    expect(p).toEqual({ depth: 1, parentId: 1 });
  });

  it("does not let a parent drop inside its visible descendant", () => {
    const tree: FlatRow[] = [
      { id: 10, parentTaskId: null, depth: 0, hasChildren: true },
      { id: 11, parentTaskId: 10, depth: 1, hasChildren: false },
    ];
    const p = getProjection(tree, 10, 11, "inside");
    expect(p).toEqual({ depth: 0, parentId: null });
  });

  it("does not let a row drop inside itself", () => {
    expect(getProjection(rows, 2, 2, "inside")).toEqual({
      depth: 0,
      parentId: null,
    });
  });

  it("can attach under a subtask for deeper nesting when inside is explicit", () => {
    const tree: FlatRow[] = [
      { id: 10, parentTaskId: null, depth: 0, hasChildren: true },
      { id: 11, parentTaskId: 10, depth: 1, hasChildren: false },
      { id: 20, parentTaskId: null, depth: 0, hasChildren: false },
    ];
    const p = getProjection(tree, 20, 11, "inside");
    expect(p).toEqual({ depth: 2, parentId: 11 });
  });
});
