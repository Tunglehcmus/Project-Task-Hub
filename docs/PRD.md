# PRD — Task Management (agent-first, goclaw + Cloudflare D1)

> **Phiên bản:** v0.1 (draft để Q&A) · **Ngày:** 2026-06-13 · **Owner:** TBD (chốt Q&A)
> **Đầu vào:** `docs/RESEARCH.md` (đối chiếu 3 dự án nội bộ + landscape GitHub).
> **Triết lý:** *Simple minimalism* — mỗi bảng, mỗi trạng thái, mỗi màn hình phải tự biện minh. Khi phân vân → chọn phương án ít state hơn.
> **Trạng thái tài liệu:** các mục đánh dấu **[Q&A]** là quyết định cần chốt với owner trước khi build (xem §14).

---

## 0. Quyết định đã chốt (Q&A 2026-06-13)

| # | Quyết định | Chốt |
|---|-----------|------|
| DB | **Cloudflare D1 personal** (loại `nta-poc-postgres` cho v1) | ✅ |
| Quy mô | **1 người vận hành** (single login, Telegram nhắc 1 mình). **Nhưng dữ liệu nhiều owner** (giao việc cho team) → `people` + `owner_raw` + `assignee_id` là **quan trọng**, không phải optional. Giữ CRUD Người/Dự án/Bộ phận. | ✅ |
| Codebase | **Repo GitHub riêng** `github.com/gearvn-com/task-management` (đã tạo, branch `main`) chứa cả code (`app/`) lẫn tài liệu; clone local tại `/Users/nta7/NTA_PROJECT/task-management` | ✅ |
| Status | **4 category**: Todo / Doing / Done / Cancelled (`status_category` + `status_label`) | ✅ |
| Follow-up | **Owner tự setup** qua cronjob + skills goclaw sẵn có. Hệ thống **KHÔNG build** reminder agent — chỉ cung cấp **read-surface** (endpoint overdue/stale + `update_task` cho Done/Snooze) để cron đó tiêu thụ. | ✅ |
| Agent | Tên agent goclaw = **`talent-task-de`** | ✅ |
| View order | Build theo thứ tự **List → Kanban → Calendar**; **Gantt (timeline)** bổ sung 2026-06-21 (xem §10.2). Điều hướng view chuyển ra **sidebar** thay cho thanh segmented trong board. | ✅ |
| Data nguồn | Có hệ task hiện hữu chưa làm sạch: **`/Users/nta7/Meeting note/Meeting note - markdown (1)/TASKS.md`** (~1006 task, 190 meeting). Cần milestone **import + cleanup** (xem §12 — mốc M1.5). | ✅ |

**Còn chờ chốt:** owner/backup (để rời `not-scoped`); thời điểm thêm subtask-thật; có cần LLM summary cron (xem §14).

---

## 1. Tổng quan & Mục tiêu

### 1.1. Vấn đề
Cần một công cụ **quản trị công việc cá nhân + dự án** đơn giản, nơi:
- **Agent (goclaw)** ghi/cập nhật task thay vì gõ form thủ công — "nói 1 câu, task vào DB đúng quy tắc".
- Một **dashboard trực quan** để **xem nhanh — lọc nhanh — sửa nhanh** hằng ngày.
- Task gắn được với **Dự án / Bộ phận / Người**, có **subtask**, **trạng thái đơn giản**.
- Một **agent follow-up** nhắc việc & theo dõi (quá hạn / sắp đến hạn / đứng yên).

### 1.2. Mục tiêu (Goals)
- **G1.** Agent tạo task + subtask + cập nhật trạng thái qua skill, ghi vào **Cloudflare D1 personal** đúng quy tắc, không bịa, không ghi trùng.
- **G2.** Dashboard 4 view **List · Kanban · Calendar · Gantt(timeline)** trên cùng một tập task; cập nhật trạng thái nhanh + tạo task/subtask nhanh.
- **G3.** CRUD đầy đủ **Người · Dự án · Bộ phận · Label** ngay trên UI và đồng bộ DB.
- **G4.** Agent follow-up nhắc việc qua Telegram, deterministic-first, có giới hạn nhắc.
- **G5.** Toàn hệ tối giản: ≤ ~8 bảng, 4 status category, 4 view, 1 backend API.

### 1.3. Ngoài mục tiêu (Non-goals, giai đoạn đầu)
Gantt **phụ thuộc task (dependency) phức tạp** (đường nối, critical-path) — _Gantt timeline đơn giản (bar start→due, kéo đổi hạn) đã build 2026-06-21, xem §10.2; chỉ phần dependency là ngoài mục tiêu_ · time-tracking/Pomodoro · sprint/velocity · multi-tenant · RBAC đa vai trò · AI-extraction→staging→confirm pipeline · quản lý file/asset · social publishing · recurring task nâng cao · đa nguồn ETL. (Có thể đưa vào roadmap sau.)

### 1.4. Nguyên tắc thiết kế
1. **Một bảng task, nhiều view** — view là filter/group-by, không phải data model riêng.
2. **Một write-boundary** — agent và dashboard cùng gọi 1 REST API; không ai ghi SQL thô.
3. **Status theo category** — query/group theo `status_category`; label chỉ là tên hiển thị.
4. **Success proof** — agent chỉ báo "đã lưu" khi backend trả `id` thật (read-back).
5. **Deterministic-first** — việc lặp (quét nhắc việc) bằng SQL/cron, LLM chỉ để diễn giải/ngoại lệ.
6. **Capture-first** — quick-add chỉ bắt buộc *title*; mọi field khác optional.

