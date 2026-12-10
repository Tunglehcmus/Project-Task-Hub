import {
  Inbox,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ListTodo,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useSummary } from "@/hooks/queries/use-tasks";
import { useFilters } from "@/hooks/use-filters";

const TONE: Record<string, string> = {
  info: "bg-info/10 text-info",
  destructive: "bg-destructive/10 text-destructive",
  warning: "bg-warning/10 text-warning",
  success: "bg-success/10 text-success",
  muted: "bg-muted text-muted-foreground",
};

export function Cockpit() {
  const { data } = useSummary();
  const { setMany } = useFilters();
  if (!data) return null;

  const setStatus = (status?: string, filter?: string, dueBefore?: string) =>
    setMany({
      status,
      filter,
      due_before: dueBefore,
      project_id: undefined,
      assignee_id: undefined,
    });

  // start of tomorrow (UTC) → "due today or earlier" among active tasks
  const startOfTomorrow = (() => {
    const d = new Date();
    return new Date(
      Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0),
    ).toISOString();
  })();

  const tiles: {
    label: string;
    value: number;
    icon: LucideIcon;
    tone: keyof typeof TONE;
    onClick: () => void;
  }[] = [
    {
      label: "Đang mở",
      value: data.active,
      icon: Inbox,
      tone: "info",
      onClick: () => setStatus("not_started,in_progress"),
    },
    {
      label: "Quá hạn",
      value: data.overdue,
      icon: AlertTriangle,
      tone: "destructive",
      onClick: () => setStatus(undefined, "overdue"),
    },
    {
      label: "Đến hạn hôm nay",
      value: data.dueToday,
      icon: CalendarClock,
      tone: "warning",
      onClick: () =>
        setStatus("not_started,in_progress", undefined, startOfTomorrow),
    },
    {
      label: "Done",
      value: data.byStatus.done,
      icon: CheckCircle2,
      tone: "success",
      onClick: () => setStatus("done"),
    },
    {
      label: "Tổng",
      value: data.total,
      icon: ListTodo,
      tone: "muted",
      onClick: () => setStatus(undefined, undefined),
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((t) => {
        const Icon = t.icon;
        return (
          <button
            key={t.label}
            onClick={t.onClick}
            className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted/40"
          >
            <span
              className={cn(
                "grid h-10 w-10 shrink-0 place-items-center rounded-lg",
                TONE[t.tone],
              )}
            >
              <Icon size={18} />
            </span>
            <div className="min-w-0">
              <div className="text-2xl font-semibold leading-none tracking-tight">
                {t.value}
              </div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {t.label}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
