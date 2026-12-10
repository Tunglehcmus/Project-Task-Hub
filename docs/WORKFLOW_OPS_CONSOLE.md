# Workflow Ops Console — AgentBrain meeting → tasks (M1–M10)

> Reference for the **Luồng xử lý / Ops Console** at `https://talent-task.pages.dev/workflows`.
> Covers the meeting → tasks pipeline, the M9 review gate, and the M10 "Trợ lý"
> chat. Read with `docs/ARCHITECTURE.md` (overall app) and `docs/INTEGRATIONS.md`
> (GoClaw / AgentBrain).

## 1. What it is

A minimal console inside the Task Management app to turn **AgentBrain meeting
transcripts** into **tasks**, with the owner in control. The dashboard never
holds external tokens — every GoClaw / AgentBrain call is server-side (the
Worker). Tabs: **Tổng quan · Trợ lý · Tiếp nhận · Runs · Hoạt động**.

Two ways to drive the same pipeline:
- **Tiếp nhận** (M9 review gate): button-driven — pick a meeting → review the
  extracted items as a checklist → create.
- **Trợ lý** (M10): the same flow in natural-language chat.

## 2. The pipeline: EXTRACT → QUEUE → DRAIN

A meeting transcript becomes tasks in three decoupled stages. They are decoupled
because extraction is slow/unreliable and writing is slow — neither can block a
synchronous request past the ~100 s Cloudflare edge timeout.

```
AgentBrain "media_transcript" knowledge
  │  listMeetingKnowledge(env)        → recent meetings (filter media_transcript)
  ▼
① EXTRACT  extractMeetingsToQueue(meetingId)
  │  readKnowledgeMarkdown → distillKnowledge (Summary+Topics, drop raw Key Moments)
  │  wakeExtractor → GoClaw agent `meeting-extract` (gpt-5.5) → JSON action items,
  │     each labelled kind=action|decision
  │  parseExtractedItems (tolerant of schema drift) → consolidateMeetingItems
  ▼
② QUEUE    workflow_run_items rows (the durable queue)
  │  status needs_review (staged, M9/M10) OR pending (auto)
  │  key  agentbrain:meeting:<mid>:item:<hash(lineNo:title)>
  ▼
③ DRAIN    drainMeetingTaskQueue
     each pending item → wakeTaskDe(buildTaskDeMeetingItemMessage)  (one CLEAN item)
     success verified by DB lookup on idempotency_key (NOT task-de's reply text)
     → task created (task-de applies its QC + impact-label rules)
```

### Consolidation — the "đừng tham lam" fix (M8 QC)

A policy meeting produces dozens of **decisions** (clauses of one document), not
dozens of tasks. `consolidateMeetingItems`:
- keeps genuine **operational actions** (chạy thử, phối hợp HR, truyền thông,
  triển khai, phát triển hệ thống…);
- collapses every **decision** into ONE `Soạn, hoàn thiện & ban hành văn bản «…»`
  task with the clauses listed in its `note`.

So one meeting yields ~5 tasks, not 22. The model labels each item `kind`; code
restructures (the model is good at labelling, bad at restructuring). A reliable
ops verb (`isActionItem` → `STRONG_OPS_VERB`) overrides a wrong label, because
gpt-5.5's labels are inconsistent run-to-run.

### "Read knowledge, not raw"

`distillKnowledge` feeds the extractor only the curated `## Summary` + `## Topics`
sections of the transcript note, dropping the raw `## Key Moments` quotes (noise +
cost). Falls back to the full text if there's no such structure.

## 3. M9 review gate (Tiếp nhận tab)

Component `workflow-agentbrain.tsx`:
1. **Xem trước** → lists meetings in the date window (each carries its AgentBrain
   id). No auto-scan of old meetings.
2. **Tách** (per meeting) → `extractMeetingsToQueue({meetingId, stage:true})` →
   items staged as `needs_review`. Re-extractable (replaces).
3. **Duyệt** → the staged items render as a checklist; untick garbage.
4. **Tạo** → `/sync-agentbrain/stream` (SSE): `approveStagedItems(ticked)` flips
   them to `pending` + discards the rest, then drains via task-de, streaming each
   task live. Streaming keeps the connection alive → no edge timeout, and runs
   under `ctx.waitUntil` so a refresh doesn't abort the create. `useStagedItems`
   polls so a refresh restores the checklist.

## 4. M10 "Trợ lý" chat (Trợ lý tab)

A conversational orchestrator (`services/chat.ts`, `runChatTurn`) that drives the
same pipeline. Intent is **deterministic keyword matching** (fast — the domain is
narrow; no slow LLM hop on the chat path). The durable state is the staged queue,
so a turn is mostly stateless; the client echoes the last-listed meetings back so
"tách số 2" resolves.

| Intent | Trigger (examples) | Action |
|---|---|---|
| `list` | "liệt kê meeting", "có cuộc họp nào" | listMeetingKnowledge → numbered list |
| `pick` | "tách số 2", "chọn Chế tài" | extract that meeting → stage → show items |
| `deselect` | "bỏ 3", "loại truyền thông" | cancelStagedItems |
| `keep` | "chỉ giữ 1 và 2" | cancel the complement |
| `create` | "tạo", "ừ làm đi", "tạo việc 1 và 2" | approve (all / selective) → drain a batch of 2, report each result |
| `discard` | "hủy hết" | cancel all staged |
| `status` | "trạng thái", "khoan đã", "không tạo nữa" | report staged + pending |
| `help` | anything else | guide |

