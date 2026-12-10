#!/usr/bin/env node
/**
 * M1.5 seeder (OWNER-GATED). Reads the dry-run output of import-tasks.mjs and
 * creates tasks through the running Worker's REST write-boundary — so all
 * validation, ref-resolution (people/departments by name), human-id generation
 * and idempotency apply (re-running is safe; idempotency_key dedupes).
 *
 * Run ONLY after reviewing data/_import_out/report.md (Q&A #12 alias/dept map).
 *
 * Prereqs:
 *   npm run dev                       # Worker running (local or remote)
 *   export TASK_API_BASE=http://localhost:8787
 *   export TASK_API_TOKEN=<owner token>
 *
 * Usage:
 *   node tools/seed-import.mjs               # dry preview (no POST)
 *   node tools/seed-import.mjs --commit      # actually create tasks
 *   node tools/seed-import.mjs --commit --with-projects   # also set project = meeting topic
 *   node tools/seed-import.mjs --commit --limit 20        # first N only
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const IN = resolve(__dirname, "../../../data/_import_out/tasks.cleaned.json");
const BASE = process.env.TASK_API_BASE || "http://localhost:8787";
const TOKEN = process.env.TASK_API_TOKEN;

const args = new Set(process.argv.slice(2));
const COMMIT = args.has("--commit");
const WITH_PROJECTS = args.has("--with-projects");
const limitArg = process.argv.find((a, i) => process.argv[i - 1] === "--limit");
const LIMIT = limitArg ? Number(limitArg) : Infinity;

if (COMMIT && !TOKEN) {
  console.error("TASK_API_TOKEN is required with --commit");
  process.exit(1);
}

const tasks = JSON.parse(readFileSync(IN, "utf8")).slice(0, LIMIT);

function toPayload(t) {
  return {
    title: t.title,
    status: t.status_category,
    assignee: t.assignee ?? undefined, // resolved by name (creates person if new)
    department: t.department_guess ?? undefined,
    project: WITH_PROJECTS ? (t.project_guess ?? undefined) : undefined,
    dueAt: t.due_at ?? undefined,
    dueText: t.due_text ?? undefined,
    ownerRaw: t.owner_raw ?? undefined,
    sourceRef: t.source_ref ?? undefined,
    source: "import",
    idempotencyKey: t.idempotency_key,
    ...(t.status_category === "done"
      ? { completedAt: new Date().toISOString() }
      : {}),
  };
}

if (!COMMIT) {
  console.log(`DRY preview — ${tasks.length} tasks would be POSTed to ${BASE}/api/tasks`);
  console.log("First 3 payloads:");
  console.log(JSON.stringify(tasks.slice(0, 3).map(toPayload), null, 2));
  console.log("\nRe-run with --commit (and TASK_API_TOKEN set) to seed.");
  process.exit(0);
}

let ok = 0,
  reused = 0,
  failed = 0;
for (let i = 0; i < tasks.length; i++) {
  const payload = toPayload(tasks[i]);
  try {
    const res = await fetch(`${BASE}/api/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify(payload),
    });
    if (res.status === 201) ok++;
    else if (res.status === 200) reused++;
    else {
      failed++;
      if (failed <= 10)
        console.error(`FAIL ${res.status}: ${payload.title.slice(0, 50)} → ${await res.text()}`);
    }
  } catch (e) {
    failed++;
    if (failed <= 10) console.error(`ERR: ${payload.title.slice(0, 50)} → ${e.message}`);
  }
  if ((i + 1) % 100 === 0) console.log(`… ${i + 1}/${tasks.length}`);
}
console.log(`Done. created=${ok} reused=${reused} failed=${failed} of ${tasks.length}`);
