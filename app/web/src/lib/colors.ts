import type { Priority, StatusCategory } from "@/types/task";

/** Status colors + display labels (PRD §10.4). */
export const STATUS_META: Record<
  StatusCategory,
  { label: string; color: string; column: string }
> = {
  not_started: { label: "Todo", color: "#3b82f6", column: "Todo" },
  in_progress: { label: "Todo", color: "#3b82f6", column: "Todo" },
  done: { label: "Done", color: "#10b981", column: "Done" },
  cancelled: { label: "Todo", color: "#3b82f6", column: "Todo" },
};

export const STATUS_ORDER: StatusCategory[] = [
  "not_started",
  "in_progress",
  "done",
  "cancelled",
];

export type BinaryStatusCategory = Extract<StatusCategory, "not_started" | "done">;

export const BINARY_STATUS_ORDER: BinaryStatusCategory[] = [
  "not_started",
  "done",
];

export const toBinaryStatus = (status: StatusCategory): BinaryStatusCategory =>
  status === "done" ? "done" : "not_started";

export const nextBinaryStatus = (status: StatusCategory): BinaryStatusCategory =>
  status === "done" ? "not_started" : "done";

export const binaryStatusMeta = (status: StatusCategory) =>
  STATUS_META[toBinaryStatus(status)];

/** Priority colors hot→cool (PRD §10.4). */
export const PRIORITY_META: Record<
  Priority,
  { label: string; color: string | null }
> = {
  urgent: { label: "Urgent", color: "#ef4444" },
  high: { label: "High", color: "#f97316" },
  medium: { label: "Medium", color: "#eab308" },
  low: { label: "Low", color: "#94a3b8" },
  none: { label: "None", color: null },
};
export const PRIORITY_ORDER: Priority[] = [
  "urgent",
  "high",
  "medium",
  "low",
  "none",
];
export const priorityRank: Record<Priority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

/** Notion 10-color label palette → tri-value (dot / bg tint / text).
 *  Phase 3: colors come from CSS tokens (see :root/.dark in index.css) so
 *  light mode is unchanged while dark mode lifts the muted tones. `bg` is the
 *  dot token at ~13.3% alpha — equivalent to the prior `${hex}22` suffix. */
const LABEL_NAMES = [
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
  "indigo",
] as const;

export const LABEL_PALETTE: Record<
  string,
  { dot: string; bg: string; text: string }
> = Object.fromEntries(
  LABEL_NAMES.map((n) => [
    n,
    {
      dot: `var(--label-${n}-dot)`,
      bg: `color-mix(in srgb, var(--label-${n}-dot) 13.33%, transparent)`,
      text: `var(--label-${n}-text)`,
    },
  ]),
);

export function labelColor(name: string | null | undefined) {
  return LABEL_PALETTE[(name ?? "gray").toLowerCase()] ?? LABEL_PALETTE.gray;
}
