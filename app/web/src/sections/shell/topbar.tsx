import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { LogOut, Menu, Search, Sun, Moon } from "lucide-react";
import { useThemeStore } from "@/stores/theme.store";
import { useSidebar } from "@/stores/sidebar.store";
import { useAuthStore } from "@/stores/auth.store";

/** Top app bar — global task search (→ board ?q), theme toggle, user chip. */
export function Topbar() {
  const dark = useThemeStore((s) => s.theme === "dark");
  const toggle = useThemeStore((s) => s.toggle);
  const toggleSidebar = useSidebar((s) => s.toggle);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const displayName = user?.name ?? user?.username ?? user?.email ?? "User";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(q.trim() ? `/?q=${encodeURIComponent(q.trim())}` : "/");
  };

  const handleLogout = async () => {
    await logout();
    queryClient.clear();
    navigate("/", { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-3 backdrop-blur sm:gap-3 sm:px-4">
      <button
        onClick={toggleSidebar}
        aria-label="Mở menu"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
      >
        <Menu size={18} />
      </button>
      <form onSubmit={submit} className="relative w-full max-w-sm">
        <Search
          size={15}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Tìm task"
          placeholder="Tìm task…"
          className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-12 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30"
        />
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
          ⌘K
        </kbd>
      </form>

      <div className="ml-auto flex items-center gap-2">
        <button
          onClick={toggle}
          aria-label="Đổi sáng/tối"
          className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <span className="hidden h-9 select-none place-items-center rounded-lg border border-border px-2.5 text-xs font-medium text-muted-foreground sm:grid">
          VI
        </span>
        <div className="flex items-center gap-2 rounded-lg border border-border py-1 pl-1 pr-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-gradient-to-br from-cyan-400 to-blue-600 text-xs font-semibold text-white">
            {initials || "U"}
          </span>
          <span className="hidden max-w-32 truncate text-sm font-medium sm:inline">
            {displayName}
          </span>
        </div>
        <button
          onClick={handleLogout}
          aria-label="Đăng xuất"
          title="Đăng xuất"
          className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}
