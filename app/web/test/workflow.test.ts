import { describe, it, expect } from "vitest";
import {
  summarizeRuns,
  formatRelative,
  formatDuration,
} from "@/lib/workflow";
import { seedWorkflowData } from "./fixtures/workflow-fixture";

const NOW = new Date("2026-06-22T12:00:00.000Z");
const minus = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe("summarizeRuns", () => {
  it("counts only runs started within the window and sums their items", () => {
    const { runs } = seedWorkflowData(NOW);
    const stats = summarizeRuns(runs, NOW, 24);
    // run #100 starts 26h ago → excluded; the other four (20h/6h/2.5h/5m) count.
    expect(stats.runs).toBe(4);
    expect(stats.succeeded).toBe(9); // 1 + 5 + 1 + 2
    expect(stats.failed).toBe(2); // run #101
    expect(stats.needsReview).toBe(2); // run #102
    expect(stats.windowHours).toBe(24);
  });

  it("respects a custom window", () => {
    const { runs } = seedWorkflowData(NOW);
    const stats = summarizeRuns(runs, NOW, 1); // only the 5-min-ago run
    expect(stats.runs).toBe(1);
  });

  it("ignores runs with an unparseable timestamp", () => {
    const stats = summarizeRuns(
      [{ startedAt: "not-a-date", itemsSucceeded: 9, itemsFailed: 9, itemsNeedsReview: 9 } as never],
      NOW,
    );
    expect(stats.runs).toBe(0);
    expect(stats.succeeded).toBe(0);
  });
});

describe("formatRelative", () => {
  it("formats seconds / minutes / hours / days", () => {
    expect(formatRelative(minus(0), NOW)).toBe("vừa xong");
    expect(formatRelative(minus(30_000), NOW)).toBe("30 giây trước");
    expect(formatRelative(minus(5 * 60_000), NOW)).toBe("5 phút trước");
    expect(formatRelative(minus(3 * 3_600_000), NOW)).toBe("3 giờ trước");
    expect(formatRelative(minus(50 * 3_600_000), NOW)).toBe("2 ngày trước");
  });
  it("floors to the unit at boundaries", () => {
    expect(formatRelative(minus(90 * 60_000), NOW)).toBe("1 giờ trước"); // 90 min
  });
  it("returns empty string for an invalid timestamp", () => {
    expect(formatRelative("nope", NOW)).toBe("");
  });
});

describe("formatDuration", () => {
  it("returns null while still running (no end)", () => {
    expect(formatDuration(minus(0), null)).toBeNull();
  });
  it("formats sub-minute and minute durations", () => {
    const start = "2026-06-22T12:00:00.000Z";
    expect(formatDuration(start, "2026-06-22T12:00:45.000Z")).toBe("45s");
    expect(formatDuration(start, "2026-06-22T12:01:30.000Z")).toBe("1m 30s");
    expect(formatDuration(start, "2026-06-22T12:02:00.000Z")).toBe("2m");
  });
  it("returns null when end precedes start", () => {
    expect(
      formatDuration("2026-06-22T12:05:00.000Z", "2026-06-22T12:00:00.000Z"),
    ).toBeNull();
  });
});

describe("seedWorkflowData invariants", () => {
  const { workflows, runs } = seedWorkflowData(NOW);

  it("has unique workflow slugs", () => {
    const slugs = workflows.map((w) => w.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("derives item rollups that match the items array", () => {
    for (const run of runs) {
      expect(run.itemsTotal).toBe(run.items.length);
      expect(run.itemsSucceeded).toBe(
        run.items.filter((i) => i.status === "succeeded").length,
      );
      expect(run.itemsFailed).toBe(
        run.items.filter((i) => i.status === "failed").length,
      );
      expect(run.itemsNeedsReview).toBe(
        run.items.filter((i) => i.status === "needs_review").length,
      );
    }
  });

  it("gives every item a unique idempotency key (dedupe contract)", () => {
    const keys = runs.flatMap((r) => r.items.map((i) => i.idempotencyKey));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("never exposes a token-like secret in seed text", () => {
    const blob = JSON.stringify(seedWorkflowData(NOW));
    expect(/bearer\s|authorization|api[_-]?key|secret|token=/i.test(blob)).toBe(
      false,
    );
  });

  it("only references the server-side write boundary, never a raw token", () => {
    for (const w of workflows) expect(w.writeBoundary).toBe("goclaw:task-de");
  });
});
