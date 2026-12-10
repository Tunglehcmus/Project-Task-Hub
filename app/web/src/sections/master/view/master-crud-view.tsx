import { useState } from "react";
import {
  useForm,
  type DefaultValues,
  type FieldValues,
  type Path,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ZodType, ZodTypeDef } from "zod";
import { Plus } from "lucide-react";
import { Button, Card, type ComboboxOption } from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  useMasterMutations,
  type MasterEntity,
  type MasterMergeEntity,
} from "@/hooks/queries/use-masters";
import { CrudTable } from "../components/crud-table";
import { CrudFormModal } from "../components/crud-form-modal";
import { MasterMergePanel } from "../components/master-merge-panel";
import type { ReactNode } from "react";

export interface FieldSpec<TForm extends FieldValues> {
  name: Path<TForm>;
  label: string;
  type: "text" | "textarea" | "select";
  options?: { value: string | number; label: string }[];
  placeholder?: string;
}
export interface Column<T> {
  header: string;
  render: (row: T) => ReactNode;
  /** Optional inline quick-edit: click cell → searchable Combobox popover. */
  edit?: {
    field: string;
    value: (row: T) => string | number | null;
    options: ComboboxOption[];
    allowClear?: boolean;
    placeholder?: string;
  };
}
export interface CrudConfig<T, TForm extends FieldValues> {
  title: string;
  entity: MasterEntity;
  schema: ZodType<unknown, ZodTypeDef, TForm>;
  fields: FieldSpec<TForm>[];
  columns: Column<T>[];
  toForm: (row: T) => TForm;
  empty: DefaultValues<TForm>;
  rows: T[] | undefined;
  loading: boolean;
  mergeEntity?: MasterMergeEntity;
}

export function MasterCrudView<
  T extends { id: number; name: string },
  TForm extends FieldValues,
>({
  config,
}: {
  config: CrudConfig<T, TForm>;
}) {
  const { create, update, remove } = useMasterMutations(config.entity);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);
  const form = useForm<TForm>({
    resolver: zodResolver(config.schema),
    mode: "onChange",
  });

  const openCreate = () => {
    form.reset(config.empty);
    setEditing(null);
    setOpen(true);
  };
  const openEdit = (row: T) => {
    form.reset(config.toForm(row) as DefaultValues<TForm>);
    setEditing(row);
    setOpen(true);
  };
  const submit = form.handleSubmit((values) => {
    const onSuccess = () => setOpen(false);
    const body = values as Record<string, unknown>;
    if (editing) update.mutate({ id: editing.id, body }, { onSuccess });
    else create.mutate(body, { onSuccess });
  });
  const onDelete = (row: T) => {
    if (!confirm(`Xóa "${row.name}"?`)) return;
    remove.mutate(
      { id: row.id },
      {
        onError: (e) => {
          if (
            e instanceof ApiError &&
            e.status === 409 &&
            confirm(`${e.message}\n\nVẫn xóa và gỡ liên kết?`)
          )
            remove.mutate({ id: row.id, force: true });
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">{config.title}</h1>
        <Button onClick={openCreate}>
          <Plus size={15} /> Thêm
        </Button>
      </div>
      {config.mergeEntity && (
        <MasterMergePanel entity={config.mergeEntity} rows={config.rows} />
      )}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <CrudTable
            columns={config.columns}
            rows={config.rows}
            loading={config.loading}
            onEdit={openEdit}
            onDelete={onDelete}
            onPatch={(id, body) => update.mutate({ id, body })}
          />
        </div>
      </Card>

      <CrudFormModal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Sửa ${config.title}` : `Thêm ${config.title}`}
        fields={config.fields}
        form={form}
        onSubmit={submit}
        submitting={create.isPending || update.isPending}
      />
    </div>
  );
}
