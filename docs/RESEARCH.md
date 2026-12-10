# RESEARCH — Task Management (agent-first, goclaw + D1)

> **Mục đích:** Nghiên cứu nền tảng cho hệ thống quản trị task cá nhân + dự án theo chủ nghĩa **simple minimalism**. Tài liệu này (1) đối chiếu 3 dự án nội bộ được giao tham khảo, (2) scan landscape repo GitHub phổ biến cho cùng bài toán, (3) chốt khuyến nghị stack + data model + agent pattern làm đầu vào cho `PRD.md`.
>
> **Ngày:** 2026-06-13 · **Phương pháp:** đọc sâu source 3 dự án + 5 nhánh nghiên cứu web (OSS task managers · Cloudflare D1 stacks · view libraries · agent/MCP task · status/UX patterns).
>
> **Nguyên tắc xuyên suốt:** *tham khảo nhưng không bê nguyên* — các dự án tham khảo phức tạp hơn nhu cầu; ta lấy phần lõi tái dùng được và chủ động bỏ phần thừa.

---

## 0. TL;DR — Kết luận nhanh

| Hạng mục | Khuyến nghị |
|----------|-------------|
| **Database** | **Cloudflare D1 personal** (SQLite-dialect, đúng yêu cầu, free-tier dư sức cho 1 người). Phương án thay thế: `nta-poc-postgres` (nặng hơn, dùng chung — chỉ chọn nếu cần share/đa nguồn). |
| **Backend** | **1 Cloudflare Worker = Hono + Drizzle ORM + Zod**, expose REST JSON (`/tasks` CRUD + filter). Đây là **single write-boundary** mà cả agent lẫn dashboard cùng gọi. |
| **Agent (goclaw)** | 1 agent với bộ **skill hard-bound** (`create-task`, `update-task`, `follow-up`), cấu hình theo pattern `agent-config/<agent>/` của store-cr-cdp. Agent **chỉ ghi qua REST/MCP**, không chạy SQL thô. |
| **Agent transport** | REST API + token (như Project-management-system `PM_BACKEND_API_BASE_URL`/`PM_API_WRITE_TOKEN`), kèm **MCP layer mỏng** bọc REST để agent-writable ngay từ đầu (như Media-planning-system). |
| **Dashboard** | **React + Vite + TypeScript + Tailwind + shadcn/ui**. ListView = `@tanstack/react-table`; KanbanView = `@dnd-kit`; CalendarView/timeline = `schedule-x`. 3 view là 3 cách render trên **cùng 1 bảng task**. |
| **Status model** | `status_category` (not_started·in_progress·done·cancelled) + `status_label`. UI hiển thị 3 nút **Todo/Doing/Done** + action **Cancelled**. Filter luôn group theo *category*, không theo label. |
| **Follow-up** | **Cloudflare Cron Trigger Worker** quét D1 (overdue/stale) → ping Telegram với nút Done/Snooze/Dismiss, có **escalation cap** (2–3 lần). Deterministic-first, LLM chỉ để diễn giải/ngoại lệ. |
| **Data model** | ~6–8 bảng: `tasks`, `projects`, `departments`, `people`, `labels`, `task_labels`, `checklist_items`, `task_events` (+ tùy chọn `task_deps`). |
| **Write guardrail** | Server cấp `id` và trả về sau ghi; **read-back** xác nhận; `INSERT ... ON CONFLICT DO NOTHING`; idempotency key; **agent chỉ báo "đã lưu" khi có id thật**. |

---

## 1. Đối chiếu 3 dự án nội bộ tham khảo

### 1.1. `store-cr-cdp` — Blueprint **GoClaw agent** (agent `care-de`)

**Là gì:** một agent GoClaw (model opus, provider claude-cli) lắng nghe Telegram; nhân viên gửi 1 dòng → agent trích xuất + QC field → ghi **1 dòng** vào Postgres qua **1 stored function duy nhất**. Đây là **agent vận hành hẹp**, không phải chatbot tổng quát: chỉ có **đúng 1 skill hard-bound** và từ chối mọi việc khác.

**Pattern cấu hình agent (tái dùng trực tiếp):** prompt được tách thành nhiều file nhỏ mỗi file 1 việc, đặt tại `agent-config/care-de/`:

