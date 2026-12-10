import {
  Info,
  AlertTriangle,
  CircleX,
  FilePlus2,
  PencilLine,
  CheckCircle2,
  CircleSlash,
  Eye,
  RotateCw,
  CalendarDays,
  ListTree,
  Inbox,
  ListChecks,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateTime, formatRelative } from "@/lib/workflow";
import type { WorkflowEvent, WorkflowRun } from "@/types/workflow";

type Tone = "info" | "success" | "warning" | "destructive" | "muted" | "brand";

const TONE: Record<Tone, { chip: string; border: string }> = {
  info: { chip: "bg-info/12 text-info", border: "border-l-info" },
  success: { chip: "bg-success/12 text-success", border: "border-l-success" },
  warning: { chip: "bg-warning/15 text-warning", border: "border-l-warning" },
  destructive: { chip: "bg-destructive/12 text-destructive", border: "border-l-destructive" },
  muted: { chip: "bg-muted text-muted-foreground", border: "border-l-border" },
  brand: { chip: "bg-primary/12 text-primary", border: "border-l-primary" },
};

type Kind =
  | "create"
  | "update"
  | "done"
  | "cancel"
  | "review"
  | "deferred"
  | "meeting"
  | "extract"
  | "intake"
  | "summary"
  | "error";

const KIND_META: Record<Kind, { label: string; tone: Tone; icon: LucideIcon }> = {
  meeting: { label: "Cuộc họp", tone: "brand", icon: CalendarDays },
  extract: { label: "Tách", tone: "info", icon: ListTree },
  intake: { label: "Tiếp nhận", tone: "info", icon: Inbox },
  create: { label: "Tạo task", tone: "success", icon: FilePlus2 },
  done: { label: "Hoàn thành", tone: "success", icon: CheckCircle2 },
  update: { label: "Cập nhật", tone: "info", icon: PencilLine },
  cancel: { label: "Huỷ", tone: "muted", icon: CircleSlash },
  review: { label: "Cần duyệt", tone: "warning", icon: Eye },
  deferred: { label: "Tạm hoãn", tone: "warning", icon: RotateCw },
  summary: { label: "Tổng kết", tone: "muted", icon: ListChecks },
  error: { label: "Lỗi", tone: "destructive", icon: CircleX },
};

function classifyKind(e: WorkflowEvent): Kind | null {
  const m = e.message;
  if (e.level === "error") return "error";
  if (/^Tạm hoãn/i.test(m)) return "deferred";
  if (/needs_review|cần duyệt/i.test(m)) return "review";
  // meeting header: "<date> · <title> → N action item"
  if (/·.*→.*action item/i.test(m)) return "meeting";
  if (/^Tách\b/i.test(m)) return "extract";
  if (/^Nhận\b/i.test(m)) return "intake";
  if (/^(Xong\b|Tạo\s+\d+\s+task)/i.test(m)) return "summary";
  if (/^(Tạo|Đã tạo)\b/i.test(m)) return "create";
  if (/^Cập nhật\b/i.test(m)) return "update";
  if (/^Hoàn thành\b/i.test(m)) return "done";
  if (/^(Huỷ|Hủy)\b/i.test(m)) return "cancel";
  return null;
}

const LEVEL_FALLBACK: Record<WorkflowEvent["level"], { tone: Tone; icon: LucideIcon }> = {
  info: { tone: "info", icon: Info },
  warn: { tone: "warning", icon: AlertTriangle },
  error: { tone: "destructive", icon: CircleX },
};

/** Flattened, newest-first event log across a workflow's runs. */
export function WorkflowActivity({ runs }: { runs: WorkflowRun[] }) {
  const now = new Date();
  const events = runs
    .flatMap((r) => r.events)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card/40 py-12 text-center text-sm text-muted-foreground">
        Chưa có hoạt động nào.
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-1.5">
      {events.map((e) => {
        const kind = classifyKind(e);
        const meta = kind ? KIND_META[kind] : null;
        const fallback = LEVEL_FALLBACK[e.level];
        const tone = TONE[meta?.tone ?? fallback.tone];
        const Icon = meta?.icon ?? fallback.icon;
        return (
          <li
            key={`${e.runId}-${e.id}`}
            className={cn(
              "flex items-start gap-2.5 rounded-lg border border-border border-l-[3px] bg-card px-3 py-2",
              tone.border,
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded",
                tone.chip,
              )}
            >
              <Icon size={13} />
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              {meta?.label && (
                <span
                  className={cn(
                    "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    tone.chip,
                  )}
                >
                  {meta.label}
                </span>
              )}
              <span className="min-w-0 break-words text-sm">{e.message}</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
              #{e.runId}
            </span>
            <span
              className="shrink-0 text-[11px] text-muted-foreground"
              title={formatDateTime(e.createdAt)}
            >
              <span className="sm:hidden">
                {formatRelative(e.createdAt, now)}
              </span>
              <span className="hidden sm:inline">
                {formatDateTime(e.createdAt)}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
