import type { FieldValues, UseFormReturn } from "react-hook-form";
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
} from "@/components/ui";
import type { FieldSpec } from "../view/master-crud-view";

export function CrudFormModal<TForm extends FieldValues>({
  open,
  onClose,
  title,
  fields,
  form,
  onSubmit,
  submitting,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  fields: FieldSpec<TForm>[];
  form: UseFormReturn<TForm>;
  onSubmit: (e?: React.BaseSyntheticEvent) => void;
  submitting: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={onSubmit} autoComplete="off">
        {fields.map((f, index) => (
          <Field
            key={f.name}
            label={f.label}
            error={form.formState.errors[f.name]?.message as string | undefined}
          >
            {f.type === "textarea" ? (
              <Textarea
                rows={3}
                autoComplete="off"
                autoFocus={index === 0}
                data-autofocus={index === 0 ? "true" : undefined}
                {...form.register(f.name)}
              />
            ) : f.type === "select" ? (
              <Select
                {...form.register(f.name)}
                autoFocus={index === 0}
                data-autofocus={index === 0 ? "true" : undefined}
                className="w-full"
              >
                <option value="">—</option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                placeholder={f.placeholder}
                autoComplete="off"
                autoFocus={index === 0}
                data-autofocus={index === 0 ? "true" : undefined}
                {...form.register(f.name)}
              />
            )}
          </Field>
        ))}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" disabled={submitting}>
            Lưu
          </Button>
        </div>
      </form>
    </Modal>
  );
}
