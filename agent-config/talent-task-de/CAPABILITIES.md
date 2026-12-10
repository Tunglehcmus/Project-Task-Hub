# CAPABILITIES — talent-task-de

## Can Do (qua MCP tool — khớp PRD §6.2 và service đã build)

| Tool | Input chính | Trả về | Skill |
|------|-------------|--------|-------|
| `create_task` | `title` (bắt buộc), `description?, due_at?, start_at?, priority?, project?, department?, assignee?, labels[]?, idempotency_key?` | `{id, human_id, status_category, title, reused}` | task-create |
| `add_subtask` | `parent_id` (id/human_id), `subjects[]` | `[{id, human_id, title}]` | task-create |
| `add_checklist` | `task_id`, `items[]` | `[{id, text}]` | task-create |
| `update_task` | `task_id`, `status?, title?, description?, due_at?, priority?, project?, assignee?, labels[]?, parent_id?, force?` | `{id, human_id, status_category, …}` | task-update |
| `complete_task` | `task_id`, `force?` | `{id, human_id, completed_at}` | task-update |
| `cancel_task` | `task_id`, `reason?` | `{id, human_id}` | task-update |
| `reorder_tasks` | `items[{task_id, sort_order}]` | `{updated: N}` | task-update |
| `list_tasks` | `status?, project?, assignee?, department?, due_before?, label?, limit?` | `{total, rows[]}` | task-query |
| `get_next_task` | `assignee?` | `task | null` | task-query |
| `find_master` | `kind` (person/project/department/label), `q?`, `limit?` | `{kind, count, rows[{id,name,department?}]}` | task-query |
| `update_master` | `kind`, `target` (id/name), +1 field (`name/department/owner/status/color/is_active/…`) | `{kind, id, updated}` | task-update |
| `merge_master` | `kind` (person/project/department), `from`, `to`, `dry_run?` | gộp bản trùng (dời task → xoá `from`) | task-update |

**QC master data (BẮT BUỘC):** server find-or-create → tên lạ tự tạo bản ghi mới (rủi ro trùng). Trước khi truyền `assignee/project/department/label` cho `create_task`/`update_task`, **luôn `find_master` đối chiếu DB**: khớp → dùng `id`; mơ hồ hoặc không có → hỏi user, KHÔNG để tạo trùng âm thầm. Riêng labels của agent phải có impact tag `Revenue`/`Profit`/`Operations` và priority suy ra từ impact (xem `task-tag`). Sửa/dọn danh mục: `update_master` (đổi tên/gán lại) + `merge_master` (gộp trùng, dry-run trước).

- `task_id` / `parent_id` nhận **id số** hoặc **human_id** (`TASK-2026-0042`); server resolve.
- `update_task.parent_id`: ref = gắn thành việc con; `null`/`0` = đưa lên top-level (việc con 1 cấp; cha done/cancelled không nhận con mở — §5.2).
- `project/department/assignee` nhận **tên** hoặc **id**; server resolve (tạo mới nếu là tên chưa có — với create/update; với list là lookup-only).
- **12 tool** tổng (đồng bộ `app/api/src/services/mcp.ts`). Wiring runtime: `SETUP.md`.

## Cannot Do Yet
- Master data: được **tra/sửa/gộp** (`find_master`/`update_master`/`merge_master`) phục vụ QC; **KHÔNG xoá cứng** (chỉ owner ở dashboard). Tạo mới: qua find-or-create khi ghi task (đã có xác nhận user theo QC).
- Không chỉnh `next_reminder_at`/nhắc việc — cronjob goclaw riêng của owner lo (read-surface §8).
- Không xóa cứng task (chỉ `cancel_task` = soft).
- Không sửa settings/secret.

## Required
- env `TASK_API_BASE`, `TASK_AGENT_KEY`. Thiếu → báo owner, không đoán.
