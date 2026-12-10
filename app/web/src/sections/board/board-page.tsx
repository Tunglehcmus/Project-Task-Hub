import { useFilters } from "@/hooks/use-filters";
import { useTasks } from "@/hooks/queries/use-tasks";
import { BoardView } from "./view/board-view";

export function BoardPage() {
  const { filters, view, clearFilters } = useFilters();
  const { data: tasks, isLoading, error } = useTasks(filters);
  const hasFilters =
    !!filters.projectId ||
    !!filters.assigneeId ||
    !!filters.departmentId ||
    !!filters.label ||
    !!filters.status ||
    !!filters.q ||
    !!filters.filter ||
    !!filters.dueBefore;

  return (
    <BoardView
      tasks={tasks}
      isLoading={isLoading}
      error={error}
      view={view}
      hasFilters={hasFilters}
      onClearFilters={clearFilters}
    />
  );
}
