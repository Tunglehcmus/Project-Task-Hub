import { useState } from "react";
import { AlertCircle, Loader2, LogIn, LockKeyhole, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button, Field, Input } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuthStore } from "@/stores/auth.store";

export function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const authError = useAuthStore((s) => s.error);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      toast.success("Đăng nhập thành công");
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 401
          ? "Tên đăng nhập hoặc mật khẩu không đúng."
          : (err as Error).message;
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-8">
      <section className="w-full max-w-sm rounded-lg border border-border bg-card p-5 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary text-primary-foreground">
            <LockKeyhole size={20} />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-foreground">Task Board</h1>
            <p className="text-sm text-muted-foreground">Đăng nhập bằng G-Auth</p>
          </div>
        </div>

        {(error || authError) && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 shrink-0" size={16} />
            <span>{error ?? authError}</span>
          </div>
        )}

        <form onSubmit={submit}>
          <Field label="Tên đăng nhập">
            <div className="relative">
              <UserRound
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="gauth-username"
                name="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                autoFocus
                required
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Mật khẩu">
            <div className="relative">
              <LockKeyhole
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="gauth-password"
                name="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                autoComplete="current-password"
                required
                className="pl-9"
              />
            </div>
          </Field>
          <Button type="submit" disabled={submitting} className="mt-2 w-full">
            {submitting ? (
              <Loader2 className="mr-2 animate-spin" size={16} />
            ) : (
              <LogIn className="mr-2" size={16} />
            )}
            Đăng nhập
          </Button>
        </form>
      </section>
    </main>
  );
}
