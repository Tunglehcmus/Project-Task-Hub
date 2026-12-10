import type { StatusCategory } from "@/types/task";

/**
 * Quick-command grammar (PRD §10.5 "sửa nhanh"). The ONE quick bar runs in two
 * modes: input starting with `>` is a COMMAND that mutates an EXISTING task;
 * anything else stays on the create path. Parsing is pure + deterministic — the
 * dispatcher resolves the refs/person names against the loaded caches.
 *
 * Examples:
 *   >TASK-2026-0042 done
 *   >TASK-2026-0042 todo
 *   >TASK-2026-0042 cancel: trùng kế hoạch
 *   >TASK-2026-0042 +Mai                 (đổi PIC — resolve-only, không tạo mới)
 *   >TASK-2026-0042 sub: viết brief; gửi design; review
 *   >TASK-2026-0042 under TASK-2026-0001 (biến thành subtask)
 *   >TASK-2026-0042 unparent             (tách ra việc chính)
 *   >TASK-2026-0042 title: Tên mới
 */

export type QuickIntent =
  | { type: "status"; status: StatusCategory }
  | { type: "cancel"; reason?: string }
  | { type: "assignee"; name: string }
  | { type: "subtasks"; subjects: string[] }
  | { type: "reparent"; parentRef: string }
  | { type: "promote" }
  | { type: "title"; title: string };

export interface ParsedQuickCommand {
  /** raw human-id (TASK-YYYY-NNNN) or numeric id token after `>` */
  targetRef: string;
  intent?: QuickIntent;
  /** human-readable parse error (Vietnamese) when the command is malformed */
  error?: string;
}

const HUMAN_ID = /^TASK-\d{4}-\d{4}$/i;
export const isTaskRef = (s: string): boolean =>
  HUMAN_ID.test(s) || /^\d+$/.test(s);

/**
 * Parse a quick-command line. Returns null when the input is NOT a command
 * (no leading `>`), so the caller falls back to the create path. A command is
 * terminal: an unresolved target yields an error, never a silent create.
 */
export function parseQuickCommand(input: string): ParsedQuickCommand | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith(">")) return null;

  const body = trimmed.slice(1).trim();
  const m = body.match(/^(\S+)\s*([\s\S]*)$/);
  if (!m || !m[1])
    return { targetRef: "", error: "Thiếu mã task. VD: >TASK-2026-0042 done" };

  const targetRef = m[1];
  const rest = m[2].trim();
  if (!isTaskRef(targetRef))
    return {
      targetRef,
      error: `Mã task không hợp lệ: ${targetRef} (cần TASK-YYYY-NNNN hoặc số)`,
    };
  if (!rest)
    return {
      targetRef,
      error: "Thiếu lệnh (done / todo / +người / sub: / under / unparent / title:)",
    };

  const lower = rest.toLowerCase();

  // status words
  if (lower === "done")
    return { targetRef, intent: { type: "status", status: "done" } };
  if (lower === "todo" || lower === "reopen")
    return { targetRef, intent: { type: "status", status: "not_started" } };
  if (lower === "cancel" || lower === "wontdo")
    return { targetRef, intent: { type: "cancel" } };

  // cancel with a reason
  const cancelM = rest.match(/^cancel:\s*([\s\S]+)$/i);
  if (cancelM)
    return { targetRef, intent: { type: "cancel", reason: cancelM[1].trim() } };

  // add subtasks (split on ';' or newline)
  const subM = rest.match(/^sub(?:task)?s?:\s*([\s\S]+)$/i);
  if (subM) {
    const subjects = subM[1]
      .split(/[;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!subjects.length)
      return { targetRef, error: "sub: cần ít nhất 1 việc con" };
    return { targetRef, intent: { type: "subtasks", subjects } };
  }

  // rename
  const titleM = rest.match(/^title:\s*([\s\S]+)$/i);
  if (titleM) {
    const title = titleM[1].trim();
    if (!title) return { targetRef, error: "title: cần nội dung" };
    return { targetRef, intent: { type: "title", title } };
  }

  // promote to top-level
  if (lower === "unparent" || lower === "promote")
    return { targetRef, intent: { type: "promote" } };

  // demote under another task
  const underM = rest.match(/^under\s+(\S+)$/i);
  if (underM) {
    if (!isTaskRef(underM[1]))
      return { targetRef, error: `Mã cha không hợp lệ: ${underM[1]}` };
    return { targetRef, intent: { type: "reparent", parentRef: underM[1] } };
  }

  // change PIC (assignee) — name may contain spaces; resolve-only downstream
  const picM = rest.match(/^\+\s*([\s\S]+)$/);
  if (picM) {
    const name = picM[1].trim();
    if (!name) return { targetRef, error: "Thiếu tên người (VD: +Mai)" };
    return { targetRef, intent: { type: "assignee", name } };
  }

  return { targetRef, error: `Không hiểu lệnh: "${rest}"` };
}

/** Short label for the live command preview chip. */
export function describeIntent(intent: QuickIntent): string {
  switch (intent.type) {
    case "status":
      return intent.status === "done" ? "Done" : "Todo";
    case "cancel":
      return intent.reason ? `Cancel: ${intent.reason}` : "Cancel";
    case "assignee":
      return `PIC → ${intent.name}`;
    case "subtasks":
      return `+${intent.subjects.length} subtask`;
    case "reparent":
      return `Gắn dưới ${intent.parentRef}`;
    case "promote":
      return "Tách ra việc chính";
    case "title":
      return `Đổi tên → ${intent.title}`;
  }
}
