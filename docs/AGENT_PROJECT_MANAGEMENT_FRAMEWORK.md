# Agent Project Management Framework — Task Management

> Date: 2026-06-21.
> ⚠ 2026-12-10: repo chuyển sang `Tunglehcmus/Project-Task-Hub`; `.agent/`, `memory/`, `_working/`, `PROGRESS.md`, `HANDOFF.md` đã bị xoá. Các mục bên dưới nhắc tới chúng là lịch sử — nguồn hiện tại: `CLAUDE.md`, `project.yaml`, `docs/`, work log ở `log/`.
> Purpose: turn scattered rules, work logs, repo state, and external agent/project-management lessons into one operating frame for agents working on this repo.

## 1. Current Assessment

| Area | Assessment | Action |
|---|---|---|
| Source of truth | `.agent/PROJECT_STATE.md` has the freshest remote/repo state; older docs still contain some historical personal-repo references. | Treat `.agent/PROJECT_STATE.md` as current-state winner, then reconcile README/HANDOFF/PROGRESS when touching those docs. |
| Rule surface | `AGENTS.md` and `CLAUDE.md` correctly enforce GitNexus for code, but they do not yet explain how logs/state/decisions/memory fit together. | Keep `AGENTS.md` short; keep this file as the detailed operating manual. |
| Work logs | `_working/` contains useful evidence and lessons, but it is audit-style and not easy for the next agent to query. | Promote only durable lessons into `.agent/`, `docs/INTEGRATIONS.md`, this framework, or Basic Memory. |
| Runtime state | Production API/dashboard and GoClaw task agent have changed over time; live verification is more reliable than old handoff prose. | Verify live endpoints/tool counts before claiming production state. |
| Governance | Project remains `not-scoped` because owner/backup are still TBD, even though implementation is mostly live. | Do not change `project.yaml.status` until owner and backup are named. |

## 2. Source-Of-Truth Ladder

Use this precedence when files conflict:

1. Live runtime check for volatile facts: GitHub remote/PR state, Cloudflare deploy, D1, MCP tools, G-Auth, production asset hash.
2. `.agent/PROJECT_STATE.md` for current local project state and recent operational facts.
3. `.agent/DECISIONS.md` for durable decisions that should not be re-litigated.
4. `AGENTS.md` and `CLAUDE.md` for mandatory behavior rules.
5. `project.yaml`, `PROGRESS.md`, `HANDOFF.md`, `README.md` for project planning and human handoff.
6. `docs/PRD.md`, `docs/RESEARCH.md`, `docs/INTEGRATIONS.md`, `docs/RUNBOOK.md` for product, research, operational knowledge.
7. `_working/*.md` for audit evidence, session details, and historical troubleshooting.
8. Basic Memory for cross-device knowledge after it is curated.
9. Raw Claude/Codex transcripts only as audit logs, not source-of-truth memory.

If a lower layer disagrees with a higher layer, do not silently pick one. Update the stale layer or record the drift in a session note.

## 3. Agent Operating Loop

### Start Of Session

Run this before planning meaningful work:

1. Read `AGENTS.md` and `CLAUDE.md`.
2. Read `.agent/PROJECT_STATE.md` and `.agent/DECISIONS.md`.
3. Search Basic Memory for `task-management` and the specific topic.
4. Read `project.yaml`, `PROGRESS.md`, and `HANDOFF.md` only as planning/handoff context.
5. If touching code, read `gitnexus://repo/task-management/context`; if stale, run `npx gitnexus analyze`.
6. Summarize the current state in 5 lines before proposing or editing.

### During Work

- Keep edits scoped to the requested task.
- For code symbols, run upstream GitNexus impact before editing; warn and wait on HIGH/CRITICAL risk.
- For docs-only changes, no symbol impact is needed, but run drift checks against the source-of-truth ladder.
- Prefer live checks over old docs for remote/deploy/MCP claims.
- Do not store secrets, tokens, cookies, credentials, raw customer data, or raw imports in memory or docs.

### End Of Session

- Update `.agent/PROJECT_STATE.md` when current state changed.
- Add a concise `.agent/sessions/YYYY-MM-DD-*.md` note when the session created durable knowledge.
- Add a `.agent/DECISIONS.md` entry when a rule or source-of-truth policy changed.
- Update `PROGRESS.md`/`project.yaml` only when project status, next action, priority, owner, backup, or deliverables changed.
- Run GitNexus `detect_changes()` before committing code changes; for docs-only changes, run `git diff --check`.

## 4. Knowledge Capture Model

| Layer | Stores | Do not store |
|---|---|---|
| `AGENTS.md` / `CLAUDE.md` | Short mandatory rules, gates, commands, boundaries. | Long history, detailed incident prose, raw logs. |
| `.agent/PROJECT_STATE.md` | Current status, active blockers, live remote state, exact next actions. | Old session narration that is no longer actionable. |
| `.agent/DECISIONS.md` | Durable decisions with rationale and consequences. | Temporary observations or unverified guesses. |
| `.agent/sessions/` | Compact session summaries with evidence and next actions. | Full transcripts or secret-bearing command output. |
| `_working/` | Detailed audit logs, investigation notes, reports, screenshots if safe. | Source-of-truth state; secrets; raw internal data exports. |
| Basic Memory | Curated cross-device lessons, recurring failure patterns, reusable procedures. | Raw transcripts, private credentials, unreviewed dumps. |
| `worklog` | Raw activity signal and daily/weekly rollups. | Canonical project decisions without curation. |