| File | Vai trò |
|------|---------|
| `IDENTITY.md` | name/role/owner/skill chính/ngôn ngữ |
| `SOUL.md` | giọng văn + ranh giới cứng (answer-first, <6 dòng, không bịa, không claim đã lưu khi chưa có id) |
| `AGENTS_CORE.md` | tài liệu vận hành chuẩn: snapshot runtime, response gate, quy trình intake, payload keys, enums, blockers |
| `AGENTS_TASK.md` | "Task Mode" — quy trình đánh số agent chạy mỗi message |
| `CAPABILITIES.md` | danh sách Can Do / Cannot Do Yet / Required Skill (allow-deny) |
| `SKILL.md` | bản copy skill kèm YAML frontmatter (`hard_binding: true`, `assigned_agent`) |
| `DB_WRITE_FAST_PATH.md` | luật ghi DB cứng: 1 writer cố định, không discovery, "success proof" gate |
| `USER_PREDEFINED.md` | người/role đã biết, working-style, authority (chỉ owner duyệt đổi config) |

**Write contract (lõi vàng):** agent gọi **đúng 1 hàm** trả về business id (`SCAP-YYYYMMDD-NNNN`); hàm tự normalize + QC + ghi audit event trong 1 CTE SQL. Agent **chỉ nói "đã lưu" khi nhận được id** — chống hallucinated write. Cấm agent chạy discovery schema/credential trên write path (tiết kiệm token, tránh loop).

**Đáng tái dùng:** split-role config · 1 skill sở hữu trọn write contract · 1 hàm/endpoint per mutation trả id · "success proof" gate · id người-đọc-được `PREFIX-YYYYMMDD-NNNN` · normalize/validate phía server · giữ cả `raw_payload` lẫn `cleaned_payload` · bảng `events` append-only · enum status nhỏ CHECK-constrained · "due reminder qua view + job mark-sent" deterministic-first · dedupe theo source message id.

**Bỏ qua (overkill cho task manager cá nhân):** voucher/ZNS automation · cross-DB ETL staging · f_sales reconciliation/Palexy funnel · contactability KPI + staff alias→email · G-Auth tenancy + Pages Functions proxy · 4–5 file config trùng lặp · ETL QC 3-stage · bảng conversation/message · 10+ view BI · Telegram webhook ops nặng.

### 1.2. `Project-management-system` — Analog gần nhất (goclaw + DB + dashboard + cron follow-up)

**Là gì:** hệ PM nội bộ với luận điểm "AI extraction là *đề xuất*, không phải sự thật". Flow: meeting/transcript/Telegram → agent **OPS De** trích candidate → vào **staging table** → **người confirm** → mới tạo/cập nhật task official, mọi đổi trạng thái ghi history. Postgres là single source of truth. Có 2 mặt: dashboard HTML tĩnh (Kanban + review queue) và Telegram cron agent `nta-leader` (17:30 EOD + 09:00 sáng).

**Data model (đáng học, phiên bản đầy đủ):**
- `projects` (type: specific_project | department_operation, owning_department, pic + pic_person_id…)
- `tasks` (project_id, pic + pic_person_id, supporter + supporter_person_id, status, priority, due_date, **CHECK `status<>'done' OR completed_at IS NOT NULL`**)
- `subtasks` (task_id, sort_order…) → **hierarchy project → task → subtask**
- `task_status_history` (old→new, source ∈ manual|meeting|telegram|cron|dashboard|api, changed_by) — **append-only audit**
- `people` + `person_aliases` (resolve "NTA", "anh Nam" → 1 người), `project_aliases`
- `project_members` / `task_assignees` (N-N role: pic|supporter|reviewer|follower), `project_channels` (map project ↔ Telegram group)
- staging: `action_items`, `task_update_candidates`, `legacy_task_import_candidates` (đều có `review_status`, `match_confidence`)
- views: `task_dashboard_v` (join tên đã resolve), `review_queue_v` (UNION các queue)

**Status model:** project `planning|active|on_hold|done|cancelled`; task/subtask `draft|todo|in_progress|done|cancel` (**`blocked` đã bị bỏ có chủ đích**); priority `low|medium|high|urgent`; review `pending|confirmed|rejected|needs_info`. Quy tắc: `draft→in_progress` chỉ sau khi người confirm; `done` bắt buộc set `completed_at`; mọi đổi trạng thái ghi 1 history row.

**API (single write-boundary):** 1 Backend API (production = **Cloudflare Worker + Hyperdrive → Postgres**; local = Node `server.mjs`). GET read mọi bảng (limit clamp 1–1000); POST tạo *candidate*; PATCH apply có validate status + set completed_at + ghi history server-side. Dashboard và agent **cùng gọi API này**, không ghi SQL thô. Lý do chọn Worker+Hyperdrive: Worker không spawn được `mcp-remote` child process nên runtime API không phụ thuộc MCP connector.

