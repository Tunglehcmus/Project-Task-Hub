import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { labelColor } from "@/lib/colors";

const FALLBACK_COLORS = [
  "blue",
  "green",
  "purple",
  "orange",
  "pink",
  "indigo",
  "yellow",
  "red",
  "brown",
  "gray",
] as const;

export interface IdentityTone {
  dot: string;
  bg: string;
  text: string;
}

function hashSeed(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function identityColorName(seed: string | number | null | undefined) {
  const s = String(seed ?? "gray").trim();
  if (!s) return "gray";
  return FALLBACK_COLORS[hashSeed(s) % FALLBACK_COLORS.length];
}

export function identityTone({
  color,
  seed,
}: {
  color?: string | null;
  seed: string | number | null | undefined;
}): IdentityTone {
  return labelColor(color || identityColorName(seed));
}

export function personKindLabel(kind: string | null | undefined) {
  if (kind === "partner") return "Đối tác";
  if (kind === "role") return "Vai trò";
  return "Nội bộ";
}

export function IdentityDot({ tone }: { tone: IdentityTone }) {
  return (
    <span
      className="h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ background: tone.dot }}
    />
  );
}

export function IdentityOptionTag({
  label,
  tone,
}: {
  label: string;
  tone: IdentityTone;
}) {
  return (
    <span
      className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
      style={{ background: tone.bg, color: tone.text }}
    >
      {label}
    </span>
  );
}

export function IdentityTag({
  label,
  tone,
  prefix,
  hint,
  empty,
  className,
}: {
  label: string | null | undefined;
  tone: IdentityTone;
  prefix?: string | null;
  hint?: string | null;
  empty?: string;
  className?: string;
}) {
  if (!label) {
    return <span className="text-muted-foreground">{empty ?? "—"}</span>;
  }

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-0.5 text-sm font-medium",
        className,
      )}
      style={
        {
          background: tone.bg,
          color: tone.text,
          borderColor: `color-mix(in srgb, ${tone.dot} 32%, transparent)`,
        } satisfies CSSProperties
      }
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tone.dot }} />
      <span className="min-w-0 truncate">{label}</span>
      {prefix && <span className="shrink-0 text-[10px] opacity-65">{prefix}</span>}
      {hint && <span className="shrink-0 text-[10px] opacity-70">{hint}</span>}
    </span>
  );
}
