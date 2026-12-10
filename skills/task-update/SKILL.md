---
name: task-update
hard_binding: true
assigned_agent: talent-task-de
tools: [update_task, complete_task, cancel_task, reorder_tasks]
description: Cập nhật field / đổi trạng thái / đóng / hủy / chuyển cấp / sắp xếp task qua MCP (patch-by-id, ghi event, done-guard); khi sửa labels/priority phải giữ impact tag Revenue/Profit/Operations và priority suy ra từ impact theo task-tag.
---

# task-update

Sửa task hiện hữu. Định danh bằng `task_id` (id số) hoặc `human_id` (`TASK-2026-0042`).

## Tools
### `update_task`
- **in:** `{task_id, status?(not_started|in_progress|done|cancelled), title?, description?, due_at?, priority?, project?, assignee?, labels?[], force?}`
- **out:** `{id, human_id, status_category, …}`
- **Patch-by-id:** chỉ field được truyền mới đổi (không rewrite cả task). `labels` truyền là **thay TOÀN BỘ nhãn** (`[]` = xóa hết) — nếu sửa labels thì luôn giữ đúng 1 impact tag `Revenue`/`Profit`/`Operations` + tối đa 1 nhãn loại việc theo skill `task-tag` (nhãn lạ → 400).
- Đổi sang `done` → server set `completed_at` + ghi `task_events`. Rời `done` → xóa `completed_at`.

### `complete_task`
- **in:** `{task_id, force?}` → **out:** `{id, human_id, completed_at}`. Đánh dấu xong.

### `cancel_task`
- **in:** `{task_id, reason?}` → **out:** `{id, human_id}`. Soft-cancel (không xóa cứng).

### `update_task` — chuyển cấp (reparent)
- `parent_id` (id|human_id) = gắn task thành **việc con** của task đó; `parent_id: null` (hoặc `0`) = đưa lên **top-level**.
- Guard: việc con 1 cấp (cha phải là root); task đang có con không thể tự làm con; cha `done/cancelled` không nhận con đang mở (§5.2).

### `reorder_tasks`
- **in:** `{items: [{task_id, sort_order}]}` → **out:** `{updated: N}`. Đặt thứ tự thủ công (sort_order nhỏ hiện trước). Hiếm dùng qua chat — chủ yếu là thao tác kéo-thả trên dashboard.

## Guardrail
- **done-guard (PRD §5.2):** nếu còn subtask/checklist mở, `complete_task`/`update_task status=done` trả **409**. → hỏi owner "vẫn đóng?", đồng ý thì gọi lại `{force:true}`.
- Mọi đổi trạng thái server tự ghi 1 `task_events` (old→new, actor=agent). Không cần agent tự log.
- Chỉ xác nhận khi tool trả `id`/`human_id`; `isError` → "chưa cập nhật được".

## Ví dụ
`"task 42 chuyển doing"` → `update_task{task_id:"TASK-2026-0042", status:"in_progress"}`.
`"hủy task 50, trùng việc"` → `cancel_task{task_id:50, reason:"trùng việc"}`.
