import { useEffect, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { AUTH_UNAUTHORIZED_EVENT } from "@/lib/api";
import { useAuthStore } from "@/stores/auth.store";
import { LoginPage } from "./login-page";

export function AuthGate({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const init = useAuthStore((s) => s.init);
  const reset = useAuthStore((s) => s.reset);

  useEffect(() => {
    void init();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, reset);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, reset);
  }, [init, reset]);

  if (status === "checking") {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-muted-foreground">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="animate-spin" size={18} /> Đang kiểm tra phiên…
        </div>
      </div>
    );
  }

  if (status !== "authenticated") return <LoginPage />;
  return <>{children}</>;
}
