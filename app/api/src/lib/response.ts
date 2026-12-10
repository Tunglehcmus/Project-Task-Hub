import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Standard response envelope (PRD §7): { data, error }.
 * List endpoints put { rows, total, limit, offset } in `data`.
 */
export type Envelope<T> = { data: T | null; error: ApiErrorBody | null };
export type ApiErrorBody = { message: string; details?: unknown };

export const ok = <T>(c: Context, data: T, status: ContentfulStatusCode = 200) =>
  c.json<Envelope<T>>({ data, error: null }, status);

export const created = <T>(c: Context, data: T) => ok(c, data, 201);

export const fail = (
  c: Context,
  message: string,
  status: ContentfulStatusCode = 400,
  details?: unknown,
) =>
  c.json<Envelope<never>>(
    { data: null, error: { message, details } },
    status,
  );

export type ListData<T> = {
  rows: T[];
  total: number;
  limit: number;
  offset: number;
};

export const list = <T>(
  c: Context,
  rows: T[],
  total: number,
  limit: number,
  offset: number,
) => ok<ListData<T>>(c, { rows, total, limit, offset });

/** Clamp a requested page limit to PRD §7 bounds (1–500). */
export const clampLimit = (raw: unknown, fallback = 100): number => {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(500, Math.max(1, Math.trunc(n)));
};

export const clampOffset = (raw: unknown): number => {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
};