**Follow-up:** 2-touch/ngày scoped theo Telegram group của project; cron 17:30 ghi candidate trước rồi xin confirm, 09:00 nhắc `needs_info`; job **idempotent**. Nhắc: due today, overdue, needs_info, thiếu PIC/deadline.

**Đáng tái dùng:** single write-boundary API (dashboard + agent cùng endpoint) · `task_status_history` · `completed_at` enforced by CHECK + COALESCE · enum status nhỏ + bỏ `blocked` · Kanban HTML5 drag → PATCH 1 field, re-group theo status/PIC/priority/project · metric tile click → deep-link filtered Kanban · view join sẵn tên · 2-touch reminder cron idempotent · dashboard tĩnh vanilla-JS + server nhỏ (zero build) · Worker (hoặc D1) = 1 URL HTTPS ổn định cho agent ghi.

**Bỏ qua:** **toàn bộ staging "AI-propose-then-human-confirm"** (ta tạo task trực tiếp, không có AI extraction cần cách ly) · dual raw-text + person_id trên *mọi* entity + registry alias · master-data governance + legacy import + Python parser · match_confidence scoring · `project_members` + `task_assignees` song song (solo chỉ cần 1 owner) · metadata project rườm rà (module/goal/milestone/owning_department) · 2 implementation API song song + MCP stdio fallback · meetings/source_documents · multi-Telegram-group routing · proxy-confirmation bookkeeping · tiền tố `nta_pm_` + chục alias endpoint.

### 1.3. `Media-planning-system` — Stack UI hiện đại + MCP + D1

**Là gì:** app media-production trên **Next.js 16 (App Router, React 19) + OpenNext → Cloudflare Workers + D1 (SQLite)**. Lưu ý: có file Prisma schema nhưng **runtime KHÔNG dùng Prisma thật** — ship 1 client tự viết (~1000 dòng, `src/server/d1/client.ts`) dịch lời gọi kiểu Prisma (`findMany/create/include/where`) sang **D1 prepared SQL**. Domain: Production (job) thuộc Project, có ProductionTask (checklist), Asset, SocialPost.

**Data model:** `Project` (humanId `PRJ-MKT-2026-001`), `Production` (humanId `PROD-…`, status, startAt/endAt bắt buộc → drive calendar/gantt, priority, source GOCLAW|MANUAL), `ProductionTask` (checklist subtask: done bool, dueAt, sortOrder, **auto-seed theo type**), `Asset`, `SocialPost*`. Bảng agent/audit: `AgentApiKey` (keyHash + scopes), `AuditLog`, `OutboundEvent` (outbox), `Counter` (sinh human-id per năm). Enum lưu dạng TEXT; `String[]` lưu JSON.

**Status model:** `TODO→SCHEDULED→IN_PRODUCTION→READY_TO_AIR→AIRED` + `CANCELLED`; **không enforce state machine** — chỉ validate "là enum hợp lệ". ProductionTask status = bool `done`; derive due-tone (overdue/today/tomorrow/this-week).

**Cách truy cập D1 (quan trọng):** lấy binding qua `getCloudflareContext().env.DB`; client tự viết build prepared statement; **`$transaction` là no-op passthrough** (D1 không có interactive transaction). App write = Server Actions (`requireSession → RBAC → zod → create/update + emitEvent + revalidatePath`). Agent write = **MCP server** (`POST /api/mcp/v1/...`, JSON-RPC, bearer `mp_<hex>` hash SHA-256, scope per tool, 7 read + 4 write tool, mọi call ghi `AuditLog` + idempotency).

**Views (toàn bộ tự build, KHÔNG dùng thư viện calendar — `@schedule-x/*` cài nhưng không import):** `CalendarTabs` chuyển client-side giữa month/week/day (CSS grid + date-fns) + Gantt (pointer-drag reschedule). Tasks page = List/queue + stat card + filter bar (FolderKanban chỉ là icon trang trí — **không có Kanban thật**). UI = shadcn/ui + Tailwind v4 + lucide + sonner, thẩm mỹ nhẹ, minimalist, viền màu trái theo loại.

**Follow-up:** **outbox + cron** — mutation insert `OutboundEvent` (status pending) → `ctx.waitUntil` gửi ngay → Cron `*/1 * * * *` claim ≤25 row, POST webhook, exponential backoff, max 5 lần. Telegram gửi trực tiếp Bot API, token/chatId lưu ở bảng `AppSetting` KV. **Không có per-task due reminder cron** (dueAt chỉ drive UI tone).

