import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Card, Field, Input } from "@/components/ui";
import { useSaveSettings, useSettings } from "@/hooks/queries/use-settings";
import {
  settingsSchema,
  type SettingsForm,
} from "@/schemas/settings.schema";

const KNOWN: { key: keyof SettingsForm; label: string }[] = [
  { key: "telegram_bot_token", label: "Telegram bot token" },
  { key: "telegram_default_chat_id", label: "Telegram chat id mặc định" },
  { key: "stale_days", label: "Số ngày coi là 'stale'" },
];

export function SettingsPage() {
  const { data } = useSettings();
  const save = useSaveSettings();
  const form = useForm<SettingsForm>({
    resolver: zodResolver(settingsSchema),
    mode: "onChange",
    defaultValues: {
      telegram_bot_token: "",
      telegram_default_chat_id: "",
      stale_days: "",
    },
  });

  // Hydrate the form once the server values arrive (and after a save refetch).
  useEffect(() => {
    if (!data) return;
    form.reset({
      telegram_bot_token: data.telegram_bot_token ?? "",
      telegram_default_chat_id: data.telegram_default_chat_id ?? "",
      stale_days: data.stale_days ?? "",
    });
  }, [data, form]);

  const onSubmit = form.handleSubmit((values) => {
    // Send only the fields the user actually changed.
    const patch: Record<string, string> = {};
    for (const k of Object.keys(form.formState.dirtyFields) as (keyof SettingsForm)[]) {
      patch[k] = values[k] ?? "";
    }
    if (!Object.keys(patch).length) return;
    save.mutate(patch);
  });

  const dirtyCount = Object.keys(form.formState.dirtyFields).length;

  return (
    <div className="flex max-w-lg flex-col gap-3">
      <h1 className="text-lg font-semibold">Cài đặt</h1>
      <Card className="p-4">
        <p className="mb-3 text-xs text-muted-foreground">
          Cấu hình lưu ở <code>app_settings</code>. Giá trị bí mật (token) hiển thị
          ẩn (<code>***set***</code>); nhập giá trị mới để ghi đè.
        </p>
        <form onSubmit={onSubmit}>
          {KNOWN.map((s) => (
            <Field
              key={s.key}
              label={s.label}
              error={form.formState.errors[s.key]?.message}
            >
              <Input
                placeholder={data?.[s.key] ?? "(chưa đặt)"}
                {...form.register(s.key)}
              />
            </Field>
          ))}
          <Button
            type="submit"
            disabled={!dirtyCount || save.isPending || !form.formState.isValid}
          >
            Lưu
          </Button>
        </form>
      </Card>
    </div>
  );
}
