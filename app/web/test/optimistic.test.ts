import { describe, it, expect } from "vitest";
import { optimisticSetStatus } from "@/hooks/queries/use-task-mutations";
import type { ListResult, TaskView } from "@/types/task";

const t = (id: number, status: TaskView["statusCategory"]) =>
  ({ id, statusCategory: status, completedAt: null }) as unknown as TaskView;
const list = (rows: TaskView[]): ListResult<TaskView> => ({
  rows,
  total: rows.length,
  limit: 500,
  offset: 0,
});

describe("optimisticSetStatus (cached ListResult shape)", () => {
  it("updates the matching row inside data.rows and preserves the envelope", () => {
    const data = list([t(1, "not_started"), t(2, "in_progress")]);
    const next = optimisticSetStatus(data, 1, "done")!;
    expect(next.rows[0].statusCategory).toBe("done");
    expect(next.rows[0].completedAt).toBeTruthy();
    expect(next.rows[1].statusCategory).toBe("in_progress"); // untouched
    expect(next.total).toBe(2);
    expect(next.limit).toBe(500);
  });

  it("clears completedAt when moving away from done", () => {
    const data = list([t(1, "done")]);
    const next = optimisticSetStatus(data, 1, "in_progress")!;
    expect(next.rows[0].completedAt).toBeNull();
  });

  it("does not throw on undefined or malformed cache (regression: ListResult is not an array)", () => {
    expect(optimisticSetStatus(undefined, 1, "done")).toBeUndefined();
    // a bare array (wrong shape) must not crash
    expect(
      optimisticSetStatus({ rows: undefined } as never, 1, "done"),
    ).toEqual({ rows: undefined });
  });
});
