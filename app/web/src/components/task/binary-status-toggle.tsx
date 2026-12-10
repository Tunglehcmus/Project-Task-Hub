import { Check } from "lucide-react";
import { binaryStatusMeta, toBinaryStatus } from "@/lib/colors";
import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/types/task";

export function BinaryStatusToggle({
  status,
  onClick,
  className,
  showLabel = true,
  labelClassName,
  stopPropagation = false,
}: {
  status: StatusCategory;
  onClick: () => void;
  className?: string;
  showLabel?: boolean;
  labelClassName?: string;
  stopPropagation?: boolean;
}) {
  const meta = binaryStatusMeta(status);
  const done = toBinaryStatus(status) === "done";
  return (
    <button
      type="button"
      title={done ? "Đánh dấu Todo" : "Đánh dấu Done"}
      aria-label={done ? "Đánh dấu Todo" : "Đánh dấu Done"}
      onPointerDown={(e) => {
        if (stopPropagation) e.stopPropagation();
      }}
      onClick={(e) => {
        if (stopPropagation) e.stopPropagation();
        onClick();
      }}
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
        className,
      )}
      style={{ color: meta.color }}
    >
      <span
        className={cn(
          "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
          done && "text-white",
        )}
        style={{
          background: done ? meta.color : "transparent",
          borderColor: done ? meta.color : `${meta.color}99`,
        }}
      >
        {done && <Check size={11} strokeWidth={3} />}
      </span>
      {showLabel && <span className={cn("truncate", labelClassName)}>{meta.label}</span>}
    </button>
  );
}
