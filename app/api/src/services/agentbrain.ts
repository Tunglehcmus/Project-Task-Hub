import { ApiError } from "../lib/errors";
import type { Env } from "../lib/types";

/**
 * M6 — read meeting action items from AgentBrain knowledge (the curated
 * "Meeting Action Items Tracker") so a Cron Trigger / manual sync can turn the
 * pending `- [ ]` checklist items into tasks. The AgentBrain API key lives only
 * as a Worker secret. Access is via the AgentBrain MCP gateway (streamable-http,
 * which requires an initialize → notifications/initialized → tools/call session).
 */

const DEFAULT_MCP_URL = "https://agent-brain-mcp.hi.gearvn.xyz/mcp";
// The "TASKS — Meeting Action Items Tracker" knowledge id (override via env).
const DEFAULT_TRACKER_ID = "e42330e6-908e-4c91-a34a-e86ffcf558a0";
const TIMEOUT_MS = 30_000;

export interface TrackerItem {
  title: string;
  owner: string | null;
  deadline: string | null;
  source: string | null;
  meeting: string | null; // from the "### From Meeting X | date" header
  meetingDate: string | null; // ISO YYYY-MM-DD parsed from the header, or null
}

/** Parse a tracker meeting-header date ("21-05-2026", "16-05", "03/05/2026"). */
export function parseMeetingDate(s: string): string | null {
  const m = /(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?/.exec(s);
  if (!m) return null;
  const d = +m[1];
  const mo = +m[2];
  let y = m[3] ? +m[3] : 2026; // headers without a year are 2026-era
  if (y < 100) y += 2000;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function agentbrainConfigured(env: Env): boolean {
  const key = env.AGENTBRAIN_API_KEY?.trim();
  if (!key) return false;
  return !["changeme", "dummy", "local-preview", "test"].includes(key.toLowerCase());
}

/** Stable non-crypto hash (djb2) → base36, for content-based idempotency keys. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function trackerIdemKey(it: TrackerItem): string {
  return `agentbrain:tracker:${hash(`${it.title}|${it.source ?? ""}`)}`;
}

/**
 * Parse the tracker markdown → pending (`- [ ]`) action items, section-aware:
 * each item is tagged with its meeting name + date from the enclosing
 * `### From Meeting X | <date>` header. Pure/testable.
 */
export function parseTracker(md: string): TrackerItem[] {
  const out: TrackerItem[] = [];
  let meeting: string | null = null;
  let meetingDate: string | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const header = /^#{2,3}\s+From Meeting\s+(.+?)\s*\|\s*([\d].*?)\s*$/.exec(raw);
    if (header) {
      meeting = header[1].trim();
      meetingDate = parseMeetingDate(header[2]);
      continue;
    }
    const m = /^\s*-\s*\[ \]\s*(.+)$/.exec(raw);
    if (!m) continue;
    const body = m[1].trim();
    // suffix: " — Owner: X | Deadline: Y | Source: Z" (em/en dash or hyphen)
    const meta =
      /[—–-]\s*Owner:\s*(.+?)\s*\|\s*Deadline:\s*(.+?)\s*\|\s*Source:\s*(.+?)\s*$/.exec(
        body,
      );
    let title = body;
    let owner: string | null = null;
    let deadline: string | null = null;
    let source: string | null = null;
    if (meta) {
      owner = meta[1].trim() || null;
      deadline = meta[2].trim() || null;
      source = meta[3].trim() || null;
      title = body.slice(0, meta.index).replace(/[\s—–-]+$/u, "").trim();
    }
    if (title) out.push({ title, owner, deadline, source, meeting, meetingDate });
  }
  return out;
}

/** Extract the JSON object from a (possibly SSE) MCP HTTP response body. */
function parseMcpBody(text: string): unknown {
  let last: unknown = null;
  for (const line of text.split(/\r?\n/)) {
    const s = line.startsWith("data:") ? line.slice(5).trim() : null;
    if (!s) continue;
    try {
      last = JSON.parse(s);
    } catch {
      /* skip non-JSON data line */
    }
  }
  if (last == null) {
    try {
      last = JSON.parse(text);
    } catch {
      /* not JSON */
    }
  }
  return last;
}

/**
 * MCP session handshake (initialize → notifications/initialized) + one
 * tools/call. Returns the unwrapped result node `result._meta.data.data` — a
 * knowledge object for `read`, an array for `list`.
 */
async function mcpCall(
  env: Env,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const key = env.AGENTBRAIN_API_KEY;
  if (!key) throw new ApiError(503, "AgentBrain chưa được cấu hình (thiếu secret)");
  const url = env.AGENTBRAIN_MCP_URL ?? DEFAULT_MCP_URL;
  const headers = (sid?: string): Record<string, string> => ({
    "X-API-Key": key,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    ...(sid ? { "Mcp-Session-Id": sid } : {}),
  });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const initRes = await fetch(url, {
      method: "POST",
      headers: headers(),
      signal: ctrl.signal,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "task-management-worker", version: "1.0" },
        },
      }),
    });
    const sid = initRes.headers.get("mcp-session-id");
    await initRes.text();
    if (!initRes.ok || !sid)
      throw new ApiError(502, `AgentBrain initialize lỗi HTTP ${initRes.status}`);

    await fetch(url, {
      method: "POST",
      headers: headers(sid),
      signal: ctrl.signal,
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    });

    const callRes = await fetch(url, {
      method: "POST",
      headers: headers(sid),
      signal: ctrl.signal,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    const text = await callRes.text();
    if (!callRes.ok)
      throw new ApiError(502, `AgentBrain ${name} lỗi HTTP ${callRes.status}`);
    const parsed = parseMcpBody(text) as
      | { result?: { _meta?: { data?: { data?: unknown } } }; error?: { message?: string } }
      | null;
    if (parsed?.error)
      throw new ApiError(502, `AgentBrain: ${parsed.error.message ?? name + " error"}`);
    return parsed?.result?._meta?.data?.data ?? null;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(504, `AgentBrain không phản hồi: ${(err as Error)?.message ?? "timeout"}`);
  } finally {
    clearTimeout(timer);
  }
}

