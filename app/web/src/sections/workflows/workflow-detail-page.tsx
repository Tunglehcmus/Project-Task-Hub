import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Workflow as WorkflowIcon,
  Play,
  Loader2,
  AlertCircle,
  Bot,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { summarizeRuns } from "@/lib/workflow";
import {
  useWorkflow,
  useWorkflowRuns,
  useWorkflowCapabilities,
} from "@/hooks/queries/use-workflows";
import { WorkflowCanvas } from "./components/workflow-canvas";
import { WorkflowStatCards } from "./components/workflow-stat-cards";
import { WorkflowRuns } from "./components/workflow-runs";
import { WorkflowActivity } from "./components/workflow-activity";
import { WorkflowIntake } from "./components/workflow-intake";
import { WorkflowAskTaskDe } from "./components/workflow-ask-taskde";
import { WorkflowAgentBrainSync } from "./components/workflow-agentbrain";
import { WorkflowChat } from "./components/workflow-chat";
import { DataNotice } from "./components/data-notice";

type Tab = "overview" | "assistant" | "intake" | "runs" | "activity";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Tổng quan" },
  { key: "assistant", label: "Trợ lý" },
  { key: "intake", label: "Tiếp nhận" },
  { key: "runs", label: "Runs" },
  { key: "activity", label: "Hoạt động" },
];

function MetaPill({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground">
      <Icon size={13} />
      {children}
    </span>
  );
}

export function WorkflowDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: workflow, isLoading, error } = useWorkflow(slug);
  const { data: runs } = useWorkflowRuns(workflow?.id);
  const { data: caps } = useWorkflowCapabilities();
  const [tab, setTab] = useState<Tab>("overview");

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="animate-spin" size={18} /> Đang tải…
      </div>
    );
  }

  // a failed request is NOT a missing workflow — keep the two distinguishable
  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <AlertCircle size={20} className="text-destructive" />
        <p className="text-sm text-destructive">Không tải được luồng.</p>
        <Link
          to="/workflows"
          className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
        >
          <ArrowLeft size={15} /> Về danh sách luồng
        </Link>
      </div>
    );
  }

  if (!workflow) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm text-muted-foreground">Không tìm thấy luồng này.</p>
        <Link
          to="/workflows"
          className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
        >
          <ArrowLeft size={15} /> Về danh sách luồng
        </Link>
      </div>
    );
  }

  const wfRuns = runs ?? [];
  const stats = summarizeRuns(wfRuns, new Date());

  return (
    <div className="flex flex-col gap-5">
      <Link
        to="/workflows"
        className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft size={15} /> Luồng xử lý
      </Link>

      <DataNotice />

      {/* header */}
      <header className="flex flex-wrap items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <WorkflowIcon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">
            {workflow.name}
          </h1>
          {workflow.description && (
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {workflow.description}
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <MetaPill icon={WorkflowIcon}>Nguồn: {workflow.source}</MetaPill>
            <MetaPill icon={Bot}>Ghi qua: {workflow.writeBoundary}</MetaPill>
          </div>
        </div>
        <button
          type="button"
          disabled
          title="Chạy luồng thủ công sẽ có ở giai đoạn intake (M3)."
          className="inline-flex shrink-0 cursor-not-allowed items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-muted-foreground opacity-70"
        >
          <Play size={15} /> Chạy luồng
        </button>
      </header>

      {/* tabs */}
      <div className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === t.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="flex flex-col gap-5">
          <section>
            <h2 className="mb-2.5 text-sm font-medium text-muted-foreground">
              Sơ đồ luồng
            </h2>
            <WorkflowCanvas steps={workflow.steps} />
          </section>
          <section>
            <h2 className="mb-2.5 text-sm font-medium text-muted-foreground">
              Hoạt động {stats.windowHours}h gần nhất
            </h2>
            <WorkflowStatCards stats={stats} />
          </section>
        </div>
      )}

      {tab === "assistant" &&
        (caps?.agentbrain && caps?.taskDe ? (
          <WorkflowChat />
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Trợ lý cần cả AgentBrain và task-de được cấu hình.
          </p>
        ))}

      {tab === "intake" && (
        <div className="flex flex-col gap-5">
          <WorkflowIntake onCreated={() => setTab("runs")} />
          <WorkflowAgentBrainSync
            agentbrainEnabled={!!caps?.agentbrain}
            taskDeEnabled={!!caps?.taskDe}
          />
          {caps?.taskDe && <WorkflowAskTaskDe />}
        </div>
      )}

      {tab === "runs" && <WorkflowRuns runs={wfRuns} />}

      {tab === "activity" && <WorkflowActivity runs={wfRuns} />}
    </div>
  );
}
