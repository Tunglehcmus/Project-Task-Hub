export type DueTone = "overdue" | "today" | "tomorrow" | "soon" | "future" | "none";

const DAY = 86400000;

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Classify a due date relative to today (PRD §10.2 due tone). */
export function dueTone(dueAt: string | null | undefined, now = new Date()): DueTone {
  if (!dueAt) return "none";
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return "none";
  const today0 = startOfDay(now);
  const due0 = startOfDay(due);
  if (due0 < today0) return "overdue";
  if (due0 === today0) return "today";
  if (due0 === today0 + DAY) return "tomorrow";
  if (due0 <= today0 + 7 * DAY) return "soon";
  return "future";
}

/** Short human label for a due date. */
export function formatDue(dueAt: string | null, dueText: string | null): string {
  if (!dueAt) return dueText ?? "";
  const d = new Date(dueAt);
  if (Number.isNaN(d.getTime())) return dueText ?? dueAt;
  const tone = dueTone(dueAt);
  if (tone === "today") return "Hôm nay";
  if (tone === "tomorrow") return "Ngày mai";
  if (tone === "overdue") {
    const days = Math.round((Date.now() - d.getTime()) / DAY);
    return `Quá hạn ${days}d`;
  }
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}