**Đáng tái dùng:** human-id qua bảng `Counter` (`TASK-2026-0042`) · self-built calendar month/week/day bằng date-fns + CSS grid + "+N more" + today ring + viền màu theo loại · custom drag-to-reschedule Gantt + nút -1/+1 ngày fallback · **view switcher 1 component useState** (List/Month/Week/Day/Timeline) · **URL-searchParams là state filter duy nhất** (shareable, zero client store) · **auto-seed checklist subtask theo template type** (idempotent) · outbox + waitUntil + cron 1-phút cho side-effect tin cậy · `AppSetting` KV cho config runtime · Telegram Bot API + AbortController 5s · shadcn/ui + Tailwind + lucide + sonner + `cn()` · due-date tone helper · **MCP tool layer (zod + JSON schema + handler + summarize) + bearer-key scopes + AuditLog idempotency**.

**Bỏ qua:** client Prisma-emulation 1000 dòng (hoặc dùng Drizzle, hoặc viết tay vài chục query D1) · bẫy `$transaction` no-op (dùng `db.batch()`) · OpenNext-on-Workers + Cron + waitUntil là ops nặng · gỡ `@schedule-x/*` nếu không dùng · S3/sharp asset pipeline · social-publishing model · Auth.js v5 + GAuth SSO + RBAC 5-role (app thực tế collapse về 1 role) · MCP + API key + scope + AuditLog idempotency là cả 1 subsystem (token đơn giản đủ cho personal) · outbox backoff/in_flight nặng · 8 enum + dual id/humanId + 6 composite index over-modeled · 6 file migration tinh chỉnh index (premature optimization ở quy mô cá nhân).

### 1.4. OPD conventions — bối cảnh tạo ban đầu (nay đã tách ra standalone)

> **Cập nhật 2026-06-13:** dự án ban đầu được scaffold làm sub-project trong repo OPD `operation-management`, nhưng **đã tách ra `/Users/nta7/task-management`** (ngoài `NTA_PROJECT`) theo quyết định → không còn chịu ràng buộc validator OPD. Phần dưới giữ lại để ghi nhận chuẩn đã tham chiếu.

`task-management` đã được scaffold đúng chuẩn `node scripts/validate-projects.mjs`: 7 file bắt buộc (`README/CLAUDE/PROGRESS/project.yaml/docs|data|_working/README.md`), `project.yaml` schema_version=1 + slug khớp folder + status/health/priority/data_classification thuộc tập đóng + date đúng `^\d{4}-\d{2}-\d{2}$` + source_of_truth/deliverables ≥1 + next_action không rỗng, không còn placeholder, slug `task-management` đã đăng ký ở **cả** `_working/PROGRESS.md` và `docs/TEAM.md`. Giữ `not-scoped` đến khi có owner/backup thật. **Không** thêm `app/`, `src/`, DDL, `agent-config/`, `skills/` vào giai đoạn tài liệu — chỉ thêm khi thật sự build (theo PRD).

---

## 2. Landscape GitHub — repo phổ biến cho cùng bài toán

### 2.1. OSS task/project managers