---

## 2. Personas & Use cases

| Persona | Mô tả | Use case chính |
|---------|-------|----------------|
| **Chủ sở hữu (cá nhân)** | Người dùng chính, quản lý việc của mình + vài dự án | Quick-add task; kéo Kanban; xem "due hôm nay"; nhờ agent ghi/cập nhật |
| **Agent `talent-task-de` (goclaw)** | Agent ghi/cập nhật task qua skill | Tạo task từ 1 câu; thêm subtask; đổi status; trả lời "đang có gì gấp" |
| **Agent follow-up (cron)** | Worker quét + nhắc | Nhắc overdue/stale qua Telegram; nhận Done/Snooze/Dismiss |
| **(Tương lai) Thành viên nhỏ** | 1–vài người cùng dùng | Gán task cho người/bộ phận; xem theo người |

**Use case mẫu (agent):**
- *"Ghi task: làm slide pitch cho dự án Alpha, ưu tiên cao, hạn thứ 6"* → agent tạo `tasks` (title, project=Alpha, priority=high, due_at=Fri), trả `TASK-2026-0042`.
- *"Task 42 thêm 3 subtask: dựng outline, viết nội dung, review"* → `add_subtask`.
- *"Task 42 xong rồi"* → `complete_task` (set `completed_at`, ghi event).
- *"Đang có việc gì gấp/quá hạn?"* → `list_tasks{status:in_progress, due_before:now}` → trả danh sách.

---

## 3. Kiến trúc tổng thể

```
                 ┌────────────────────────────────────────────┐
   Người dùng ──▶│  Dashboard SPA (React+Vite+Tailwind+shadcn) │
                 │  List · Kanban · Calendar · Quick-add · CRUD │
                 └───────────────┬────────────────────────────┘
                                 │ HTTPS + bearer token (fetch)
                                 ▼
 Agent goclaw  ──MCP/REST──▶ ┌───────────────────────────────────┐      ┌──────────────┐
 (talent-task-de)                   │  Worker API (Hono + Drizzle + Zod) │─────▶│ Cloudflare D1│
                             │  SINGLE write-boundary:            │ SQL  │  (personal)  │
 Follow-up cron ──Cron──────▶│  CRUD tasks/projects/people/...    │◀─────│   SQLite     │
 (Worker)        Trigger     │  + read-back + idempotency + events│      └──────────────┘
                             └───────────────┬───────────────────┘
                                             │ Telegram Bot API (nhắc việc)
                                             ▼
                                        Telegram (owner)
```

- **1 Worker** chứa: REST CRUD + MCP endpoint + Cron handler (scheduled). Tất cả ghi qua đây.
- **D1 personal** là source of truth. Backup = **D1 Time Travel**.
- Agent `talent-task-de` cấu hình theo pattern split-role của `store-cr-cdp`, ghi **chỉ** qua API.

**✅ DB target (đã chốt): Cloudflare D1 personal.** Toàn bộ PRD viết cho D1 (SQLite-dialect). `nta-poc-postgres` đã loại cho v1 — nếu sau này cần share/đa nguồn mới cân nhắc đổi (sẽ phải đổi DDL type + dùng stored-function theo pattern store-cr-cdp).

---

## 4. Data model (Cloudflare D1 / SQLite)

> ~8 bảng lõi + `task_events` (audit) + `counters` (human-id) + `app_settings` (config) + tùy chọn `task_deps`. Enum lưu `TEXT` + CHECK; ngày lưu ISO `TEXT`; bool lưu `0/1`.

### 4.1. DDL đề xuất (v0)

