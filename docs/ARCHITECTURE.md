# Kiến trúc kỹ thuật — Task Management

> Tài liệu cho **dev**. Bổ trợ PRD §3–§7 (đặc tả) + RESEARCH (lý do chọn). Mã nguồn: `app/api` (Worker), `app/web` (dashboard), `agent-config`+`skills` (agent goclaw).

---

## 1. Sơ đồ hệ thống (component)

3 loại client → **một write-boundary** (Worker) → Cloudflare D1. Phân quyền: dashboard dùng `TASK_API_TOKEN` (owner), agent/cron dùng `TASK_AGENT_KEY` (least-privilege, chỉ task + read-surface, không master-data/settings).

```mermaid
flowchart LR
  subgraph clients["Clients"]
    WEB["Dashboard SPA<br/>React+Vite (app/web)"]
    AG["Agent talent-task-de<br/>(goclaw + MCP)"]
    CRON["Cron goclaw owner<br/>(read-surface)"]
  end

  subgraph worker["Cloudflare Worker — app/api (Hono)"]
    direction TB
    MW["middleware<br/>CORS · auth (owner|agent) · per-request Drizzle"]
    RT["routes/<br/>tasks · checklist · masterdata · meta · mcp"]
    SV["services/ — SINGLE write-boundary<br/>tasks · masterdata · task-view · summary · settings · mcp"]
    LB["lib/<br/>ids (counters) · events · response · errors"]
    MW --> RT --> SV --> LB
  end

  DB[("Cloudflare D1<br/>SQLite · 10 bảng")]

  WEB -- "REST + Bearer TASK_API_TOKEN" --> MW
  AG  -- "MCP JSON-RPC + Bearer TASK_AGENT_KEY" --> MW
  CRON -- "GET ?filter=overdue|stale" --> MW
  SV -- "Drizzle (batch khi cần)" --> DB
  RT -. "mcp/* map 1-1 sang services" .-> SV
```

**Nguyên tắc:** mọi write (dashboard + agent) đi qua `services/` → read-back + ghi `task_events` + idempotency. Không client nào chạy SQL thô.

---

## 2. Data model (D1 / SQLite — `app/api/src/db/schema.ts`)

```mermaid
erDiagram
  departments ||--o{ people : "has"
  departments ||--o{ projects : "owns"
  departments ||--o{ tasks : "(optional)"
  people ||--o{ projects : "owner"
  people ||--o{ tasks : "assignee"
  projects ||--o{ tasks : "contains"
  tasks ||--o{ tasks : "parent_task_id (subtask 1 cấp)"
  tasks ||--o{ checklist_items : "has"
  tasks ||--o{ task_events : "audit (append-only)"
  tasks }o--o{ labels : "task_labels (N-N)"

  tasks {
    int id PK
    text human_id "TASK-2026-NNNN (unique)"
    text title
    text status_category "CHECK not_started|in_progress|done|cancelled"
    text priority "CHECK none..urgent"
    int project_id FK
    int assignee_id FK
    text owner_raw "giữ text gốc khi import"
    text due_at "ISO; so sánh qua datetime()"
    text due_text "deadline fuzzy"
    text idempotency_key "partial unique idx"
    text completed_at "CHECK done => NOT NULL"
  }
  counters { text key PK "task:2026 → TASK-2026-NNNN" }
  app_settings { text key PK }
```

Index: `status_category, due_at, assignee_id, project_id, parent_task_id, next_reminder_at` + unique `human_id`, `name` (departments/people/projects/labels), partial unique `idempotency_key`.

---

## 3. Đường ghi (write path) — ví dụ tạo task

Thể hiện guardrail PRD §6.3: validate → resolve ref → human-id atomic → insert → **read-back** → event; idempotency chống ghi trùng.

```mermaid
sequenceDiagram
  participant C as Client (web/agent)
  participant R as route (zValidator)
  participant S as services/tasks.createTask
  participant MD as masterdata.resolve*
  participant DB as D1

  C->>R: POST /api/tasks  (Bearer)
  R->>R: Zod validate body
  R->>S: createTask(actor, input)
  alt có idempotency_key & đã tồn tại
    S->>DB: SELECT by idempotency_key
    DB-->>S: row cũ
    S-->>C: 200 { reused:true }
  else tạo mới
    S->>MD: resolve project/department/assignee/labels (theo tên|id)
    S->>DB: UPSERT counters RETURNING value  (human-id atomic)
    S->>DB: INSERT task  (catch UNIQUE → re-select nếu đua idempotency)
    S->>DB: INSERT task_labels + task_events('created')
    S->>DB: SELECT task_view (read-back)
    DB-->>S: task đã ghi (+ human_id)
    S-->>C: 201 { id, human_id, ... }
  end
```

D1 không có interactive transaction → human-id sinh bằng **1 câu UPSERT-RETURNING atomic**; nhóm ghi phụ thuộc dùng tuần tự + `db.batch()` khi an toàn (HANDOFF §5).

---

## 4. Bản đồ repo

```mermaid
flowchart TD
  ROOT["task-management/"]
  ROOT --> DOCS["docs/<br/>PRD · RESEARCH · RUNBOOK · ARCHITECTURE · HUONG-DAN"]
  ROOT --> API["app/api/<br/>Worker: src/{db,lib,services,routes,validators} · migrations · seed · test"]
  ROOT --> WEB["app/web/<br/>SPA: src/{lib,services,hooks,sections,components} · test"]
  ROOT --> AGENT["agent-config/talent-task-de/<br/>IDENTITY·SOUL·AGENTS_*·CAPABILITIES·SKILL·DB_WRITE_FAST_PATH·USER_PREDEFINED"]
  ROOT --> SKILLS["skills/<br/>task-create · task-update · task-query · agent-skill-bindings.yaml"]
  ROOT --> TOOLS["app/api/tools/<br/>import-tasks.mjs (dry-run) · seed-import.mjs"]
  API -. "MCP 12 tool" .-> AGENT
  WEB -. "REST" .-> API
```

**Stack:** Cloudflare D1 · Worker (Hono + Drizzle + Zod) + MCP JSON-RPC · React+Vite+TS+Tailwind v4+React Query+@tanstack/react-table+@dnd-kit + mermaid (tab Hướng dẫn, lazy) · agent goclaw split-role.

**Verify đã chạy:** API `tsc` + 25 vitest (D1 local thật); Web `tsc` + 11 vitest + `vite build` + live-render (List/Kanban/Calendar/Guide). Chi tiết: `_working/2026-06-13_*.md`.