| Repo | ★ | Stack | Views | Agent API | Đánh giá cho ta |
|------|----|-------|-------|-----------|------------------|
| **Vikunja** | ~4.5k | Go 1 binary + Vue, **SQLite**/MySQL/PG, AGPL | List·Kanban·Gantt·Table·CalDAV | REST+OpenAPI, community MCP | ⭐ **Mẫu thiết kế tốt nhất** — model map gần 1:1 sang D1, single-user friendly, đã agent-writable. *Mượn design, không mượn code (AGPL/Go).* |
| **Kanboard** | ~9.6k | PHP, **SQLite default**, **MIT** | Kanban·Calendar·Gantt·list | JSON-RPC | ⭐ Chuẩn mực **đơn giản + license thoáng**. Mượn kỷ luật scope; ưu tiên REST hơn JSON-RPC. |
| **NocoDB** | ~63.4k | Node/Vue, SQLite/PG, NOASSERTION | Grid·Kanban·Calendar·Form | auto-REST + webhook, community MCP | ⭐ Xác nhận tư duy "**1 bảng + view switcher + auto REST**". Có thể host prototype nhanh. |
| **Plane** | ~50.7k | Next.js+Django+PG+Redis+RabbitMQ+MinIO, AGPL | List·Kanban·Calendar·Spreadsheet·Gantt | REST+webhook, **first-party MCP** | Dùng làm **checklist tính năng + hình dạng REST/MCP**. *Tránh kiến trúc — quá nặng.* |
| Planka | ~12.1k | React+Sails, PG | Kanban + calendar cơ bản | REST | Model board/list/card gọn; nhưng buộc PG, board-first. |
| Super Productivity | ~20k | Angular/Electron, local-first, MIT | list·planner·calendar | **không có server API** | Model tính năng single-user tốt; nhưng local-first → không agent-writable. Mượn parser "short syntax". |
| Focalboard | ~26.2k | Go+React, SQLite, NOASSERTION | Kanban·Table·Gallery·Calendar | REST | Gần về kiến trúc nhưng **maintenance mode/unmaintained từ 2024** → tránh fork. |
| Leantime | ~10k | PHP/Laravel, MySQL, AGPL | list·Kanban·Gantt·Calendar | JSON-RPC | UX low-friction (ADHD-friendly) đáng học; nhưng MySQL + rộng. |
| tududi | ~2.9k | React + Node/Express, /api/v1 + API key | tasks/projects/notes/areas/tags/subtasks | REST | ⭐ Take **mới, nhỏ, đúng scope** (Things-3 style) + **Telegram quick-capture**. Schema gọn đáng crib. |
| AppFlowy / Huly / Taiga / WeKan | 72k/26k/~/21k | Flutter+Rust / Mongo+Elastic / Django+RabbitMQ / Meteor+Mongo | đa view | hạn chế/không phù hợp | Mượn ý "1 dataset, đổi view"; còn lại quá nặng/sai shape cho D1. |
| Tracecat / Tweek | 3.7k / SaaS | SOAR / closed | n/a | — | Out-of-scope (SOAR / SaaS đóng); chỉ mượn UX "week-at-a-glance" của Tweek. |

**Pattern hội tụ:**
1. Task manager đơn giản nhất = **1 lõi quan hệ**: project/list → task → (labels, assignee, due, status, priority) + **"view" chỉ là filter** trên bảng đó.
2. **List/Kanban/Calendar/Timeline = cách trình bày trên cùng task rows**, không phải data model riêng. group-by status = Kanban; group-by due = Calendar; flat = List.
3. **Token-auth REST = bề mặt agent ít ma sát nhất**; MCP chỉ là lớp mỏng bọc REST (Vikunja, Plane, NocoDB đều vậy).
4. **D1-friendly ⇔ SQLite-native, single-process**. Bất cứ thứ gì cần PG+Redis+RabbitMQ+object-storage hoặc Mongo đều bị loại.
5. **License:** MIT (Kanboard/WeKan/SuperProductivity) thoáng; AGPL (Vikunja/Plane/AppFlowy/Leantime) → mượn design không mượn code.

### 2.2. Cloudflare D1 stacks

**Khuyến nghị stack đơn giản-mà-chắc:** **1 Worker = Hono + Drizzle ORM + Zod**, expose REST JSON; cả agent lẫn dashboard trỏ vào đó; auth = bearer/shared-secret (single-user). Dùng **Drizzle (không Prisma)** trên edge: nhẹ, first-class D1 (`drizzle(env.DB, { schema })`), drizzle-kit migration, tránh quirks của Prisma trên D1.

**Caveat D1 phải nhớ:**
- **Client per-request** (không tạo global Drizzle/Prisma client). Trong OpenNext: build client trong request qua `getCloudflareContext()`, có thể wrap `cache()`.
- **D1 không có interactive transaction** → dùng `env.DB.batch([...])` / `db.batch()` cho nhóm ghi atomic. `$transaction` của Prisma bị ignore.
- Index mọi cột filter/sort (`status`, `due_at`, `created_at`); cả bảng + index tính vào cap 5GB.
- Migration: `drizzle-kit generate` → `wrangler d1 migrations apply <DB> --local` rồi `--remote`; commit SQL sinh ra. CI dùng D1 HTTP API.
- Single-user **dư sức** free-tier (5M reads/100k writes/ngày, 5GB). Backup = **D1 Time Travel** (point-in-time restore built-in) thay vì tự build.

**Repo tham khảo:** `ifindev/fullstack-next-cloudflare` (~1.4k★, Next.js 15 + OpenNext + D1 + Drizzle + Better Auth, **đã có todos CRUD + migration per-env** — sát nhất); `yusukebe/cloudflare-d1-drizzle-honox-starter` (Hono maintainer, canonical Hono+D1+Drizzle); `Musanna-al-akil/...hono-drizzle-zod-starter` (đúng stack khuyến nghị, có Zod); `devhims/hono-d1-drizzle` (multi-env + migration/seed scripts); `cloudflare/templates next-starter-template` (baseline chính chủ). **Tránh** `@prisma/adapter-d1` (preview-flag, transaction bị ignore, bundle nặng).

