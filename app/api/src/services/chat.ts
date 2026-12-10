import { eq } from "drizzle-orm";
import type { DB, Env } from "../lib/types";
import { appSettings } from "../db/schema";
import { listMeetingKnowledge } from "./agentbrain";
import {
  extractMeetingsToQueue,
  listStagedItems,
  approveStagedItems,
  cancelStagedItems,
  drainMeetingTaskQueue,
  countPendingQueue,
  type StagedItem,
  type DrainItemEvent,
} from "./workflow";

// task-de wakes are sequential in the chat path (~26s each, 55s timeout); cap a
// synchronous "tạo" batch at 2 so the turn stays under the ~100s edge timeout
// even on a slow wake (the rest waits for "tạo tiếp").
const CREATE_BATCH = 2;

// Single-flight lock: an expensive turn (tách ~60s LLM, tạo N×task-de) sets a
// short-TTL busy flag so a second concurrent expensive turn (another tab / a
// double-click) is rejected instead of stacking GoClaw wakes + double-draining
// the same pending items. The TTL self-heals a crashed turn.
const BUSY_KEY = "chat_busy_until";
const BUSY_TTL_MS = 160_000;

async function isBusy(db: DB): Promise<boolean> {
  const [row] = await db
    .select({ v: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, BUSY_KEY))
    .limit(1);
  return (row?.v ? Date.parse(row.v) : 0) > Date.now();
}

async function setBusy(db: DB, on: boolean): Promise<void> {
  const v = on ? new Date(Date.now() + BUSY_TTL_MS).toISOString() : "";
  await db
    .insert(appSettings)
    .values({ key: BUSY_KEY, value: v })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: v } });
}

/** Run an expensive op under the single-flight lock; reject if already busy. */
async function guarded(
  db: DB,
  intent: ChatIntent,
  fn: () => Promise<ChatTurnResult>,
): Promise<ChatTurnResult> {
  if (await isBusy(db))
    return {
      intent,
      reply: "Mình đang xử lý lệnh trước (tách/tạo) — đợi chút rồi gõ lại nhé.",
    };
  await setBusy(db, true);
  try {
    return await fn();
  } finally {
    await setBusy(db, false);
  }
}

/**
 * M10 — conversational orchestrator ("Trợ lý"). A chat that drives the
 * meeting → tasks workflow step by step: list meetings → pick one → review the
 * extracted items in conversation → confirm → task-de creates them (and its
 * replies surface in the chat). The durable state is the staged queue in D1, so
 * a turn is (mostly) stateless; the client echoes the last-listed meetings back
 * so "tách số 2" can resolve. Intent is deterministic (fast; the domain is
 * narrow) — no slow LLM hop on the chat path.
 */

export type ChatIntent =
  | "list"
  | "pick"
  | "deselect"
  | "keep"
  | "create"
  | "discard"
  | "status"
  | "help";

export interface ChatMeetingRef {
  id: string;
  title: string;
  date: string;
}

export interface ChatTurnInput {
  message: string;
  meetings?: ChatMeetingRef[]; // last-listed meetings, for ref resolution
  from?: string | null;
  to?: string | null;
}

export interface ChatTurnResult {
  reply: string;
  intent: ChatIntent;
  meetings?: ChatMeetingRef[];
  staged?: StagedItem[];
}

/** Lowercase + strip Vietnamese diacritics so keyword matching is robust. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d");
}

/** Deterministic intent from the raw message. Order matters — the FIRST match
 *  wins, so destructive/negation cases are guarded up front. Pure/testable. */
