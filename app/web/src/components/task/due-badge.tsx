import { cva } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { dueTone, formatDue } from "@/lib/due";

/** Due tone → CSS color token. bg = color @ ~8% (matches prior `${hex}14`).
 *  When there's only free-text (no dueAt) the prior code used the gray
 *  `#9ca3af`; that's the `future` token, so we fall back to it. */
const dueBadgeVariants = cva(
  "inline-flex items-center rounded px-1.5 py-0.5 text-xs text-[var(--c)] bg-[color-mix(in_srgb,var(--c)_7.84%,transparent)]",
  {
    variants: {
      tone: {
        overdue: "[--c:var(--due-overdue)]",
        today: "[--c:var(--due-today)]",
        tomorrow: "[--c:var(--due-tomorrow)]",
        soon: "[--c:var(--due-soon)]",
        future: "[--c:var(--due-future)]",
        none: "[--c:var(--due-future)]",
      },
    },
  },
);

export function DueBadge({
  dueAt,
  dueText,
}: {
  dueAt: string | null;
  dueText: string | null;
}) {
  if (!dueAt && !dueText) return null;
  const tone = dueAt ? dueTone(dueAt) : "none";
  return (
    <span className={cn(dueBadgeVariants({ tone }))}>
      {formatDue(dueAt, dueText)}
    </span>
  );
}