/** Read one knowledge item's markdown content. */
export async function readKnowledgeMarkdown(env: Env, id: string): Promise<string> {
  const data = (await mcpCall(env, "read", {
    resourceType: "knowledge",
    id,
  })) as { markdownContent?: string } | null;
  const md = data?.markdownContent;
  if (!md) throw new ApiError(502, "AgentBrain: không đọc được nội dung knowledge");
  return md;
}

/** The action-items tracker markdown (legacy tracker-sync source). */
export async function fetchTrackerMarkdown(env: Env): Promise<string> {
  return readKnowledgeMarkdown(env, env.AGENTBRAIN_TRACKER_ID ?? DEFAULT_TRACKER_ID);
}

export interface MeetingItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD (knowledge createdAt)
  sourceKind: string;
}

interface RawKnowledge {
  id?: string;
  title?: string;
  name?: string;
  createdAt?: string;
  sourceKind?: string;
}

/** Keep only meeting transcripts (`media_transcript`) within [from,to]. Pure. */
export function filterMeetings(
  rows: RawKnowledge[],
  opts: { from?: string | null; to?: string | null } = {},
): MeetingItem[] {
  const out: MeetingItem[] = [];
  for (const r of rows) {
    if (r.sourceKind !== "media_transcript") continue;
    const date = (r.createdAt ?? "").slice(0, 10);
    if (!r.id || !date) continue;
    if (opts.from && date < opts.from) continue;
    if (opts.to && date > opts.to) continue;
    out.push({ id: r.id, title: r.title ?? r.name ?? "(không tên)", date, sourceKind: r.sourceKind });
  }
  return out;
}

/** List recent meeting transcripts (paged newest-first). The date window is
 *  applied later (in the sync core) so the UI can show the full available range. */
export async function listMeetingKnowledge(
  env: Env,
  opts: { maxPages?: number } = {},
): Promise<MeetingItem[]> {
  const maxPages = opts.maxPages ?? 5;
  const all: MeetingItem[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const rows =
      ((await mcpCall(env, "list", {
        resourceType: "knowledge",
        query: { limit: 25, page },
      })) as RawKnowledge[] | null) ?? [];
    if (rows.length === 0) break;
    all.push(...filterMeetings(rows)); // media_transcript only, no date filter
    if (rows.length < 25) break;
  }
  return all;
}

