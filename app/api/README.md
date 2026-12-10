# Task Management API (Worker)

Single write-boundary for the Task Management system — **Hono + Drizzle + Zod** over **Cloudflare D1**. Both the dashboard and the `talent-task-de` agent (via MCP) write through this one API. See `../../docs/PRD.md` §4 (schema), §7 (REST contract), §6 (agent/MCP tools).

## Layout

```
src/
  index.ts            Hono app: CORS, auth, route mounting, error handler, scheduled() stub
  db/                 schema.ts (Drizzle = PRD §4.1 DDL), client.ts (per-request)
  lib/                types, response envelope, auth, human-id (counters), events, errors
  services/           tasks, masterdata, task-view (denormalized read), summary, settings, mcp
  routes/             tasks, checklist, masterdata (projects/people/departments/labels), meta, mcp
  validators/         Zod schemas
migrations/           drizzle-kit generated SQL
seed/seed.sql         sample data
test/                 vitest (@cloudflare/vitest-pool-workers) integration tests
```

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars      # set local TASK_API_TOKEN / TASK_AGENT_KEY
npm run db:generate                 # generate migration SQL from the schema
npm run db:migrate:local            # apply to local D1
npm run db:seed:local               # optional sample data
npm run dev                         # wrangler dev (local Worker + local D1)
```

```bash
npm run typecheck                   # tsc --noEmit (src)
npm test                            # vitest integration tests (auto-applies migrations)
```

## Deploy to a real D1 (owner — needs Cloudflare auth)

> ✅ **Already provisioned + deployed (2026-12-10).** D1 `project-task-hub` = `9702c486-1fef-499d-8811-93dd1ce6e9bb` on account `edf89695a0579c01e87f9d12430bd411` (pcuranus), `wrangler.jsonc` wired, migrations applied remote, secrets `TASK_API_TOKEN` / `TASK_AGENT_KEY` set (values in gitignored `.prod-secrets.local`). Deploys from branch `talent` only (`guard-prod-branch.mjs`). Worker: `https://project-task-hub.pcuranus.workers.dev`; users go through `https://project-task-hub.pages.dev`.
>
> ⚠ Corrected 2026-08-17: this line previously named D1 `task-management` / `f43bee19-…`. That database belongs to NTA's separate deployment (`task-management.theanhbk081.workers.dev`, account `66c7a2cd…`) — pointing at it writes into someone else's data.
>
> Steps below are the from-scratch / disaster-recovery runbook — skip `d1 create` (the DB already exists); `npm run deploy` just re-deploys.

```bash
wrangler login
wrangler d1 create task-management  # SKIP — already exists (id f43bee19-…); only for a fresh env
npm run db:migrate:remote
npx wrangler secret put TASK_API_TOKEN
npx wrangler secret put TASK_AGENT_KEY
npm run deploy
```

## Auth

`Authorization: Bearer <token>` on every request except `GET /api/health`.
- `TASK_API_TOKEN` → dashboard/owner (actor `user`).
- `TASK_AGENT_KEY` → agent + follow-up cron (actor `agent`); required for `/api/mcp/*`.

## Endpoints (PRD §7)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/health` | public |
| GET | `/api/tasks` | filters: `status, project_id, department_id, assignee_id, label, due_before, parent_id, q, filter=overdue\|stale, limit, offset` → `task_view` |
| GET | `/api/tasks/next` | highest-priority unfinished |
| GET | `/api/tasks/:id` | detail + subtasks + checklist + events |
| POST | `/api/tasks` | create (idempotency_key, read-back); 201 new / 200 reused |
| PATCH | `/api/tasks/:id` | whitelist patch; status→done sets completed_at + event |
| POST | `/api/tasks/:id/complete` · `/cancel` · `/subtasks` · `/checklist` | |
| PATCH/DELETE | `/api/checklist/:id` | toggle/edit / delete |
| GET/POST/PATCH/DELETE | `/api/{projects,people,departments,labels}` | master data; delete guards (`?force=true`) |
| GET | `/api/summary` | cockpit counts |
| GET/PATCH | `/api/settings` | app_settings KV (secret values masked unless `?unmask=true`) |
| POST | `/api/admin/merge` | **owner-only** — merge a person/department/project `from`→`to` (reassign tasks, delete source). `dryRun` default true |
| POST | `/api/admin/bulk-assign` | **owner-only** — set project/department/assignee on all tasks matching a filter (incl. `sourceRefPrefix`); `null` clears. `dryRun` default true |
| POST | `/api/mcp/v1/:transport` | JSON-RPC: initialize / tools/list / tools/call (8 tools) |

### Master-data admin CLI (`tools/master-admin.mjs`)

Quick merge / bulk-assign / suggest over the admin API (owner token). **Dry-run by default; add `--commit` to write.** Every op goes through the write-boundary + records a `task_events` row.

```bash
export TASK_API_BASE=http://localhost:8787   TASK_API_TOKEN=<owner token>
node tools/master-admin.mjs suggest person                         # report merge/cleanup candidates
node tools/master-admin.mjs merge person "Anh Quý" "Quý" --commit  # merge + delete source
node tools/master-admin.mjs bulk-assign --assignee "Nhân viên" --set-assignee null --commit   # → Inbox
node tools/master-admin.mjs bulk-assign --source-prefix "Meeting Security" --set-project "Bảo mật - Rò rỉ KH" --commit
```

Response envelope: `{ data, error }`; lists put `{ rows, total, limit, offset }` in `data`.

## D1 gotchas honored (HANDOFF §5)

- Per-request Drizzle client (never global).
- No interactive transaction → human-ids via a single atomic UPSERT-RETURNING on `counters`.
- Indexes on `status_category, due_at, assignee_id, project_id, parent_task_id, next_reminder_at`.
- `due_at` comparisons wrapped in `datetime(...)` so ISO-8601 and SQLite formats compare correctly.
