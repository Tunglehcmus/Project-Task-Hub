import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Context } from "hono";
import type { AppContext } from "./types";

export const AUTH_COOKIE = "tm_gauth";

function normalizeTokenValue(token: string | null | undefined) {
  const value = token?.trim();
  if (!value) return null;
  const withoutBearer = value.replace(/^Bearer\s+/i, "").trim();
  return withoutBearer || null;
}

export function readBearerToken(c: {
  req: { header: (k: string) => string | undefined };
}) {
  const h = c.req.header("Authorization") ?? c.req.header("authorization");
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? normalizeTokenValue(m[1]) : null;
}

export function readSessionToken(c: Context<AppContext>) {
  return normalizeTokenValue(getCookie(c, AUTH_COOKIE));
}

export function readAuthToken(c: Context<AppContext>) {
  return readBearerToken(c) ?? readSessionToken(c);
}

function isSecureRequest(c: Context<AppContext>) {
  const forwardedProto = c.req.header("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedProto) return forwardedProto === "https";
  return new URL(c.req.url).protocol === "https:";
}

export function setAuthCookie(c: Context<AppContext>, token: string) {
  const sessionToken = normalizeTokenValue(token) ?? token;
  setCookie(c, AUTH_COOKIE, sessionToken, {
    httpOnly: true,
    secure: isSecureRequest(c),
    sameSite: "Lax",
    path: "/api",
    maxAge: 60 * 60 * 12,
  });
}

export function clearAuthCookie(c: Context<AppContext>) {
  deleteCookie(c, AUTH_COOKIE, {
    path: "/api",
    secure: isSecureRequest(c),
    sameSite: "Lax",
  });
}
