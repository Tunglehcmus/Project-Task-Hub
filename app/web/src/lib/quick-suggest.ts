import type { Person, TaskView } from "@/types/task";
import { binaryStatusMeta } from "@/lib/colors";

/**
 * Stepwise autocomplete for the quick-command bar (`>`). Nobody remembers
 * human-ids, so each step offers a searchable dropdown: pick the task (by title
 * or id) → pick the verb → pick the person / parent. Pure: given the current
 * bar text + loaded caches, return the active step + ranked suggestions.
 */
export type SuggestStage = "target" | "verb" | "pic" | "parent" | "none";

export interface Suggestion {
  key: string;
  primary: string;
  secondary?: string;
  /** the full new bar value when this item is picked */
  value: string;
}
export interface QuickSuggest {
  stage: SuggestStage;
  query: string;
  items: Suggestion[];
}

const VERBS: { key: string; primary: string; secondary: string }[] = [
  { key: "done", primary: "done", secondary: "đánh dấu xong" },
  { key: "todo", primary: "todo", secondary: "chưa làm" },
  { key: "+", primary: "+người", secondary: "đổi người phụ trách" },
  { key: "sub: ", primary: "sub:", secondary: "thêm việc con (a; b; c)" },
  { key: "under ", primary: "under", secondary: "gắn vào việc chính" },
  { key: "unparent", primary: "unparent", secondary: "tách ra việc chính" },
  { key: "title: ", primary: "title:", secondary: "đổi tên" },
];

const MAX = 8;
const refOf = (t: TaskView) => t.humanId ?? String(t.id);
const taskMatches = (t: TaskView, q: string) =>
  !q || refOf(t).toLowerCase().includes(q) || t.title.toLowerCase().includes(q);

export function computeQuickSuggest(
  value: string,
  tasks: TaskView[],
  people: Person[],
): QuickSuggest | null {
  if (!value.trimStart().startsWith(">")) return null;
  const afterGt = value.replace(/^\s*>\s*/, "");

  // a locked target = a full human-id (rest optional) or a numeric id + space
  const human = afterGt.match(/^(TASK-\d{4}-\d{4})(?:\s+([\s\S]*))?$/i);
  const num = afterGt.match(/^(\d+)\s+([\s\S]*)$/);
  let target: string | null = null;
  let rest = "";
  if (human) {
    target = human[1].toUpperCase();
    rest = human[2] ?? "";
  } else if (num) {
    target = num[1];
    rest = num[2];
  }

  // ---- TARGET: search the task to edit by id / title ----
  if (target == null) {
    const q = afterGt.trim().toLowerCase();
    const items = tasks
      .filter((t) => taskMatches(t, q))
      .slice(0, MAX)
      .map<Suggestion>((t) => ({
        key: `t:${t.id}`,
        primary: t.title,
        secondary: `${refOf(t)} · ${binaryStatusMeta(t.statusCategory).label}`,
        value: `>${refOf(t)} `,
      }));
    return { stage: "target", query: afterGt.trim(), items };
  }

  const restTrim = rest.replace(/^\s+/, "");

  // ---- PIC: +<name> ----
  if (restTrim.startsWith("+")) {
    const q = restTrim.slice(1).trim().toLowerCase();
    const items = people
      .filter((p) => p.isActive)
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .slice(0, MAX)
      .map<Suggestion>((p) => ({
        key: `p:${p.id}`,
        primary: p.name,
        secondary: "đổi người phụ trách",
        value: `>${target} +${p.name}`,
      }));
    return { stage: "pic", query: q, items };
  }

  // ---- PARENT: under <ref> ----
  const underM = restTrim.match(/^under\s+([\s\S]*)$/i);
  if (underM) {
    const q = underM[1].trim().toLowerCase();
    const items = tasks
      .filter((t) => t.parentTaskId == null) // only root tasks can be a parent
      .filter((t) => refOf(t).toLowerCase() !== target!.toLowerCase())
      .filter((t) => taskMatches(t, q))
      .slice(0, MAX)
      .map<Suggestion>((t) => ({
        key: `par:${t.id}`,
        primary: t.title,
        secondary: `${refOf(t)} · gắn vào đây`,
        value: `>${target} under ${refOf(t)}`,
      }));
    return { stage: "parent", query: q, items };
  }

  // free-text verbs (sub:/title:/cancel:) → let them type, no dropdown
  if (/^(sub|title|cancel)\s*:/i.test(restTrim))
    return { stage: "none", query: "", items: [] };

  // ---- VERB ----
  const q = restTrim.toLowerCase();
  const items = VERBS.filter(
    (v) =>
      !q ||
      v.key.toLowerCase().startsWith(q) ||
      v.primary.toLowerCase().startsWith(q),
  ).map<Suggestion>((v) => ({
    key: `v:${v.key}`,
    primary: v.primary,
    secondary: v.secondary,
    value: `>${target} ${v.key}`,
  }));
  return { stage: "verb", query: q, items };
}

export const STAGE_HINT: Record<SuggestStage, string> = {
  target: "Chọn việc cần sửa — gõ tên hoặc mã",
  verb: "Chọn lệnh",
  pic: "Chọn người phụ trách",
  parent: "Chọn việc chính để gắn vào",
  none: "",
};
