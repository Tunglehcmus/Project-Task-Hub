import { AlertTriangle, Loader2 } from "lucide-react";
import { apiBase } from "@/lib/api";
import type { TaskView } from "@/types/task";
import type { ViewMode } from "@/hooks/use-filters";
import { QuickAdd } from "@/sections/shell/quick-add";
import { Cockpit } from "@/sections/cockpit/cockpit";
import { BoardToolbar } from "@/sections/shell/board-toolbar";
import { EmptyState } from "@/components/empty-state";
import { ListView } from "../sections/list-view";
import { KanbanView } from "../sections/kanban-view";
import { CalendarView } from "../sections/calendar-view";
import { GanttView } from "../sections/gantt-view";
import { TaskDrawer } from "../components/task-drawer";

export interface BoardViewProps {
  tasks: TaskView[] | undefined;
  isLoading: boolean;
  error: unknown;
  view: ViewMode;
  hasFilters: boolean;
  onClearFilters: () => void;
}

export function BoardView({
  tasks,
  isLoading,
  error,
  view,
  hasFilters,
  onClearFilters,
}: BoardViewProps) {
  const isEmpty = !isLoading && !error && (tasks?.length ?? 0) === 0;

  return (
    <div
      className={`flex min-w-0 max-w-full flex-col gap-3 ${
        // Desktop (lg+): lock the board into a fixed shell so the List view owns
        // its own inner scroll. Below lg the sidebar is off-canvas and the
        // Cockpit stacks tall, so we let the whole board scroll inside `main`
        // instead — otherwise the list gets crushed to a sliver.
        view === "list" ? "lg:h-full lg:min-h-0 lg:overflow-hidden" : ""
      }`}
    >
      <QuickAdd />
      <Cockpit />
      <BoardToolbar tasks={tasks ?? []} />

      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertTriangle size={16} />
          <div>
            Không kết nối được API ({apiBase}). Kiểm tra Worker đang chạy
            (`npm run dev` trong app/api) hoặc đăng nhập lại G-Auth.
            <div className="text-xs opacity-70">{(error as Error).message}</div>
          </div>
        </div>
      ) : isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
          <Loader2 className="animate-spin" size={18} /> Đang tải…
        </div>
      ) : isEmpty && view !== "calendar" ? (
        <EmptyState filtered={hasFilters} onClear={onClearFilters} />
      ) : view === "kanban" ? (
        <KanbanView tasks={tasks ?? []} />
      ) : view === "calendar" ? (
        <CalendarView tasks={tasks ?? []} />
      ) : view === "gantt" ? (
        <GanttView tasks={tasks ?? []} />
      ) : (
        <ListView tasks={tasks ?? []} />
      )}

      <TaskDrawer tasksForPersonSort={tasks ?? []} />
    </div>
  );
}
