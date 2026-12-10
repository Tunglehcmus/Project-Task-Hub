import { api } from "@/lib/api";
import type { Summary } from "@/types/task";

export const summaryService = {
  get: () => api.get<Summary>("/api/summary"),
};
