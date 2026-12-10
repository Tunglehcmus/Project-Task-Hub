# Docs — Task Management

Thư mục này chứa tài liệu chính thức của dự án con.

## Nên đặt ở đây

- Đặc tả sản phẩm (PRD), nghiên cứu tham khảo (RESEARCH), schema, API/skill spec.
- Tài liệu nguồn cần đọc trước khi thiết kế/triển khai.
- Decision đã chốt và được dùng làm reference.

## Không đặt ở đây

- Bản nháp phân tích chưa chốt: đặt trong `_working/`.
- Dữ liệu raw hoặc export: đặt trong `data/`.
- Credential/PII/file lương: không commit.

## Index

| File | Mục đích | Owner | Cập nhật |
|------|----------|-------|----------|
| `RESEARCH.md` | Nghiên cứu: đối chiếu 3 dự án tham khảo (goclaw store-cr-cdp, Project-management-system, Media-planning-system) + landscape repo GitHub phổ biến; khuyến nghị stack | Agent | 2026-06-13 |
| `PRD.md` | Đặc tả chi tiết: mục tiêu, persona, data model, agent skill/API contract, UI 3 view, status model, follow-up agent, tech stack, lộ trình (M0–M5, có trạng thái) | Agent | 2026-06-13 |
| `RUNBOOK.md` | Vận hành: deploy, backup/restore (D1 Time Travel), rotate secret, quan sát | Agent | 2026-06-13 |
| `AGENT_PROJECT_MANAGEMENT_FRAMEWORK.md` | Khung quản lý chuẩn cho agent: source-of-truth ladder, tracking model, knowledge capture, verification matrix | Agent | 2026-06-21 |
| `HUONG-DAN-SU-DUNG.md` | **Non-tech**: luồng quy trình (mermaid) + cách dùng dashboard. Bản tương tác = tab **Hướng dẫn** (`/guide`) trong dashboard | Agent | 2026-06-13 |
| `ARCHITECTURE.md` | **Cho dev** (mermaid): sơ đồ hệ thống, ER data model, đường ghi (write path), bản đồ repo | Agent | 2026-06-13 |
| `INTEGRATIONS.md` | **Bài học vận hành**: G-Auth, Cloudflare deploy, UI layout, 2 MCP (task vs goclaw admin), checklist verify và các lỗi dễ lặp lại | Agent | 2026-06-14 |
| `UI_DESIGN_STANDARD.md` | **Bộ chuẩn UI**: nguyên tắc owner-speed, title-first, dropdown searchable, identity tag màu cho Dự án/Người/Bộ phận, layout responsive và checklist verify | Agent | 2026-07-05 |
| `TASK_SHARING_IMPLEMENTATION_PLAN.md` | Kiến trúc, contract, lộ trình triển khai và bằng chứng audit/QC tính năng chia sẻ task/subtask nội bộ trên Talent Task | Agent | 2026-07-10 |

## Code đã build (xem README riêng mỗi phần)

| Path | Nội dung |
|------|----------|
| `app/api/` | Worker API (Hono+Drizzle+Zod) — M1, `app/api/README.md` |
| `app/api/tools/` | Importer `TASKS.md` (dry-run) + seeder — M1.5 |
| `app/web/` | Dashboard React (List/Kanban/Calendar) — M2+M4, `app/web/README.md` |
| `agent-config/talent-task-de/`, `skills/` | Agent goclaw split-role config + skills — M3 |
