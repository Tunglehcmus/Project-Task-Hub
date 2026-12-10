import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { ApiError } from "./errors";
import { hasGAuthConfig, validateGAuthToken } from "./gauth";
import { readAuthToken, readBearerToken } from "./session";
import type { AppContext, AuthUser } from "./types";

export type SharingIdentity = {
  /** Stable key persisted in people.principal_id after a successful login. */
  principalId: string;
  /** Login aliases accepted only to bootstrap/canonicalise an existing mapping. */
  aliases: string[];
  user: AuthUser;
  source: "gauth" | "owner-token";
};

type SharingEnv = AppContext["Bindings"] & {
  OWNER_GAUTH_PRINCIPAL_IDS?: string;
};

const identityCache = new WeakMap<object, Promise<SharingIdentity | null>>();

const normalized = (values: Array<string | undefined>) =>
  [...new Set(values.map((value) => value?.trim().toLowerCase()).filter(Boolean))] as string[];

const configuredOwners = (env: SharingEnv) =>
  normalized((env.OWNER_GAUTH_PRINCIPAL_IDS ?? "").split(","));

/**
 * Resolve the full G-Auth identity once per request. `Actor.id` remains the
 * existing attribution value; sharing uses user.id as the canonical principal.
 */
export function resolveGAuthSharingIdentity(
  c: Context<AppContext>,
): Promise<SharingIdentity | null> {
  const cached = identityCache.get(c);
  if (cached) return cached;

  const promise = (async () => {
    const token = readAuthToken(c);
    if (!token || !hasGAuthConfig(c.env)) return null;
    const session = await validateGAuthToken(c.env, token);
    const aliases = normalized([
      session.user.id,
      session.user.username,
      session.user.email,
    ]);
    const principalId = session.user.id?.trim() || aliases[0];
    if (!principalId) throw new ApiError(401, "G-Auth user has no stable identity");
    return {
      principalId,
      aliases,
      user: session.user,
      source: "gauth" as const,
    };
  })();
  identityCache.set(c, promise);
  return promise;
}

export async function requireSharingIdentity(
  c: Context<AppContext>,
): Promise<SharingIdentity> {
  const bearer = readBearerToken(c);
  if (bearer && c.env.TASK_API_TOKEN && bearer === c.env.TASK_API_TOKEN) {
    return {
      principalId: "owner-token",
      aliases: ["owner-token"],
      user: { username: "owner", name: "Owner" },
      source: "owner-token",
    };
  }
  if (c.var.actor?.type === "agent")
    throw new ApiError(404, "Shared resource not found");

  const identity = await resolveGAuthSharingIdentity(c);
  if (!identity) throw new ApiError(401, "Unauthorized");
  return identity;
}

export function isConfiguredOwner(
  env: SharingEnv,
  identity: SharingIdentity,
) {
  const owners = configuredOwners(env);
  if (!owners.length) return false;
  return normalized([identity.principalId, ...identity.aliases]).some((value) =>
    owners.includes(value),
  );
}

/**
 * Gate the legacy dashboard/API after requireAuth. Agent/owner bearer behavior
 * stays unchanged; G-Auth users must match the explicit owner allow-list.
 */
export const requireWorkspaceAccess = createMiddleware<AppContext>(
  async (c, next) => {
    if (c.var.actor?.type === "agent" || !c.var.actor?.id) {
      await next();
      return;
    }
    const identity = await requireSharingIdentity(c);
    if (!isConfiguredOwner(c.env, identity))
      throw new ApiError(403, "Shared members cannot access the owner workspace");
    await next();
  },
);

export async function getSharingSession(c: Context<AppContext>) {
  const identity = await requireSharingIdentity(c);
  return {
    principalId: identity.principalId,
    role: isConfiguredOwner(c.env, identity) ? ("owner" as const) : ("member" as const),
    user: identity.user,
  };
}