```sql
-- ===== Master data =====
CREATE TABLE departments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  color       TEXT,                       -- tên màu trong palette (vd 'blue')
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE people (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  name             TEXT NOT NULL,
  department_id    INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  telegram_chat_id TEXT,                  -- để follow-up agent nhắc đúng người
  is_active        INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE projects (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  human_id      TEXT UNIQUE,              -- PRJ-2026-001
  name          TEXT NOT NULL,
  description   TEXT,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  owner_id      INTEGER REFERENCES people(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active','on_hold','done','archived')),
  color         TEXT,
  start_date    TEXT,
  due_date      TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE labels (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT NOT NULL UNIQUE,
  color  TEXT NOT NULL DEFAULT 'gray'     -- tên màu palette Notion 10-màu
);

-- ===== Task core =====
CREATE TABLE tasks (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  human_id        TEXT UNIQUE,            -- TASK-2026-0042
  title           TEXT NOT NULL,
  description     TEXT,
  status_category TEXT NOT NULL DEFAULT 'not_started'
                   CHECK (status_category IN ('not_started','in_progress','done','cancelled')),
  status_label    TEXT,                   -- nhãn hiển thị tùy biến (mặc định map từ category)
  priority        TEXT NOT NULL DEFAULT 'none'
                   CHECK (priority IN ('none','low','medium','high','urgent')),
  project_id      INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  department_id   INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  assignee_id     INTEGER REFERENCES people(id) ON DELETE SET NULL,
  owner_raw       TEXT,                   -- giữ nguyên text owner gốc (vd 'Việt + Nam', 'NTA7 (CEO)') khi import
  parent_task_id  INTEGER REFERENCES tasks(id) ON DELETE CASCADE,   -- subtask 1 cấp
  start_at        TEXT,
  due_at          TEXT,                   -- ISO sau khi parse
  due_text        TEXT,                   -- giữ nguyên deadline gốc khi không parse được (vd 'T3/Q3-2026', 'duy trì 3-6 tháng')
  next_reminder_at TEXT,                  -- do cronjob goclaw của owner đọc/ghi (Snooze)
  reminder_count  INTEGER NOT NULL DEFAULT 0,  -- do cronjob goclaw của owner cập nhật
  sort_order      INTEGER NOT NULL DEFAULT 1000,
  source          TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','agent','cron','import')),
  source_ref      TEXT,                   -- nguồn gốc khi import (vd tên file meeting note)
  idempotency_key TEXT,                   -- chống ghi trùng từ agent/import
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at    TEXT,
  CHECK (status_category <> 'done' OR completed_at IS NOT NULL)
);
CREATE UNIQUE INDEX ux_tasks_idem ON tasks(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX ix_tasks_status   ON tasks(status_category);
CREATE INDEX ix_tasks_due      ON tasks(due_at);
CREATE INDEX ix_tasks_assignee ON tasks(assignee_id);
CREATE INDEX ix_tasks_project  ON tasks(project_id);
CREATE INDEX ix_tasks_parent   ON tasks(parent_task_id);
CREATE INDEX ix_tasks_reminder ON tasks(next_reminder_at);

CREATE TABLE task_labels (
  task_id  INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, label_id)
);

CREATE TABLE checklist_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 1000,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Ghi chú/comment cho task (thread, owner-only ghi qua dashboard). Khác
-- `description` (1 ô) và `task_events` (audit hệ thống): comment là ghi chú có
-- tác giả + mốc thời gian. author_type/author_id mirror task_events để sau này
-- mở write-path cho agent không cần đổi schema. (migration 0003)
CREATE TABLE task_comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id     INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  author_type TEXT NOT NULL DEFAULT 'user' CHECK (author_type IN ('user','agent','cron')),
  author_id   TEXT,                       -- username/email (user) hoặc agent id
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_comments_task ON task_comments(task_id, created_at);

-- ===== Audit & infra =====
CREATE TABLE task_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id     INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  event_type  TEXT NOT NULL,             -- created|status_changed|updated|reminder_sent|...
  actor_type  TEXT NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user','agent','cron')),
  actor_id    TEXT,
  old_status  TEXT,
  new_status  TEXT,
  payload     TEXT,                      -- JSON
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_events_task ON task_events(task_id, created_at);

CREATE TABLE counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0);
CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT);   -- telegram token/chatId, cron config

-- ===== (Tùy chọn, Phase sau) phụ thuộc task =====
-- CREATE TABLE task_deps (task_id INTEGER, blocked_by_id INTEGER, PRIMARY KEY(task_id, blocked_by_id));
```

### 4.2. Quan hệ
`departments 1—N people`, `departments 1—N projects`, `projects 1—N tasks`, `tasks 1—N tasks` (subtask 1 cấp qua `parent_task_id`), `tasks N—N labels`, `tasks 1—N checklist_items`, `tasks 1—N task_comments`, `tasks 1—N task_events`. Task có thể gắn **project và/hoặc department và/hoặc assignee** (đều nullable); task không project = **Inbox**.

### 4.3. Human-id
`counters` lưu key kiểu `task:2026` → tăng dần → format `TASK-2026-0042`, `PRJ-2026-001`. Tạo trong cùng batch ghi (D1 `batch()`), không cần transaction tương tác.

### 4.4. View đọc (denormalized)
Worker cung cấp 1 read shape `task_view` (join sẵn tên project/assignee/department + labels[] + checklist progress) để dashboard đọc 1 row, không join phía client (học `task_dashboard_v` của Project-management-system).

---

## 5. Status model

### 5.1. Category + label
- **`status_category`** (cố định, mọi filter/group dựa vào đây): `not_started` · `in_progress` · `done` · `cancelled`.
- **`status_label`** (hiển thị, tùy biến): mặc định Todo / Doing / Done / Cancelled.
- **UI hiển thị 3 nút chính** Todo / Doing / Done; **Cancelled** là action phụ ("Won't do"). Thêm sub-status sau **không đổi query** (chỉ thêm label trong cùng category).

### 5.2. Quy tắc chuyển trạng thái
- `done` ⇒ bắt buộc `completed_at` (DB CHECK + API set `completed_at = COALESCE(completed_at, now())`).
- `done` và `cancelled` đều là **terminal** (ẩn khỏi danh sách active) nhưng khác nhau cho lịch sử.
- Mọi đổi trạng thái ⇒ ghi 1 `task_events` (old→new, actor_type, actor_id).
- Subtask → parent: **không tự set parent `done` khi còn subtask/checklist mở** (cảnh báo/confirm). Parent progress **derive** từ children (đếm), không nhập tay.

