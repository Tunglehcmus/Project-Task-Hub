import { cn } from "@/lib/cn";
import { WORKFLOW_STATUS_META, TONE_CLASS } from "@/lib/workflow";
import type { WorkflowRunStatus } from "@/types/workflow";

/** Tinted pill + icon for a run/item status (matches the StatusChip idiom). */
export function WorkflowStatusBadge({
  status,
  className,
}: {
  status: WorkflowRunStatus;
  className?: string;
}) {
  const meta = WORKFLOW_STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        TONE_CLASS[meta.tone],
        className,
      )}
    >
      <Icon size={12} className={cn(meta.spin && "animate-spin")} />
      {meta.label}
    </span>
  );
}
