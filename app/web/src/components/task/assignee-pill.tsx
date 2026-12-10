import { identityTone } from "./identity-tag";

/** Assignee pill — initial avatar + name. Color is stable per person name. */
export function AssigneePill({ name }: { name: string | null }) {
  if (!name) return <span className="text-xs text-muted-foreground">—</span>;
  const initial = name.trim().charAt(0).toUpperCase();
  const tone = identityTone({ seed: `person:${name}` });
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span
        className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold"
        style={{ background: tone.bg, color: tone.text }}
      >
        {initial}
      </span>
      <span className="truncate max-w-[8rem]">{name}</span>
    </span>
  );
}
