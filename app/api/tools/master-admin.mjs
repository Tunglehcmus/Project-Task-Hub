#!/usr/bin/env node
/**
 * Master-data admin CLI — quick merge / bulk-assign / suggest over the Worker
 * REST admin API (owner-only). Thin client; never touches the DB directly.
 * DRY-RUN by default — add --commit to actually write.
 *
 * Prereqs:
 *   export TASK_API_BASE=http://localhost:8787        # or remote Worker URL
 *   export TASK_API_TOKEN=<owner token>
 *
 * Usage:
 *   master-admin.mjs merge person "Anh Quý" "Quý" [--commit]
 *   master-admin.mjs merge project "Local AI v1" "Local AI" [--commit]
 *   master-admin.mjs bulk-assign --department Tech --set-project "Local AI" [--commit]
 *   master-admin.mjs bulk-assign --source-prefix "Meeting 2ND BU" --set-project "2ND BU Pricing" [--commit]
 *   master-admin.mjs bulk-assign --assignee "Nhân viên" --set-assignee null [--commit]   # → Inbox
 *   master-admin.mjs suggest person          # report merge/cleanup candidates (no write)
 */
const BASE = (process.env.TASK_API_BASE || "http://localhost:8787").replace(/\/$/, "");
const TOKEN = process.env.TASK_API_TOKEN;
const argv = process.argv.slice(2);
const cmd = argv[0];

function flag(name) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}
const has = (name) => argv.includes(`--${name}`);
const COMMIT = has("commit");
const NO_CREATE = has("no-create");
const ref = (v) => (v === "null" ? null : v); // "null" → clear

async function api(path, body) {
  if (!TOKEN) throw new Error("TASK_API_TOKEN chưa set");
  const res = await fetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(json?.error ?? json)}`);
  return json.data;
}

async function showEnv() {
  try {
    const h = await api("/api/health");
    console.log(`→ API: ${BASE}  (env: ${h.env})  ${COMMIT ? "⚠️  COMMIT (ghi thật)" : "DRY-RUN"}`);
  } catch (e) {
    console.error(`Không kết nối API ${BASE}: ${e.message}`);
    process.exit(1);
  }
}

const fold = (s) =>
  (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();

const NON_PERSON =
  /(\bteam\b|nhân viên|nhan vien|kế toán|ke toan|\bqlsr\b|tất cả|tat ca|toàn bộ|toan bo|từng thành viên|\bđội\b|\bdoi\b|reporter|presenter|trainer|developer|\bdev\b|^pm\b|laptop|màn hình|man hinh|vận hành|van hanh|^operations$|^finance$|^marketing$|^hr$|^opd\b|process lead|bu team|^tech$|tech team|tech expert|web team|content team|media$|^ecom$|\bkho\b|^gearvn|showroom|senior|quản lý|quan ly|^sếp|sales team|đại diện|^nv\b|200lab)/i;
const HANDOFF = /(→|->|—|xác nhận|de xuat|đề xuất|\bthông\b|hoặc)/i;

async function suggestPeople() {
  const rows = await api("/api/people");
  const people = rows.rows ?? rows;
  // accent-fold collisions
  const byFold = {};
  for (const p of people) (byFold[fold(p.name)] ??= []).push(p.name);
  const accentDup = Object.values(byFold).filter((v) => v.length > 1);
  // prefix (A is a word-prefix of B)
  const names = people.map((p) => p.name);
  const prefixPairs = [];
  for (const a of names)
    for (const b of names)
      if (a !== b && fold(b).startsWith(fold(a) + " ")) prefixPairs.push([a, b]);
  const nonPerson = names.filter((n) => NON_PERSON.test(n));
  const handoff = names.filter((n) => HANDOFF.test(n));

  console.log(`\n# ${people.length} người. Gợi ý (KHÔNG tự merge — owner duyệt rồi chạy lệnh):\n`);
  console.log(`## Accent-dup (cùng tên bỏ dấu) — kiểm tra có cùng người không:`);
  accentDup.forEach((g) => console.log(`   ${g.join("  ~  ")}`));
  console.log(`\n## Non-person (vai trò/nhóm) → nên gỡ về Inbox:`);
  nonPerson.forEach((n) =>
    console.log(`   master-admin.mjs bulk-assign --assignee "${n}" --set-assignee null --commit`),
  );
  console.log(`\n## Prefix mơ hồ (A có thể là dạng ngắn của B) — owner chốt:`);
  prefixPairs.forEach(([a, b]) => console.log(`   "${a}"  ⊂  "${b}"`));
  console.log(`\n## Handoff/alias-bug (tên chứa → / 'xác nhận' / 'thông') — sửa tay:`);
  handoff.forEach((n) => console.log(`   ${n}`));
  console.log(
    `\nVí dụ merge an toàn:\n   master-admin.mjs merge person "Anh Quý" "Quý" --commit\n`,
  );
}

async function main() {
  if (cmd === "merge") {
    const [, entity, from, to] = argv;
    if (!entity || !from || !to) {
      console.error('Cú pháp: merge <person|department|project> "<from>" "<to>" [--commit]');
      process.exit(1);
    }
    await showEnv();
    const data = await api("/api/admin/merge", { entity, from, to, dryRun: !COMMIT });
    console.log(JSON.stringify(data, null, 2));
    if (!COMMIT) console.log("\n(DRY-RUN — thêm --commit để gộp thật)");
  } else if (cmd === "bulk-assign") {
    const filter = {};
    for (const [k, q] of [
      ["status", "status"],
      ["project", "project"],
      ["department", "department"],
      ["assignee", "assignee"],
      ["label", "label"],
      ["q", "q"],
      ["due-before", "dueBefore"],
      ["source-prefix", "sourceRefPrefix"],
    ]) {
      const v = flag(k);
      if (v !== undefined) filter[q] = v;
    }
    const set = {};
    if (flag("set-project") !== undefined) set.project = ref(flag("set-project"));
    if (flag("set-department") !== undefined) set.department = ref(flag("set-department"));
    if (flag("set-assignee") !== undefined) set.assignee = ref(flag("set-assignee"));
    if (!Object.keys(filter).length || !Object.keys(set).length) {
      console.error("Cần ít nhất 1 --<filter> và 1 --set-<field>");
      process.exit(1);
    }
    await showEnv();
    const data = await api("/api/admin/bulk-assign", {
      filter,
      set,
      noCreate: NO_CREATE,
      dryRun: !COMMIT,
    });
    console.log(JSON.stringify(data, null, 2));
    if (!COMMIT) console.log("\n(DRY-RUN — thêm --commit để gán thật)");
  } else if (cmd === "suggest" && argv[1] === "person") {
    await suggestPeople();
  } else {
    console.error(
      "Lệnh: merge <entity> <from> <to> | bulk-assign --<filter> --set-<field> <v|null> | suggest person",
    );
    process.exit(1);
  }
}
main().catch((e) => {
  console.error("Lỗi:", e.message);
  process.exit(1);
});
