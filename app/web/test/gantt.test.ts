import { describe, it, expect } from "vitest";
import {
  COL_W,
  addDays,
  barGeometry,
  buildTimeline,
  diffDays,
  groupByProject,
  taskSpan,
  todayFocusScrollLeft,
} from "@/lib/gantt";
import type { TaskView } from "@/types/task";

/** Local-noon ISO round-trips to the same calendar day in any timezone. */
const iso = (y: number, m: number, d: number) =>
  new Date(y, m, d, 12).toISOString();
const T = (o: Partial<TaskView>): TaskView => o as unknown as TaskView;

describe("addDays / diffDays", () => {
  it("adds days across a month boundary", () => {
    expect(addDays(new Date(2026, 5, 28), 5).getDate()).toBe(3); // Jun 28 → Jul 3
    expect(addDays(new Date(2026, 5, 28), 5).getMonth()).toBe(6);
  });
  it("counts whole days both directions", () => {
    expect(diffDays(new Date(2026, 5, 10), new Date(2026, 5, 15))).toBe(5);
    expect(diffDays(new Date(2026, 5, 15), new Date(2026, 5, 10))).toBe(-5);
    expect(diffDays(new Date(2026, 5, 28), new Date(2026, 6, 3))).toBe(5);
  });
});

describe("taskSpan", () => {
  it("both dates → an inclusive bar", () => {
    const sp = taskSpan(T({ startAt: iso(2026, 5, 10), dueAt: iso(2026, 5, 20) }));
    expect(sp.kind).toBe("bar");
    expect(sp.start!.getDate()).toBe(10);
    expect(sp.end!.getDate()).toBe(20);
  });
  it("clamps an inverted range so end ≥ start", () => {
    const sp = taskSpan(T({ startAt: iso(2026, 5, 20), dueAt: iso(2026, 5, 10) }));
    expect(sp.kind).toBe("bar");
    expect(sp.end!.getTime()).toBe(sp.start!.getTime());
  });
  it("due only → milestone", () => {
    const sp = taskSpan(T({ startAt: null, dueAt: iso(2026, 5, 15) }));
    expect(sp.kind).toBe("milestone");
    expect(sp.start!.getDate()).toBe(15);
  });
  it("start only → one-day bar", () => {
    const sp = taskSpan(T({ startAt: iso(2026, 5, 5), dueAt: null }));
    expect(sp.kind).toBe("bar");
    expect(sp.start!.getTime()).toBe(sp.end!.getTime());
  });
  it("neither → none", () => {
    expect(taskSpan(T({ startAt: null, dueAt: null })).kind).toBe("none");
  });
});

describe("buildTimeline", () => {
  const today = new Date(2026, 5, 15);

  it("centers on today (padded) when there are no dated tasks", () => {
    const tl = buildTimeline([], today);
    expect(tl.totalDays).toBe(5); // today ± 2 pad
    expect(tl.days[0].getDate()).toBe(13);
    expect(tl.outOfRange).toBe(0);
  });

  it("spans min start → max due with padding", () => {
    const tl = buildTimeline(
      [T({ startAt: iso(2026, 5, 10), dueAt: iso(2026, 5, 20) })],
      today,
    );
    expect(tl.days[0].getDate()).toBe(8); // Jun 10 − 2
    expect(tl.totalDays).toBe(diffDays(tl.start, addDays(tl.start, tl.totalDays - 1)) + 1);
    expect(tl.days).toHaveLength(tl.totalDays);
  });

  it("summarises tasks beyond the clamp window instead of widening it", () => {
    const tl = buildTimeline(
      [
        T({ startAt: iso(2026, 5, 10), dueAt: iso(2026, 5, 20) }),
        T({ startAt: iso(2028, 0, 1), dueAt: iso(2028, 0, 5) }), // ~1.5y out
      ],
      today,
    );
    expect(tl.outOfRange).toBe(1);
    expect(tl.days[tl.totalDays - 1].getFullYear()).toBe(2026);
  });
});

describe("barGeometry", () => {
  const today = new Date(2026, 5, 15);
  const tl = buildTimeline(
    [T({ startAt: iso(2026, 5, 10), dueAt: iso(2026, 5, 20) })],
    today,
  ); // start = Jun 8

  it("places a bar by inclusive day count", () => {
    const g = barGeometry(
      tl,
      taskSpan(T({ startAt: iso(2026, 5, 10), dueAt: iso(2026, 5, 20) })),
    )!;
    expect(g.left).toBe(2 * COL_W); // Jun 10 is 2 days after Jun 8
    expect(g.width).toBe(11 * COL_W); // Jun 10..20 inclusive = 11 days
  });
  it("a milestone is one column wide", () => {
    const g = barGeometry(tl, taskSpan(T({ dueAt: iso(2026, 5, 12) })))!;
    expect(g.width).toBe(COL_W);
  });
  it("clamps a bar straddling the window to never escape the grid", () => {
    // start 100 days before today (beyond PAST_CAP=90) → window floor clamps it
    const task = T({ startAt: iso(2026, 2, 7), dueAt: iso(2026, 5, 20) });
    const t2 = buildTimeline([task], today);
    const g = barGeometry(t2, taskSpan(task))!;
    expect(g.left).toBe(0); // never negative
    expect(g.left + g.width).toBeLessThanOrEqual(t2.totalDays * COL_W);
  });
});

describe("todayFocusScrollLeft", () => {
  it("puts today inside the current viewport with a look-back lead", () => {
    const left = todayFocusScrollLeft({
      todayLeft: 90 * COL_W,
      viewportWidth: 1220,
      leftWidth: 320,
      scrollWidth: 4200,
    });
    expect(left).toBe(90 * COL_W - Math.round((1220 - 320) * 0.35));
  });

  it("clamps near the start of the timeline", () => {
    expect(
      todayFocusScrollLeft({
        todayLeft: COL_W,
        viewportWidth: 1220,
        leftWidth: 320,
        scrollWidth: 4200,
      }),
    ).toBe(0);
  });

  it("clamps near the end of the scrollable content", () => {
    expect(
      todayFocusScrollLeft({
        todayLeft: 5000,
        viewportWidth: 1000,
        leftWidth: 320,
        scrollWidth: 1800,
      }),
    ).toBe(800);
  });
});

describe("groupByProject", () => {
  it("groups by project, sorts chronologically, sinks the projectless bucket", () => {
    const groups = groupByProject([
      T({ id: 1, title: "b", projectId: 7, projectName: "Alpha", dueAt: iso(2026, 5, 20) }),
      T({ id: 2, title: "a", projectId: 7, projectName: "Alpha", dueAt: iso(2026, 5, 10) }),
      T({ id: 3, title: "c", projectId: null, projectName: null, dueAt: iso(2026, 5, 5) }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].name).toBe("Alpha");
    expect(groups[0].tasks.map((t) => t.id)).toEqual([2, 1]); // earlier due first
    expect(groups[1].name).toBe("Không dự án"); // projectless last
  });
});
