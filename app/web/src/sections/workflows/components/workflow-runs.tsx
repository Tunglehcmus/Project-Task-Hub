import { useState } from "react";
import { Hash, Clock, ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateTime, formatDuration, formatRelative } from "@/lib/workflow";
import type {
  WorkflowItemAction,
  WorkflowRun,
  WorkflowRunItem,
} from "@/types/workflow";
import { WorkflowStatusBadge } from "./workflow-status-badge";

const ACTION_LABEL: Record<WorkflowItemAction, string> = {
  create: "Tạo",
  update: "Cập nhật",
  complete: "Hoàn thành",
  cancel: "Huỷ",
};

function RunItemRow({ item }: { item: WorkflowRunItem }) {
  return (
    <li className="rounded-lg border border-border bg-card px-3 py-2.5">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0 rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {ACTION_LABEL[item.action]}
        </span>
        <span className="min-w-0 flex-1 break-words text-sm">{item.title}</span>
        <WorkflowStatusBadge status={item.status} className="shrink-0" />
      </div>

      {item.taskHumanId && (
        <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-success">
          <ArrowRight size={12} />
          <span className="font-mono">{item.taskHumanId}</span>
        </div>
      )}
      {item.reviewReason && (
        <p className="mt-1.5 rounded-md bg-warning/10 px-2 py-1 text-xs text-warning">
          {item.reviewReason}
        </p>
      )}
      {item.error && (
        <p className="mt-1.5 rounded-md bg-destructive/10 px-2 py-1 text-xs text-destructive">
          {item.error}
        </p>
      )}
      {(item.goclawTraceId || item.goclawRunId) && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
          {item.goclawRunId && <span>run {item.goclawRunId}</span>}
          {item.goclawTraceId && <span>trace {item.goclawTraceId}</span>}
          <span className="text-muted-foreground/70">
            idem {item.idempotencyKey}
          </span>
        </div>
      )}
    </li>
  );
}

function RunDetail({ run }: { run: WorkflowRun }) {
  const duration = formatDuration(run.startedAt, run.finishedAt);
  return (
    <div className="rounded-xl border border-border bg-card/40 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="inline-flex items-center gap-1 font-mono text-sm font-semibold">
          <Hash size={13} className="text-muted-foreground" />
          {run.id}
        </span>
        <WorkflowStatusBadge status={run.status} />
        <span className="text-xs text-muted-foreground">
          {run.itemsSucceeded}/{run.itemsTotal} dòng thành công
          {run.itemsNeedsReview > 0 && ` · ${run.itemsNeedsReview} chờ duyệt`}
          {run.itemsFailed > 0 && ` · ${run.itemsFailed} lỗi`}
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Clock size={12} />
          {formatDateTime(run.startedAt)}
          {duration && ` · ${duration}`}
        </span>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">
        Kích hoạt bởi <span className="font-medium">{run.triggeredBy}</span> ·
        nguồn {run.source}
      </div>

      {run.error && (
        <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {run.error}
        </p>
      )}

      <ul className="mt-3 flex flex-col gap-2">
        {run.items.map((item) => (
          <RunItemRow key={item.id} item={item} />
        ))}
      </ul>
    </div>
  );
}

export function WorkflowRuns({ runs }: { runs: WorkflowRun[] }) {
  const [selectedId, setSelectedId] = useState<number | null>(
    runs[0]?.id ?? null,
  );

  if (runs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card/40 py-12 text-center text-sm text-muted-foreground">
        Chưa có run nào cho luồng này.
      </div>
    );
  }

  const selected = runs.find((r) => r.id === selectedId) ?? runs[0];

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      {/* run list */}
      <ul className="flex flex-col gap-1.5">
        {runs.map((run) => {
          const active = run.id === selected.id;
          return (
            <li key={run.id}>
              <button
                onClick={() => setSelectedId(run.id)}
                className={cn(
                  "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                  active
                    ? "border-primary/40 bg-primary/5"
                    : "border-border bg-card hover:bg-muted/40",
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-muted-foreground">
                    #{run.id}
                  </span>
                  <WorkflowStatusBadge status={run.status} />
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{run.itemsTotal} dòng</span>
                  <span>{formatRelative(run.startedAt, new Date())}</span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {/* selected run detail */}
      <RunDetail run={selected} />
    </div>
  );
}
