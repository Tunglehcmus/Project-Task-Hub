import { create } from "zustand";
import { ApiError } from "@/lib/api";
import { authService, type AuthUser } from "@/services/auth.service";

type AuthStatus = "checking" | "authenticated" | "anonymous";

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  source: string | null;
  error: string | null;
  init: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  reset: () => void;
}

let initPromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "checking",
  user: null,
  source: null,
  error: null,

  init: async () => {
    if (get().status === "authenticated") return;
    if (initPromise) return initPromise;

    set({ status: "checking", error: null });
    initPromise = authService
      .me()
      .then((session) => {
        set({
          status: "authenticated",
          user: session.user,
          source: session.source,
          error: null,
        });
      })
      .catch((err) => {
        const unauthorized = err instanceof ApiError && err.status === 401;
        set({
          status: "anonymous",
          user: null,
          source: null,
          error: unauthorized ? null : (err as Error).message,
        });
      })
      .finally(() => {
        initPromise = null;
      });
    return initPromise;
  },

  login: async (username, password) => {
    const session = await authService.login(username, password);
    set({
      status: "authenticated",
      user: session.user,
      source: session.source,
      error: null,
    });
  },

  logout: async () => {
    try {
      await authService.logout();
    } finally {
      get().reset();
    }
  },

  reset: () =>
    set({
      status: "anonymous",
      user: null,
      source: null,
      error: null,
    }),
}));
