# Kế hoạch triển khai — Họp → Chép lời → AI chia task

> Ngày: 2026-12-10 · Trạng thái: **chờ anh duyệt** · Người dùng: anh + mini team 5–7 người
> (PM, MKT, Campaign, Trade MKT, Production, Vận hành)

## 1. Mục tiêu & tiêu chí thành công

Anh ghi âm/ghi hình cuộc họp → bỏ file vào project → gõ 1 lệnh → task đã phân công nằm trên
`https://project-task-hub.pages.dev`, team đăng nhập là thấy việc của mình.

| Tiêu chí | Ngưỡng đạt |
|---|---|
| Thời gian từ file họp 60 phút → task lên bảng | ≤ 15 phút, anh chỉ thao tác 2 lần (gõ lệnh + duyệt) |
| Chạy lại cùng 1 cuộc họp | 0 task trùng (`idempotency_key`) |
| Giao đúng người | ≥ 90% action item, anh chấm ở buổi pilot |
| Không bịa | Mỗi task có trích dẫn câu nói + mốc thời gian trong transcript |
| Chi phí thêm | 0đ (Whisper chạy GPU local, Claude dùng gói Pro sẵn có) |

## 2. Luồng dữ liệu

```
① File họp (.mp3/.mp4)          meetings/inbox/2026-12-10_weekly-mkt.mp4     [máy anh, KHÔNG lên git]
        │  transcribe-audio (faster-whisper GPU, --prompt tên team + thuật ngữ)
        ▼
② Transcript                     meetings/2026-12-10_weekly-mkt/transcript.txt|.srt
        │  meeting-note-refiner + danh bạ team (ai làm vai trò gì)
        ▼
③ Biên bản + action items        minutes.md + actions.json (title, người, bộ phận, hạn, nhãn, trích dẫn)
        │  ⛔ CỔNG DUYỆT: em trình bảng → anh sửa/duyệt trong chat
        ▼
④ Ghi task qua MCP              create_task / add_subtask → D1 project-task-hub (idempotency_key theo họp)
        │  đọc lại bằng list_tasks → biên lai
        ▼
⑤ Team xem                       web: lọc theo người / bộ phận / dự án; biên bản gắn vào comment task
```

Tất cả chạy bằng **1 lệnh trong Claude Code**: `xử lý họp meetings/inbox/<file>` (skill mới
`meeting-to-tasks`, lưu ở `.claude/skills/` của repo).

## 3. Quyết định thiết kế (vì sao nhanh + gọn)

| Vấn đề | Chọn | Lý do |
|---|---|---|
| Chép lời | Skill `transcribe-audio` có sẵn | Miễn phí, offline, 3080 Ti xử lý 60 phút ≈ 1 phút |
| AI xử lý | Claude Code + skill, không dựng agent server | Không tốn hạ tầng; cổng duyệt là chat; Workflow Console cũ (GoClaw/AgentBrain) đã chết, không hồi lại |
| Vai trò team | Dùng bảng **Bộ phận** = vai trò (PM, MKT, Campaign, Trade MKT, Production, Vận hành) | Không đổi schema D1 |
| Hướng dẫn "ai làm gì" | File `meetings/team.md` (gitignored): tên, biệt danh hay gọi trong họp, G-Auth, vai trò, phạm vi việc | Repo PUBLIC → tên người không lên git |
| Lưu file họp & transcript | Thư mục `meetings/` local, gitignored | Repo PUBLIC; dữ liệu họp là nội bộ |
| Team truy cập | 5–7 người vào **allow-list + owner list** (thấy toàn bộ bảng) | Mặc định member chỉ thấy task được share lẻ → quá phiền cho team nhỏ tin cậy |
| Chống trùng | `idempotency_key = mtg-<ngày>-<slug>-<n>` | MCP đã hỗ trợ sẵn |

## 4. Các phase

