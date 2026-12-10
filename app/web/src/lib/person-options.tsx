import type { ComboboxOption } from "@/components/ui";
import type { Department, Person, TaskView } from "@/types/task";

type DepartmentById = Map<number, Department>;

export function countTasksByAssignee(tasks: TaskView[]) {
  const counts = new Map<number, number>();
  for (const task of tasks) {
    if (task.assigneeId == null) continue;
    counts.set(task.assigneeId, (counts.get(task.assigneeId) ?? 0) + 1);
  }
  return counts;
}

export function personComboboxOptions({
  people,
  departmentById,
  tasks = [],
}: {
  people?: Person[];
  departmentById: DepartmentById;
  tasks?: TaskView[];
}): ComboboxOption[] {
  const counts = countTasksByAssignee(tasks);
  return [...(people ?? [])]
    .sort((a, b) => {
      const byCount = (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0);
      if (byCount !== 0) return byCount;
      return a.name.localeCompare(b.name, "vi");
    })
    .map((p) => {
      const dept = p.departmentId ? departmentById.get(p.departmentId) : undefined;
      const taskCount = counts.get(p.id) ?? 0;
      return {
        value: p.id,
        label: p.name,
        keywords: [
          dept?.name,
          p.kind,
          taskCount > 0 ? `${taskCount} task` : null,
        ].filter((keyword): keyword is string => Boolean(keyword)),
      };
    });
}
