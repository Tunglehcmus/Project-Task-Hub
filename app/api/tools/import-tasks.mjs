#!/usr/bin/env node
/**
 * M1.5 importer (DRY-RUN) for the existing meeting-note task tracker.
 *
 * Parses `TASKS.md` (heterogeneous: bullet sections + a markdown-table section),
 * normalizes owner aliases, parses deadlines (DD/MM → ISO 2026 else keep raw),
 * derives a department/project guess from the meeting prefix, dedupes, and emits:
 *   - data/_import_out/tasks.cleaned.json   (structured tasks — internal, gitignored)
 *   - data/_import_out/report.md            (QC + candidate maps for owner review, #12)
 *
 * It does NOT write to D1 and does NOT commit anything (output dir is gitignored).
 * Actual seeding is owner-gated: review the maps in report.md, then run
 * `seed-import.mjs` against the running Worker (reuses the API write-boundary).
 *
 * Usage:  node tools/import-tasks.mjs [path/to/TASKS.md]
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC =
  process.argv[2] ||
  "/Users/nta7/Meeting note/Meeting note - markdown (1)/TASKS.md";
const OUT_DIR = resolve(__dirname, "../../../data/_import_out");
const IMPORT_YEAR = 2026;

/* ---- section → default status (PRD §12 M1.5) ---- */
const SECTION_STATUS = [
  { match: /^Tasks đã hoàn thành/i, status: "done" },
  { match: /^Tasks chưa hoàn thành/i, status: "not_started" },
  { match: /^Pending Actions/i, status: "not_started" },
  { match: /^Action Items/i, status: "not_started" },
];
const statusForSection = (title) =>
  SECTION_STATUS.find((s) => s.match.test(title))?.status ?? "not_started";

/* ---- owner normalization ---- */
// tokens that are not a single nameable person → leave assignee unresolved (Inbox)
const NON_PERSON =
  /^(agent|team|team tech|dev team|dev|it|all|toàn team|tbd|n\/a|nan|công ty|ban|nhóm|các|thành viên|mọi người|cả team|bộ phận|phòng)\b/i;
const SPLIT_OWNER = /\s*(?:\+|\/|&|,| và | và cả )\s*/i;

