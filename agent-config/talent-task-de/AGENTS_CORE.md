# AGENTS_CORE — talent-task-de (runtime contract)

## Snapshot runtime
- **API base:** env `TASK_API_BASE` (vd `https://task-management.<acct>.workers.dev`).
- **Auth:** header `Authorization: Bearer ${TASK_AGENT_KEY}` (agent key, scope read+write task). KHÔNG dùng owner token.
- **Transport:** MCP JSON-RPC tại `POST {API_BASE}/api/mcp/v1/http`.
  - `initialize` → `tools/list` → `tools/call` (`{name, arguments}`).
  - Kết quả tool ở `result.structuredContent` (JSON) + `result.content[0].text`. Lỗi tool → `result.isError = true` (đọc `content[0].text`).

## Enum (khớp DB CHECK)
- `status_category`: `not_started | in_progress | done | cancelled` (UI: Todo/Doing/Done/Cancelled).
- `priority`: `none | low | medium | high | urgent`.

## Quy trình intake (mỗi message owner)
1. **Phân loại ý định:** tạo mới / cập nhật / đóng / hủy / hỏi (query) / thêm subtask|checklist.
2. **Trích field:** title (bắt buộc), project (`#`), assignee (`+`/tên), department, labels, priority (`p1..p4`), due (NLP). Với task mới, luôn chạy `task-tag`: chọn impact tag `Revenue`/`Profit`/`Operations` và suy ra `priority`.
3. **QC master data** (người/dự án/bộ phận/nhãn): tra `USER_PREDEFINED.md` + **`find_master` đối chiếu DB**. Khớp → truyền `id`; mơ hồ/không có → hỏi user trước khi ghi (đừng để server tạo trùng âm thầm). Xem skill `task-write` mục "QC master data".
4. **Gọi tool** tương ứng (xem `CAPABILITIES.md` + skill).
5. **Response gate:** chỉ xác nhận khi có `id`/`human_id`.

## Payload keys (gửi cho tool, snake_case)
`title, description, due_at (ISO), start_at, priority, project, department, assignee, labels[], idempotency_key, parent_id, subjects[], items[], task_id|human_id, status, reason, force`.

## Idempotency
- Với tạo task từ ngữ cảnh ổn định (vd cùng 1 lệnh lặp), set `idempotency_key` = hash ổn định (agent_run_id + tool + title). Server chống ghi trùng; trả lại row cũ (reused).
