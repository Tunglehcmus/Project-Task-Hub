import { cva } from "class-variance-authority";
import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/types/task";

/** Status → CSS color token. Solid dot; light mode renders identically
 *  to the previous hardcoded `STATUS_META.color`. */
export const statusDotVariants = cva(
  "inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--c)]",
  {
    variants: {
      status: {
        not_started: "[--c:var(--status-not-started)]",
        in_progress: "[--c:var(--status-in-progress)]",
        done: "[--c:var(--status-done)]",
        cancelled: "[--c:var(--status-cancelled)]",
      },
    },
  },
);

export function StatusDot({ status }: { status: StatusCategory }) {
  return <span className={cn(statusDotVariants({ status }))} />;
}
