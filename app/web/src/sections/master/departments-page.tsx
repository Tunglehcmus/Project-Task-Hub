import {
  useDepartments,
  type Department,
} from "@/hooks/queries/use-masters";
import {
  departmentSchema,
  type DepartmentForm,
} from "@/schemas/master.schema";
import { LABEL_PALETTE, labelColor } from "@/lib/colors";
import {
  IdentityDot,
  IdentityOptionTag,
  IdentityTag,
  identityTone,
} from "@/components/task";
import { MasterCrudView } from "./view/master-crud-view";
import type { ComboboxOption } from "@/components/ui";

const COLOR_OPTIONS: ComboboxOption[] = Object.keys(LABEL_PALETTE).map((c) => ({
  value: c,
  label: c,
  icon: <IdentityDot tone={labelColor(c)} />,
  tag: <IdentityOptionTag label="Màu" tone={labelColor(c)} />,
}));

export function DepartmentsPage() {
  const { data, isLoading } = useDepartments();
  return (
    <MasterCrudView<Department, DepartmentForm>
      config={{
        title: "Bộ phận",
        entity: "departments",
        mergeEntity: "department",
        schema: departmentSchema,
        rows: data,
        loading: isLoading,
        empty: { name: "", color: "" },
        toForm: (r) => ({ name: r.name, color: r.color ?? "" }),
        fields: [
          { name: "name", label: "Tên bộ phận", type: "text" },
          {
            name: "color",
            label: "Màu",
            type: "select",
            options: Object.keys(LABEL_PALETTE).map((c) => ({ value: c, label: c })),
          },
        ],
        columns: [
          {
            header: "Tên",
            render: (r) => (
              <IdentityTag
                label={r.name}
                tone={identityTone({
                  color: r.color,
                  seed: `department:${r.id}:${r.name}`,
                })}
              />
            ),
          },
          {
            header: "Màu",
            render: (r) =>
              r.color ? (
                <span className="inline-flex items-center gap-1.5">
                  <IdentityDot tone={labelColor(r.color)} />
                  {r.color}
                </span>
              ) : (
                "—"
              ),
            edit: {
              field: "color",
              value: (r) => r.color,
              options: COLOR_OPTIONS,
              allowClear: true,
              placeholder: "Tìm màu…",
            },
          },
        ],
      }}
    />
  );
}
