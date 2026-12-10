import type { ParsedQuickAdd } from "./quick-add";
import type { TaskFilters } from "@/hooks/use-filters";
import type { Department, Person, Project } from "@/types/task";

/** Filter dimensions a quick-created task can inherit from the active board filter. */
export type InheritKey = "project" | "assignee" | "department" | "label";
export interface InheritChip {
  key: InheritKey;
  label: string;
  /** id for project/assignee/department, name for label — both accepted by CreateTaskInput */
  value: string | number;
}

interface Masters {
  projects?: Project[];
  people?: Person[];
  departments?: Department[];
}

/**
 * Which active-filter dimensions a new quick-add task should inherit, so
 * "filter then quick-add" auto-tags the task. A dimension is skipped when the
 * user typed an explicit token for it (parsed.*), opted out of it (suppressed),
 * or the filter isn't set. Labels skip when already present (case-insensitive).
 * Pure — the UI renders these as removable chips and merges them into the payload.
 */
export function computeInheritedFilters(
  parsed: ParsedQuickAdd | null,
  filters: TaskFilters,
  suppressed: Set<InheritKey>,
  masters: Masters,
): InheritChip[] {
  const out: InheritChip[] = [];

  if (!parsed?.project && !suppressed.has("project") && filters.projectId != null) {
    const p = masters.projects?.find((x) => x.id === filters.projectId);
    if (p) out.push({ key: "project", label: p.name, value: p.id });
  }
  if (
    !parsed?.assignee &&
    !suppressed.has("assignee") &&
    filters.assigneeId != null
  ) {
    const p = masters.people?.find((x) => x.id === filters.assigneeId);
    if (p) out.push({ key: "assignee", label: p.name, value: p.id });
  }
  if (
    !parsed?.department &&
    !suppressed.has("department") &&
    filters.departmentId != null
  ) {
    const d = masters.departments?.find((x) => x.id === filters.departmentId);
    if (d) out.push({ key: "department", label: d.name, value: d.id });
  }
  if (filters.label && !suppressed.has("label")) {
    const already = parsed?.labels.some(
      (l) => l.toLowerCase() === filters.label!.toLowerCase(),
    );
    if (!already) out.push({ key: "label", label: filters.label, value: filters.label });
  }

  return out;
}
