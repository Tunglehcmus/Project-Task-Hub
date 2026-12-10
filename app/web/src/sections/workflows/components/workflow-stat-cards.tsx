import {
  Activity,
  CheckCircle2,
  CircleX,
  AlertCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { TONE_CLASS } from "@/lib/workflow";
import type { WorkflowStats, WorkflowTone } from "@/types/workflow";

/** Read-only status cards for a workflow's recent activity window. */
export function WorkflowStatCards({ stats }: { stats: WorkflowStats }) {
  const tiles: {
    label: string;
    value: number;
    icon: LucideIcon;
    tone: WorkflowTone;
  }[] = [
    {
      label: `Run trong ${stats.windowHours}h`,
      value: stats.runs,
      icon: Activity,
      tone: "info",
    },
    {
      label: "Dòng thành công",
      value: stats.succeeded,
      icon: CheckCircle2,
      tone: "success",
    },
    {
      label: "Dòng lỗi",
      value: stats.failed,
      icon: CircleX,
      tone: "destructive",
    },
    {
      label: "Dòng chờ duyệt",
      value: stats.needsReview,
      icon: AlertCircle,
      tone: "warning",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => {
        const Icon = t.icon;
        return (
          <div
            key={t.label}
            className="flex items-center gap-3 rounded-xl border border-border bg-card p-4"
          >
            <span
              className={cn(
                "grid h-10 w-10 shrink-0 place-items-center rounded-lg",
                TONE_CLASS[t.tone],
              )}
            >
              <Icon size={18} />
            </span>
            <div className="min-w-0">
              <div className="text-2xl font-semibold leading-none tracking-tight">
                {t.value}
              </div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {t.label}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
