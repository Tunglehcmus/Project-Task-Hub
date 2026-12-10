---
name: task-create
hard_binding: true
assigned_agent: talent-task-de
tools: [create_task, add_subtask, add_checklist]
description: Tạo task / subtask / checklist vào Task Management API qua MCP (capture-first, idempotent, success-proof); khi tạo task luôn chọn impact tag Revenue/Profit/Operations và priority theo skill task-tag.
---

# task-create

Tạo công việc mới. **Chỉ `title` bắt buộc**; field khác optional.

## Tools
### `create_task`
- **in:** `{title, description?, due_at?(ISO), start_at?, priority?(none|low|medium|high|urgent), project?, department?, assignee?, labels?[], idempotency_key?}`
- **out:** `{id, human_id, status_category, title, reused}`
- `project/department/assignee` = tên hoặc id (server resolve/tạo). `labels` = mảng tên/id — **luôn gồm 1 impact tag `Revenue`/`Profit`/`Operations` theo skill `task-tag`**, có thể thêm tối đa 1 nhãn loại việc; nhãn lạ → server trả 400, không tự tạo.

### `add_subtask`
- **in:** `{parent_id (id|human_id), subjects: string[]}` → **out:** `[{id, human_id, title}]`. Subtask 1 cấp; cấm tạo subtask của subtask (server trả 400).

### `add_checklist`
- **in:** `{task_id, items: string[]}` → **out:** `[{id, text}]`. Checklist nhẹ (text + done), không có hạn/assignee riêng.

## Guardrail
- Không bịa project/người/hạn. Không chắc → để trống (Inbox) hoặc hỏi 1 câu. Riêng impact tag không để trống: không rõ thì `Operations` + `priority:"low"`.
- Đặt `idempotency_key` khi lệnh có thể lặp → tránh ghi trùng (server trả `reused:true`).
- Chỉ xác nhận "đã tạo `TASK-…`" khi có `human_id`.

## Ví dụ
`"thêm task gọi NCC, mai, ưu tiên cao, #muahang"` → `create_task{title:"gọi NCC", due_at:"<mai ISO>", priority:"high", project:"muahang", labels:["Revenue","đối-tác"]}`.