export function parseChatIntent(message: string): ChatIntent {
  const m = norm(message).trim();
  // 0. negation / pause first — "không tạo nữa", "khoan đã", "dừng lại" must
  //    NOT trigger create/discard. Show state instead.
  if (/(^|\s)(khoan|dung lai|doi da|tam dung|stop|dung)(\s|$)/.test(m)) return "status";
  if (/(khong|dung|dont|ko)\s+(tao|lam|tan)/.test(m)) return "status";
  // 1. discard — require an explicit discard phrase (NOT a bare "thôi", which
  //    appears in "giữ lại cái 2 thôi").
  if (/(huy het|huy tat ca|huy het|bo het|bo tat ca|xoa het|discard|huy het di|huy di)/.test(m))
    return "discard";
  // 2. keep only — "chỉ giữ 2", "giữ lại 1 và 3", "chỉ tạo việc 1"
  if (/(chi giu|giu lai|giu moi|chi lay|chi tao|giu viec|giu lay)/.test(m))
    return "keep";
  // 3. pick a meeting (extract). "tách/trích/chọn" are strong pick verbs; bare
  //    "lấy" is ambiguous ("lấy việc từ buổi họp" is really a list) → require a
  //    ref after it.
  if (
    /(tach|trich|chon|extract)/.test(m) ||
    /(lay|xu ly|process)\s*(so\s*|cai\s*)?\d/.test(m) ||
    /meeting\s*\d/.test(m)
  )
    return "pick";
  // 4. deselect specific items
  if (/(^|\s)(bo|loai|xoa|remove|drop|bot|khong lay|ko lay)(\s|$)/.test(m))
    return "deselect";
  // 5. create — affirmations + explicit "tạo"
  if (
    /(^|\s)(tao|ok|oke|dong y|duyet|xac nhan|chot|create|lam di|lam luon|yes|confirm|tao het|tao di|tao luon|tao tiep|u|o|um|uh|dung roi|duoc|chuan|ngon|được)(\s|$)/.test(
      m,
    )
  )
    return "create";
  // 6. list meetings
  if (/(meeting|cuoc hop|danh sach|liet ke|list|co gi|gan day|bien ban|hop|buoi|lich hop)/.test(m))
    return "list";
  // 7. status / help
  if (/(trang thai|status|dang lam|con lai|toi dau|gi roi|xong chua|tien do|xem lai)/.test(m))
    return "status";
  if (/(giup|help|huong dan|lam sao|the nao|menu)/.test(m)) return "help";
  return "help";
}

/** Resolve item references in a message to ids: numbers are 1-based positions in
 *  `items`; words match item titles (diacritic-insensitive substring). Pure. */
export function resolveItemRefs<T extends { id: number; title: string }>(
  message: string,
  items: T[],
): number[] {
  const ids = new Set<number>();
  const nums = [...message.matchAll(/\d+/g)].map((x) => Number(x[0]));
  for (const n of nums) if (n >= 1 && n <= items.length) ids.add(items[n - 1].id);
  // keyword match: significant words (>3 chars, not stop words) found in a title
  const stop = new Set(["viec", "task", "cai", "so", "thu", "cua", "cho", "lai", "het"]);
  const words = norm(message)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !stop.has(w));
  for (const it of items) {
    const t = norm(it.title);
    if (words.some((w) => t.includes(w))) ids.add(it.id);
  }
  return [...ids];
}

/** Resolve a meeting reference (number into the last list, or a name). Pure. */
export function resolveMeetingRef(
  message: string,
  meetings: ChatMeetingRef[],
): ChatMeetingRef | null {
  const num = message.match(/\d+/);
  if (num) {
    const n = Number(num[0]);
    if (n >= 1 && n <= meetings.length) return meetings[n - 1];
  }
  const words = norm(message)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3);
  let best: ChatMeetingRef | null = null;
  let bestScore = 0;
  for (const m of meetings) {
    const t = norm(m.title);
    const score = words.filter((w) => t.includes(w)).length;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return bestScore > 0 ? best : null;
}

const HELP =
  "Mình là trợ lý tạo task từ biên bản họp. Bạn có thể nói:\n" +
  "• “liệt kê meeting” — xem các cuộc họp gần đây\n" +
  "• “tách số 2” — tách việc từ cuộc họp số 2\n" +
  "• “bỏ 3” / “chỉ giữ 1 và 2” — loại / giữ việc\n" +
  "• “tạo” (hoặc “tạo việc 1 và 2”) — task-de tạo task\n" +
  "• “trạng thái” — xem tiến độ · “hủy” — bỏ hết";

const fmtMeetings = (ms: ChatMeetingRef[]) =>
  ms.map((m, i) => `${i + 1}. ${m.date} · ${m.title}`).join("\n");

const fmtStaged = (s: StagedItem[]) =>
  s
    .map(
      (it, i) =>
        `${i + 1}. ${it.title}` +
        (it.deadline ? ` (hạn ${it.deadline})` : "") +
        (it.owner ? ` — ${it.owner}` : ""),
    )
    .join("\n");