### 5.3. Priority
`none|low|medium|high|urgent`, default `none`, set inline. Màu hot→cool (xem §10.4). Giữ `urgent` (đỏ) cho việc thật gấp.

---

## 6. Agent goclaw `talent-task-de`

### 6.1. Cấu hình split-role (theo pattern `store-cr-cdp/agent-config/<agent>/`)
Đề xuất `agent-config/talent-task-de/`:

| File | Nội dung |
|------|----------|
| `IDENTITY.md` | agent_key `talent-task-de`, role "thư ký task cá nhân", owner, skill chính, ngôn ngữ VI |
| `SOUL.md` | giọng ngắn gọn answer-first; **không bịa**; **không claim đã lưu khi chưa có `id`**; im lặng khi off-topic |
| `AGENTS_CORE.md` | snapshot runtime (API base, token env), quy trình intake, payload keys, enum, response gate |
| `AGENTS_TASK.md` | "Task Mode": các bước xử lý mỗi message (parse → map project/person/label → gọi tool → xác nhận id) |
| `CAPABILITIES.md` | Can Do (create/update/complete/subtask/list/follow-up) / Cannot Do Yet / Required Skill |
| `SKILL.md` | bản skill kèm YAML frontmatter (`hard_binding: true`, `assigned_agent: talent-task-de`) |
| `DB_WRITE_FAST_PATH.md` | luật ghi cứng: API base cố định + token, không discovery, success-proof gate, idempotency |
| `USER_PREDEFINED.md` | người/bộ phận/dự án đã biết (để map nhanh), working-style |

Bộ skill ở `skills/`: `task-create/`, `task-update/`, `task-query/` (mỗi cái 1 `SKILL.md`), bind qua `skills/agent-skill-bindings.yaml`. **Skill nhắc việc KHÔNG thuộc agent này** — owner đã có cronjob + skills follow-up riêng trong goclaw system, chỉ tiêu thụ read-surface ở §8. (Cấu trúc thư mục agent/skill chỉ tạo khi build.)

### 6.2. Skill / tool contract (mirror Claude Code Task tools + `expand_task` của bsmi021)
Mọi tool keyed bằng `task_id`/`human_id` **server cấp**:

| Tool | Input | Output | Ghi chú |
|------|-------|--------|---------|
| `create_task` | `{title, description?, due_at?, start_at?, priority?, project?, department?, assignee?, labels?[], idempotency_key?}` | `{id, human_id, status_category}` | project/department/assignee nhận tên hoặc id; server resolve. |
| `update_task` | `{task_id, status?, title?, description?, due_at?, priority?, project?, assignee?, labels?[]}` | `{id, ...}` | patch-by-id, không rewrite cả mảng. |
| `add_subtask` | `{parent_id, subjects[]}` | `[{id, human_id}]` | explicit expand (không free-form lung tung). |
| `complete_task` | `{task_id}` | `{id, completed_at}` | set done + completed_at + event. |
| `cancel_task` | `{task_id, reason?}` | `{id}` | soft-cancel (category=cancelled), không hard-delete. |
| `add_checklist` | `{task_id, items[]}` | `[{id}]` | checklist nhẹ. |
| `list_tasks` | `{status?, project?, assignee?, department?, due_before?, label?, limit?}` | `[task_view]` | read tool rẻ cho status mode + follow-up. |
| `get_next_task` | `{assignee?}` | `task_view | null` | task ưu tiên cao nhất chưa done (Phase sau: chỉ task hết blocker). |

### 6.3. Write guardrail (Airbyte 4-lớp, rút gọn)
1. **Idempotency key** từ context ổn định (vd hash `agent_run_id + tool + title`), không từ output LLM; D1 `UNIQUE INDEX` chống ghi trùng.
2. **Read-back**: sau ghi, server SELECT lại row và trả về cho agent.
3. `INSERT ... ON CONFLICT DO NOTHING` cho create.
4. **Success-proof gate**: agent **chỉ** nói "đã tạo `TASK-2026-0042`" khi nhận được `id`/`human_id`; nếu lỗi → báo cần thử lại, không claim.
5. **Least-privilege**: agent **không** có SQL thô — chỉ các tool trên. Cấm discovery schema/credential.

---

## 7. Backend API contract (Worker = Hono + Drizzle + Zod)

> Single write-boundary. Auth: header `Authorization: Bearer <TASK_API_TOKEN>` cho mọi POST/PATCH/DELETE (single-user). CORS theo origin dashboard. Response chuẩn `{ data, error }`; list trả `{ rows, total, limit, offset }`, limit clamp 1–500.

**Tasks**
- `GET /api/tasks` — filter: `status`, `project_id`, `department_id`, `assignee_id`, `label`, `due_before`, `parent_id`, `q` (search title), `view=list|kanban|calendar`, paging. Trả `task_view`.
- `GET /api/tasks/:id` — chi tiết + subtasks + checklist + events.
- `POST /api/tasks` — tạo (Zod validate); sinh human_id; ghi event `created`; hỗ trợ `idempotency_key`.
- `PATCH /api/tasks/:id` — patch field whitelisted; nếu đổi status → set completed_at khi done + ghi event.
- `POST /api/tasks/:id/complete` · `POST /api/tasks/:id/cancel`.
- `POST /api/tasks/:id/subtasks` — bulk `subjects[]`.
- `GET /api/tasks/next` — get_next_task.

