import { Hono } from "hono";
import type { AppContext } from "../lib/types";
import { ApiError } from "../lib/errors";
import { mcpRequestSchema } from "../validators/schemas";
import { callTool, listToolDefs } from "../services/mcp";

/**
 * MCP endpoint (PRD §7) wrapping the task services, Streamable-HTTP compatible.
 * POST   /api/mcp/v1/:transport  — initialize | tools/list | tools/call | ping.
 * GET    /api/mcp/v1/:transport  — 405 (no server→client SSE stream; per spec the
 *                                  client SDK accepts 405 and proceeds — a 404
 *                                  makes the StreamableHTTP client throw).
 * DELETE /api/mcp/v1/:transport  — 204 (session end ack; we are stateless).
 * Auth (agent key) + actor are set by requireAgentAuth at mount time.
 */
export const mcpRoute = new Hono<AppContext>();

const SERVER_INFO = { name: "talent-task-de", version: "0.1.0" };
const PROTOCOL_VERSION = "2024-11-05";

type RpcId = string | number | null;
const rpcResult = (id: RpcId, result: unknown) => ({
  jsonrpc: "2.0" as const,
  id,
  result,
});
const rpcError = (id: RpcId, code: number, message: string) => ({
  jsonrpc: "2.0" as const,
  id,
  error: { code, message },
});

mcpRoute.post("/v1/:transport", async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json(rpcError(null, -32700, "Parse error"), 200);
  }

  const parsed = mcpRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json(rpcError(null, -32600, "Invalid Request"), 200);
  }
  const { id = null, method, params = {} } = parsed.data;
  const rid = (id ?? null) as RpcId;

  switch (method) {
    case "initialize":
      // Issue a session id so Streamable-HTTP clients that expect one are happy;
      // we are stateless and ignore it on subsequent requests.
      c.header("Mcp-Session-Id", crypto.randomUUID());
      return c.json(
        rpcResult(rid, {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        }),
      );

    case "ping":
      return c.json(rpcResult(rid, {}));

    case "notifications/initialized":
      // JSON-RPC notification — acknowledge with no body
      return c.body(null, 202);

    case "tools/list":
      return c.json(rpcResult(rid, { tools: listToolDefs() }));

    case "tools/call": {
      const name = String((params as Record<string, unknown>).name ?? "");
      const args =
        ((params as Record<string, unknown>).arguments as Record<
          string,
          unknown
        >) ?? {};
      try {
        const data = await callTool(c.var.db, c.var.actor, name, args);
        // MCP spec: `structuredContent` MUST be a JSON object. Some tools
        // (add_subtask, add_checklist) return an array; a strict client
        // (e.g. Claude Code) rejects the whole result unless it is an object.
        // Wrap any non-object return so every tool stays spec-compliant.
        const structuredContent =
          data !== null && typeof data === "object" && !Array.isArray(data)
            ? data
            : { result: data };
        return c.json(
          rpcResult(rid, {
            content: [{ type: "text", text: JSON.stringify(data) }],
            structuredContent,
            isError: false,
          }),
        );
      } catch (err) {
        // tool execution error -> result with isError (not a transport error)
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Tool execution failed";
        return c.json(
          rpcResult(rid, {
            content: [{ type: "text", text: message }],
            isError: true,
          }),
        );
      }
    }

    default:
      return c.json(rpcError(rid, -32601, `Method not found: ${method}`));
  }
});

// Streamable-HTTP: clients open a GET for the optional server→client SSE stream.
// We have no server-initiated messages, so reply 405 (the SDK treats 405 as
// "no stream" and continues; a 404 would make it throw and fail the connection).
mcpRoute.get("/v1/:transport", (c) => {
  c.header("Allow", "POST, DELETE");
  return c.body(null, 405);
});

// Session termination — nothing to clean up (stateless), just acknowledge.
mcpRoute.delete("/v1/:transport", (c) => c.body(null, 204));
