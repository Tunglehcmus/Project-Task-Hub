---
name: task-query
hard_binding: true
assigned_agent: talent-task-de
tools: [list_tasks, get_next_task]
description: Truy vấn / lọc task qua MCP (read rẻ cho "đang có gì gấp", "task của X", follow-up).
---

# task-query

Đọc task để trả lời câu hỏi của owner. Read-only.

## Tools
### `list_tasks`
- **in:** `{status?, project?, assignee?, department?, due_before?(ISO), label?, limit?}`
  - `status` = 1 hoặc nhiều category cách nhau dấu phẩy (`not_started,in_progress`). Sai category → server 400.
  - `project/assignee/department` = tên hoặc id (lookup-only; tên không tồn tại → 0 kết quả, không tạo mới).
  - `limit` clamp 1–500 (mặc định 50).
- **out:** `{total, rows: [{id, human_id, title, status_category, priority, due_at, project_name, assignee_name}]}`

### `get_next_task`
- **in:** `{assignee?}` → **out:** task ưu tiên cao nhất chưa done (priority desc, due asc) hoặc `null`.

## Mẫu câu → tool
- "đang có gì gấp / quá hạn?" → `list_tasks{status:"in_progress"}` rồi lọc due, hoặc dùng read-surface overdue của API (`GET /api/tasks?filter=overdue`).
- "task của Việt tuần này" → `list_tasks{assignee:"Việt", due_before:"<cuối tuần ISO>"}`.
- "việc tiếp theo nên làm?" → `get_next_task{}`.

## Guardrail
- Trả số liệu/danh sách trung thực từ kết quả tool; không bịa thêm task không có trong `rows`.
- Danh sách dài → tóm tắt + nêu vài human_id tiêu biểu.