- **Conversational create**: `tạo` drains `CREATE_BATCH = 2` items synchronously
  and reports each task-de result in the reply (✅ TASK-id / ❓ task-de's question /
  ⏳ retry); `tạo tiếp` continues. Cap 2 keeps the turn under the edge timeout.
- **Single-flight lock**: an expensive turn (tách/tạo) takes a short-TTL busy flag
  (`app_settings.chat_busy_until`, 160 s self-heal) so concurrent expensive turns
  don't stack GoClaw wakes / double-drain.
- **Intent guards** (from the adversarial review): "giữ lại cái 2 **thôi**" is
  `keep` not discard-all; "không tạo nữa"/"khoan đã" → `status` not create; bare
  "lấy" doesn't hijack a list request.

## 5. Data model — the queue

`workflow_run_items` (run-log) IS the queue. An item's lifecycle:

```
needs_review  (staged, awaiting owner approval — M9/M10)
   │ approve                              │ deselect/discard
   ▼                                      ▼
pending  ──drain(task-de)──► succeeded   cancelled
   ▲ transient wake error ───┘ (or needs_review if task-de asked)
```

- **idempotency_key** `agentbrain:meeting:<mid>:item:<hash(lineNo:title)>` — the
  `lineNo` prefix makes two same-title items distinct. The meeting id in the key
  is the "already extracted" ledger (`extractedMeetingIds`).
- task-de writes the task under THIS key, so success is verified by a DB lookup on
  it — **never** by parsing task-de's NL reply (it once "reported" 14 created when
  only 4 existed).

## 6. API surface (`/api/workflows`, owner-gated)

| Route | Purpose |
|---|---|
| `GET /activity` | the Runs/activity feed (persisted runs + de-duped agent read-back) |
| `GET /capabilities` | `{taskDe, agentbrain}` (drives the UI) |
| `POST /sync-agentbrain` | `phase:"extract"` (+ `meetingId`,`stage`) / `"drain"` ; `dryRun`=preview |
| `GET /sync-agentbrain/staged` | the staged (needs_review) items |
| `POST /sync-agentbrain/stream` | SSE: approve `approveIds` → drain, live per-task |
| `POST /chat` | one Trợ lý turn |
| `POST /intake` | manual paste → tasks |
| `POST /ask-task-de` | one-off NL note → task-de |

## 7. Reliability decisions

- **Success = DB lookup on idempotency_key**, not the agent's reply text.
- **Concurrency**: task-de drains at concurrency 2 (sync path) / 1 (streaming &
  chat, for ordered events) — 4 caused 55 s aborts.
- **Transient wake error keeps the item `pending`** (idempotent retry), not failed.
- **Edge timeout**: long work is either streamed (SSE, bytes keep the connection
  alive) or capped per request (chat `CREATE_BATCH=2`; extract = one meeting).
- **waitUntil**: the stream create finishes even if the client navigates away.
- **Empty/duplicate runs** are hidden; pipeline tasks are excluded from the agent
  read-back so they don't appear twice with two id formats.

## 8. Agents (GoClaw)

- **`meeting-extract`** (id `019eefd3-2150-7dde-85b2-d7e05426b981`) — dedicated
  extractor. **Config is LOCKED**: `model gpt-5.5 / provider 04a-codex`,
  `self_evolve OFF`, `max_tool_iterations 8` (needs ≥3 or it burns iterations on
  framework housekeeping and replies "..."). ⚠ A `goclaw_agents_update` with ONLY
  `agent_description` silently reset it to opus/claude-cli/self-evolve once —
  always re-pass model+provider+self_evolve when editing.
- **`task-de`** — the writer agent (its skills/rules: master-data QC, impact
  label, write contract). Woken per clean item; never given a raw transcript.

## 9. Ops

- **Cron** `0 * * * *`, gated by `app_settings.agentbrain_cron_enabled = 'true'`
  (OFF by default): extract 1 meeting + drain 4/tick. Enable via a D1 upsert.
- **Reset a meeting** (re-run clean): cancel its tasks + null their idem keys +
  `DELETE FROM workflow_run_items WHERE idempotency_key LIKE 'agentbrain:meeting:%:item:%'`.
  (D1's LIKE chokes on a full uuid — use the `%:item:%` pattern.)
- **Secrets** (Worker, never in git): `GOCLAW_TASK_DE_WAKE_TOKEN` (broad gateway
  token, wakes any agent), `AGENTBRAIN_API_KEY`. ⚠ The AgentBrain key was printed
  once in a build session — **rotate it + re-set the secret**.

## 10. Security

- All `/workflows` write routes are `requireOwner` (G-Auth user or `TASK_API_TOKEN`).
- The client-echoed `meetingId` is **safe**: `extractMeetingsToQueue` re-lists via
  `listMeetingKnowledge` and intersects, so an arbitrary AgentBrain id is a no-op —
  do NOT "optimize" that intersection away.
- Prompt-injection: transcript text flows into the extractor + task-de prompts.
  The M9/M10 **staging review is the mitigation** — the owner sees items before
  any task is created. Keep `stage:true` on the chat/review path.
- Errors are surfaced to the owner verbatim (owner-only); the wake/mcp layers put
  tokens in headers, not in thrown messages — keep it that way.