/** Run one conversational turn. Returns the assistant reply + any data to show.
 *  When `startCreate` is true the route should kick off the background drain. */
export async function runChatTurn(
  db: DB,
  env: Env,
  input: ChatTurnInput,
): Promise<ChatTurnResult> {
  const intent = parseChatIntent(input.message);
  const staged = await listStagedItems(db);

  // ---- list meetings ----
  if (intent === "list" || (intent === "help" && /hop|meeting/.test(norm(input.message)))) {
    const ms = await listMeetingKnowledge(env);
    const inWindow = ms.filter(
      (m) =>
        (!input.from || m.date >= input.from) && (!input.to || m.date <= input.to),
    );
    const refs = inWindow
      .slice(0, 20)
      .map((m) => ({ id: m.id, title: m.title, date: m.date }));
    if (refs.length === 0)
      return { intent: "list", reply: "Không thấy cuộc họp nào trong khoảng này." };
    return {
      intent: "list",
      reply: `Có ${refs.length} cuộc họp gần đây:\n${fmtMeetings(refs)}\n\nGõ “tách số N” để tách việc từ một cuộc họp.`,
      meetings: refs,
    };
  }

  // ---- pick + extract a meeting ----
  if (intent === "pick") {
    const meetingsCtx = input.meetings ?? [];
    const picked = resolveMeetingRef(input.message, meetingsCtx);
    if (!picked)
      return {
        intent: "pick",
        reply:
          meetingsCtx.length === 0
            ? "Bạn gõ “liệt kê meeting” trước để mình đưa danh sách, rồi “tách số N” nhé."
            : "Mình chưa rõ cuộc họp nào. Gõ “tách số N” theo danh sách ở trên.",
        meetings: meetingsCtx,
      };
    return guarded(db, "pick", async () => {
      const r = await extractMeetingsToQueue(db, env, {
        meetingId: picked.id,
        stage: true,
        triggeredBy: "chat",
      });
      const items = r.staged ?? [];
      if (items.length === 0)
        return {
          intent: "pick",
          reply: `Cuộc họp “${picked.title}” không tách được việc nào (biên bản không có action item rõ). Thử cuộc họp khác.`,
        };
      // warn if there are leftover staged items from ANOTHER meeting (a "tạo"
      // would create those too — the global queue isn't per-meeting scoped)
      const allStaged = await listStagedItems(db);
      const other = allStaged.filter((s) => s.meetingId && s.meetingId !== picked.id).length;
      const warn =
        other > 0
          ? `\n\n⚠ Còn ${other} việc từ cuộc họp khác đang chờ — “tạo” sẽ làm cả. Gõ “hủy” nếu muốn bỏ chúng.`
          : "";
      return {
        intent: "pick",
        reply:
          `Đã tách ${items.length} việc từ “${picked.title}”:\n${fmtStaged(items)}\n\n` +
          `Gõ “bỏ N” / “chỉ giữ N” để lọc, hoặc “tạo” để task-de tạo.${warn}`,
        staged: items,
      };
    });
  }

  // ---- deselect staged items ----
  if (intent === "deselect") {
    if (staged.length === 0)
      return { intent: "deselect", reply: "Chưa có việc nào để bỏ. Tách một cuộc họp trước nhé." };
    const ids = resolveItemRefs(input.message, staged);
    if (ids.length === 0)
      return {
        intent: "deselect",
        reply: `Mình chưa rõ bỏ việc nào. Gõ “bỏ N” theo số thứ tự:\n${fmtStaged(staged)}`,
        staged,
      };
    await cancelStagedItems(db, ids);
    const left = await listStagedItems(db);
    return {
      intent: "deselect",
      reply:
        left.length === 0
          ? "Đã bỏ hết. Không còn việc nào — tách cuộc họp khác nếu cần."
          : `Đã bỏ ${ids.length} việc. Còn ${left.length}:\n${fmtStaged(left)}\n\nGõ “tạo” để tạo, hoặc bỏ thêm.`,
      staged: left,
    };
  }

  // ---- keep only the referenced items (cancel the rest) ----
  if (intent === "keep") {
    if (staged.length === 0)
      return { intent: "keep", reply: "Chưa có việc nào. Tách một cuộc họp trước nhé." };
    const keepIds = resolveItemRefs(input.message, staged);
    if (keepIds.length === 0)
      return {
        intent: "keep",
        reply: `Mình chưa rõ giữ việc nào. Gõ “chỉ giữ N”:\n${fmtStaged(staged)}`,
        staged,
      };
    const keep = new Set(keepIds);
    await cancelStagedItems(db, staged.filter((s) => !keep.has(s.id)).map((s) => s.id));
    const left = await listStagedItems(db);
    return {
      intent: "keep",
      reply: `Đã giữ ${left.length} việc:\n${fmtStaged(left)}\n\nGõ “tạo” để task-de tạo.`,
      staged: left,
    };
  }

  // ---- discard everything staged ----
  if (intent === "discard") {
    if (staged.length === 0)
      return { intent: "discard", reply: "Không có việc nào đang chờ — không có gì để hủy." };
    await cancelStagedItems(db, staged.map((s) => s.id));
    return { intent: "discard", reply: `Đã hủy ${staged.length} việc đang chờ.`, staged: [] };
  }

  // ---- create: approve staged, then task-de creates a batch IN the chat so its
  //      per-item result (and any question) surfaces step by step ----
  if (intent === "create") {
    if (staged.length > 0) {
      // selective: "tạo việc 1 và 2" approves only those (rest stay staged);
      // plain "tạo" / "tạo hết" approves all. discardRest=false either way.
      const refs = resolveItemRefs(input.message, staged);
      const ids =
        refs.length > 0 && refs.length < staged.length
          ? refs
          : staged.map((s) => s.id);
      await approveStagedItems(db, ids, false);
    }
    const pending = await countPendingQueue(db);
    if (pending === 0) {
      // common slip: "tạo task từ meeting X" → really a pick
      if (/hop|meeting/.test(norm(input.message)) && input.meetings?.length)
        return runChatTurn(db, env, { ...input, message: "tách " + input.message });
      return {
        intent: "create",
        reply: "Chưa có việc nào để tạo. Gõ “liệt kê meeting” → “tách số N” trước nhé.",
      };
    }
    return guarded(db, "create", async () => {
      const results: DrainItemEvent[] = [];
      await drainMeetingTaskQueue(db, env, { limit: CREATE_BATCH }, (e) => {
        results.push(e);
      });
      const remaining = await countPendingQueue(db);
      const ok = results.filter((r) => r.status === "succeeded").length;
      const lines = results.map((r) =>
        r.status === "succeeded"
          ? `✅ ${r.taskHumanId ?? "đã tạo"} — ${r.title}`
          : r.status === "needs_review"
            ? `❓ ${r.title}\n   task-de hỏi: ${(r.reviewReason ?? "cần làm rõ").slice(0, 180)}…`
            : `⏳ ${r.title} — task-de chưa phản hồi, sẽ thử lại`,
      );
      // all attempts left pending (task-de unreachable) → don't loop "tạo tiếp"
      const stuck = results.length > 0 && ok === 0 && results.every((r) => r.status === "pending");
      const reply =
        `task-de đã làm ${results.length} việc:\n${lines.join("\n")}` +
        (stuck
          ? `\n\n⚠ task-de đang không phản hồi. Thử lại sau ít phút.`
          : remaining > 0
            ? `\n\nCòn ${remaining} việc — gõ “tạo tiếp”.`
            : `\n\n✔ Xong! Các task đã hiện ở tab Runs.`);
      return { intent: "create", reply };
    });
  }

  // ---- status ----
  if (intent === "status") {
    const pending = await countPendingQueue(db);
    if (staged.length > 0)
      return {
        intent: "status",
        reply: `Đang có ${staged.length} việc CHỜ DUYỆT:\n${fmtStaged(staged)}\n\nGõ “tạo” để tạo, hoặc “bỏ N”.`,
        staged,
      };
    if (pending > 0)
      return {
        intent: "status",
        reply: `Còn ${pending} việc đang chờ tạo. Gõ “tạo tiếp” để task-de làm tiếp.`,
      };
    return {
      intent: "status",
      reply:
        "Không có việc nào đang chờ. Task đã tạo hiện ở tab Runs. " +
        "Gõ “liệt kê meeting” để bắt đầu một cuộc họp mới.",
    };
  }

  // ---- help / fallback ----
  return { intent: "help", reply: HELP, staged: staged.length ? staged : undefined };
}
