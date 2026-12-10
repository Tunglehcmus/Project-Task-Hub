import { ApiError } from "./errors";
import type { AuthUser, Env } from "./types";

const DEFAULT_LOGIN_PATH = "/v1/admin/auth/login/username";
const DEFAULT_ME_PATH = "/v1/me";

type Source = "primary" | "fallback";

export type GAuthSession = {
  token: string;
  user: AuthUser;
  source: Source;
};

type GAuthPayload = Record<string, unknown>;

class GAuthHttpError extends Error {
  status: number;
  source: Source;
  details?: unknown;

  constructor(status: number, source: Source, message: string, details?: unknown) {
    super(message);
    this.name = "GAuthHttpError";
    this.status = status;
    this.source = source;
    this.details = details;
  }
}

const asRecord = (v: unknown): GAuthPayload | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as GAuthPayload) : null;

const nested = (obj: unknown, path: string[]): unknown => {
  let cur: unknown = obj;
  for (const p of path) {
    const rec = asRecord(cur);
    if (!rec || !(p in rec)) return undefined;
    cur = rec[p];
  }
  return cur;
};

const pickString = (obj: unknown, paths: string[][]): string | undefined => {
  for (const path of paths) {
    const v = nested(obj, path);
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
};

function buildUrl(base: string, path: string) {
  const cleanBase = base.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}

function tenantHeaders(env: Env) {
  if (!env.GAUTH_TENANT_ID)
    throw new ApiError(503, "G-Auth tenant is not configured");
  return {
    "Content-Type": "application/json",
    "X-Tenant-ID": env.GAUTH_TENANT_ID,
  };
}

function baseFor(env: Env, source: Source) {
  return source === "fallback" ? env.GAUTH_FALLBACK_BASE_URL : env.GAUTH_BASE_URL;
}

function hasFallback(env: Env) {
  return Boolean(env.GAUTH_FALLBACK_BASE_URL);
}

export function hasGAuthConfig(env: Env) {
  return Boolean(env.GAUTH_BASE_URL && env.GAUTH_TENANT_ID);
}

function mockResponse(source: Source, path: string, init: RequestInit): GAuthPayload {
  const body =
    typeof init.body === "string" && init.body ? JSON.parse(init.body) : {};
  if (path.includes("login")) {
    const username = String((body as { username?: unknown }).username ?? "");
    const password = String((body as { password?: unknown }).password ?? "");
    if (!username || !password || username === "bad") {
      throw new GAuthHttpError(401, source, "Invalid credentials");
    }
    if (source === "primary" && username === "fallback-user") {
      throw new GAuthHttpError(401, source, "Invalid credentials");
    }
    return {
      data: {
        accessToken: `mock-${source}-${username}`,
        user: {
          id: username,
          username,
          name: username === "fallback-user" ? "Fallback User" : "Mock User",
          email: `${username}@example.test`,
        },
      },
    };
  }

  const auth = String((init.headers as Record<string, string>).Authorization ?? "");
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) throw new GAuthHttpError(401, source, "Unauthorized");
  const parts = /^mock-(primary|fallback)-(.+)$/.exec(token);
  if (!parts) throw new GAuthHttpError(401, source, "Unauthorized");
  if (source === "primary" && parts[1] === "fallback") {
    throw new GAuthHttpError(401, source, "Unauthorized");
  }
  return {
    data: {
      user: {
        id: parts[2],
        username: parts[2],
        name: parts[2] === "fallback-user" ? "Fallback User" : "Mock User",
        email: `${parts[2]}@example.test`,
      },
    },
  };
}

async function callGAuth(
  env: Env,
  source: Source,
  path: string,
  init: RequestInit,
): Promise<GAuthPayload> {
  const base = baseFor(env, source);
  if (!base) throw new ApiError(503, "G-Auth base URL is not configured");

  if (base.startsWith("mock://")) return mockResponse(source, path, init);

  const res = await fetch(buildUrl(base, path), init);
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg =
      pickString(json, [
        ["error", "message"],
        ["message"],
        ["data", "message"],
      ]) ?? `G-Auth request failed (${res.status})`;
    throw new GAuthHttpError(res.status, source, msg, json);
  }
  return asRecord(json) ?? {};
}

function toApiError(err: unknown) {
  if (err instanceof ApiError) return err;
  if (err instanceof GAuthHttpError) {
    if (err.status === 401) return new ApiError(401, "Invalid username or password");
    return new ApiError(
      err.status >= 400 && err.status <= 599 ? (err.status as 500) : 502,
      err.message,
    );
  }
  return new ApiError(502, "G-Auth request failed");
}

