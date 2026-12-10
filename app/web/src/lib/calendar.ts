import type { TaskView } from "@/types/task";

export const dayKey = (y: number, m: number, d: number) => `${y}-${m}-${d}`;

/** Local-date day-key of an ISO timestamp (calendar bucketing uses local date). */
export const localKeyOf = (iso: string) => {
  const d = new Date(iso);
  return dayKey(d.getFullYear(), d.getMonth(), d.getDate());
};

export interface MonthCell {
  date: Date;
  inMonth: boolean;
}

/** 6×7 = 42 Monday-first cells covering the given month (with leading/trailing days). */
export function monthMatrix(year: number, month: number): MonthCell[] {
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday = 0
  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i++) {
    const date = new Date(year, month, 1 - startOffset + i);
    cells.push({ date, inMonth: date.getMonth() === month });
  }
  return cells;
}

/** Group tasks by local due date; tasks without dueAt are skipped. */
export function bucketTasksByDay(tasks: TaskView[]): Map<string, TaskView[]> {
  const map = new Map<string, TaskView[]>();
  for (const t of tasks) {
    if (!t.dueAt) continue;
    const k = localKeyOf(t.dueAt);
    const arr = map.get(k);
    if (arr) arr.push(t);
    else map.set(k, [t]);
  }
  return map;
}
