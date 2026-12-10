import { useMemo } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  IdentityDot,
  IdentityOptionTag,
  IdentityTag,
  identityTone,
} from "@/components/task";
import { Button, Combobox, Input, type ComboboxOption } from "@/components/ui";
import { useFilters } from "@/hooks/use-filters";
import { useDepartments, useProjects, usePeople } from "@/hooks/queries/use-masters";
import { personComboboxOptions } from "@/lib/person-options";
import { projectDisplayName, projectSearchKeywords } from "@/lib/project-display";
import type { TaskView } from "@/types/task";

const STATUS_FILTERS = [
  { key: "", label: "Tất cả" },
  { key: "not_started,in_progress", label: "Đang mở" },
  { key: "done", label: "Done" },
];

// View switching lives in the sidebar (Workspace section) — this toolbar is
// filters + search only.
export function BoardToolbar({ tasks = [] }: { tasks?: TaskView[] }) {
  const { filters, setParam, setMany, clearFilters } = useFilters();
  const { data: projects } = useProjects();
  const { data: people } = usePeople();
  const { data: departments } = useDepartments();
  const departmentById = useMemo(
    () => new Map((departments ?? []).map((d) => [d.id, d])),
    [departments],
  );
  const projectOptions = useMemo<ComboboxOption[]>(
    () =>
      projects?.map((p) => {
        const tone = identityTone({ color: p.color, seed: `project:${p.id}:${p.name}` });
        return {
          value: p.id,
          label: projectDisplayName(p),
          keywords: projectSearchKeywords(p),
          icon: <IdentityDot tone={tone} />,
        };
      }) ?? [],
    [projects],
  );
  const peopleOptions = useMemo<ComboboxOption[]>(
    () =>
      personComboboxOptions({
        people,
        departmentById,
        tasks,
      }),
    [people, departmentById, tasks],
  );
  const departmentOptions = useMemo<ComboboxOption[]>(
    () =>
      departments?.map((d) => {
        const tone = identityTone({ color: d.color, seed: `department:${d.id}:${d.name}` });
        return {
          value: d.id,
          label: d.name,
          icon: <IdentityDot tone={tone} />,
          tag: <IdentityOptionTag label="Bộ phận" tone={tone} />,
        };
      }) ?? [],
    [departments],
  );
  const selectedProject = projects?.find((p) => p.id === filters.projectId);
  const selectedPerson = people?.find((p) => p.id === filters.assigneeId);
  const selectedDepartment = departments?.find((d) => d.id === filters.departmentId);
  const hasFilters =
    !!filters.projectId ||
    !!filters.assigneeId ||
    !!filters.departmentId ||
    !!filters.status ||
    !!filters.q ||
    !!filters.filter;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* status quick filters — pills */}
      <div className="flex items-center gap-1">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s.key}
            onClick={() => setMany({ status: s.key || undefined, filter: undefined })}
            className={cn(
              "rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
              (filters.status ?? "") === s.key && !filters.filter
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted",
            )}
          >
            {s.label}
          </button>
        ))}
        <button
          onClick={() => setMany({ filter: "overdue", status: undefined })}
          className={cn(
            "rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
            filters.filter === "overdue"
              ? "bg-destructive/10 text-destructive"
              : "text-muted-foreground hover:bg-muted",
          )}
        >
          Quá hạn
        </button>
      </div>

      {/* right group — entity filters + search */}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Combobox
          title="Lọc theo dự án"
          value={filters.projectId ?? ""}
          options={projectOptions}
          allowClear
          clearLabel="Dự án: tất cả"
          placeholder="Tìm dự án…"
          onChange={(value) => setParam("project_id", value ? String(value) : undefined)}
        >
          <span className="inline-flex min-h-9 min-w-36 max-w-56 items-center rounded-lg border border-border bg-card px-2 text-sm hover:bg-muted">
            <IdentityTag
              label={projectDisplayName(selectedProject)}
              tone={identityTone({
                color: selectedProject?.color,
                seed: `project:${selectedProject?.id}:${selectedProject?.name}`,
              })}
              empty="Dự án: tất cả"
              className="border-0 px-0 py-0"
            />
          </span>
        </Combobox>

        <Combobox
          title="Lọc theo người"
          value={filters.assigneeId ?? ""}
          options={peopleOptions}
          allowClear
          clearLabel="Người: tất cả"
          placeholder="Tìm người…"
          onChange={(value) => setParam("assignee_id", value ? String(value) : undefined)}
        >
          <span className="inline-flex min-h-9 min-w-36 max-w-56 items-center rounded-lg border border-border bg-card px-2 text-sm hover:bg-muted">
            <IdentityTag
              label={selectedPerson?.name}
              tone={identityTone({
                color:
                  selectedPerson?.departmentId != null
                    ? departmentById.get(selectedPerson.departmentId)?.color
                    : null,
                seed: `person:${selectedPerson?.id}:${selectedPerson?.name}`,
              })}
              hint={
                selectedPerson?.departmentId != null
                  ? departmentById.get(selectedPerson.departmentId)?.name
                  : null
              }
              empty="Người: tất cả"
              className="border-0 px-0 py-0"
            />
          </span>
        </Combobox>

        <Combobox
          title="Lọc theo bộ phận"
          value={filters.departmentId ?? ""}
          options={departmentOptions}
          allowClear
          clearLabel="Bộ phận: tất cả"
          placeholder="Tìm bộ phận…"
          onChange={(value) => setParam("department_id", value ? String(value) : undefined)}
        >
          <span className="inline-flex min-h-9 min-w-36 max-w-56 items-center rounded-lg border border-border bg-card px-2 text-sm hover:bg-muted">
            <IdentityTag
              label={selectedDepartment?.name}
              tone={identityTone({
                color: selectedDepartment?.color,
                seed: `department:${selectedDepartment?.id}:${selectedDepartment?.name}`,
              })}
              empty="Bộ phận: tất cả"
              className="border-0 px-0 py-0"
            />
          </span>
        </Combobox>

        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Tìm theo tiêu đề"
            value={filters.q ?? ""}
            onChange={(e) => setParam("q", e.target.value || undefined)}
            placeholder="Tìm tiêu đề…"
            className="w-44 pl-8"
          />
        </div>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X size={13} /> Xóa lọc
          </Button>
        )}
      </div>
    </div>
  );
}