function extractToken(payload: GAuthPayload) {
  return pickString(payload, [
    ["data", "accessToken"],
    ["data", "access_token"],
    ["data", "token"],
    ["data", "jwt"],
    ["result", "accessToken"],
    ["result", "access_token"],
    ["result", "token"],
    ["accessToken"],
    ["access_token"],
    ["token"],
    ["jwt"],
  ]);
}

function extractUser(payload: GAuthPayload, fallbackUsername?: string): AuthUser {
  const candidate =
    nested(payload, ["data", "user"]) ??
    nested(payload, ["data", "profile"]) ??
    nested(payload, ["result", "user"]) ??
    nested(payload, ["user"]) ??
    nested(payload, ["profile"]) ??
    nested(payload, ["data"]) ??
    payload;

  const roles = nested(candidate, ["roles"]);
  return {
    id: pickString(candidate, [["id"], ["userId"], ["employeeId"], ["code"]]),
    username:
      pickString(candidate, [["username"], ["login"], ["userName"], ["code"]]) ??
      fallbackUsername,
    name: pickString(candidate, [["name"], ["fullName"], ["displayName"]]),
    email: pickString(candidate, [["email"], ["mail"]]),
    avatarUrl: pickString(candidate, [["avatarUrl"], ["avatar"], ["picture"]]),
    roles: Array.isArray(roles)
      ? roles.filter((r): r is string => typeof r === "string")
      : undefined,
  };
}

function assertAllowed(env: Env, user: AuthUser, fallbackUsername?: string) {
  const raw = env.GAUTH_ALLOWED_USERS;
  if (!raw?.trim()) return;
  const allow = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const candidates = [user.username, user.email, user.id, fallbackUsername]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.toLowerCase());
  if (!candidates.some((v) => allow.includes(v))) {
    throw new ApiError(403, "User is not allowed");
  }
}

export async function loginWithGAuth(
  env: Env,
  username: string,
  password: string,
): Promise<GAuthSession> {
  if (!hasGAuthConfig(env)) throw new ApiError(503, "G-Auth is not configured");

  const path = env.GAUTH_LOGIN_PATH ?? DEFAULT_LOGIN_PATH;
  const init: RequestInit = {
    method: "POST",
    headers: tenantHeaders(env),
    body: JSON.stringify({ username, password }),
  };

  let source: Source = "primary";
  let payload: GAuthPayload;
  try {
    payload = await callGAuth(env, "primary", path, init);
  } catch (err) {
    if (!(err instanceof GAuthHttpError) || err.status !== 401 || !hasFallback(env)) {
      throw toApiError(err);
    }
    source = "fallback";
    try {
      payload = await callGAuth(env, "fallback", path, init);
    } catch (fallbackErr) {
      // The primary already answered definitively: 401, bad credentials. If the
      // fallback then fails for an unrelated reason (host down, misconfigured)
      // its error says nothing about the caller and only hides the real one —
      // e.g. a UAT 503 surfacing as "G-Auth request failed (503)" on what is
      // simply a wrong password. Keep the primary's 401 unless the fallback
      // also rejected the credentials.
      if (fallbackErr instanceof GAuthHttpError && fallbackErr.status === 401)
        throw toApiError(fallbackErr);
      throw toApiError(err);
    }
  }

  const token = extractToken(payload);
  if (!token) throw new ApiError(502, "G-Auth response missing access token");
  const user = extractUser(payload, username);
  assertAllowed(env, user, username);
  return { token, user, source };
}

export async function validateGAuthToken(
  env: Env,
  token: string,
): Promise<Omit<GAuthSession, "token">> {
  if (!hasGAuthConfig(env)) throw new ApiError(503, "G-Auth is not configured");

  const path = env.GAUTH_ME_PATH ?? DEFAULT_ME_PATH;
  const headers = {
    ...tenantHeaders(env),
    Authorization: `Bearer ${token}`,
  };
  const init: RequestInit = { method: "GET", headers };

  let source: Source = "primary";
  let payload: GAuthPayload;
  try {
    payload = await callGAuth(env, "primary", path, init);
  } catch (err) {
    if (!(err instanceof GAuthHttpError) || err.status !== 401 || !hasFallback(env)) {
      throw toApiError(err);
    }
    source = "fallback";
    try {
      payload = await callGAuth(env, "fallback", path, init);
    } catch (fallbackErr) {
      // The primary already answered definitively: 401, bad credentials. If the
      // fallback then fails for an unrelated reason (host down, misconfigured)
      // its error says nothing about the caller and only hides the real one —
      // e.g. a UAT 503 surfacing as "G-Auth request failed (503)" on what is
      // simply a wrong password. Keep the primary's 401 unless the fallback
      // also rejected the credentials.
      if (fallbackErr instanceof GAuthHttpError && fallbackErr.status === 401)
        throw toApiError(fallbackErr);
      throw toApiError(err);
    }
  }

  const user = extractUser(payload);
  assertAllowed(env, user);
  return { user, source };
}
