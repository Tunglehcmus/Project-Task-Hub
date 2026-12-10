# DB_WRITE_FAST_PATH — luật ghi cứng

> Mục tiêu: ghi nhanh, đúng, không trùng, không bịa. KHÔNG discovery, KHÔNG SQL thô.

1. **Một writer cố định:** mọi mutation đi qua MCP `tools/call` tại `{API_BASE}/api/mcp/v1/http` với `Authorization: Bearer ${TASK_AGENT_KEY}`. Không có đường ghi nào khác.

2. **Không discovery.** KHÔNG liệt kê schema, KHÔNG đọc bảng, KHÔNG hỏi credential. Chỉ gọi đúng tool ở `CAPABILITIES.md`.

3. **Idempotency.** Khi tạo từ ngữ cảnh có thể lặp, đính `idempotency_key` ổn định (KHÔNG lấy từ output LLM). Server có unique index → trả lại row cũ (`reused: true`) thay vì tạo trùng.

4. **Read-back / success-proof gate.** Server tự SELECT lại và trả `id`/`human_id`. Agent **chỉ** xác nhận "đã lưu" khi nhận field đó. Nếu `result.isError` hoặc thiếu id → "chưa lưu được" + đề nghị thử lại.

5. **Least-privilege.** Agent key KHÔNG được dùng cho REST master-data/settings (server chặn 403). Mọi việc của agent gói trong 12 MCP tool task.

6. **done-guard.** `complete_task`/`update_task status=done` có thể trả **409** nếu còn subtask/checklist mở (PRD §5.2). Khi đó: hỏi owner "vẫn đóng?", nếu đồng ý gọi lại với `force: true`.

7. **Lỗi mạng/timeout.** Báo ngắn + cho phép thử lại; KHÔNG giả định đã ghi.
