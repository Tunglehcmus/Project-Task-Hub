import { describe, it, expect } from "vitest";
import { computeInheritedFilters, type InheritKey } from "@/lib/quick-inherit";
import type { ParsedQuickAdd } from "@/lib/quick-add";
import type { TaskFilters } from "@/hooks/use-filters";

const P = (o: Partial<ParsedQuickAdd>): ParsedQuickAdd =>
  ({ title: "t", labels: [], chips: [], ...o }) as ParsedQuickAdd;
const masters = {
  projects: [{ id: 7, name: "Alpha" }],
  people: [{ id: 3, name: "An" }],
  departments: [{ id: 5, name: "Ops" }],
} as unknown as Parameters<typeof computeInheritedFilters>[3];
const none = new Set<InheritKey>();

describe("computeInheritedFilters", () => {
  it("inherits every active dimension when nothing is typed", () => {
    const f: TaskFilters = {
      projectId: 7,
      assigneeId: 3,
      departmentId: 5,
      label: "Revenue",
    };
    const res = computeInheritedFilters(P({}), f, none, masters);
    expect(res.map((r) => r.key)).toEqual([
      "project",
      "assignee",
      "department",
      "label",
    ]);
    expect(res.find((r) => r.key === "project")?.value).toBe(7);
    expect(res.find((r) => r.key === "label")?.value).toBe("Revenue");
  });

  it("an explicit token wins over the filter for that dimension", () => {
    const f: TaskFilters = { projectId: 7, assigneeId: 3 };
    const res = computeInheritedFilters(P({ project: "Beta" }), f, none, masters);
    expect(res.map((r) => r.key)).toEqual(["assignee"]);
  });

  it("a suppressed dimension is dropped", () => {
    const f: TaskFilters = { projectId: 7, assigneeId: 3 };
    const res = computeInheritedFilters(
      P({}),
      f,
      new Set<InheritKey>(["assignee"]),
      masters,
    );
    expect(res.map((r) => r.key)).toEqual(["project"]);
  });

  it("does not duplicate a label already typed (case-insensitive)", () => {
    const f: TaskFilters = { label: "Revenue" };
    const res = computeInheritedFilters(P({ labels: ["revenue"] }), f, none, masters);
    expect(res).toHaveLength(0);
  });

  it("skips an id that isn't in the master cache", () => {
    const f: TaskFilters = { projectId: 999 };
    expect(computeInheritedFilters(P({}), f, none, masters)).toHaveLength(0);
  });

  it("ignores status/overdue filters (only project/person/dept/label inherit)", () => {
    const f: TaskFilters = { status: "done", filter: "overdue" };
    expect(computeInheritedFilters(P({}), f, none, masters)).toHaveLength(0);
  });
});
