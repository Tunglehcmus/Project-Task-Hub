import * as chrono from "chrono-node";
import type { Priority } from "@/types/task";

export type ChipType =
  | "project"
  | "label"
  | "assignee"
  | "department"
  | "priority"
  | "due";

export interface QuickAddChip {
  type: ChipType;
  value: string; // display value
  raw: string; // matched source text
  range: [number, number]; // [start, end) in the input string (for precise un-parse)
}

export interface ParsedQuickAdd {
  title: string;
  project?: string;
  department?: string;
  assignee?: string;
  labels: string[];
  priority?: Priority;
  dueAt?: string;
  chips: QuickAddChip[];
}

const PRIORITY_MAP: Record<string, Priority> = {
  p1: "urgent",
  p2: "high",
  p3: "medium",
  p4: "low",
};

const TOKEN_TYPE: Record<string, ChipType> = {
  "#": "project",
  "@": "label",
  "+": "assignee",
  "^": "department",
};

// Vietnamese relative-date phrases → day offset / weekday (chrono is EN-only).
const WEEKDAY: Record<string, number> = {
  hai: 1, ba: 2, "tư": 3, tu: 3, "năm": 4, nam: 4,
  "sáu": 5, sau: 5, "bảy": 6, bay: 6,
  "2": 1, "3": 2, "4": 3, "5": 4, "6": 5, "7": 6,
};
const VI_DATE =
  /\b(hôm nay|ngày mai|mai|ngày mốt|mốt|tuần sau|tuần tới|chủ nhật|cn|thứ\s*(?:hai|ba|tư|tu|năm|nam|sáu|sau|bảy|bay|[2-7])|t[2-7])\b/iu;

function utcMidnight(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m, d, 0, 0, 0)).toISOString();
}

function parseViDate(
  text: string,
  ref: Date,
): { iso: string; match: string; index: number } | null {
  const m = VI_DATE.exec(text);
  if (!m) return null;
  const phrase = m[0].toLowerCase().replace(/\s+/g, " ").trim();
  const base = new Date(ref);
  const y = base.getFullYear();
  const mo = base.getMonth();
  const d = base.getDate();
  const at = (off: number) => utcMidnight(y, mo, d + off);

  let iso: string;
  if (phrase === "hôm nay") iso = at(0);
  else if (phrase === "mai" || phrase === "ngày mai") iso = at(1);
  else if (phrase === "mốt" || phrase === "ngày mốt") iso = at(2);
  else if (phrase === "tuần sau" || phrase === "tuần tới") iso = at(7);
  else {
    let wd = 0;
    if (phrase === "chủ nhật" || phrase === "cn") wd = 0;
    else wd = WEEKDAY[phrase.replace(/^(thứ\s*|t)/, "").trim()] ?? 1;
    const cur = base.getDay();
    iso = at((wd - cur + 7) % 7 || 7); // upcoming occurrence (not today)
  }
  return { iso, match: m[0], index: m.index };
}

/**
 * Parse a quick-add line into structured fields + chips (PRD §10.3). Pure.
 * Symbol/priority tokens are matched on the original input; the date detector
 * runs on a masked copy (those token ranges blanked) so e.g. "+Mai" is not
 * misread as "mai = tomorrow". Each chip carries its exact source range so the
 * UI can un-parse a single token even when duplicates exist.
 */
