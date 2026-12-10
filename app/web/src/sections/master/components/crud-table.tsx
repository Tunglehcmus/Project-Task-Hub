import { ChevronsUpDown, Pencil, Trash2 } from "lucide-react";
import { Button, Combobox } from "@/components/ui";
import type { Column } from "../view/master-crud-view";

export function CrudTable<T extends { id: number; name: string }>({
  columns,
  rows,
  loading,
  onEdit,
  onDelete,
  onPatch,
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  loading: boolean;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
  onPatch: (id: number, body: Record<string, unknown>) => void;
}) {
  return (
    <table className="w-full text-sm">
      <thead className="bg-muted/50 text-xs text-muted-foreground">
        <tr>
          {columns.map((c) => (
            <th
              key={c.header}
              scope="col"
              className="px-4 py-2.5 text-left font-medium"
            >
              {c.header}
            </th>
          ))}
          <th scope="col" className="w-20 px-4 py-2.5">
            <span className="sr-only">Hành động</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows?.map((row) => (
          <tr
            key={row.id}
            className="border-t border-border transition-colors hover:bg-muted/40"
          >
            {columns.map((c) => (
              <td key={c.header} className="px-4 py-2.5">
                {c.edit ? (
                  <Combobox
                    title={`Đổi ${c.header}`}
                    value={c.edit.value(row)}
                    options={c.edit.options}
                    allowClear={c.edit.allowClear}
                    placeholder={c.edit.placeholder}
                    onChange={(v) => onPatch(row.id, { [c.edit!.field]: v })}
                    triggerClassName="min-w-0"
                  >
                    <span className="group/cell inline-flex max-w-full items-center gap-1 rounded-md border border-border/60 px-2 py-1 transition-colors hover:border-primary/40 hover:bg-muted">
                      {c.render(row)}
                      <ChevronsUpDown
                        size={12}
                        className="shrink-0 text-muted-foreground/50"
                      />
                    </span>
                  </Combobox>
                ) : (
                  c.render(row)
                )}
              </td>
            ))}
            <td className="px-4 py-2.5">
              <div className="flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Sửa ${row.name}`}
                  onClick={() => onEdit(row)}
                >
                  <Pencil size={14} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Xóa ${row.name}`}
                  onClick={() => onDelete(row)}
                >
                  <Trash2 size={14} className="text-destructive" />
                </Button>
              </div>
            </td>
          </tr>
        ))}
        {!loading && !rows?.length && (
          <tr>
            <td
              colSpan={columns.length + 1}
              className="px-4 py-10 text-center text-muted-foreground"
            >
              Chưa có dữ liệu.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
