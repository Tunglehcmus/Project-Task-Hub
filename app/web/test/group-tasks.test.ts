import { describe, it, expect } from "vitest";
import { bySort, groupByParent, lastActivity } from "@/lib/group-tasks";
import type { TaskView } from "@/types/task";

const t = (
  id: number,
  parentTaskId: number | null,
  sortOrder = 1000,
  createdAt = "2026-06-13T00:00:00Z",
  subtasks = { total: 0, done: 0 },
  updatedAt = createdAt,
): TaskView =>
  ({ id, parentTaskId, sortOrder, createdAt, updatedAt, subtasks }) as unknown as TaskView;

describe("bySort", () => {
  it("orders by sortOrder asc, then createdAt desc (newest first)", () => {
    const rows = [
      t(1, null, 30, "2026-01-01T00:00:00Z"),
      t(2, null, 10, "2026-01-01T00:00:00Z"),
      t(3, null, 10, "2026-02-01T00:00:00Z"),
    ];
    const ids = rows.slice().sort(bySort).map((r) => r.id);
    expect(ids).toEqual([3, 2, 1]); // 10(newer)=3, 10(older)=2, 30=1
  });
});

describe("lastActivity", () => {
  it("takes the more recent of createdAt and updatedAt", () => {
    expect(lastActivity(t(1, null, 1000, "2026-01-01T00:00:00Z", undefined, "2026-05-01T00:00:00Z"))).toBe("2026-05-01T00:00:00Z");
    // historical createdAt newer than a never-updated row: still returns createdAt
    expect(lastActivity(t(2, null, 1000, "2026-05-01T00:00:00Z", undefined, "2026-01-01T00:00:00Z"))).toBe("2026-05-01T00:00:00Z");
  });
});

describe("groupByParent", () => {
  it("nests children under their parent (both levels present)", () => {
    const rows = [
      t(10, null, 20, "2026-01-01T00:00:00Z", { total: 2, done: 1 }),
      t(11, 10, 30),
      t(12, 10, 10),
      t(20, null, 10),
    ];
    const nodes = groupByParent(rows);
    const parent = nodes.find((n) => n.task.id === 10)!;
    expect(parent.children.map((c) => c.task.id).sort()).toEqual([11, 12]);
    expect(parent.isOrphan).toBe(false);
  });

  it("orders root groups by newest activity (updatedAt) first", () => {
    const rows = [
      t(1, null, 1000, "2026-01-01T00:00:00Z", undefined, "2026-01-01T00:00:00Z"),
      t(2, null, 1000, "2026-01-01T00:00:00Z", undefined, "2026-06-01T00:00:00Z"),
      t(3, null, 1000, "2026-01-01T00:00:00Z", undefined, "2026-03-01T00:00:00Z"),
    ];
    expect(groupByParent(rows).map((n) => n.task.id)).toEqual([2, 3, 1]);
  });

  it("bubbles a group to the top when ANY subtask was touched recently", () => {
    const rows = [
      // group A: parent old, but a subtask updated very recently
      t(1, null, 1000, "2026-01-01T00:00:00Z", { total: 1, done: 0 }, "2026-01-01T00:00:00Z"),
      t(3, 1, 1000, "2026-01-01T00:00:00Z", undefined, "2026-06-30T00:00:00Z"),
      // group B: parent itself somewhat recent, no recent subtask
      t(2, null, 1000, "2026-02-01T00:00:00Z", undefined, "2026-02-01T00:00:00Z"),
    ];
    const nodes = groupByParent(rows);
    expect(nodes.map((n) => n.task.id)).toEqual([1, 2]); // A first, driven by subtask 3
  });

  it("orders children within a group by newest activity too", () => {
    const rows = [
      t(10, null),
      t(11, 10, 1000, "2026-01-01T00:00:00Z", undefined, "2026-01-01T00:00:00Z"),
      t(12, 10, 1000, "2026-01-01T00:00:00Z", undefined, "2026-06-01T00:00:00Z"),
    ];
    const parent = groupByParent(rows)[0];
    expect(parent.children.map((c) => c.task.id)).toEqual([12, 11]);
  });

  it("surfaces a child whose parent is absent as an orphan at root", () => {
    const rows = [t(1, null), t(99, 50)]; // parent 50 not present
    const nodes = groupByParent(rows);
    const orphan = nodes.find((n) => n.task.id === 99)!;
    expect(orphan.isOrphan).toBe(true);
    expect(orphan.children).toHaveLength(0);
  });

  it("keeps nested descendants under their direct parent", () => {
    const rows = [t(10, null), t(11, 10), t(12, 11)];
    const nodes = groupByParent(rows);
    expect(nodes[0].task.id).toBe(10);
    expect(nodes[0].children[0].task.id).toBe(11);
    expect(nodes[0].children[0].children[0].task.id).toBe(12);
  });

  it("returns no children when a parent's subtasks are filtered out", () => {
    const rows = [t(10, null, 1000, "z", { total: 3, done: 0 })]; // children not in set
    const nodes = groupByParent(rows);
    expect(nodes[0].children).toHaveLength(0);
    expect(nodes[0].task.subtasks.total).toBe(3); // rollup still whole-tree
  });
});
