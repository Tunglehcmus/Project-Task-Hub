import { useState } from "react";
import {
  useDepartments,
  usePeople,
  type Person,
} from "@/hooks/queries/use-masters";
import {
  IdentityDot,
  IdentityOptionTag,
  IdentityTag,
  identityTone,
  personKindLabel,
} from "@/components/task";
import type { ComboboxOption } from "@/components/ui";
import { personSchema, type PersonForm } from "@/schemas/master.schema";
import { MasterCrudView } from "./view/master-crud-view";

const KIND_META: Record<string, { label: string; cls: string }> = {
  internal: { label: "Nội bộ", cls: "bg-muted text-muted-foreground" },
  partner: { label: "Đối tác", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  role: { label: "Vai trò", cls: "bg-blue-500/15 text-blue-600 dark:text-blue-400" },
};

export function PeoplePage() {
  const { data, isLoading } = usePeople();
  const { data: depts } = useDepartments();
  const [kindFilter, setKindFilter] = useState<string>("");
  const deptById = new Map((depts ?? []).map((d) => [d.id, d]));
  const deptOptions: ComboboxOption[] =
    depts?.map((d) => {
      const tone = identityTone({ color: d.color, seed: `department:${d.id}:${d.name}` });
      return {
        value: d.id,
        label: d.name,
        icon: <IdentityDot tone={tone} />,
        tag: <IdentityOptionTag label="Bộ phận" tone={tone} />,
      };
    }) ?? [];
  const rows = kindFilter ? data?.filter((p) => p.kind === kindFilter) : data;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1 self-end text-xs">
        <span className="text-muted-foreground">Lọc:</span>
        {[
          { k: "", label: "Tất cả" },
          { k: "internal", label: "Nội bộ" },
          { k: "partner", label: "Đối tác" },
          { k: "role", label: "Vai trò" },
        ].map((o) => (
          <button
            key={o.k}
            onClick={() => setKindFilter(o.k)}
            className={`rounded-md px-2 py-1 ${kindFilter === o.k ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <MasterCrudView<Person, PersonForm>
        config={{
          title: "Người",
          entity: "people",
          mergeEntity: "person",
          schema: personSchema,
          rows,
          loading: isLoading,
          empty: { name: "", kind: "internal", departmentId: "", telegramChatId: "" },
          toForm: (r) => ({
            name: r.name,
            kind: r.kind,
            departmentId: r.departmentId ?? "",
            telegramChatId: r.telegramChatId ?? "",
          }),
          fields: [
            { name: "name", label: "Tên", type: "text" },
            {
              name: "kind",
              label: "Loại",
              type: "select",
              options: [
                { value: "internal", label: "Nội bộ" },
                { value: "partner", label: "Đối tác (bên ngoài)" },
                { value: "role", label: "Vai trò (PM…)" },
              ],
            },
            {
              name: "departmentId",
              label: "Bộ phận",
              type: "select",
              options: deptOptions,
            },
            { name: "telegramChatId", label: "Telegram chat id", type: "text" },
          ],
          columns: [
            {
              header: "Tên",
              render: (r) => (
                <IdentityTag
                  label={r.name}
                  hint={personKindLabel(r.kind)}
                  tone={identityTone({
                    color: r.departmentId != null ? deptById.get(r.departmentId)?.color : null,
                    seed: `person:${r.id}:${r.name}`,
                  })}
                />
              ),
            },
            {
              header: "Loại",
              render: (r) => {
                const m = KIND_META[r.kind] ?? KIND_META.internal;
                return (
                  <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${m.cls}`}>
                    {m.label}
                  </span>
                );
              },
              edit: {
                field: "kind",
                value: (r) => r.kind,
                options: [
                  { value: "internal", label: "Nội bộ" },
                  { value: "partner", label: "Đối tác" },
                  { value: "role", label: "Vai trò" },
                ],
              },
            },
            {
              header: "Bộ phận",
              render: (r) => {
                const dept = r.departmentId != null ? deptById.get(r.departmentId) : undefined;
                return (
                  <IdentityTag
                    label={dept?.name}
                    tone={identityTone({
                      color: dept?.color,
                      seed: `department:${r.departmentId}:${dept?.name}`,
                    })}
                    empty="—"
                  />
                );
              },
              edit: {
                field: "departmentId",
                value: (r) => r.departmentId,
                options: deptOptions,
                allowClear: true,
                placeholder: "Tìm bộ phận…",
              },
            },
          ],
        }}
      />
    </div>
  );
}
