import { labelColor } from "@/lib/colors";
import type { LabelChip } from "@/types/task";

/** Label chips — data-driven (any of the 10 Notion colors), so color comes
 *  from `labelColor()` which now resolves to CSS tokens. */
export function LabelChips({ labels }: { labels: LabelChip[] }) {
  if (!labels?.length) return null;
  return (
    <span className="inline-flex flex-nowrap gap-1 overflow-hidden">
      {labels.map((l) => {
        const c = labelColor(l.color);
        return (
          <span
            key={l.id}
            className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
            style={{ background: c.bg, color: c.text }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: c.dot }}
            />
            {l.name}
          </span>
        );
      })}
    </span>
  );
}
