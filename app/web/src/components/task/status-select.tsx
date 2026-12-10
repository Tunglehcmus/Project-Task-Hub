import { cva } from "class-variance-authority";
import { cn } from "@/lib/cn";
import {
  BINARY_STATUS_ORDER,
  binaryStatusMeta,
  toBinaryStatus,
} from "@/lib/colors";
import { Combobox, type ComboboxOption } from "@/components/ui";
import type { StatusCategory } from "@/types/task";

/** Status → CSS color token for the inline status picker text color. */
const statusSelectVariants = cva(
  "h-7 rounded-md border border-border bg-card px-1.5 text-xs text-[var(--c)] outline-none focus:ring-2 focus:ring-primary/30",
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

const STATUS_OPTIONS: ComboboxOption[] = BINARY_STATUS_ORDER.map((s) => ({
  value: s,
  label: binaryStatusMeta(s).label,
}));

/** Inline status changer; click opens searchable picker focused in the search box. */
export function StatusSelect({
  status,
  onChange,
}: {
  status: StatusCategory;
  onChange: (s: StatusCategory) => void;
}) {
  const binaryStatus = toBinaryStatus(status);
  return (
    <Combobox
      options={STATUS_OPTIONS}
      value={binaryStatus}
      onChange={(value) => onChange(value as StatusCategory)}
      placeholder="Tìm trạng thái…"
      title="Đổi trạng thái"
      triggerClassName={cn(statusSelectVariants({ status: binaryStatus }))}
    >
      <span className="block truncate">{binaryStatusMeta(status).label}</span>
    </Combobox>
  );
}
