import { Link } from "react-router-dom";
import {
  Workflow,
  Loader2,
  AlertCircle,
  CheckCircle2,
  CircleX,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { summarizeRuns, formatRelative, formatDateTime } from "@/lib/workflow";
import {
  useWorkflows,
  useAllWorkflowRuns,
} from "@/hooks/queries/use-workflows";
import type { WorkflowDefinition, WorkflowRun } from "@/types/workflow";
import { WorkflowStatCards } from "./components/workflow-stat-cards";
import { WorkflowStatusBadge } from "./components/workflow-status-badge";
import { DataNotice } from "./components/data-notice";

function EnabledPill({ enabled }: { enabled: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        enabled
          ? "bg-success/10 text-success"
          : "bg-muted text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          enabled ? "bg-success" : "bg-muted-foreground/50",
        )}
      />
      {enabled ? "Đang bật" : "Tạm tắt"}
    </span>
  );
}

function WorkflowTable({
  workflows,
  runsByWorkflow,
}: {
  workflows: WorkflowDefinition[];
  runsByWorkflow: Map<number, WorkflowRun[]>;
}) {
  const now = new Date();
  const tableCols =
    "grid-cols-[minmax(11rem,1fr)_5.75rem_minmax(3.25rem,0.4fr)_minmax(4rem,0.45fr)_minmax(3rem,0.35fr)_minmax(4rem,0.45fr)] 2xl:grid-cols-[minmax(12rem,1fr)_6.25rem_minmax(3.75rem,0.4fr)_minmax(4.5rem,0.45fr)_minmax(3.5rem,0.35fr)_minmax(4.5rem,0.45fr)_minmax(5.5rem,0.55fr)]";

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Luồng chính</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Bảng nhanh các workflow đang ghi task và tình trạng xử lý gần nhất.
        </p>
      </div>

      <div>
        <div
          className={cn(
            "grid gap-3 border-b border-border bg-muted/35 px-4 py-2 text-xs font-medium text-muted-foreground",
            tableCols,
          )}
        >
          <span className="min-w-0">Luồng</span>
          <span>Trạng thái</span>
          <span className="text-right">Run</span>
          <span className="text-right">Thành công</span>
          <span className="text-right">Lỗi</span>
          <span className="text-right">Cần duyệt</span>
          <span className="hidden min-w-0 2xl:block">Lần cuối</span>
        </div>

        {workflows.map((wf) => {
          const wfRuns = runsByWorkflow.get(wf.id) ?? [];
          const wfStats = summarizeRuns(wfRuns, now);
          const lastRun = wfRuns[0];

          return (
            <Link
              key={wf.id}
              to={`/workflows/${wf.slug}`}
              className={cn(
                "grid gap-3 border-b border-border px-4 py-3 text-sm transition-colors last:border-b-0 hover:bg-muted/35",
                tableCols,
              )}
            >
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Workflow size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {wf.name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {wf.source} → {wf.writeBoundary}
                      {lastRun && (
                        <span className="2xl:hidden">
                          {" "}
                          · {formatRelative(lastRun.startedAt, now)}
                        </span>
                      )}
                    </span>
                  </span>
                </span>
              </span>
              <span className="flex items-center">
                <EnabledPill enabled={wf.enabled} />
              </span>
              <span className="self-center text-right font-medium tabular-nums">
                {wfStats.runs}
              </span>
              <span className="self-center text-right font-medium tabular-nums text-success">
                {wfStats.succeeded}
              </span>
              <span className="self-center text-right font-medium tabular-nums text-destructive">
                {wfStats.failed}
              </span>
              <span className="self-center text-right font-medium tabular-nums text-warning">
                {wfStats.needsReview}
              </span>
              <span
                className="hidden self-center truncate text-xs text-muted-foreground 2xl:block"
                title={lastRun ? formatDateTime(lastRun.startedAt) : undefined}
              >
                {lastRun ? formatRelative(lastRun.startedAt, now) : "Chưa có"}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function RecentRuns({
  runs,
  workflowById,
}: {
  runs: WorkflowRun[];
  workflowById: Map<number, WorkflowDefinition>;
}) {
  const now = new Date();
  const recent = runs.slice(0, 5);

  return (
    <section className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Runs gần đây</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Các lần xử lý mới nhất từ mọi workflow.
          </p>
        </div>
        <Clock size={16} className="shrink-0 text-muted-foreground" />
      </div>

      {recent.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-muted-foreground">
          Chưa có run nào.
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {recent.map((run) => {
            const workflow = workflowById.get(run.workflowId);
            return (
              <li key={run.id}>
                <Link
                  to={workflow ? `/workflows/${workflow.slug}` : "/workflows"}
                  className="block px-4 py-3 transition-colors hover:bg-muted/35"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-muted-foreground">
                      #{run.id}
                    </span>
                    <WorkflowStatusBadge status={run.status} />
                    <span className="ml-auto text-xs text-muted-foreground">
                      {formatRelative(run.startedAt, now)}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 text-success">
                      <CheckCircle2 size={12} />
                      {run.itemsSucceeded}/{run.itemsTotal}
                    </span>
                    <span className="inline-flex items-center gap-1 text-destructive">
                      <CircleX size={12} />
                      {run.itemsFailed}
                    </span>
                    <span className="inline-flex items-center gap-1 text-warning">
                      <AlertCircle size={12} />
                      {run.itemsNeedsReview}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs text-muted-foreground">
                    {workflow?.name ?? "Workflow"} · {run.triggeredBy} ·{" "}
                    {run.source}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RecentActivity({ runs }: { runs: WorkflowRun[] }) {
  const now = new Date();
  const events = runs
    .flatMap((run) =>
      run.events.map((event) => ({
        ...event,
        runId: run.id,
        workflowId: run.workflowId,
      })),
    )
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, 8);

  return (
    <section className="rounded-xl border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Hoạt động gần đây</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Log mới nhất đã được scrub secret từ các run thật.
        </p>
      </div>

      {events.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-muted-foreground">
          Chưa có hoạt động nào.
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {events.map((event) => (
            <li
              key={`${event.runId}-${event.id}`}
              className="flex items-start gap-2.5 px-4 py-3"
            >
              <span
                className={cn(
                  "mt-1 h-2 w-2 shrink-0 rounded-full",
                  event.level === "error"
                    ? "bg-destructive"
                    : event.level === "warn"
                      ? "bg-warning"
                      : "bg-info",
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm">{event.message}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-mono">run #{event.runId}</span>
                  <span title={formatDateTime(event.createdAt)}>
                    {formatRelative(event.createdAt, now)}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EmptyWorkflows() {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card/40 py-12 text-center text-sm text-muted-foreground">
      Chưa có hoạt động agent nào được ghi lại.
    </div>
  );
}

export function WorkflowsPage() {
  const { data: workflows, isLoading, error } = useWorkflows();
  const { data: allRuns } = useAllWorkflowRuns();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="animate-spin" size={18} /> Đang tải…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 py-16 text-center text-sm text-destructive">
        <AlertCircle size={20} />
        Không tải được danh sách luồng.
      </div>
    );
  }

  const runs = [...(allRuns ?? [])].sort(
    (a, b) =>
      new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
  );
  const stats = summarizeRuns(runs, new Date());

  const runsByWorkflow = new Map<number, WorkflowRun[]>();
  for (const r of runs) {
    const arr = runsByWorkflow.get(r.workflowId) ?? [];
    arr.push(r);
    runsByWorkflow.set(r.workflowId, arr);
  }
  const workflowById = new Map((workflows ?? []).map((wf) => [wf.id, wf]));

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <Workflow size={20} className="text-primary" />
          Luồng xử lý
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Giám sát việc nhận action item và ghi task: dòng nào đã tạo task, dòng
          nào lỗi, dòng nào cần duyệt lại.
        </p>
      </header>

      <DataNotice />

      <WorkflowStatCards stats={stats} />

      {workflows && workflows.length === 0 ? (
        <EmptyWorkflows />
      ) : (
        <>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <WorkflowTable
              workflows={workflows ?? []}
              runsByWorkflow={runsByWorkflow}
            />
            <RecentRuns runs={runs} workflowById={workflowById} />
          </div>

          <RecentActivity runs={runs} />
        </>
      )}
    </div>
  );
}
