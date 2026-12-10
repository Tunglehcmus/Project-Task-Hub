import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppContext } from "../lib/types";
import { ok } from "../lib/response";
import { ApiError } from "../lib/errors";
import { loginWithGAuth, validateGAuthToken } from "../lib/gauth";
import { safeEqual } from "../lib/auth";
import { clearAuthCookie, readAuthToken, setAuthCookie } from "../lib/session";

/** Owner identity for the token door (no G-Auth round-trip involved). */
const OWNER_SESSION = {
  user: { username: "owner", name: "Owner" },
  source: "owner-token",
} as const;

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export const authRoute = new Hono<AppContext>();

authRoute.post("/login", zValidator("json", loginSchema), async (c) => {
  const input = c.req.valid("json");

  // Break-glass owner door. TASK_API_TOKEN is already a full-privilege
  // credential — `requireOwner` accepts it as a bearer on every route — so
  // honouring it here grants nothing new. What it buys is a way into the
  // dashboard that does NOT depend on upstream G-Auth being reachable, which
  // matters because the G-Auth login path falls back to a UAT host that can be
  // down (2026-08-17: prod 401 -> UAT 503 locked the owner out entirely).
  if (c.env.TASK_API_TOKEN && safeEqual(input.password, c.env.TASK_API_TOKEN)) {
    setAuthCookie(c, input.password);
    return ok(c, OWNER_SESSION);
  }

  const session = await loginWithGAuth(c.env, input.username, input.password);
  setAuthCookie(c, session.token);
  return ok(c, { user: session.user, source: session.source });
});

authRoute.get("/me", async (c) => {
  const token = readAuthToken(c);
  if (!token) throw new ApiError(401, "Unauthorized");

  // Read via readAuthToken (header OR cookie), matching what requireAuth and
  // requireOwner already accept. Reading only the bearer header made this the
  // one endpoint that rejected an owner-token cookie, so the SPA bounced to the
  // login screen even though every data route would have served the request.
  if (c.env.TASK_API_TOKEN && safeEqual(token, c.env.TASK_API_TOKEN)) {
    return ok(c, OWNER_SESSION);
  }

  const session = await validateGAuthToken(c.env, token);
  return ok(c, { user: session.user, source: session.source });
});

authRoute.post("/logout", (c) => {
  clearAuthCookie(c);
  return ok(c, { loggedOut: true });
});
