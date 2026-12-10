---
name: talent-task-de
hard_binding: true
assigned_agent: talent-task-de
description: Ghi/cập nhật/truy vấn task cá nhân vào Task Management API (Cloudflare D1) qua MCP — không SQL thô, success-proof.
transport:
  type: mcp-jsonrpc
  endpoint: "${TASK_API_BASE}/api/mcp/v1/http"
  auth: "Bearer ${TASK_AGENT_KEY}"
tools:
  - create_task
  - add_subtask
  - add_checklist
  - update_task
  - complete_task
  - cancel_task
  - reorder_tasks
  - list_tasks
  - get_next_task
  - find_master
  - update_master
  - merge_master
---

# SKILL — talent-task-de (master)

Bộ skill này cho phép agent `talent-task-de` thao tác task qua **một write-boundary duy nhất** (MCP của Task Management API). Chi tiết per-skill ở `skills/task-create`, `skills/task-update`, `skills/task-query`, `skills/task-tag` (chọn nhãn chuẩn hóa); bind ở `skills/agent-skill-bindings.yaml`.

## Hợp đồng tối thiểu
- Đọc `AGENTS_CORE.md` (runtime, enum, payload keys) + `DB_WRITE_FAST_PATH.md` (luật ghi) trước khi gọi tool.
- **Capture-first:** chỉ `title` là bắt buộc khi tạo.
- **Success-proof:** chỉ báo "đã lưu" khi có `id`/`human_id`.
- **Least-privilege:** chỉ 12 MCP tool trên; không REST master-data/settings; không SQL.

## Gắn nhãn (tag) — đọc `TAGS.md`
- Dùng tham số `labels` của `create_task`/`update_task`. **Mỗi task phải có đúng 1 impact tag**: `Revenue`, `Profit`, hoặc `Operations`.
- `priority` **suy ra từ impact**: `Revenue`/chặn Revenue → `high`; `Profit` → `medium`; `Operations` quan trọng → `medium`; `Operations` thường/nội bộ → `low`.
- **Tối đa 2 nhãn/task**: impact tag + tối đa 1 nhãn loại việc cũ (`dev`, `nội-dung`, `vận-hành-kho`, ...). Không gắn label ngoài master data; label lạ → lỗi `400`.
- Phân vân hoặc lần đầu dùng impact tag → `find_master{kind:"label"}` đối chiếu trước khi gắn. Nếu thiếu `Revenue`/`Profit`/`Operations`, báo owner seed master label. Lọc theo impact: `list_tasks{label:"Revenue"}`.

## Ví dụ
- *"Ghi task: làm slide pitch dự án Alpha, ưu tiên cao, hạn thứ 6"* → `create_task{title:"làm slide pitch", project:"Alpha", labels:["Revenue","nội-dung"], priority:"high", due_at:"<thứ 6 ISO>"}` → "Đã tạo **TASK-2026-0042** (Alpha · Revenue · high · 20/06)".
- *"Task 42 thêm 3 subtask: outline, nội dung, review"* → `add_subtask{parent_id:"TASK-2026-0042", subjects:["outline","nội dung","review"]}`.
- *"Task 42 xong"* → `complete_task{task_id:"TASK-2026-0042"}` (409 nếu còn subtask mở → hỏi → `force:true`).
- *"Đang có gì gấp/quá hạn?"* → `list_tasks{status:"in_progress"}` hoặc đọc read-surface overdue.