**Checklist**
- `POST /api/tasks/:id/checklist` · `PATCH /api/checklist/:id` (toggle done) · `DELETE /api/checklist/:id`.

**Master data (CRUD đầy đủ trên UI)**
- `/api/projects`, `/api/departments`, `/api/people`, `/api/labels` — đều có `GET`(list/detail), `POST`, `PATCH/:id`, `DELETE/:id` (xóa: chặn nếu còn task tham chiếu hoặc `ON DELETE SET NULL`).

**Khác**
- `GET /api/summary` — counts cho cockpit (total/by-status/overdue/due-today/by-project).
- `GET/PATCH /api/settings` — telegram token/chatId, cron config (lưu `app_settings`).

**MCP layer (mỏng, bọc REST)**
- `POST /api/mcp/v1/:transport` — JSON-RPC: `initialize/tools/list/tools/call`. Mỗi tool ở §6.2 map 1-1 sang 1 REST call, Zod validate, ghi `task_events` (actor_type=agent), idempotency. Bearer key riêng cho agent (scope read/write). Tool nhận `id` hoặc `human_id`.

---

## 8. Follow-up / nhắc việc — **owner tự setup qua goclaw cron** (chỉ tích hợp)

> **Đã chốt:** hệ thống này **KHÔNG build** reminder agent. Owner đã có **cronjob + skills follow-up riêng trong goclaw system**. Nhiệm vụ của ta chỉ là **cung cấp read-surface ổn định** để cron đó quét + 1 đường ghi để cập nhật trạng thái.

### 8.1. Read-surface ta phải cung cấp (contract cho cron goclaw)
- **`GET /api/tasks?filter=overdue`** và **`?filter=stale`** (hoặc 1 view `task_due_v`) trả về task cần nhắc:
  ```sql
  -- overdue: chưa terminal & quá hạn ;  stale: đang làm nhưng N ngày không động
  SELECT * FROM tasks
  WHERE status_category IN ('not_started','in_progress')
    AND ( due_at < :now
          OR (status_category='in_progress' AND updated_at < :now_minus_stale) )
  ORDER BY priority DESC, due_at ASC;
  ```
- **`GET /api/tasks?status=&assignee=&due_before=`** (đã có ở §7) cho mọi nhu cầu lọc khác.
- Cron goclaw đọc các endpoint này (bearer agent key), tự quyết định nhắc ai/khi nào theo rule + skills sẵn có của nó.

### 8.2. Write-surface để cron cập nhật lại
- **Done** → `POST /api/tasks/:id/complete`.
- **Snooze** → `PATCH /api/tasks/:id { next_reminder_at }` (cột `next_reminder_at`/`reminder_count` để cron tự quản lý nhịp nhắc & cap; ta chỉ lưu giá trị).
- **Dismiss / cancel** → `POST /api/tasks/:id/cancel`.
- Mọi cập nhật vẫn ghi `task_events` để truy vết.

### 8.3. Không thuộc scope
- Không viết Cron Trigger Worker nhắc việc, không quản lý Telegram bot, không escalation logic — tất cả nằm ở goclaw system của owner. Ta chỉ đảm bảo schema có đủ field (`due_at`, `next_reminder_at`, `reminder_count`, `assignee_id`, `priority`) để cron đó vận hành.

---

## 9. (đã gộp vào §7 & §8)

---

## 10. UI/UX — Dashboard (Simple Minimalism)

### 10.1. Stack & layout
- **React + Vite + TypeScript + Tailwind + shadcn/ui + lucide + sonner**. State = React Query (cache từ API) + ít Zustand cho UI state. **URL-searchParams là state filter duy nhất** (shareable/bookmarkable, zero global store).
- Layout: **sidebar trái** mảnh — nhóm **Workspace** chứa **điều hướng view** (Danh sách / Kanban / Lịch / Gantt), nhóm **Danh mục** (Dự án · Bộ phận · Người · Label) + **Hệ thống** (Hướng dẫn · Cài đặt) — + **vùng chính** + **quick-add** luôn hiện trên cùng. _(2026-06-21: view chuyển từ thanh segmented trong board ra sidebar; toolbar board còn lại filter + search.)_
- Thẩm mỹ: nhẹ, nhiều khoảng trắng, bo góc mềm, **1 accent brand** (indigo `#5e6ad2`), màu phân loại để status/priority/label "kể chuyện". Hỗ trợ dark mode qua semantic token.

