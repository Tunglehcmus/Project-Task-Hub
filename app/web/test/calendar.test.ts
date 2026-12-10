import { describe, it, expect } from "vitest";
import { monthMatrix, bucketTasksByDay, localKeyOf } from "@/lib/calendar";
import type { TaskView } from "@/types/task";

describe("monthMatrix", () => {
  it("returns 42 Monday-first cells covering the month", () => {
    // June 2026: 1st is a Monday
    const cells = monthMatrix(2026, 5);
    expect(cells).toHaveLength(42);
    expect(cells[0].date.getDay()).toBe(1); // Monday
    expect(cells[0].inMonth).toBe(true);
    expect(cells[0].date.getDate()).toBe(1);
    const inMonth = cells.filter((c) => c.inMonth);
    expect(inMonth).toHaveLength(30); // June has 30 days
  });

  it("includes leading days from the previous month when the 1st isn't Monday", () => {
    // July 2026: 1st is a Wednesday → 2 leading days (Mon, Tue) from June
    const cells = monthMatrix(2026, 6);
    expect(cells[0].inMonth).toBe(false);
    expect(cells[2].inMonth).toBe(true);
    expect(cells[2].date.getDate()).toBe(1);
  });
});

describe("bucketTasksByDay", () => {
  const t = (id: number, dueAt: string | null) =>
    ({ id, dueAt }) as unknown as TaskView;

  it("groups tasks by due date and skips undated", () => {
    const a = t(1, "2026-06-20T09:00:00Z");
    const b = t(2, "2026-06-20T09:00:00Z"); // same instant → same key in any TZ
    const c = t(3, "2026-06-25T09:00:00Z");
    const d = t(4, null);
    const map = bucketTasksByDay([a, b, c, d]);
    expect(map.get(localKeyOf("2026-06-20T09:00:00Z"))).toHaveLength(2);
    expect(map.get(localKeyOf("2026-06-25T09:00:00Z"))).toHaveLength(1);
    expect([...map.values()].flat()).toHaveLength(3); // undated skipped
  });
});