### P0 — Nền móng (≈ 0,5 ngày)
1. Thêm `meetings/` vào `.gitignore`; tạo `meetings/inbox/`, `meetings/team.md` (mẫu).
2. Anh gửi danh sách team: tên · G-Auth username · vai trò · phạm vi việc.
3. Cập nhật `wrangler.jsonc`: `GAUTH_ALLOWED_USERS` + `OWNER_GAUTH_PRINCIPAL_IDS` = 5–7 username → deploy.
4. Tạo master data qua MCP: 6 bộ phận (vai trò), 5–7 người (gắn bộ phận), dự án đang chạy.
5. Nối Claude Code vào MCP: `claude mcp add --scope user --transport http project-task-hub https://project-task-hub.pages.dev/api/mcp/v1/http --header "Authorization: Bearer ${PROJECT_TASK_HUB_KEY}"` — **anh tự lưu key** vào env `PROJECT_TASK_HUB_KEY`.
   - Verify: `claude mcp list` thấy ✓ connected; gọi `find_master kind=person` ra đúng team.

### P1 — Skill `meeting-to-tasks` + pilot (≈ 1 ngày)
1. Viết skill: chép lời (gọi `transcribe.py`, `--lang vi`, `--prompt` lấy từ `team.md` + tên dự án/sản phẩm) → refine → trích action item → cổng duyệt → ghi MCP → đọc lại → biên lai `meetings/<id>/receipt.md`.
2. Luật giao việc trong skill: chỉ giao khi transcript **nói rõ tên/vai trò**; không rõ → để trống người + đánh dấu "cần anh chốt", không đoán.
3. Mỗi task: 1 nhãn tác động (Revenue/Profit/Operations), hạn chỉ khi được nói, mô tả kèm trích dẫn + mốc `mm:ss`.
4. **Pilot với 1 cuộc họp thật** → đo 5 tiêu chí ở §1 → chỉnh `--prompt`, luật giao việc.

### P2 — Đưa team dùng (≈ 0,5 ngày)
1. Handover 1 trang cho team: đăng nhập, lọc "việc của tôi", đổi trạng thái, comment.
2. Biên bản họp gắn vào comment task cha "Họp <ngày> — <tên>" (subtask = action items) để team đọc ngữ cảnh.

### P3 — Tuỳ chọn, làm khi P0–P2 chạy ổn
- Nhắc việc LARK/Telegram cho người được giao (cron Worker).
- Tách người nói (diarization, pyannote) nếu nhận diện qua tên gọi không đủ.
- Lưu file họp lên R2 private thay vì chỉ local; chạy từ laptop "PC Admin".
- Tự động quét `meetings/inbox/` theo lịch.

## 5. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Whisper tiếng Việt chưa test trên ghi âm họp thật (nhiều người nói chen, tiếng ồn) | Pilot P1 đo trước; `--prompt` tên người + thuật ngữ; đổi `large-v3` nếu cần |
| Whisper không biết ai đang nói | Giao việc dựa trên tên được gọi trong câu ("Nam lo banner") + vai trò trong `team.md`; không rõ → hỏi anh |
| AI giao sai / bịa hạn | Cổng duyệt bắt buộc; trích dẫn từng task |
| Lộ dữ liệu họp vì repo PUBLIC | `meetings/` gitignored + kiểm `git check-ignore` trong skill trước mỗi lần chạy |
| Hạn mức Claude Pro | Họp 60 phút ≈ 10–15k token transcript; chỉ refine 1 lượt |
| 5–7 người cùng là owner → ai cũng sửa/xoá được mọi task | Chấp nhận cho team nhỏ tin cậy; lịch sử `task_events` lưu dấu vết |

## 6. Checklist "deploy lên môi trường GEARVN sau"
- [ ] env / secret đúng môi trường (account pcuranus, key MCP riêng cho từng máy)
- [ ] credentials: không nhầm hạ tầng cũ `talent-task.*`
- [ ] monitoring: Worker observability + biên lai mỗi lần chạy họp
- [ ] rollback: `wrangler d1 time-travel` cho D1; revert commit cho code
- [ ] handover doc 1 trang cho team