### 10.2. Bốn view (cùng một tập task)
- **ListView** (`@tanstack/react-table`, render shadcn `<Table>`): group theo status/project/assignee; cột title · status chip · priority flag · due (tone overdue/today/tomorrow) · labels · assignee. Inline edit status/priority/assignee; drag-to-reorder (dnd-kit) tùy chọn. Quick-add ngay đầu nhóm.
- **KanbanView** (`@dnd-kit/sortable`): cột = `status_category` (Todo/Doing/Done [+Cancelled]); **re-group được** theo Project / Assignee / Priority (như Project-management-system). Drag card → `PATCH /tasks/:id` đúng 1 field; **optimistic update**. "+ task" ngay đầu cột.
- **CalendarView / timeline**: month view; sự kiện = task có `due_at`, màu theo status; chuyển tháng + nút "Hôm nay". **Đã build (M4) bằng grid CSS tự render (native Date)** thay vì `schedule-x` — chọn cho nhẹ + ổn định + ít phụ thuộc, theo tiền lệ `Media-planning-system` (RESEARCH §1.3 — dự án đó cài `schedule-x` nhưng không import, tự render). Đã có **drag-to-reschedule** (kéo chip sang ngày khác → PATCH `due_at`, optimistic). _[Deviation so với stack §11 — cần owner xác nhận; có thể đổi lại schedule-x nếu cần week/day + drag native.]_
- **GanttView / timeline** (bổ sung 2026-06-21): dòng thời gian theo **cột-ngày** (tự render bar CSS, native Date — cùng triết lý Calendar, không thêm phụ thuộc), **nhóm theo dự án**. Mỗi task = thanh `start_at → due_at` (task chỉ có `due_at` = milestone hình thoi); màu theo status. **Tương tác:** kéo thân bar → dời cả start+due, kéo mép phải → đổi due (PATCH `start_at`/`due_at`, optimistic — dùng chung pattern Calendar), bấm bar → mở task drawer. Cửa sổ thời gian kẹp [hôm nay-90n, hôm nay+365n] để 1 ngày quá xa không làm timeline phình; task ngoài khoảng / không có ngày được **tóm tắt số lượng**, không vẽ. _Out-of-scope: đường nối phụ thuộc (dependency) + critical-path (xem §1.3)._

Điều hướng view (sidebar) giữ filter hiện tại; chuyển view chỉ đổi *component*, không đổi *query data* (view + filter đều nằm trong URL `?view=`/searchParams).

### 10.3. Quick-add (capture-first)
- 1 input toàn cục (phím tắt, kiểu Things "Magic Plus"). **Bắt buộc chỉ title.**
- Parse **symbol syntax**: `#dự-án` `@label` `+người` `^bộ-phận` `p1|p2|p3` (priority) + **NLP date** ("mai 16h", "thứ 6") qua `chrono-node`.
- **Live chip**: token nhận diện hiện thành chip; click chip để un-parse (vấn đề "báo cáo *hàng tháng*"); ký tự không parse giữ nguyên trong title. Resolve `#/@/+/^` bằng prefix-lookup vào D1 (không cần LLM).

### 10.4. Hệ màu (semantic token)
- **Status:** Todo `#3b82f6` · Doing `#f59e0b` · Done `#10b981` · Cancelled `#9ca3af` (+ Backlog `#64748b` nếu thêm sau).
- **Priority:** Urgent `#ef4444` · High `#f97316` · Medium `#eab308` · Low `#94a3b8` · None trong suốt.
- **Label:** palette Notion 10-màu (Gray/Brown/Orange/Yellow/Green/Blue/Purple/Pink/Red), lưu *tên màu*, derive dot/bg/text từ token map. Chip = shadcn `<Badge>` (dot 6–8px + nền tint + text).
- **Identity tag (Dự án · Người/PIC · Bộ phận):** mọi dropdown/toolbar/task-row/drawer dùng tag màu có dot + nền tint + text. Ưu tiên màu lưu trong master data (`project.color`, `department.color`), person ưu tiên màu bộ phận, nếu thiếu thì hash ổn định theo id/name để vẫn scan nhanh. Xem chuẩn đóng gói tại `docs/UI_DESIGN_STANDARD.md`.

### 10.5. Cập nhật nhanh & CRUD master
- Đổi status: click chip / kéo Kanban / phím tắt — đều `PATCH` 1 field, optimistic.
- Tạo task/subtask nhanh: quick-add + "+ subtask" trong chi tiết task.
- **CRUD Người / Dự án / Bộ phận / Label**: màn riêng trong sidebar, form shadcn (react-hook-form + zod), gọi `/api/{people,projects,departments,labels}`. Xóa có guard (chặn/sernull khi còn tham chiếu).
- **Cockpit "Hôm nay"**: tile click (due today / overdue / thiếu due / đang làm) → deep-link sang List/Kanban đã filter.

---

## 11. Tech stack & cấu trúc repo đề xuất

**Stack:** Cloudflare D1 · Worker (Hono + Drizzle ORM + Zod) · drizzle-kit migration · MCP (JSON-RPC mỏng) · React+Vite+TS+Tailwind+shadcn/ui + @tanstack/react-table + @dnd-kit + schedule-x + react-query + chrono-node · goclaw agent (split-role config + skills) · Telegram Bot API · Cloudflare Cron Trigger.

**✅ Codebase ở repo GitHub riêng** `github.com/gearvn-com/task-management` (đã tạo, branch `main`) — chứa cả code (`app/`) lẫn tài liệu (RESEARCH/PRD/PROGRESS); clone local tại `/Users/nta7/NTA_PROJECT/task-management`. Cấu trúc repo:
```
app/
  api/                 # Worker: Hono routes + drizzle schema + mcp + scheduled()
    src/{routes,db,mcp,cron,lib}/  wrangler.jsonc  drizzle.config.ts
  web/                 # Dashboard SPA (Vite)
    src/{views,components,lib,hooks}/
  d1/migrations/       # drizzle-kit generated SQL
agent-config/talent-task-de/  # IDENTITY/SOUL/AGENTS_CORE/AGENTS_TASK/CAPABILITIES/SKILL/DB_WRITE_FAST_PATH/USER_PREDEFINED
skills/{task-create,task-update,task-query}/SKILL.md
skills/agent-skill-bindings.yaml
```
(Repo GitHub riêng đã tạo + push ở `github.com/gearvn-com/task-management`.)

