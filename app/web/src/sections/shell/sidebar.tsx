import { Link, NavLink, useLocation, useSearchParams } from "react-router-dom";
import {
  List,
  Columns3,
  CalendarDays,
  GanttChart,
  Workflow,
  FolderKanban,
  Users,
  Building2,
  Tags,
  BookOpen,
  Settings,
  Layers,
  Inbox,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useSidebar } from "@/stores/sidebar.store";
import type { ViewMode } from "@/hooks/use-filters";

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };
const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Vận hành",
    items: [
      { to: "/shared", label: "Chia sẻ", icon: Inbox },
      { to: "/workflows", label: "Luồng xử lý", icon: Workflow },
    ],
  },
  {
    title: "Danh mục",
    items: [
      { to: "/projects", label: "Dự án", icon: FolderKanban },
      { to: "/people", label: "Người", icon: Users },
      { to: "/departments", label: "Bộ phận", icon: Building2 },
      { to: "/labels", label: "Nhãn", icon: Tags },
    ],
  },
  {
    title: "Hệ thống",
    items: [
      { to: "/guide", label: "Hướng dẫn", icon: BookOpen },
      { to: "/settings", label: "Cài đặt", icon: Settings },
    ],
  },
];

const VIEW_ITEMS: { view: ViewMode; label: string; icon: LucideIcon }[] = [
  { view: "list", label: "Danh sách", icon: List },
  { view: "kanban", label: "Kanban", icon: Columns3 },
  { view: "calendar", label: "Lịch", icon: CalendarDays },
  { view: "gantt", label: "Gantt", icon: GanttChart },
];
const KNOWN_VIEWS = ["kanban", "calendar", "gantt"];

const itemClass = (active: boolean) =>
  cn(
    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
    active
      ? "bg-primary/10 font-medium text-primary"
      : "text-foreground/70 hover:bg-muted hover:text-foreground",
  );
const Indicator = () => (
  <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary" />
);

/**
 * View navigation (List/Kanban/Lịch/Gantt). The active view lives in the board's
 * `?view=` param, so each link points at "/" and — when already on the board —
 * preserves the current filters, only swapping the `view`. List drops the param
 * (its default), so a clean "/" highlights List.
 */
function ViewNav({ onNavigate }: { onNavigate: () => void }) {
  const location = useLocation();
  const [params] = useSearchParams();
  const onBoard = location.pathname === "/";
  const raw = params.get("view");
  const current = onBoard
    ? KNOWN_VIEWS.includes(raw ?? "")
      ? raw
      : "list"
    : null;

  return (
    <div className="flex flex-col gap-0.5">
      {VIEW_ITEMS.map(({ view, label, icon: Icon }) => {
        const next = new URLSearchParams(onBoard ? params : undefined);
        if (view === "list") next.delete("view");
        else next.set("view", view);
        const search = next.toString();
        const active = current === view;
        return (
          <Link
            key={view}
            to={{ pathname: "/", search: search ? `?${search}` : "" }}
            onClick={onNavigate}
            className="relative block"
          >
            <span className={itemClass(active)}>
              {active && <Indicator />}
              <Icon size={16} />
              {label}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export function Sidebar() {
  const open = useSidebar((s) => s.open);
  const close = useSidebar((s) => s.close);

  return (
    <>
      {/* mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={close}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-border bg-sidebar transition-transform duration-200 lg:static lg:z-auto lg:w-60 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {/* brand */}
        <div className="flex items-center gap-2.5 px-4 py-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-sm shadow-cyan-500/30">
            <Layers size={17} strokeWidth={2.4} />
          </span>
          <span className="text-sm font-semibold tracking-tight">
            Task <span className="text-primary">Board</span>
          </span>
          <button
            onClick={close}
            aria-label="Đóng menu"
            className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden"
          >
            <X size={18} />
          </button>
        </div>

        {/* workspace selector */}
        <div className="px-3">
          <NavLink
            to="/settings"
            onClick={close}
            className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
          >
            <Building2 size={15} className="text-muted-foreground" />
            <span className="flex-1 truncate font-medium">Cá nhân</span>
            <Settings size={14} className="text-muted-foreground" />
          </NavLink>
        </div>

        {/* sectioned nav */}
        <nav className="mt-4 flex flex-1 flex-col gap-5 overflow-y-auto px-2 pb-2">
          {/* Workspace — the four views */}
          <div>
            <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              Workspace
            </div>
            <ViewNav onNavigate={close} />
          </div>

          {SECTIONS.map((sec) => (
            <div key={sec.title}>
              <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                {sec.title}
              </div>
              <div className="flex flex-col gap-0.5">
                {sec.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    onClick={close}
                    className="relative block"
                  >
                    {({ isActive }) => (
                      <span className={itemClass(isActive)}>
                        {isActive && <Indicator />}
                        <Icon size={16} />
                        {label}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* footer status */}
        <div className="flex items-center gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50" />
          Đang hoạt động · v0.1
        </div>
      </aside>
    </>
  );
}
