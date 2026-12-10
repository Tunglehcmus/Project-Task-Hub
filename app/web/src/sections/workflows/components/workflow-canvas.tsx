import {
  Inbox,
  UserCheck,
  Bot,
  ListChecks,
  ArrowRight,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type { WorkflowStep } from "@/types/workflow";

const KIND_META: Record<
  WorkflowStep["kind"],
  { icon: LucideIcon; tone: string; sub: string }
> = {
  input: { icon: Inbox, tone: "bg-info/10 text-info", sub: "Nguồn vào" },
  review: {
    icon: UserCheck,
    tone: "bg-warning/10 text-warning",
    sub: "Người duyệt",
  },
  agent: { icon: Bot, tone: "bg-primary/10 text-primary", sub: "Agent ghi" },
  output: {
    icon: ListChecks,
    tone: "bg-success/10 text-success",
    sub: "Kết quả",
  },
};

/** Read-only flow diagram: Input → Review → task-de → Task. */
export function WorkflowCanvas({ steps }: { steps: WorkflowStep[] }) {
  return (
    <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:overflow-x-auto">
      {steps.map((step, i) => {
        const meta = KIND_META[step.kind];
        const Icon = meta.icon;
        return (
          <div key={step.key} className="flex items-center gap-2 sm:gap-3">
            <div className="flex min-w-[8.5rem] flex-1 items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 sm:flex-none">
              <span
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-lg",
                  meta.tone,
                )}
              >
                <Icon size={17} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{step.label}</div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {meta.sub}
                </div>
              </div>
            </div>
            {i < steps.length - 1 && (
              <ArrowRight
                size={16}
                className="mx-auto shrink-0 rotate-90 text-muted-foreground/60 sm:rotate-0"
                aria-hidden
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