**Env/secrets:** `TASK_API_TOKEN` (dashboard+REST), `TASK_AGENT_KEY` (MCP), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_DEFAULT_CHAT_ID`, D1 binding `DB`. Secrets ở Worker env / wrangler secret — **không commit**.

---

## 12. Lộ trình (Milestones)

| Mốc | Trạng thái | Nội dung | Output |
|-----|-----------|----------|--------|
| **M0 — Chốt** | 🟡 còn owner/backup | Q&A §14: owner, DB target, status model, codebase placement | project.yaml → `scoped` + implementation plan |
| **M1 — Data + API** | ✅ build+verify+review | D1 schema (§4) + drizzle migration + Worker REST CRUD + MCP + read-back + events | `app/api/` — 25 test pass, migration+seed; remote deploy cần owner |
| **M1.5 — Import & cleanup** | ✅ seed local | Parser `TASKS.md` → normalize (tự làm sạch) → dedupe → seed D1 local **1425 task / 127 người / 10 bộ phận / 0 fail** | `app/api/tools/`; seed remote cần CF auth |
| **M2 — Dashboard** | ✅ build+verify+review | ListView (tanstack) → KanbanView (dnd-kit) + quick-add + status update + CRUD master + hệ màu + dark | `app/web/`, 11 test, live-render |
| **M3 — Agent** | ✅ config | `agent-config/talent-task-de/` (8 file split-role) + skills create/update/query + bindings (bọc MCP §6/§7) | `agent-config/`, `skills/` |
| **M4 — Calendar + read-surface** | ✅ build+test | CalendarView (grid CSS tự render — xem §10.2) + read-surface overdue/stale (đã có ở M1, §8) | `app/web/.../calendar-view.tsx` |
| **M5 — Polish** | 🟡 1 phần | ✅ dark mode, ✅ backup runbook (`docs/RUNBOOK.md`), ✅ **Gantt timeline view + view-nav ra sidebar** (2026-06-21, §10.2); ⛔ subtask-thật+dependency, summary cron (tùy chọn) | `docs/RUNBOOK.md`, `app/web/.../gantt-view.tsx` |

Mỗi mốc độc lập hữu ích (ship được mà không chờ mốc sau).

### Mốc M1.5 — Import & cleanup `TASKS.md` (chi tiết)

**Nguồn:** `/Users/nta7/Meeting note/Meeting note - markdown (1)/TASKS.md` — ~1006 task `open`, 190 meeting group, 4 section H2.

**Format dòng task:** `- [ ] <title> — Owner: <ai> | Deadline: <DD/MM | text> | Source: <meeting>.md`, group theo `### From Meeting <tên> | <ngày>`.

**Quy tắc parse → schema (§4):**
| Trường nguồn | → cột | Xử lý |
|--------------|-------|-------|
| text trước `— Owner:` | `title` | trim |
| `Owner:` | `owner_raw` + `assignee_id` | giữ raw; resolve alias → `people` (vd `NTA7`/`NTA7 (CEO)` = 1 người; `Việt + Nam` = ghi raw, assignee = người đầu/Inbox; role trong ngoặc → bỏ hoặc map department) |
| `Deadline:` | `due_at` + `due_text` | parse `DD/MM` → ISO năm 2026; không parse được (`T3/Q3-2026`, `duy trì 3-6 tháng`) → để `due_at NULL`, giữ `due_text` |
| `Source:` (file meeting) | `source_ref` + `project_id`/`department_id` | derive project/bộ phận từ tiền tố meeting (Meeting Tech / Operations / 2ND BU / Finance / HR / Marketing PM …) |
| section H2 | `status_category` | **"Tasks đã hoàn thành" → `done`** (set `completed_at`); các section khác → `not_started`. (Checkbox đều `[ ]` nên status mã hóa bằng section.) |
| `source` | = `'import'` | đánh dấu nguồn nhập |

**Bước thực thi:** (1) script Node parse markdown → JSON; (2) build bảng alias người + map prefix→department/project (review tay 1 lần); (3) dedupe theo `(title, source_ref)` + `idempotency_key`; (4) seed D1 qua `batch()`; (5) QC: đếm khớp số dòng, spot-check 20 task, kiểm owner chưa map. Giữ file gốc làm nguồn, **không commit** raw vào repo OPD (xem `data/README.md`).

