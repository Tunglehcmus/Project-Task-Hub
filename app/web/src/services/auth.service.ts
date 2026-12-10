import { api } from "@/lib/api";

export interface AuthUser {
  id?: string;
  username?: string;
  name?: string;
  email?: string;
  avatarUrl?: string;
  roles?: string[];
}

export interface AuthSession {
  user: AuthUser;
  source: string;
}

export const authService = {
  me: () => api.get<AuthSession>("/api/auth/me"),
  login: (username: string, password: string) =>
    api.post<AuthSession>("/api/auth/login", { username, password }),
  logout: () => api.post<{ loggedOut: boolean }>("/api/auth/logout"),
};
