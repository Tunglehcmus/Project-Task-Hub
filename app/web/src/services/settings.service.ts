import { api } from "@/lib/api";

/** Flat key/value config stored in `app_settings`. Secrets read back masked. */
export type Settings = Record<string, string | null>;

export const settingsService = {
  get: () => api.get<Settings>("/api/settings"),
  update: (patch: Settings) => api.patch<Settings>("/api/settings", patch),
};
