import { useLabels, type Label } from "@/hooks/queries/use-masters";
import { labelSchema, type LabelForm } from "@/schemas/master.schema";
import { labelColor, LABEL_PALETTE } from "@/lib/colors";
import { MasterCrudView } from "./view/master-crud-view";
import type { ComboboxOption } from "@/components/ui";

const COLOR_OPTIONS: ComboboxOption[] = Object.keys(LABEL_PALETTE).map((c) => ({
  value: c,
  label: c,
  icon: (
    <span
      className="h-2.5 w-2.5 rounded-full"
      style={{ background: labelColor(c).dot }}
    />
  ),
}));

export function LabelsPage() {
  const { data, isLoading } = useLabels();
  return (
    <MasterCrudView<Label, LabelForm>
      config={{
        title: "Nhãn",
        entity: "labels",
        mergeEntity: "label",
        schema: labelSchema,
        rows: data,
        loading: isLoading,
        empty: { name: "", color: "gray" },
        toForm: (r) => ({ name: r.name, color: r.color as LabelForm["color"] }),
        fields: [
          { name: "name", label: "Tên nhãn", type: "text" },
          {
            name: "color",
            label: "Màu",
            type: "select",
            options: Object.keys(LABEL_PALETTE).map((c) => ({ value: c, label: c })),
          },
        ],
        columns: [
          {
            header: "Nhãn",
            render: (r) => {
              const c = labelColor(r.color);
              return (
                <span
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium"
                  style={{ background: c.bg, color: c.text }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.dot }} />
                  {r.name}
                </span>
              );
            },
          },
          {
            header: "Màu",
            render: (r) => r.color,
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