export function meetingIdemKey(id: string): string {
  return `agentbrain:meeting:${id}`;
}

/* ===== M8: transcript → extract action items (via meeting-extract agent) ===== */

export interface ExtractedItem {
  title: string;
  owner: string | null;
  deadline: string | null;
  project: string | null;
  impact: string | null;
  note: string | null;
  kind?: string | null; // "action" | "decision" | "proposal" | … (model label)
}

/** Per-action-item idempotency key (one queued task per item). */
export function meetingItemIdemKey(meetingId: string, title: string): string {
  return `agentbrain:meeting:${meetingId}:item:${hash(title)}`;
}

/**
 * Prefer AgentBrain's DISTILLED sections over the raw verbatim quotes: a
 * media_transcript note is `## Summary` + `## Topics` (curated) + `## Key
 * Moments` (raw quotes). Feeding the raw quotes adds noise + cost, so cut from
 * "Key Moments" on. Falls back to the full text for notes without that section
 * (or if the distilled head is too short to be usable). Pure.
 */
export function distillKnowledge(md: string): string {
  const m = /^\s*#{1,6}\s*Key Moments\b/im.exec(md);
  if (!m) return md;
  const head = md.slice(0, m.index).trimEnd();
  return head.length >= 300 ? head : md;
}

/** The meeting id embedded in an item idempotency key, or null. */
export function meetingIdOfItemKey(key: string | null): string | null {
  if (!key) return null;
  const m = /^agentbrain:meeting:([^:]+):item:/.exec(key);
  return m ? m[1] : null;
}

const NULLISH =
  /^(null|none|n\/?a|tbd|unknown|chưa xác định|chưa rõ|không rõ|không có|-|—)$/i;

/** Coerce an extractor field to a clean string, mapping placeholder/"unknown"
 *  values to "" so callers can null them out. */
function field(x: unknown): string {
  if (typeof x === "number") return String(x);
  if (typeof x !== "string") return "";
  const t = x.trim();
  return NULLISH.test(t) ? "" : t;
}

/** Keep only a recognised impact label (task-de makes the final call). */
function normImpact(x: unknown): string | null {
  const t = field(x).toLowerCase();
  for (const label of ["Operations", "Revenue", "Profit", "Brand", "People"])
    if (t === label.toLowerCase()) return label;
  return null;
}

/** Pull the first balanced JSON value (object or array) out of a reply that may
 *  be fenced or wrapped in prose. */
function extractJsonValue(text: string): unknown {
  const s = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    return JSON.parse(s);
  } catch {
    /* fall through to substring scan */
  }
  // Scan for the first balanced {...} or [...] (string-aware).
  for (let i = 0; i < s.length; i++) {
    const open = s[i];
    if (open !== "{" && open !== "[") continue;
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === open) depth++;
      else if (c === close) {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(s.slice(i, j + 1));
          } catch {
            break; // malformed — try the next opener
          }
        }
      }
    }
  }
  return null;
}

/**
 * Tolerant parse of the meeting-extract agent's reply → action items. Handles a
 * bare array OR a `{action_items|items|tasks|actionItems:[...]}` wrapper, plus
 * field aliases (action|task|title, context|note|description, ...). Pure/testable.
 */
