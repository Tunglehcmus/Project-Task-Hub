import type { TaskFilters } from "@/hooks/use-filters";

export const queryKeys = {
  tasks: {
    all: ["tasks"] as const,
    lists: ["tasks", "list"] as const, // prefix matching every filtered list cache
    list: (f: TaskFilters) => ["tasks", "list", f] as const,
    detail: (id: number) => ["tasks", "detail", id] as const,
  },
  summary: ["summary"] as const,
  settings: ["settings"] as const,
  projects: ["projects"] as const,
  people: ["people"] as const,
  departments: ["departments"] as const,
  labels: ["labels"] as const,
  workflows: {
    activity: ["workflows", "activity"] as const,
    capabilities: ["workflows", "capabilities"] as const,
  },
  sharing: {
    session: ["sharing", "session"] as const,
    inbox: ["sharing", "inbox"] as const,
    ownerState: (taskId: number) => ["sharing", "owner", taskId] as const,
    detail: (taskId: number) => ["sharing", "detail", taskId] as const,
    notifications: ["sharing", "notifications"] as const,
    ownerRequests: ["sharing", "owner-requests"] as const,
    ownerNotifications: ["sharing", "owner-notifications"] as const,
  },
} as const;
