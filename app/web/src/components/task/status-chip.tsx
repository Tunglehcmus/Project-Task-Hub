import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { binaryStatusMeta, toBinaryStatus } from "@/lib/colors";
import type { StatusCategory } from "@/types/task";

/** Status chip: tinted pill (color @ ~10% bg) + solid dot + label.
 *  Colors come from CSS tokens via `--c`; light mode renders identically
 *  to the previous `${hex}1a` background. */
export const statusChipVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-[var(--c)] bg-[color-mix(in_srgb,var(--c)_10.196%,transparent)]",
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

type StatusChipProps = VariantProps<typeof statusChipVariants> & {
  status: StatusCategory;
};

export function StatusChip({ status }: StatusChipProps) {
  const binaryStatus = toBinaryStatus(status);
  const meta = binaryStatusMeta(status);
  return (
    <span className={cn(statusChipVariants({ status: binaryStatus }))}>
      <span className="h-2 w-2 rounded-full bg-[var(--c)]" />
      {meta.label}
    </span>
  );
}