Promotion rule: if the same lesson would save a future agent more than one investigation, promote it from `_working/` or `worklog` into `.agent`, docs, or Basic Memory.

## 5. Drift Findings From This Scan

- Repo authority changed to `gearvn-com/task-management`; any references to `gearvn-com/task-management` are historical unless explicitly labeled.
- `.agent/PROJECT_STATE.md` is fresher than parts of `README.md`, `HANDOFF.md`, and `PROGRESS.md` for GitHub remote state.
- `not-scoped` is still valid because owner/backup are TBD; do not mark scoped only because code is live.
- Task MCP and GoClaw admin MCP are separate systems; always call the correct live `tools/list`/snapshot for counts.
- Some older logs say the agent was only a spec; later logs show GoClaw wiring and task-write skill updates. Treat agent-runtime state as live-check required.
- Work logs contain valuable lessons but are not normalized into queryable project knowledge yet.

## 6. Standard Management Frame

### Project Board

Use four project-level buckets:

| Bucket | Meaning | File |
|---|---|---|
| `current_state` | Where the project is now. | `.agent/PROJECT_STATE.md` |
| `open_governance` | Owner/backup/status/source-of-truth gaps. | `project.yaml`, `PROGRESS.md` |
| `open_work` | Build, deploy, data, and verification tasks. | `PROGRESS.md` |
| `operating_knowledge` | Lessons that prevent repeated failures. | `docs/INTEGRATIONS.md`, this file, `.agent/DECISIONS.md` |

### Task Shape For Agents

Every non-trivial agent task should have:

- Problem statement.
- Expected files or runtime surface.
- Acceptance criteria.
- Verification command or live check.
- Rollback or pause condition.
- Memory/update target if knowledge changes.

This mirrors GitHub's guidance that AI-agent tasks work best when scoped, with explicit acceptance criteria and likely files.

### Verification Matrix

| Claim | Minimum verification |
|---|---|
| Code changed | GitNexus impact before edit, tests/typecheck/build after edit, `detect_changes` before commit. |
| API changed | Route-level test, auth test, live/preview smoke if deployed. |
| Dashboard changed | Typecheck, test, build, browser or asset-hash verification. |
| Deploy changed | `wrangler deploy` output plus production health and custom-domain asset/API check. |
| MCP changed | Live `tools/list` and one authenticated tool call, not static catalog only. |
| Auth changed | Login bad-credential and good-credential path when credentials are available; never log tokens/cookies. |
| Docs/rules changed | `git diff --check`, link/index update, `.agent` session note if durable. |

## 7. Lessons Borrowed

### NTA Projects

- `agent-memory-os`: repo-local `.agent` is current-state memory; Basic Memory is curated cross-device memory; raw transcripts are audit only.
- `worklog` and loop-engineering: `worklog` is the signal layer; loops become useful only when they persist improvements into `.agent`, skills, docs, or Basic Memory.
- `nta-goclaw`: hard-bound skills, success-proof write gates, least-privilege MCP, and trace-backed verification are the right pattern for task-writing agents.
- `gvn-cfo-dashboard`: local green checks do not prove CI/deploy readiness; secrets and GitHub Actions need separate live verification.
- `operation-management`: project/subproject identity must be established before editing; write logs and source-of-truth docs must be updated after meaningful work.

### External Repos And Guidance

- OpenAI Codex `AGENTS.md`: agent guidance is layered by scope; repo-level instructions should set consistent expectations before work starts.
- GitHub `agents.md` guidance: keep six core areas covered: commands, testing, project structure, code style, git workflow, and boundaries.
- GitHub Copilot task guidance: agent tasks need clear descriptions, acceptance criteria, and likely files; broad, ambiguous, production-critical work needs extra review.
- Plane and Vikunja: modern project managers separate tasks, docs/triage, and multiple views; for this repo, keep the data model simple and treat views as renderers over the same tasks.
- MCP task-manager repos: useful agent-task systems expose structured queues, state, progress tracking, approval checkpoints, and provenance instead of free-form memory dumps.

References:

- OpenAI Codex AGENTS.md guide: https://developers.openai.com/codex/guides/agents-md
- GitHub Blog on AGENTS.md: https://github.blog/ai-and-ml/github-copilot/how-to-write-a-great-agents-md-lessons-from-over-2500-repositories/
- GitHub Copilot agent task guidance: https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results
- Plane repository: https://github.com/makeplane/plane
- Vikunja overview: https://vikunja.io/
- MCP task manager example: https://github.com/chriscarrollsmith/taskqueue-mcp
- Awesome MCP project/task management list: https://github.com/TensorBlock/awesome-mcp-servers/blob/main/docs/project--task-management.md

## 8. Immediate Backlog

1. Reconcile stale personal-repo references in `README.md`, `HANDOFF.md`, `PROGRESS.md`, and `project.yaml`.
2. Add a small live-verification checklist for current production state: GitHub remote, `talent-task.pages.dev/api/health`, auth gate, task MCP `tools/list`, and GoClaw `task-de` read/write smoke.
3. Promote the recurring deploy/MCP/auth lessons from `_working/` into `docs/INTEGRATIONS.md` when those docs are next touched.
4. Decide owner and backup, then update `project.yaml.status` from `not-scoped` to `scoped`.
5. Add Basic Memory curated note only after the owner confirms this framework should be reused outside this repo.