### 2.3. Thư viện 3 view + hệ màu

| Nhu cầu | Lựa chọn | Ghi chú |
|---------|----------|---------|
| **ListView** | `@tanstack/react-table` v8 (~28k★, headless, MIT) | Render bằng shadcn `<Table>`, tự sở hữu markup → minimalist; thêm `@tanstack/react-virtual` chỉ khi list lớn. |
| **KanbanView** | `@dnd-kit/core` + `@dnd-kit/sortable` (~13k★) | **Mặc định 2026** (~2.8M dl/tuần, core 6KB, a11y sẵn, keyboard sensor). Multi-container DndContext. **Tránh** react-beautiful-dnd (deprecated/archived 08/2025). |
| **CalendarView/timeline** | **`schedule-x`** (~2.4k★, MIT core) | Modern, minimalist, free drag/resize. Fallback fully-MIT: `react-big-calendar`. **Tránh** FullCalendar (timeline là **premium trả phí**) và `vis-timeline` (React wrapper stale). Cần gantt-bar ngang → tự render CSS hoặc `gantt-task-react`. |
| **UI base** | React + Vite + TS + Tailwind + **shadcn/ui** + lucide + sonner | `<Badge>` = primitive chung cho status/priority/label chip. |
| **Blueprint** | `Georgegriff/react-dnd-kit-tailwind-shadcn-ui` + `onuraydin98/kanban...` (cả 2 MIT) | Copy wiring a11y dnd-kit + multi-view + Zustand + zod. |

**Nguyên tắc:**
- **3 view = 3 renderer trên cùng `Task[]`** (id, title, status, priority, labels[], startDate/dueDate). Giữ 1 store chuẩn hóa (Zustand hoặc React Query cache từ API D1), đổi *component*, không đổi *data shape*.
- **Màu qua semantic token, không hardcode hex** (`--status-todo`, `--priority-urgent`, `--label-blue`) → light/dark + recolor 1 chỗ. Linear giữ 1 accent brand (indigo `#5e6ad2`) + dot màu ngữ nghĩa — kỷ luật này giữ 3 view nhất quán.
- **Dot + nền pill nhạt** (Linear/Notion/Todoist): chấm 6–8px + nền tint thấp + text dễ đọc (tri-value: dot/bg/text).
- **Optimistic drag**: drag-end → update store ngay → persist D1, reconcile khi response.

**Bảng màu khuyến nghị (semantic):**
- **Status:** Backlog `#64748b` · Todo `#3b82f6` · In Progress `#f59e0b` · In Review `#8b5cf6` · Done `#10b981` · Canceled `#9ca3af`.
- **Priority (hot→cool):** Urgent/P1 `#ef4444` · High/P2 `#f97316` · Medium/P3 `#eab308` · Low/P4 `#94a3b8` · None trong suốt. Giữ đỏ riêng cho Urgent.
- **Label (Notion 10-màu, tri-value dot/bg/text):** Gray/Brown/Orange/Yellow/Green/Blue/Purple/Pink/Red — lưu *tên màu* trên label, derive dot/bg/text từ token map.

### 2.4. AI agent + MCP task & reminder agent

| Repo / nguồn | ★ | Lấy gì |
|--------------|----|--------|
| **Claude Code Task tools** (TaskCreate/TaskUpdate) | official | ⭐ **Shape chuẩn nhất** sau khi Anthropic bỏ TodoWrite (rewrite cả mảng): `TaskCreate{subject,description,...}` + `TaskUpdate{taskId, status?, ...patch}` + TaskList/TaskGet. **id do server cấp, trả trong result**; status pending/in_progress/completed + soft-delete; `addBlockedBy` dependency; `owner` cho nudge. |
| **bsmi021/mcp-task-manager-server** | ~24 | ⭐ **Sát kiến trúc nhất** (SQLite = analog D1). `addTask/updateTask/expandTask(parent→1-20 subtask, force)/getNextTask`; status `todo|in-progress|review|done`; `dependencies[]`; getNextTask trả task có blocker đều done. schema.sql port gần trực tiếp sang D1. |
| **abhiz123/todoist-mcp-server** | ~393 | 5-verb tool split (create/get/update/complete/delete) + priority 1-4. **Tránh** fuzzy name-matching cho write — match theo `task_id` ổn định. |
| flesler/mcp-tasks | ~47 | **auto-dedup khi add**; **soft-delete bằng status** (không hard-delete row agent tạo); rule "1 WIP at a time". |
| 48hour-solutions/todo-mcp-server | ~1 | `get_next_todo` + `get_todo_stats` làm read tool rẻ cho follow-up agent poll. |
| doohitbot / CrontaskBot / tele-minder | nhỏ | repeat-until-`/done` + persist `next_reminder_at` (cron stateless); snooze/dismiss first-class; **serverless cron** (GH Actions ↔ **Cloudflare Cron Trigger**). |
| **Airbyte: Idempotent Writes** | bài viết | ⭐ 4 lớp: (1) idempotency key từ context **ổn định** (run_id, step_id, tool) — không từ LLM output; (2) **read-back** sau ghi, trả persisted row; (3) `INSERT ... ON CONFLICT DO NOTHING`; (4) outbox để worker nền sở hữu retry. **LLM báo success cả khi fail → không tin tưởng tới khi read-back xác nhận.** |

