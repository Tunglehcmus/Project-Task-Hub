import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Domain error carrying an HTTP status. Thrown by services, caught by the
 * global onError handler and rendered as the standard { data:null, error } shape.
 */
export class ApiError extends Error {
  status: ContentfulStatusCode;
  details?: unknown;
  constructor(
    status: ContentfulStatusCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what = "Resource") =>
  new ApiError(404, `${what} not found`);
export const badRequest = (msg: string, details?: unknown) =>
  new ApiError(400, msg, details);
export const conflict = (msg: string, details?: unknown) =>
  new ApiError(409, msg, details);