export function parseQuickAdd(input: string, refDate = new Date()): ParsedQuickAdd {
  const chips: QuickAddChip[] = [];
  const consumed: Array<[number, number]> = [];

  const overlapsConsumed = (start: number, end: number) =>
    consumed.some(([s, e]) => start < e && end > s);

  const addSymbolToken = (
    sym: string,
    rawVal: string,
    raw: string,
    start: number,
    end: number,
    preserveValue = false,
  ) => {
    if (overlapsConsumed(start, end)) return;
    const type = TOKEN_TYPE[sym];
    if (!type) return;
    const value = preserveValue
      ? rawVal.trim()
      : rawVal.replace(/[-_]/g, " ").trim();
    if (!value) return;
    consumed.push([start, end]);
    chips.push({ type, value, raw, range: [start, end] });
  };

  // 1) symbol tokens: #project @label +person ^department.
  // Bracket form keeps exact master-data names with spaces/dashes, e.g.
  // #[Local AI & Data Pipeline], +[Nguyen Van A]. Plain tokens retain the
  // original hyphen/underscore shorthand for fast typing (#du-an-moi).
  const bracketTokenRe = /(^|\s)([#@+^])\[([^\]]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = bracketTokenRe.exec(input))) {
    const sym = m[2];
    const rawVal = m[3];
    const start = m.index + m[1].length;
    const raw = `${sym}[${rawVal}]`;
    const end = start + raw.length;
    addSymbolToken(sym, rawVal, raw, start, end, true);
  }

  const tokenRe = /(^|\s)([#@+^])([^\s#@^+\[]+)/g;
  while ((m = tokenRe.exec(input))) {
    const sym = m[2];
    const rawVal = m[3];
    const start = m.index + m[1].length;
    const end = start + sym.length + rawVal.length;
    addSymbolToken(sym, rawVal, sym + rawVal, start, end);
  }

  // 2) priority pN — consume ALL occurrences; first one wins the value
  const priRe = /(^|\s)(p[1-4])\b/gi;
  let pm: RegExpExecArray | null;
  let priority: Priority | undefined;
  while ((pm = priRe.exec(input))) {
    const start = pm.index + pm[1].length;
    const end = start + pm[2].length;
    consumed.push([start, end]);
    if (!priority) {
      priority = PRIORITY_MAP[pm[2].toLowerCase()];
      chips.push({ type: "priority", value: priority, raw: pm[2], range: [start, end] });
    }
  }

  // 3) date — run on a masked copy so symbol/priority text can't be matched
  const masked = input.split("");
  for (const [s, e] of consumed) for (let i = s; i < e; i++) masked[i] = " ";
  const maskedStr = masked.join("");
  let dueAt: string | undefined;
  const vi = parseViDate(maskedStr, refDate);
  if (vi) {
    dueAt = vi.iso;
    const range: [number, number] = [vi.index, vi.index + vi.match.length];
    consumed.push(range);
    chips.push({ type: "due", value: vi.match, raw: vi.match, range });
  } else {
    const results = chrono.parse(maskedStr, refDate, { forwardDate: true });
    if (results.length) {
      const r = results[0];
      dueAt = r.start.date().toISOString();
      const range: [number, number] = [r.index, r.index + r.text.length];
      consumed.push(range);
      chips.push({ type: "due", value: r.text, raw: r.text, range });
    }
  }

  // 4) assemble fields from chips (last #/+/^ wins; labels accumulate)
  chips.sort((a, b) => a.range[0] - b.range[0]);
  const out: ParsedQuickAdd = { title: "", labels: [], priority, dueAt, chips };
  for (const c of chips) {
    if (c.type === "project") out.project = c.value;
    else if (c.type === "assignee") out.assignee = c.value;
    else if (c.type === "department") out.department = c.value;
    else if (c.type === "label") out.labels.push(c.value);
  }

  // 5) title = input minus consumed ranges
  consumed.sort((a, b) => a[0] - b[0]);
  let title = "";
  let cursor = 0;
  for (const [s, e] of consumed) {
    if (s >= cursor) {
      title += input.slice(cursor, s);
      cursor = e;
    } else if (e > cursor) {
      cursor = e;
    }
  }
  title += input.slice(cursor);
  out.title = title.replace(/\s+/g, " ").trim();
  return out;
}

/** Build the POST /api/tasks payload from a parsed quick-add. */
export function quickAddToPayload(p: ParsedQuickAdd) {
  return {
    title: p.title,
    project: p.project,
    department: p.department,
    assignee: p.assignee,
    labels: p.labels.length ? p.labels : undefined,
    priority: p.priority,
    dueAt: p.dueAt,
  };
}
