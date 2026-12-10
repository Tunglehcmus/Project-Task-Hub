import { useProjects, type Project } from "@/hooks/queries/use-masters";
import { projectSchema, type ProjectForm } from "@/schemas/master.schema";
import {
  IdentityDot,
  IdentityOptionTag,
  IdentityTag,
  identityTone,
} from "@/components/task";
import { LABEL_PALETTE, labelColor } from "@/lib/colors";
import { projectDisplayName } from "@/lib/project-display";
import type { ComboboxOption } from "@/components/ui";
import { MasterCrudView } from "./view/master-crud-view";

const COLOR_OPTIONS: ComboboxOption[] = Object.keys(LABEL_PALETTE).map((c) => ({
  value: c,
  label: c,
  icon: <IdentityDot tone={labelColor(c)} />,
  tag: <IdentityOptionTag label="Màu" tone={labelColor(c)} />,
}));

export function ProjectsPage() {
  const { data, isLoading } = useProjects();
  return (
    <MasterCrudView<Project, ProjectForm>
      config={{
        title: "Dự án",
        entity: "projects",
        mergeEntity: "project",
        schema: projectSchema,
        rows: data,
        loading: isLoading,
        empty: { name: "", shortName: "", description: "", status: "active", color: "" },
        toForm: (r) => ({
          name: r.name,
          shortName: r.shortName ?? "",
          description: r.description ?? "",
          status: r.status as ProjectForm["status"],
          color: r.color ?? "",
        }),
        fields: [
          { name: "shortName", label: "Tên ngắn", type: "text" },
          { name: "name", label: "Tên dự án", type: "text" },
          { name: "description", label: "Mô tả", type: "textarea" },
          {
            name: "status",
            label: "Trạng thái",
            type: "select",
            options: [
              { value: "active", label: "Active" },
              { value: "on_hold", label: "On hold" },
              { value: "done", label: "Done" },
              { value: "archived", label: "Archived" },
            ],
          },
          {
            name: "color",
            label: "Màu thẻ",
            type: "select",
            options: Object.keys(LABEL_PALETTE).map((c) => ({ value: c, label: c })),
          },
        ],
        columns: [
          { header: "Mã", render: (r) => <span className="text-xs text-muted-foreground">{r.humanId ?? "—"}</span> },
          {
            header: "Tên ngắn",
            render: (r) => (
              <IdentityTag
                label={projectDisplayName(r)}
                tone={identityTone({ color: r.color, seed: `project:${r.id}:${r.name}` })}
              />
            ),
          },
          { header: "Tên đầy đủ", render: (r) => <span className="font-medium">{r.name}</span> },
          {
            header: "Trạng thái",
            render: (r) => r.status,
            edit: {
              field: "status",
              value: (r) => r.status,
              options: [
                { value: "active", label: "Active" },
                { value: "on_hold", label: "On hold" },
                { value: "done", label: "Done" },
                { value: "archived", label: "Archived" },
              ],
            },
          },
          {
            header: "Màu",
            render: (r) => (
              <span className="inline-flex items-center gap-1.5">
                <IdentityDot tone={labelColor(r.color)} />
                {r.color ?? "auto"}
              </span>
            ),
            edit: {
              field: "color",
              value: (r) => r.color,
              options: COLOR_OPTIONS,
              placeholder: "Tìm màu…",
            },
          },
        ],
      }}
    />
  );
}