**Cập nhật thực tế (dry-run 2026-06-13) — format khác giả định ban đầu:**
- File có **4 section H2** nhưng **không đồng nhất**: `Pending Actions` (315 bullet) + `Action Items từ Meeting Scan` (691 bullet) ở dạng `- [ ]`; **`Tasks chưa hoàn thành` là BẢNG markdown** (`| # | Task | Owner | Deadline | Nguồn | Ngày tạo | Status |`, ~419 dòng); **`Tasks đã hoàn thành` RỖNG** → **không có task done** từ section. Mọi checkbox đều `[ ]`.
- Tool đã viết: `app/api/tools/import-tasks.mjs` (parse bullet + table, normalize owner alias, parse deadline DD/MM→ISO 2026 / giữ `due_text`, derive department từ prefix meeting, dedupe, **dry-run** xuất `data/_import_out/{tasks.cleaned.json,report.md}` — gitignored, không ghi D1) + `app/api/tools/seed-import.mjs` (seed qua REST write-boundary, **owner-gated**).
- **Kết quả dry-run:** **1425 task** (0 trùng), tất cả `not_started`; deadline parse được **981** → `due_at`, **444** giữ `due_text`; **646 owner_raw** distinct (35 không phải người → Inbox, 534 multi-person → assignee = người đầu, phần còn lại ở `extra_people`); department guess: Tech/Operations/Finance/Sales/Marketing/2ND BU/SEAL/Strategy/Training/HR.
- **Chờ owner (Q&A #12):** duyệt bảng `owner_raw → người` + `meeting → department/project` trong `data/_import_out/report.md` trước khi chạy `seed-import.mjs --commit`. Mặc định seeder KHÔNG tạo project per-meeting (giữ `source_ref` để truy vết); bật `--with-projects` nếu muốn.

---

## 13. Phi chức năng (Non-functional)

- **Bảo mật:** single-user bearer token; agent key riêng có scope; secret trong Worker env; không PII nhạy cảm trong `people` (chỉ tên + chat_id nội bộ). Tuân thủ OPD security.
- **Hiệu năng:** D1 single-user dư free-tier; index theo §4.1; dùng `batch()` cho nhóm ghi; read-view denormalized.
- **Tin cậy ghi:** idempotency + read-back; `task_events` audit; tránh giả định rollback (D1 không có interactive transaction).
- **Backup:** D1 Time Travel (point-in-time); export định kỳ tùy chọn.
- **Quan sát:** AuditLog/events đủ để trace "task này ai/khi nào đổi gì".

## 14. Q&A — trạng thái

**✅ Đã chốt (2026-06-13):**
1. **[DB]** Cloudflare D1 personal.
2. **[Quy mô]** 1 người vận hành; nhưng dữ liệu nhiều owner → giữ `people` + `owner_raw` + CRUD Người/Dự án/Bộ phận.
3. **[Status]** 4 category Todo/Doing/Done/Cancelled (không thêm Backlog ở v1).
4. **[Codebase]** Repo GitHub riêng; OPD giữ tài liệu điều phối + link.
5. **[Follow-up]** Owner tự setup qua cronjob + skills goclaw sẵn có; hệ thống chỉ cung cấp read-surface (§8).
6. **[Agent]** Tên agent `talent-task-de`.
7. **[UI]** Thứ tự build view: List → Kanban → Calendar.
8. **[Data nguồn]** Import + cleanup `TASKS.md` hiện có (~1006 task) — mốc M1.5.

**⏳ Còn chờ chốt:**
9. **[Owner]** Owner + backup của sub-project là ai? (để chuyển `not-scoped` → `scoped`.)
10. **[Subtask]** Phase đầu chỉ checklist nhẹ, subtask-thật để Phase sau — OK?
11. **[Summary cron]** Có cần LLM cron tóm tắt hằng ngày không? (hay cũng để goclaw system của owner lo?)
12. **[Alias map]** Khi import, ai review bảng map owner→người + prefix meeting→dự án/bộ phận?

## 15. Tiêu chí nghiệm thu (v1)
- Agent tạo/cập nhật/đóng task + subtask qua 1 câu, luôn trả `human_id`, không ghi trùng.
- Dashboard: 3 view trên cùng task; quick-add parse đúng `#/@/+/^/pN` + date; đổi status ≤1 click; CRUD đủ Người/Dự án/Bộ phận/Label.
- Follow-up: task overdue/stale được nhắc Telegram với Done/Snooze/Dismiss, dừng sau cap.
- Mọi đổi trạng thái có `task_events`; backup Time Travel verify được.

---

## 16. Chia sẻ task/subtask nội bộ (shipped 2026-07-10)

- **Production:** `https://talent-task.pages.dev`; Worker/D1 `talent-task`. `talent-task.pages.dev` không thuộc deployment này.
- **Nguồn sự thật:** không copy/mirror task. Owner cấp quyền trực tiếp cho người nội bộ đã map `people.principal_id` với G-Auth `user.id`.
- **Scope:** task hiện tại hoặc toàn bộ subtree hiện tại/tương lai; direct rule trên child override rule kế thừa.
- **Permission:** Viewer = đọc + xác nhận đã nắm; Commenter = Viewer + bình luận chia sẻ. Không cấp sửa task/status ở V1.
- **Privacy:** recipient dùng shared read model riêng; không nhận source/idempotency/owner raw, private comments, raw events hay owner controls.
- **Surface:** Owner mở Task Drawer → `Chia sẻ`; recipient dùng `/shared` và `/shared/tasks/:id` sau G-Auth. Pages proxy `/api/*` same-origin để session cookie hoạt động an toàn.
- **Ngoài phạm vi:** public/guest link, Lark delivery, bulk sharing, realtime presence và multi-editor. Chi tiết implementation/QC: `docs/TASK_SHARING_IMPLEMENTATION_PLAN.md`.
