import { useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export type ViewMode = "list" | "kanban" | "calendar" | "gantt";

/** Filter state lives entirely in the URL (PRD §10.1 — shareable, zero store). */
export interface TaskFilters {
  status?: string;
  projectId?: number;
  departmentId?: number;
  assigneeId?: number;
  label?: string;
  q?: string;
  dueBefore?: string;
  filter?: "overdue" | "stale";
}

const num = (v: string | null) => (v ? Number(v) || undefined : undefined);

export function useFilters() {
  const [params, setParams] = useSearchParams();

  const filters: TaskFilters = useMemo(
    () => ({
      status: params.get("status") || undefined,
      projectId: num(params.get("project_id")),
      departmentId: num(params.get("department_id")),
      assigneeId: num(params.get("assignee_id")),
      label: params.get("label") || undefined,
      q: params.get("q") || undefined,
      dueBefore: params.get("due_before") || undefined,
      filter:
        params.get("filter") === "overdue"
          ? "overdue"
          : params.get("filter") === "stale"
            ? "stale"
            : undefined,
    }),
    [params],
  );

  const viewParam = params.get("view");
  const view: ViewMode =
    viewParam === "kanban"
      ? "kanban"
      : viewParam === "calendar"
        ? "calendar"
        : viewParam === "gantt"
          ? "gantt"
          : "list";
  const groupBy = params.get("group") || "status";

  const setParam = useCallback(
    (key: string, value: string | number | undefined | null) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value === undefined || value === null || value === "")
            next.delete(key);
          else next.set(key, String(value));
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  /**
   * Atomically set MULTIPLE params in ONE history update. Calling setParam N
   * times in one handler is broken: react-router's functional updater reads the
   * render-time searchParams for every call (it only refreshes on re-render), so
   * each call overwrites the previous one — last write wins. Batch here instead.
   */
  const setMany = useCallback(
    (updates: Record<string, string | number | undefined | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(updates)) {
            if (value === undefined || value === null || value === "")
              next.delete(key);
            else next.set(key, String(value));
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const clearFilters = useCallback(() => {
    setParams(
      (prev) => {
        const keep = new URLSearchParams();
        const view = prev.get("view");
        if (view) keep.set("view", view);
        return keep;
      },
      { replace: true },
    );
  }, [setParams]);

  return { filters, view, groupBy, setParam, setMany, clearFilters };
}
