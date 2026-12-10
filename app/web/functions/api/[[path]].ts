/**
 * Same-origin API proxy for project-task-hub.pages.dev.
 *
 * G-Auth uses an HttpOnly SameSite=Lax cookie. Calling workers.dev directly
 * from pages.dev would make that cookie cross-site, so every /api request is
 * forwarded here and the browser keeps the session on project-task-hub.pages.dev.
 */
const API_ORIGIN = "https://project-task-hub.pcuranus.workers.dev";

export async function onRequest({ request }: { request: Request }) {
  const incoming = new URL(request.url);
  const upstream = new URL(incoming.pathname + incoming.search, API_ORIGIN);
  const headers = new Headers(request.headers);
  headers.set("X-Forwarded-Host", incoming.host);

  const response = await fetch(
    new Request(upstream, {
      method: request.method,
      headers,
      body:
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : request.body,
      redirect: "manual",
    }),
  );
  const responseHeaders = new Headers(response.headers);
  // The browser sees a same-origin Pages response; upstream CORS headers are
  // neither required nor allowed to override the Pages origin contract.
  responseHeaders.delete("access-control-allow-origin");
  responseHeaders.delete("access-control-allow-credentials");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}
