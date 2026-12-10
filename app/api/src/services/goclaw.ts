import { ApiError } from "../lib/errors";
import type { Env } from "../lib/types";

/**
 * M4 — server-side delegation to GoClaw `task-de` for natural-language intake.
 * The Worker holds the GoClaw API key (env secret); the browser NEVER does.
 * The wake endpoint is synchronous (~20-40s): task-de runs its QC (checks master
 * data, picks an impact label, calls the Task MCP) and replies in natural
 * language. Any task it creates lands in the Ops Console agent read-back feed.
 */

const DEFAULT_BASE = "https://goclaw-mcp.nta7.net";
const WAKE_TIMEOUT_MS = 55_000;

/** Dedicated extraction agent (clean system prompt → JSON action items, no
 *  persona). Heavier than a plain LLM call (~47k-token bootstrap, ~60s) but
 *  honours the "go through GoClaw" requirement; see the meeting-extract agent. */
export const EXTRACTOR_AGENT_KEY = "meeting-extract";
/** Extraction needs ~60s; give comfortable headroom (still well under the edge
 *  proxy limit when only ONE meeting is extracted per request). */
export const EXTRACT_TIMEOUT_MS = 130_000;

export interface WakeResult {
  /** the agent's natural-language reply (may contain TASK-…, JSON, or a question). */
  content: string;
  runId: string | null;
  /** extracted human id if the reply confirmed a task, else null. */
  taskHumanId: string | null;
}

export function goclawConfigured(env: Env): boolean {
  return !!env.GOCLAW_TASK_DE_WAKE_TOKEN;
}

/**
 * Wake ANY GoClaw agent synchronously (the gateway token is broad). The Worker
 * holds the token; the browser never does. Returns the agent's reply + run id.
 */
export async function wakeAgent(
  env: Env,
  agentKey: string,
  message: string,
  opts: { timeoutMs?: number; source?: string } = {},
): Promise<WakeResult> {
  const token = env.GOCLAW_TASK_DE_WAKE_TOKEN;
  if (!token)
    throw new ApiError(503, "GoClaw chưa được cấu hình (thiếu secret)");

  const base = (env.GOCLAW_HTTP_BASE ?? DEFAULT_BASE).replace(/\/$/, "");
  const sessionKey = `tm-${agentKey}:${Date.now()}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? WAKE_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${base}/v1/agents/${encodeURIComponent(agentKey)}/wake`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-GoClaw-User-Id": env.GOCLAW_USER_ID ?? "system",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message,
        session_key: sessionKey,
        metadata: { source: opts.source ?? "task-management-intake" },
      }),
      signal: ctrl.signal,
    });
  } catch (err) {
    throw new ApiError(
      504,
      `Không gọi được ${agentKey}: ${(err as Error)?.message ?? "timeout"}`,
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  if (!res.ok) throw new ApiError(502, `${agentKey} trả lỗi HTTP ${res.status}`);

  let json: { content?: string; run_id?: string } = {};
  try {
    json = JSON.parse(text) as { content?: string; run_id?: string };
  } catch {
    /* non-JSON body — fall back to raw text */
  }
  const content = (json.content ?? text ?? "").trim();
  const match = content.match(/TASK-\d{4}-\d{4}/);
  return {
    content,
    runId: json.run_id ?? null,
    taskHumanId: match ? match[0] : null,
  };
}

/** Wake task-de (the write agent) — its QC + rules create/update the task. */
export async function wakeTaskDe(
  env: Env,
  message: string,
  timeoutMs = WAKE_TIMEOUT_MS,
): Promise<WakeResult> {
  return wakeAgent(env, "task-de", message, {
    timeoutMs,
    source: "task-management-intake",
  });
}

/** Wake the meeting-extract agent — returns a JSON array of action items. */
export async function wakeExtractor(
  env: Env,
  message: string,
  timeoutMs = EXTRACT_TIMEOUT_MS,
): Promise<WakeResult> {
  return wakeAgent(env, EXTRACTOR_AGENT_KEY, message, {
    timeoutMs,
    source: "task-management-extract",
  });
}
