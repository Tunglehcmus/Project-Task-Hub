import {
  Clock,
  Loader2,
  AlertCircle,
  CheckCircle2,
  CircleX,
  CircleDot,
  type LucideIcon,
} from "lucide-react";
import type {
  WorkflowRun,
  WorkflowRunStatus,
  WorkflowStats,
  WorkflowTone,
} from "@/types/workflow";

/** Run/item status → label + semantic tone + icon (mirrors STATUS_META). */
export const WORKFLOW_STATUS_META: Record<
  WorkflowRunStatus,
  { label: string; tone: WorkflowTone; icon: LucideIcon; spin?: boolean }
> = {
  pending: { label: "Chờ", tone: "muted", icon: Clock },
  running: { label: "Đang chạy", tone: "info", icon: Loader2, spin: true },
  needs_review: { label: "Cần duyệt", tone: "warning", icon: AlertCircle },
  succeeded: { label: "Thành công", tone: "success", icon: CheckCircle2 },
  failed: { label: "Lỗi", tone: "destructive", icon: CircleX },
  cancelled: { label: "Đã huỷ", tone: "muted", icon: CircleDot },
};

/** Tone → tinted pill classes (same palette as the board cockpit tiles). */
export const TONE_CLASS: Record<WorkflowTone, string> = {
  info: "bg-info/10 text-info",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  destructive: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

const MS_PER_HOUR = 3_600_000;

function sumItems(
  runs: WorkflowRun[],
  key: "itemsSucceeded" | "itemsFailed" | "itemsNeedsReview",
): number {
  return runs.reduce((acc, r) => acc + r[key], 0);
}

/**
 * Aggregate the status cards: how many runs started within `windowHours`, and
 * the item outcomes summed across *those* runs. Pure (takes `now`) so it is
 * deterministic to test and independent of wall-clock.
 */
export function summarizeRuns(
  runs: WorkflowRun[],
  now: Date,
  windowHours = 24,
): WorkflowStats {
  const cutoff = now.getTime() - windowHours * MS_PER_HOUR;
  const recent = runs.filter((r) => {
    const t = new Date(r.startedAt).getTime();
    return !Number.isNaN(t) && t >= cutoff;
  });
  return {
    runs: recent.length,
    succeeded: sumItems(recent, "itemsSucceeded"),
    failed: sumItems(recent, "itemsFailed"),
    needsReview: sumItems(recent, "itemsNeedsReview"),
    windowHours,
  };
}

/** "2 giờ trước" style relative time (Vietnamese), floored to the unit. */
export function formatRelative(iso: string, now: Date): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const sec = Math.floor((now.getTime() - then) / 1000);
  if (sec < 60) return sec <= 1 ? "vừa xong" : `${sec} giây trước`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.floor(hr / 24);
  return `${day} ngày trước`;
}

/** Local-time "dd/MM HH:mm" — mock timestamps are ISO-UTC so no zone fixup. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Run duration "1m 20s" / "12s", or null while still running. */
export function formatDuration(
  startIso: string,
  endIso: string | null,
): string | null {
  if (!endIso) return null;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem ? `${min}m ${rem}s` : `${min}m`;
}
