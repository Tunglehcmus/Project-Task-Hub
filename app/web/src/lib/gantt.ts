import type { TaskView } from "@/types/task";

/** Pixels per day column in the Gantt timeline. */
export const COL_W = 30;

/** Local midnight of a date (the Gantt buckets by local date, like Calendar). */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** A new date N days after `d` (local, DST-safe — goes through the constructor). */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Whole-day count from `a` to `b` (local). Rounding absorbs DST ±1h shifts. */
export function diffDays(a: Date, b: Date): number {
  return Math.round(
    (startOfDay(b).getTime() - startOfDay(a).getTime()) / 86_400_000,
  );
}

export type SpanKind = "bar" | "milestone" | "none";
export interface TaskSpan {
  kind: SpanKind;
  /** start day (local midnight) — null only when kind === "none" */
  start: Date | null;
  /** end/due day (local midnight, inclusive) — null only when kind === "none" */
  end: Date | null;
}

/**
 * Timeline span of a task derived from startAt/dueAt (local dates):
 * - both set     → a bar start→due (inverted ranges clamp end ≥ start);
 * - due only     → a milestone on the due day;
 * - start only   → a 1-day bar on the start day;
 * - neither      → not placed on the timeline.
 */
export function taskSpan(t: TaskView): TaskSpan {
  const s = t.startAt ? startOfDay(new Date(t.startAt)) : null;
  const d = t.dueAt ? startOfDay(new Date(t.dueAt)) : null;
  if (s && d)
    return { kind: "bar", start: s, end: d.getTime() < s.getTime() ? s : d };
  if (d) return { kind: "milestone", start: d, end: d };
  if (s) return { kind: "bar", start: s, end: s };
  return { kind: "none", start: null, end: null };
}

export interface Timeline {
  /** every day column, local midnight, ascending */
  days: Date[];
  /** days[0] */
  start: Date;
  totalDays: number;
  /** dated tasks that fall fully outside the clamped window (summarised, not drawn) */
  outOfRange: number;
}

const PAST_CAP = 90; // never render more than ~3 months before today …
const FUTURE_CAP = 365; // … or ~1 year after, so one far-off date can't explode it
const TODAY_FOCUS_RATIO = 0.35;
const TODAY_MIN_LEAD_DAYS = 3;

/**
 * Build the day-column domain spanning every dated task plus today, padded a
 * little each side and clamped to [today-90d, today+365d] so a single far-out
 * date can't blow the timeline up to thousands of columns. Tasks fully outside
 * the cap are counted in `outOfRange` rather than widening the window.
 */
export function buildTimeline(
  tasks: TaskView[],
  today: Date,
  pad = 2,
): Timeline {
  const floor = addDays(today, -PAST_CAP);
  const ceil = addDays(today, FUTURE_CAP);
  const t0 = startOfDay(today);
  let min = t0;
  let max = t0;
  let outOfRange = 0;
  for (const task of tasks) {
    const sp = taskSpan(task);
    if (!sp.start || !sp.end) continue;
    if (
      sp.end.getTime() < floor.getTime() ||
      sp.start.getTime() > ceil.getTime()
    ) {
      outOfRange++;
      continue;
    }
    const lo = sp.start.getTime() < floor.getTime() ? floor : sp.start;
    const hi = sp.end.getTime() > ceil.getTime() ? ceil : sp.end;
    if (lo.getTime() < min.getTime()) min = lo;
    if (hi.getTime() > max.getTime()) max = hi;
  }
  const start = addDays(min, -pad);
  const end = addDays(max, pad);
  const totalDays = diffDays(start, end) + 1;
  const days: Date[] = [];
  for (let i = 0; i < totalDays; i++) days.push(addDays(start, i));
  return { days, start, totalDays, outOfRange };
}

export interface BarGeometry {
  left: number;
  width: number;
}

/**
 * Pixel offset + width of a span within a timeline (inclusive day count). The
 * span is clamped to the column window so a task straddling a cap boundary draws
 * only its visible portion (never a negative left or a width past the grid);
 * a span fully outside the window returns null and isn't drawn.
 */
export function barGeometry(
  timeline: Timeline,
  span: TaskSpan,
): BarGeometry | null {
  if (!span.start || !span.end) return null;
  const last = timeline.totalDays - 1;
  const s = Math.max(0, diffDays(timeline.start, span.start));
  const e = Math.min(last, diffDays(timeline.start, span.end));
  if (e < 0 || s > last) return null; // entirely outside the visible window
  return { left: s * COL_W, width: (e - s + 1) * COL_W };
}

export interface TodayScrollInput {
  /** Track-relative pixel offset of today's column. */
  todayLeft: number;
  /** Scroll container viewport width, including the sticky task label area. */
  viewportWidth: number;
  /** Sticky task label width. */
  leftWidth: number;
  /** Full scrollable content width. */
  scrollWidth: number;
}

/**
 * Initial Gantt scroll offset that makes today the default focus. The timeline
 * can still span older work, but the first visible viewport should land near
 * the active date with a small look-back area before today.
 */
export function todayFocusScrollLeft({
  todayLeft,
  viewportWidth,
  leftWidth,
  scrollWidth,
}: TodayScrollInput): number {
  const visibleTrack = Math.max(0, viewportWidth - leftWidth);
  const lead = Math.max(
    COL_W * TODAY_MIN_LEAD_DAYS,
    visibleTrack * TODAY_FOCUS_RATIO,
  );
  const maxScrollLeft = Math.max(0, scrollWidth - viewportWidth);
  return Math.min(maxScrollLeft, Math.max(0, Math.round(todayLeft - lead)));
}

export interface GanttGroup {
  key: string;
  name: string;
  color: string | null;
  tasks: TaskView[];
}

const spanSortKey = (t: TaskView): number => {
  const sp = taskSpan(t);
  const d = sp.start ?? sp.end;
  return d ? d.getTime() : Number.POSITIVE_INFINITY; // undated sink to the bottom
};

/**
 * Group tasks by project (the projectless bucket sinks last), each group sorted
 * chronologically by start/due then title. Mirrors the Kanban/Calendar habit of
 * deriving view structure on the client from one filtered task set.
 */
export function groupByProject(tasks: TaskView[]): GanttGroup[] {
  const groups = new Map<string, GanttGroup>();
  const order: string[] = [];
  for (const t of tasks) {
    const key = t.projectId != null ? `p:${t.projectId}` : "none";
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        name: t.projectShortName ?? t.projectName ?? "Không dự án",
        color: t.projectColor ?? null,
        tasks: [],
      };
      groups.set(key, g);
      order.push(key);
    }
    g.tasks.push(t);
  }
  for (const g of groups.values())
    g.tasks.sort(
      (a, b) =>
        spanSortKey(a) - spanSortKey(b) || a.title.localeCompare(b.title),
    );
  // real projects keep first-seen order; the "Không dự án" bucket sinks last
  return order
    .map((k) => groups.get(k)!)
    .sort((a, b) => (a.key === "none" ? 1 : 0) - (b.key === "none" ? 1 : 0));
}
