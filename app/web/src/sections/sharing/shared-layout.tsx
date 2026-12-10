import { Moon, Sun, LogOut, Share2 } from "lucide-react";
import { Outlet, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth.store";
import { useThemeStore } from "@/stores/theme.store";

export function SharedLayout() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const dark = useThemeStore((state) => state.theme === "dark");
  const toggleTheme = useThemeStore((state) => state.toggle);
  const navigate = useNavigate();
  const client = useQueryClient();
  const name = user?.name ?? user?.username ?? user?.email ?? "Người nhận";

  const handleLogout = async () => {
    await logout();
    client.clear();
    navigate("/", { replace: true });
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Share2 size={17} />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold">Talent Task</div>
            <div className="text-[11px] text-muted-foreground">Được chia sẻ với tôi</div>
          </div>
          <div className="ml-auto hidden max-w-48 truncate text-sm text-muted-foreground sm:block">{name}</div>
          <button onClick={toggleTheme} aria-label="Đổi sáng/tối" className="grid h-11 w-11 place-items-center rounded-lg border border-border hover:bg-muted">
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button onClick={handleLogout} aria-label="Đăng xuất" className="grid h-11 w-11 place-items-center rounded-lg border border-border hover:bg-muted">
            <LogOut size={16} />
          </button>
        </div>
      </header>
      <main className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-6xl px-4 py-5 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