**Khuyến nghị skill contract (mirror Claude Code over D1):** tool keyed bằng `task_id` server cấp — `create_task` → trả `{id}`; `update_task{task_id, status?, ...}`; `add_subtask{parent_id, subjects[]}` (explicit expand, không free-form); `complete_task`; `list_tasks{status?, owner?, due_before?}`; `get_next_task`. Status `pending|in_progress|completed|cancelled`, ≤1 in_progress/owner. **Không bao giờ** đưa SQL thô cho agent — chỉ tool bọc (least-privilege). Mọi create/update làm read-back + idempotency key.

**Follow-up agent:** Cloudflare Cron Trigger Worker (`0 9 * * *`) SELECT task `status IN (pending,in_progress) AND (due_at < now OR updated_at < now - stale) AND reminder_count < cap` → 1 Telegram message tới owner với nút Done/Snooze/Dismiss → increment `reminder_count`, dừng sau cap (2–3). Phân biệt **overdue** (quá due_at) vs **stale** (in_progress nhưng N ngày không động). Maturity note: hầu hết repo task-MCP rất nhỏ (1–50★) → **build skill custom mỏng** dựa schema bsmi021 + shape Claude Code, không phụ thuộc repo nào.

### 2.5. Status model + quick-add + subtask UX

**Nguyên tắc chắt lọc:**
- **Status qua *category*, không enum dài.** Mô hình đúng (Linear/Notion): tập *category* cố định nhỏ (Not started / In progress / Done [+ Canceled]) + label tùy biến bên trong. View/group/"đã xong chưa" phụ thuộc **category**; label chỉ là tên hiển thị → ship 3 state giờ, thêm state thứ 4 sau **không đổi query**.
- **Tối thiểu 3, thực dụng 4.** Things 3 ≈ 2 (open/done). Notion 3 (To-do/In Progress/Done). Linear 5-6 nhưng đa số personal collapse về Todo/In Progress/Done/Canceled. **2 terminal state** (Done + Canceled) rẻ để thêm, đắt để retrofit; **đừng model `done` là boolean**.
- **Quick-add là bề mặt UX quan trọng nhất.** 1 input capture luôn sẵn, parse field từ 1 dòng gõ. **Symbol syntax + NLP date** (Todoist): `#project` `@label` `+person` `p1-p3` + date free-text ("tomorrow 4pm"). **Symbol cho ref có cấu trúc, NLP chỉ cho date** (parse bằng chrono-node). **Live preview chip + click để un-parse** ("monthly report" problem). **Capture-first: title là field bắt buộc duy nhất.**
- **2 loại sub-item:** checklist nhẹ (text+checkbox, không date/assignee riêng) vs subtask first-class (status/date/owner riêng). **Đừng gộp** — đa số task cá nhân chỉ cần checklist; promote lên subtask thật chỉ khi cần owner/date riêng. **Parent progress derive từ children, không nhập tay** (Notion rollup); không cho set parent Done khi còn child mở (trừ khi confirm).
- **Assignment by reference single-select:** `project_id` (single, nullable = Inbox), `assignee_id` (single, nullable), `labels` (N-N multi). Đặt inline trong quick-add, đổi inline trong list.
- **Priority = scale nhỏ cố định, optional, default none** (none/low/med/high). **Hierarchy nông**: cap Project > Task > Subtask/checklist; tránh nesting vô hạn. **Keyboard-first + inline edit.**