export function parseExtractedItems(text: string): ExtractedItem[] {
  const data = extractJsonValue(text);
  let arr: unknown[] = [];
  if (Array.isArray(data)) arr = data;
  else if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    const list =
      o.action_items ?? o.actionItems ?? o.items ?? o.tasks ?? o.actions;
    if (Array.isArray(list)) arr = list;
  }

  const out: ExtractedItem[] = [];
  const seen = new Set<string>();
  for (const raw of arr) {
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    // The agent drifts the schema run-to-run (action / action_item / task; note /
    // notes / context / description) — accept every alias it has emitted.
    const title = field(
      o.title ?? o.action ?? o.action_item ?? o.task ?? o.name ?? o.item,
    );
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = field(o.kind ?? o.type ?? o.category);
    out.push({
      title,
      owner: field(o.owner ?? o.assignee ?? o.responsible ?? o.who) || null,
      deadline:
        field(
          o.deadline ?? o.due ?? o.due_at ?? o.due_date ?? o.dueDate ?? o.when,
        ) || null,
      project: field(o.project ?? o.topic ?? o.area) || null,
      impact: normImpact(o.impact),
      note:
        field(o.note ?? o.notes ?? o.context ?? o.description ?? o.detail) ||
        null,
      kind: kind ? kind.toLowerCase() : null,
    });
  }
  return out;
}

const OPS_VERB =
  /^\s*(chạy thử|kiểm thử|thử nghiệm|phối hợp|làm việc|truyền thông|lập kế hoạch|triển khai|áp dụng|go.?live|phát triển|xây dựng|cấu hình|tổ chức|đào tạo|soạn|ban hành)/i;

// Verbs that are RELIABLY operational (rarely a policy clause): promote to action
// even when the model mislabels it. gpt-5.5's `kind` label is inconsistent
// run-to-run — one run tagged "Chạy thử"/"Phối hợp HR"/"Phát triển hệ thống" as
// `decision`, which collapsed every real action into the document task. Excludes
// the ambiguous "triển khai/áp dụng" (often "áp dụng <điều khoản>" = a clause).
const STRONG_OPS_VERB =
  /^\s*(chạy thử|kiểm thử|thử nghiệm|phối hợp|làm việc|truyền thông|đào tạo|tập huấn|lập kế hoạch|phát triển|xây dựng|cấu hình|tích hợp|liên hệ|gửi|tổ chức)/i;

/** Treat an item as a genuine operational action: a reliable ops verb wins over
 *  a (often wrong) model label; else trust `kind`; else fall back to any ops verb. */
function isActionItem(it: ExtractedItem): boolean {
  if (STRONG_OPS_VERB.test(it.title)) return true;
  if (it.kind) return it.kind === "action";
  return OPS_VERB.test(it.title);
}

/**
 * A meeting that finalises ONE policy/document emits dozens of "decisions" that
 * are really clauses of that document, not separate tasks (the over-extraction
 * the owner flagged: 22 tasks from one meeting). Collapse every non-action item
 * into a SINGLE "draft & issue the document" task (clauses listed in its note)
 * and keep only the genuine operational actions. No consolidation when decisions
 * are few (an ordinary action-item meeting). Pure/testable.
 */
export function consolidateMeetingItems(
  items: ExtractedItem[],
  meetingTitle: string,
): ExtractedItem[] {
  const actions = items.filter(isActionItem);
  const decisions = items.filter((it) => !isActionItem(it));
  if (decisions.length < 3) return items; // not a policy/document meeting
  const docName =
    decisions.find((d) => d.project)?.project ??
    actions.find((a) => a.project)?.project ??
    meetingTitle;
  const clauses = decisions
    .map((d) => `- ${d.title}${d.note ? ` — ${d.note}` : ""}`)
    .join("\n");
  const note = `Các điểm đã chốt/đề xuất trong họp (đưa vào văn bản):\n${clauses}`;

  // The skill now makes the model emit its OWN "Soạn … văn bản" doc action — if
  // present, merge the clauses into IT (don't create a duplicate doc task).
  const docRe = /^\s*soạn\b.*(văn bản|quy định|chính sách|tài liệu|quy trình)/i;
  const existing = actions.find((a) => docRe.test(a.title));
  if (existing)
    return actions.map((a) =>
      a === existing
        ? {
            ...a,
            note: `${a.note ? a.note + "\n\n" : ""}${note}`.slice(0, 4000),
          }
        : a,
    );

  const doc: ExtractedItem = {
    title: `Soạn, hoàn thiện & ban hành văn bản «${docName}»`,
    owner: null,
    deadline: null,
    project: meetingTitle,
    impact: null,
    note: note.slice(0, 4000),
    kind: "action",
  };
  return [doc, ...actions];
}
