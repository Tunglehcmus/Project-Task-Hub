import type { Department, Label, Person, Project } from "@/types/task";

/**
 * Quick-bar master-data search (`/` prefix). Type `/query` to search across
 * projects · people · departments · labels; picking one applies it as a board
 * filter (jump to that entity's tasks). Pure: given the bar text + loaded
 * caches, return the active query + ranked suggestions.
 */
export type FilterKind = "project" | "person" | "department" | "label";

export interface FilterSuggestion {
  key: string;
  kind: FilterKind;
  id: number;
  name: string;
  typeLabel: string; // "Dự án" | "Người" | "Bộ phận" | "Nhãn"
}

const MAX = 8;
const KIND_LABEL: Record<FilterKind, string> = {
  project: "Dự án",
  person: "Người",
  department: "Bộ phận",
  label: "Nhãn",
};

export const FILTER_KIND_DOT: Record<FilterKind, string> = {
  project: "bg-indigo-500",
  person: "bg-blue-500",
  department: "bg-emerald-500",
  label: "bg-purple-500",
};

export function computeMasterFilter(
  value: string,
  data: {
    projects?: Project[];
    people?: Person[];
    departments?: Department[];
    labels?: Label[];
  },
): { query: string; items: FilterSuggestion[] } | null {
  const t = value.trimStart();
  if (!t.startsWith("/")) return null;
  const q = t.replace(/^\/\s*/, "").trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);

  const items: FilterSuggestion[] = [];
  const push = (kind: FilterKind, arr: { id: number; name: string }[]) => {
    for (const x of arr)
      if (match(x.name))
        items.push({ key: `${kind}:${x.id}`, kind, id: x.id, name: x.name, typeLabel: KIND_LABEL[kind] });
  };
  // small sets first so they're not pushed out by a long people list
  push("project", data.projects ?? []);
  push("department", data.departments ?? []);
  push("label", data.labels ?? []);
  push("person", data.people ?? []);

  return { query: q, items: items.slice(0, MAX) };
}