**Schema tối giản đề xuất (Things-3/Notion hơn là Linear/ClickUp):**
```
tasks(id, title, status_category, status_label, priority, due_at,
      project_id, assignee_id, parent_task_id NULL, sort_order, created_at, completed_at)
projects(id, name, owner_id)
labels(id, name, color)
task_labels(task_id, label_id)
checklist_items(id, task_id, text, done, sort_order)
```
**Ship order:** (1) task + 3 status + due + priority → (2) quick-add symbol + NLP date + live chip → (3) projects + labels + assignee → (4) checklist → (5) subtask thật + Canceled. Mỗi bước độc lập hữu ích.

---

## 3. Tổng hợp khuyến nghị (đầu vào cho PRD)

1. **DB = Cloudflare D1 personal** (default), Drizzle + drizzle-kit migration, `batch()` thay transaction, index status/due_at/owner, backup = Time Travel. Alt = `nta-poc-postgres` (chỉ nếu cần share). → *Câu hỏi Q&A.*
2. **Backend = 1 Worker (Hono + Drizzle + Zod)** = single write-boundary; REST CRUD + filter; bearer token. (Học Project-management-system "1 API cho cả dashboard + agent".)
3. **Agent = goclaw**, config split-role (`agent-config/<agent>/` của store-cr-cdp), bộ skill hard-bound `create-task`/`update-task`/`follow-up`; **ghi qua REST/MCP, không SQL thô**; "success proof" gate (chỉ báo lưu khi có id); idempotency + read-back (Airbyte). Tool shape mirror Claude Code Task tools + expand_task của bsmi021.
4. **MCP layer mỏng** bọc REST (Media-planning-system) → agent-writable ngay; bearer-key + scope + AuditLog idempotency (giữ tối giản).
5. **Dashboard** = React+Vite+Tailwind+shadcn/ui; **3 view trên 1 bảng** (List=tanstack-table, Kanban=dnd-kit, Calendar=schedule-x); **URL-searchParams = filter state** (shareable, zero store); quick-add symbol+NLP với live chip; CRUD master data (Người/Dự án/Bộ phận/Label) qua cùng API; optimistic drag.
6. **Status model** = `status_category` (not_started/in_progress/done/cancelled) + `status_label`; UI Todo/Doing/Done + Cancelled; `completed_at` enforced khi done; **`task_events` append-only** ghi mọi đổi trạng thái.
7. **Follow-up agent** = Cloudflare Cron Trigger → quét overdue/stale → Telegram Done/Snooze/Dismiss, escalation cap 2-3, deterministic-first; config (token/chatId/cron) lưu bảng KV `app_settings`.
8. **Data model** (~8 bảng): `tasks` · `projects` · `departments` · `people` · `labels` · `task_labels` · `checklist_items` · `task_events` (+ tùy chọn `task_deps`). Human-id `TASK-2026-NNNN` qua bảng `counters`.
9. **Kỷ luật simple minimalism:** không staging/confirm pipeline, không dual raw+id columns, không RBAC đa role, không asset/social, không multi-API — mọi thứ ngoài PRD phải cập nhật PRD + owner duyệt.

---

## 4. Nguồn

- Source code đọc sâu: `/Users/nta7/NTA_PROJECT/store-cr-cdp` (care-system: `agent-config/care-de/*`, `agent-skills/`, `sql/*`, `discovery/I_skills_fit.md`, `F_project_conventions.md`); `/Users/nta7/NTA_PROJECT/Project-management-system` (`db/schema.sql`, `cloudflare/nta-project-management-api/`, `dashboard/`, `agent/ops-de-agent-flow.md`, `docs/big-session-group-*`); `/Users/nta7/NTA_PROJECT/Media-planning-system` (`prisma/schema.prisma`, `src/server/{d1,mcp,telegram,actions,events,queue}`, `src/components/{tasks,calendar}`, `wrangler.jsonc`).
- Landscape GitHub/web: Vikunja · Plane · Kanboard · Planka · NocoDB · Focalboard · Leantime · tududi · Super Productivity (OSS managers); `ifindev/fullstack-next-cloudflare`, Hono+D1+Drizzle starters, Cloudflare D1 docs (D1 stacks); `@dnd-kit`, `schedule-x`, `@tanstack/react-table`, shadcn/ui (views); Claude Code Task tools, `bsmi021/mcp-task-manager-server`, `abhiz123/todoist-mcp-server`, Airbyte idempotent-writes (agent/MCP); Linear/Notion/Todoist/Things3/TickTick/Height (status & quick-add UX).
- *(Star counts là ước lượng tại thời điểm scan 2026-06-13.)*