function normalizeOwner(rawOwner) {
  const owner_raw = (rawOwner || "").trim();
  if (!owner_raw) return { owner_raw: null, assignee: null, people: [] };
  // 1) drop parenthetical roles FIRST — handles roles containing separators,
  //    e.g. "Việt (AI & ECOM Tech Lead)" -> "Việt" (not "Việt (AI")
  const noRole = owner_raw.replace(/\([^)]*\)/g, " ");
  // 2) split on people separators, strip trailing assignment notes
  const tokens = noRole
    .split(SPLIT_OWNER)
    .map((t) =>
      t
        .replace(/\b(giao|báo|connect|trước|sau|cho|phụ trách|đối thoại với).*$/i, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  const people = tokens.filter((t) => t && !NON_PERSON.test(t));
  return { owner_raw, assignee: people[0] ?? null, people };
}

/* ---- deadline parsing ---- */
function parseDeadline(rawDeadline) {
  const due_text_raw = (rawDeadline || "").trim();
  if (!due_text_raw) return { due_at: null, due_text: null };
  // leading DD/MM (optionally with trailing note) → ISO; range/text → keep raw
  const m = due_text_raw.match(/^(\d{1,2})\/(\d{1,2})\b/);
  if (m && !/[-–]/.test(due_text_raw.split(/\s/)[0])) {
    const dd = Number(m[1]);
    const mm = Number(m[2]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      const iso = `${IMPORT_YEAR}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}T00:00:00Z`;
      const exact = /^\d{1,2}\/\d{1,2}$/.test(due_text_raw);
      return { due_at: iso, due_text: exact ? null : due_text_raw };
    }
  }
  return { due_at: null, due_text: due_text_raw }; // TBD / Ongoing / ASAP / ranges …
}

/* ---- meeting prefix → department/project guess ---- */
const DEPT_RULES = [
  [/finance|kế toán|nghiệp vụ kế/i, "Finance"],
  [/marketing/i, "Marketing"],
  [/sales operations|operations sales|sales/i, "Sales"],
  [/tech data|tech -|tech 2nd|tech operations|tech training|tech\b/i, "Tech"],
  [/operations|vận hành/i, "Operations"],
  [/strategy|chiến lược/i, "Strategy"],
  [/hr|phỏng vấn|tuyển|nhân sự/i, "HR"],
  [/training|partnership|đào tạo/i, "Training"],
  [/seal/i, "SEAL"],
  [/2nd bu|2ND BU/i, "2ND BU"],
];
function guessDept(source) {
  const after = (source || "").replace(/^Meeting\s+/i, "");
  for (const [re, dept] of DEPT_RULES) if (re.test(after)) return dept;
  return null;
}
// project guess = meeting name up to " | " (the topic), trimmed
function guessProject(source) {
  if (!source) return null;
  const topic = source.replace(/^Meeting\s+/i, "").split("|")[0].trim();
  return topic || null;
}

/* ---- parsing the file ---- */
const lines = readFileSync(SRC, "utf8").split(/\r?\n/);
const tasks = [];
let section = null;
let sectionStatus = "not_started";

const BULLET = /^- \[([ xX])\]\s+(.*)$/;
const FIELDS = /Owner:\s*(.*?)\s*\|\s*Deadline:\s*(.*?)\s*\|\s*Source:\s*(.*)$/;

function pushTask({ title, owner, deadline, source, status }) {
  const t = (title || "").trim();
  if (!t) return;
  const { owner_raw, assignee, people } = normalizeOwner(owner);
  const { due_at, due_text } = parseDeadline(deadline);
  const source_ref = (source || "").replace(/\.md\s*$/i, "").trim() || null;
  const idempotency_key =
    "import:" +
    createHash("sha1").update(`${t}|${source_ref ?? ""}`).digest("hex").slice(0, 24);
  tasks.push({
    title: t,
    status_category: status,
    owner_raw,
    assignee, // primary nameable person (best-effort; owner reviews)
    extra_people: people.slice(1),
    due_at,
    due_text,
    source_ref,
    department_guess: guessDept(source),
    project_guess: guessProject(source),
    source: "import",
    idempotency_key,
  });
}

for (const line of lines) {
  const h2 = line.match(/^##\s+(.*)$/);
  if (h2) {
    section = h2[1].trim();
    sectionStatus = statusForSection(section);
    continue;
  }
  // table row (section "Tasks chưa hoàn thành"): | # | Task | Owner | Deadline | Nguồn | Ngày tạo | Status |
  if (line.startsWith("|")) {
    const cells = line.split("|").map((c) => c.trim());
    // cells[0] is '' (leading pipe). data row: cells[1] numeric, >= 8 cells
    if (cells.length >= 8 && /^\d+$/.test(cells[1])) {
      const statusCell = cells[7] || "";
      const status = /done|✅|hoàn thành/i.test(statusCell)
        ? "done"
        : "not_started";
      pushTask({
        title: cells[2],
        owner: cells[3],
        deadline: cells[4],
        source: cells[5],
        status,
      });
    }
    continue;
  }
  const b = line.match(BULLET);
  if (b) {
    const checked = b[1].toLowerCase() === "x";
    const body = b[2];
    const fm = body.match(FIELDS);
    let title = body,
      owner = null,
      deadline = null,
      source = null;
    if (fm) {
      owner = fm[1];
      deadline = fm[2];
      source = fm[3];
      title = body.slice(0, fm.index).replace(/\s*[—–-]\s*$/, "").trim();
    }
    pushTask({
      title,
      owner,
      deadline,
      source,
      status: checked ? "done" : sectionStatus,
    });
  }
}

/* ---- dedupe by idempotency_key (title + source) ---- */
const seen = new Map();
let dupes = 0;
for (const t of tasks) {
  if (seen.has(t.idempotency_key)) {
    dupes++;
    continue;
  }
  seen.set(t.idempotency_key, t);
}
const cleaned = [...seen.values()];

/* ---- aggregates for the QC / mapping report ---- */
const by = (arr, key) => {
  const m = new Map();
  for (const x of arr) {
    const k = key(x);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const ownerCounts = by(cleaned, (t) => t.owner_raw ?? "(none)");
const assigneeCounts = by(cleaned, (t) => t.assignee ?? "(UNRESOLVED → Inbox)");
const deptCounts = by(cleaned, (t) => t.department_guess ?? "(none)");
const statusCounts = by(cleaned, (t) => t.status_category);
const withDueAt = cleaned.filter((t) => t.due_at).length;
const withDueText = cleaned.filter((t) => t.due_text && !t.due_at).length;
const noDeadline = cleaned.filter((t) => !t.due_at && !t.due_text).length;
const unresolvedOwner = cleaned.filter((t) => !t.assignee);
const multiPerson = cleaned.filter((t) => t.extra_people.length > 0);

/* ---- write outputs ---- */
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(
  resolve(OUT_DIR, "tasks.cleaned.json"),
  JSON.stringify(cleaned, null, 2),
);

const fmt = (rows, n = 9999) =>
  rows
    .slice(0, n)
    .map(([k, c]) => `| ${String(c).padStart(4)} | ${k} |`)
    .join("\n");

const report = `# M1.5 import — DRY RUN report (review before seeding)

> Source: \`${SRC}\`
> Generated by \`tools/import-tasks.mjs\`. NOTHING written to D1. Output is gitignored (internal/PII).
> **Owner action (Q&A #12):** review the owner→person and meeting→department maps below, correct as needed, then seed via \`seed-import.mjs\`.

## Totals
- Parsed task rows: **${tasks.length}**  → after dedupe: **${cleaned.length}**  (removed ${dupes} duplicate title+source)
- Status: ${statusCounts.map(([k, c]) => `${k}=${c}`).join(", ")}
- Deadlines: parsed to due_at=**${withDueAt}**, kept as due_text=**${withDueText}**, none=**${noDeadline}**
- Owners unresolved (→ Inbox / needs mapping): **${unresolvedOwner.length}**
- Multi-person owners (assignee = first; rest in extra_people): **${multiPerson.length}**

## Status counts
|  cnt | status |
|------|--------|
${fmt(statusCounts)}

## Department guess (from meeting prefix) — REVIEW
|  cnt | department_guess |
|------|------------------|
${fmt(deptCounts)}

## Distinct owner_raw → derived assignee — REVIEW (alias map #12)
_${ownerCounts.length} distinct raw owners. Verify the alias canonicalization; merge variants (e.g. "NTA7" vs "NTA7 (CEO)")._

|  cnt | owner_raw (as written in TASKS.md) |
|------|------------------------------------|
${fmt(ownerCounts)}

## Derived assignee counts (after normalization)
|  cnt | assignee |
|------|----------|
${fmt(assigneeCounts)}

## Sample cleaned tasks (first 10)
\`\`\`json
${JSON.stringify(cleaned.slice(0, 10), null, 2)}
\`\`\`
`;
writeFileSync(resolve(OUT_DIR, "report.md"), report);

/* ---- console summary ---- */
console.log(`Parsed ${tasks.length} rows → ${cleaned.length} unique (removed ${dupes} dupes)`);
console.log(`Status: ${statusCounts.map(([k, c]) => `${k}=${c}`).join(", ")}`);
console.log(`Deadlines: due_at=${withDueAt}, due_text=${withDueText}, none=${noDeadline}`);
console.log(`Distinct raw owners: ${ownerCounts.length}; unresolved assignee: ${unresolvedOwner.length}; multi-person: ${multiPerson.length}`);
console.log(`Departments guessed: ${deptCounts.map(([k, c]) => `${k}=${c}`).join(", ")}`);
console.log(`\nWrote:\n  ${resolve(OUT_DIR, "tasks.cleaned.json")}\n  ${resolve(OUT_DIR, "report.md")}`);
