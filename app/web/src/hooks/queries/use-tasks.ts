import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/config/query-keys";
import { taskService } from "@/services/task.service";
import { summaryService } from "@/services/summary.service";
import { toTaskDetail, toTaskList } from "@/adapters/task.adapter";
import type { TaskFilters } from "@/hooks/use-filters";

export function useTasks(filters: TaskFilters) {
  return useQuery({
    queryKey: queryKeys.tasks.list(filters),
    queryFn: () => taskService.list(filters),
    select: (r) => toTaskList(r).rows,
  });
}

export function useTask(id: number | null) {
  return useQuery({
    queryKey: queryKeys.tasks.detail(id ?? 0),
    queryFn: async () => toTaskDetail(await taskService.detail(id as number)),
    enabled: id != null,
  });
}

export function useSummary() {
  return useQuery({
    queryKey: queryKeys.summary,
    queryFn: () => summaryService.get(),
  });
}
