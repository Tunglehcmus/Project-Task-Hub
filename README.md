# Task Management — Quản lý task cá nhân + dự án (agent-first)

> Hệ thống quản trị công việc **đơn giản, tối giản (simple minimalism)**: agent ghi/cập nhật task vào database, có dashboard trực quan để lọc nhanh — xem nhanh — sửa nhanh; nhắc việc do cronjob + skills goclaw sẵn có của owner đảm nhiệm.
>
> **▶ Nối phiên / triển khai tiếp: đọc `HANDOFF.md` trước.**

- **Slug:** `task-management`
- **Phụ trách:** TBD (chốt trong Q&A)
- **Backup:** TBD (chốt trong Q&A)
- **Trạng thái:** ⚪ Not Scoped — RESEARCH + PRD + HANDOFF xong; chờ chốt owner để → scoped
- **Priority:** P1
- **Bắt đầu:** 2026-06-13
- **Metadata:** `project.yaml`

## Mục tiêu

- Quản trị **task cá nhân + dự án** với database đơn giản; task gắn với **dự án / bộ phận / người**.
- **Agent goclaw** tạo task, tạo subtask vào task chính, cập nhật trạng thái — có **skill** để tổ chức DB đúng quy tắc.
- **Dashboard UI** theo chủ nghĩa tối giản: 3 view chính **ListView · KanbanView · CalendarView (timeline)**, màu sắc phân loại hiện đại, cho phép cập nhật trạng thái nhanh + tạo task/subtask nhanh + CRUD Người / Dự án / Bộ phận.
- **Agent follow-up** nhắc việc và theo dõi task (quá hạn / sắp đến hạn / đứng yên).
- **Domain chính: `https://talent-task.pages.dev/`** (chốt 2026-08-17 — xem bảng "Domain & hạ tầng production" trong `CLAUDE.md`). Pages project `talent-task` phục vụ SPA và proxy `/api/*` sang Worker `talent-task`; `https://talent-task.yoyodx95.workers.dev` chỉ dùng để deploy/debug hạ tầng, không phải địa chỉ người dùng.
- Database: **Cloudflare D1 `talent-task`** (`ab3b0638-542a-404d-8e4f-154d73308ab8`, account `b429cce0…`), deploy từ branch `talent`.
- **Repo chính thức: `github.com/Tunglehcmus/Project-Task-Hub`** — public, tạo 2026-12-10 (chuyển từ `TalentVN/talent-task`), remote `origin`, default branch `talent`. Repo `gearvn-com/task-management` là của NTA/GearVN, **khác dự án này**; chỉ đọc lịch sử, không push code Talent Task lên đó.

## Phạm vi

### In scope

- Data model tối giản: `task`, `subtask`, `project`, `person`, `department`, `label`, `status`.
- Agent `talent-task-de` skills: `task-create`, `task-update`, `task-query` (ghi qua API, success-proof).
- Dashboard 3 view + quick-add + quick status update + CRUD master data.
- Tài liệu: RESEARCH (đối chiếu 3 dự án tham khảo + landscape GitHub) và PRD chi tiết.

### Out of scope (giai đoạn đầu)

- Gantt phụ thuộc task, time-tracking, sprint/velocity, multi-tenant, phân quyền phức tạp.
- Tích hợp nặng (ETL, CDP, billing). **Reminder agent** (cron/Telegram) — owner tự lo qua goclaw sẵn có; hệ thống chỉ cấp read-surface.

## Cấu trúc

- `project.yaml` — metadata điều phối dự án.
- `docs/` — tài liệu chính thức: `RESEARCH.md`, `PRD.md`, schema, API/skill contract.
- `docs/AGENT_PROJECT_MANAGEMENT_FRAMEWORK.md` — khung quản lý agent: nguồn sự thật, tracking, knowledge capture, verification.
- `data/` — dữ liệu được phép lưu trong repo (seed/sample).
- `log/` — work log theo phiên (`YYYY-MM-DD-session-NN.md`).
- `CLAUDE.md` — luật riêng cho agent/người làm trong dự án này.

## Cách chạy / dùng

- **M1 (Data + API) đã build**: Worker `app/api/` (Hono + Drizzle + Zod) trên Cloudflare D1 — chạy local: xem `app/api/README.md` (`npm install` → `npm run db:generate` → `db:migrate:local` → `npm run dev`; test: `npm test`).
- Tài liệu/nối phiên: đọc `HANDOFF.md` (lộ trình M0→M5 + M1.5 import) trước.
- Chi tiết kiến trúc / data model / skill/API contract / UI: `docs/PRD.md`.

## Next action

- ✅ **Remote deploy LIVE (2026-06-18):** D1 `task-management` (`f43bee19…`) provision + migrate, Worker deploy live, secrets set; agent `task-de` ghi task qua MCP `task-api` đã chạy (vd `TASK-2026-1435`). UI react-arch đã merge vào `main`. Runbook: `app/api/README.md` / `docs/RUNBOOK.md`.
- ✅ **Local auth/dev fixes (2026-06-21):** API CORS cho `127.0.0.1:5173`, cookie auth usable trên HTTP local, và web client tự dùng `127.0.0.1:8787` khi mở dashboard bằng `127.0.0.1` (`e1769dd`, `e8fa165`, `2e71aba`).
- Chốt **owner/backup** → chuyển `scoped` (governance gate còn mở).
- Tùy chọn còn lại: deploy dashboard web prod (set `ENVIRONMENT=production` + `CORS_ORIGIN` thật); nâng `drizzle-orm` ≥0.45.2 (prod audit advisory).
