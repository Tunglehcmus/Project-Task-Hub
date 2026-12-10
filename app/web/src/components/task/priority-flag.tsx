import { Flag } from "lucide-react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { PRIORITY_META } from "@/lib/colors";
import type { Priority } from "@/types/task";

/** Priority → CSS color token, applied as `currentColor` so the lucide flag
 *  fills + strokes from one token. `none` renders nothing (handled below). */
const priorityFlagVariants = cva("inline-flex items-center", {
  variants: {
    priority: {
      urgent: "text-[var(--priority-urgent)]",
      high: "text-[var(--priority-high)]",
      medium: "text-[var(--priority-medium)]",
      low: "text-[var(--priority-low)]",
      none: "",
    },
  },
});

export function PriorityFlag({ priority }: { priority: Priority }) {
  const m = PRIORITY_META[priority];
  if (!m.color) return null;
  return (
    <span title={m.label} className={cn(priorityFlagVariants({ priority }))}>
      <Flag size={13} fill="currentColor" color="currentColor" />
    </span>
  );
}
