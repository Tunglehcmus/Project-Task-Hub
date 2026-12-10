import { z } from "zod";

/**
 * App settings form. All fields are free-text inputs (UI shows masked secrets),
 * so every field is an optional string; only `stale_days`, when filled, must be
 * a positive integer. The page sends just the dirty fields on save.
 */
export const settingsSchema = z.object({
  telegram_bot_token: z.string().optional(),
  telegram_default_chat_id: z.string().optional(),
  stale_days: z
    .string()
    .optional()
    .refine(
      (v) => v == null || v === "" || /^\d+$/.test(v.trim()),
      "Phải là số nguyên dương",
    )
    .refine(
      (v) => v == null || v === "" || Number(v.trim()) > 0,
      "Phải lớn hơn 0",
    ),
});

export type SettingsForm = z.infer<typeof settingsSchema>;
