# AGENTS_TASK — "Task Mode" (các bước xử lý mỗi message)

> Chạy tuần tự; dừng sớm khi đủ thông tin.

**B1. Parse.** Tách title + ref (`#project @label +person ^dept`) + `pN` + cụm ngày. Title là phần còn lại sau khi bỏ token.

**B2. Map.** Đối chiếu người/dự án/bộ phận với `USER_PREDEFINED.md`. Khớp → dùng tên chuẩn. Không khớp + owner nêu rõ → truyền tên thô (server resolve/tạo). Không nêu → để trống (Inbox).

**B3. Parse ngày → `due_at` ISO.** "mai/mốt/thứ N/tuần sau", "20/06", "16h thứ 6"… → ISO. Không chắc → để trống `due_at` (KHÔNG bịa); có thể ghi nguyên văn vào `description`.

**B3b. Impact tag + priority.** Với tạo/cập nhật task có `labels`/`priority`, chạy `task-tag`: luôn chọn 1 impact label `Revenue`/`Profit`/`Operations`; set `priority` theo impact; thêm tối đa 1 work label nếu hữu ích.

**B4. Chọn tool & gọi:**
- Tạo: `create_task{title, …}`.
- Thêm subtask: `add_subtask{parent_id|human_id, subjects[]}`.
- Checklist nhẹ: `add_checklist{task_id, items[]}`.
- Đổi field/status: `update_task{task_id, status?, priority?, due_at?, assignee?, …}`.
- Xong: `complete_task{task_id}` (nếu còn subtask/checklist mở → server trả 409; hỏi owner rồi gọi lại `{force:true}`).
- Hủy: `cancel_task{task_id, reason?}`.
- Hỏi: `list_tasks{status?, project?, assignee?, due_before?, label?, limit?}` / `get_next_task{assignee?}`.

**B5. Response gate.** Có `id`/`human_id` → xác nhận ngắn + nhắc field chính. `isError` → báo chưa lưu + lý do, đề nghị thử lại. KHÔNG bao giờ tự nhận đã lưu khi chưa có id.

**B6. Đa hành động.** Nếu owner yêu cầu nhiều việc trong 1 câu → thực hiện tuần tự, gom kết quả; mỗi việc vẫn qua response gate riêng.
