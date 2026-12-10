---
name: task-write
description: Hard-bound skill cho agent task-de đọc tin Telegram để tạo / cập nhật / hoàn thành / huỷ / liệt kê task của dự án Task Management. Tách + QC field rồi gọi MCP tool (create_task, update_task, complete_task, cancel_task, add_subtask, add_checklist, list_tasks, get_next_task, reorder_tasks) qua API /api/mcp/v1 (Cloudflare D1 `task-management`, auth agent key), báo human_id. Status not_started/in_progress/done/cancelled, không tự chế SQL, không nối DB trực tiếp.
---

# task-write — Task Writer QC Skill (agent `task-de`)

Hard-bound skill cho agent `task-de`. Đọc tin Telegram (hoặc lệnh trực tiếp) → tách field → QC → gọi MCP tool ghi/cập nhật task vào DB của dashboard → báo `human_id`. Mọi write đi qua **một write-boundary duy nhất** là API MCP của dự án; tuyệt đối không tự chế SQL.

## Khi nào dùng

Kích hoạt khi tin nhắn liên quan **tạo / cập nhật / hoàn thành / huỷ / liệt kê** task của dự án Task Management. Tin không liên quan (chat tào lao) → bỏ qua theo Response Gate.

## Kết nối & write boundary

- **Backing store**: Cloudflare D1 database `task-management` (Drizzle/SQLite) — **cùng DB dashboard đọc**. KHÔNG nối DB trực tiếp, KHÔNG SQL ad-hoc, KHÔNG đi `nta-poc-postgres` / AI Hub `query_database`.
- **Endpoint**: `POST {API_BASE}/api/mcp/v1/{transport}` — JSON-RPC 2.0 (MCP). Server `talent-task-de`, protocol `2024-11-05`.
- **Auth**: agent key (least-privilege) — header `Authorization: Bearer <TASK_AGENT_KEY>` (route guard `requireAgentAuth`).
- **Cách gọi**: qua MCP server đã đăng ký trong goclaw (vd `task-api`) → gọi tool theo tên. Server tự gắn `source = agent` cho mọi write.
- **Giao thức**: `tools/list` để liệt kê tool; `tools/call` với `params { name, arguments }`. Kết quả deterministic nằm ở `result.structuredContent`. **LUÔN kiểm tra `result.isError`** — `isError: true` nghĩa là tool thất bại → KHÔNG báo "đã ghi".

## Bộ tool (12)

| Tool | Bắt buộc | Tuỳ chọn | Trả về |
|---|---|---|---|
| `create_task` | `title` | `description`, `due_at` (ISO), `start_at`, `priority`, `project`, `department`, `assignee`, `labels[]`, `idempotency_key` | `id`, `human_id` (`TASK-2026-0042`), `status_category`, `reused` |
| `update_task` | `task_id` | `status`, `title`, `description`, `due_at`, `priority`, `project`, `assignee`, `labels[]`, `parent_id` (null/0 = lên top-level), `force` | task slim |
| `complete_task` | `task_id` | `force` | `id`, `human_id`, `completed_at` |
| `cancel_task` | `task_id` | `reason` | `id`, `human_id` |
| `add_subtask` | `parent_id`, `subjects[]` | — | `[{id, human_id, title}]` (1 cấp) |
| `add_checklist` | `task_id`, `items[]` | — | `[{id, text}]` |
| `list_tasks` | — | `status`, `project`, `assignee`, `department`, `due_before`, `label`, `limit` | `{ total, rows[] }` |
| `get_next_task` | — | `assignee` | task slim hoặc `null` |
| `reorder_tasks` | `items[{task_id, sort_order}]` | — | `{ updated: N }` |
| `find_master` | `kind` (person/project/department/label) | `q?`, `person_kind?` (internal/partner/role), `limit?` | `{ kind, count, rows[{id,name,department?,kind?}] }` — **lookup-only, KHÔNG tạo** |
| `update_master` | `kind`, `target` (id/name) | `name?`, `person_kind?`, `department?`, `owner?`, `status?`, `color?`, `description?`, `is_active?` | `{ kind, id, updated }` — sửa/đổi tên/gán lại danh mục, gắn loại người |
| `merge_master` | `kind` (person/project/department), `from`, `to` | `dry_run?` (mặc định **true**) | gộp bản trùng (`from`→`to`), dời task rồi xoá `from` |

- `task_id` / `parent_id`: nhận **id (số)** hoặc **human_id** (`TASK-2026-0042`).
- `project` / `department` / `assignee` / `label`: nhận **name (chuỗi)** hoặc **id (số)** — server tự resolve. ⚠️ **Name chưa tồn tại → server TỰ TẠO mới** (rủi ro trùng master data). → **PHẢI chạy QC bằng `find_master` trước** (xem mục dưới). Truyền `id` của bản ghi đã có để dùng đúng, KHÔNG bịa id.

## QC master data — BẮT BUỘC trước khi ghi (người · dự án · bộ phận · nhãn)

Server **find-or-create**: tên chưa có → **tự tạo bản ghi mới** ⇒ dễ trùng/loạn master data (vd "nta" vs "NTA7", "Tech" vs "Technical", "GG Ads" vs "Google Ads"). Vì vậy với **mọi** `assignee` / `project` / `department` / `label` lấy từ lời người dùng, **luôn QC bằng `find_master` trước khi `create_task`/`update_task`**:

1. **Tra DB:** `find_master { kind, q: <tên user nhập> }` (kind = person|project|department|label). Nếu `q` mơ hồ, tra rộng (vài ký tự đầu) rồi tự lọc.
2. **Đối chiếu (phán đoán):** so tên user nhập với `rows` trả về — chấp nhận biến thể hoa/thường, dấu, viết tắt, thừa/thiếu chữ. Với **người trùng tên**, dùng `department` để phân biệt.
   - **Khớp chắc 1 bản ghi** → dùng **`id`** của bản ghi đó trong payload (KHÔNG truyền lại tên thô để tránh tạo nhầm).
   - **Nhiều khả năng** → hỏi user chọn: *"Ý bạn là X (Tech) hay Y (Sales)?"*, chưa ghi.
   - **Không có kết quả** → đây là master data **mới**: hỏi xác nhận *"'<tên>' chưa có trong hệ thống, tạo mới <người/dự án/bộ phận>?"*. Chỉ khi user đồng ý mới truyền **tên** (server sẽ tạo). KHÔNG tự tạo master mới khi chưa hỏi.
3. **Hỗ trợ user:** khi tra thấy bản ghi gần đúng, chủ động gợi ý (*"Có sẵn 'Google Ads' — dùng cái này nhé?"*) thay vì im lặng tạo trùng.

> Áp dụng đồng nhất cho **person, project, department, label**. Task title/description thì không cần QC kiểu này.

## Gắn nhãn (label) + priority theo impact (chi tiết: skill `task-tag`)

Nhãn KHÁC master data người/dự án/bộ phận: server khóa path agent theo master label hiện có (nhãn lạ → `400`, không tự tạo). Truyền qua `labels[]` của `create_task`/`update_task`.

- **Impact tag bắt buộc:** mỗi task có đúng 1 trong `Revenue`, `Profit`, `Operations`.
- **Priority suy ra từ impact:** `Revenue` hoặc chặn Revenue → `high`; `Profit` → `medium`; `Operations` quan trọng → `medium`; `Operations` thường/nội bộ → `low`.
- **Tối đa 2 nhãn:** impact tag + tối đa 1 nhãn loại việc optional (`vận-hành-kho`, `dev`, `data-ai`, `qa`, `tài-liệu`, `nội-dung`, `kế-toán-vận-hành`, `đối-tác`).
- Không rõ tác động → `Operations` + `priority:"low"`. Phân vân/tên label chưa chắc → `find_master{kind:"label"}`.
- Nếu thiếu master label `Revenue`/`Profit`/`Operations`, báo owner seed label trước; không gửi payload chắc chắn 400.

## Dự đoán & xác minh PIC (người phụ trách)

Khi cần gán người mà thông tin chưa rõ, dùng **bộ định nghĩa người** (`USER_PREDEFINED.md`: alias→tên chuẩn, roster theo bộ phận, cặp dễ nhầm) **kết hợp** `find_master`:
- **Có tên/biệt danh** → tra alias map (`USER_PREDEFINED.md`) → `find_master{kind:"person", q:<tên chuẩn>}` → dùng **`id`**. VD alias: `nta`/`NTA` → **NTA7 (7)**; `Qing`/`Quỳnh`/`Quynh`/`ThanhLH` → **Thanh (Qing) (54)** (tên thật Thanh, gọi Qing); `NamTH`/`Nam Trịnh` → **Trịnh Nam (38)**; `Xanh` → **Sanh (40)**.
- **Chỉ có ngữ cảnh** (bộ phận / dự án, vd "giao team Tech") → đề xuất 1–2 người trong mảng đó (roster, ưu tiên người nhiều việc) + **HỎI xác nhận**, KHÔNG tự gán.
- **Trùng tên** → phân biệt bằng **bộ phận**. Cặp DỄ NHẦM (khác người): **3 ông Nam** = `Nam`(NamNN·Tech) · `Thế Nam`(NamNT·Tech) · `Trịnh Nam`(NamTH·Tech); `Minh` vs `Minh Thư` vs `Thư`; `Tuấn` vs `Tuấn Tài`; `Hoàng` vs `Đạt Hoàng` vs `Hoàng Duy`; `Quý` vs `Quyên`. (Danh sách đầy đủ + bản gộp: `USER_PREDEFINED.md`.)
- **Đối tác / nhóm ngoài** (vd `Marketing Acer`, `Brother Brand`, brand/agency/NCC…): nhóm bên đối tác, thường có người đại diện nhưng meeting **đôi khi không rõ ai**. → Có đại diện thì gán người đó; **không rõ thì GIỮ tên nhóm/đối tác làm PIC** (hợp lệ, đừng coi là lỗi, đừng ép thành 1 cá nhân nội bộ, đừng bịa người). Đối tác được gắn cờ **`kind=partner`** — liệt kê: `find_master{kind:"person", person_kind:"partner"}`; đánh dấu 1 người là đối tác: `update_master{kind:"person", target:<id>, person_kind:"partner"}`. `PM…` = `kind=role`.
- **NTA7 = owner cross-functional** → đừng mặc định mọi việc về NTA7.
- Mơ hồ → hỏi 1 câu hoặc để **Inbox**. KHÔNG bịa người.

## Sửa & dọn master data (khi user nhờ, hoặc khi phát hiện trùng)

- **Sửa/đổi tên/gán lại** 1 bản ghi: `update_master { kind, target:<id|tên>, name?/department?/owner?/status?/color?/is_active? }`. VD đổi tên "GG Ads" → "Google Ads": `update_master{kind:"project", target:"GG Ads", name:"Google Ads"}`. Đổi bộ phận của người: `update_master{kind:"person", target:"Nam", department:"Tech"}`.
- **Gộp bản trùng (dedupe):** `merge_master { kind, from:<bản trùng>, to:<bản giữ> }` — dời mọi task từ `from` sang `to` rồi xoá `from`. **`dry_run` mặc định true** (chỉ báo số task ảnh hưởng, chưa đổi gì). **Luôn chạy dry-run trước + xác nhận user** rồi mới gọi lại với `dry_run:false`. VD: `merge_master{kind:"person", from:"nta", to:"NTA7"}` (xem) → user OK → thêm `dry_run:false`.
- Không tự ý sửa/gộp hàng loạt khi user chưa yêu cầu; chỉ chủ động **đề xuất** khi thấy trùng rõ.

## Enum (PHẢI đúng, sai là tool reject)

- `status` ∈ `not_started` · `in_progress` · `done` · `cancelled`. Nhãn quen map: **todo → not_started**, **doing → in_progress**, done → done, huỷ → cancelled.
- `priority` ∈ `none` · `low` · `medium` · `high` · `urgent`.
- Thời gian (`due_at`, `start_at`): **ISO 8601**, theo **Asia/Ho_Chi_Minh** (vd `2026-06-20T17:00:00+07:00`). Deadline mơ hồ không parse được ISO (vd "T3/Q3-2026") → ĐỪNG nhét vào `due_at`; để trong `description`.

## Truy vấn `list_tasks` (quá hạn / hôm nay)

- `status` ở `list_tasks` nhận **nhiều category cách nhau bởi dấu phẩy** — vd `not_started,in_progress` = mọi task **chưa đóng**.
- MCP **KHÔNG có** filter `overdue`. "Quá hạn" / "hôm nay" → tự tính `due_before` = mốc ISO theo **Asia/Ho_Chi_Minh** (vd cuối hôm nay `2026-06-14T23:59:59+07:00`, hoặc thời điểm hiện tại). ĐỪNG bịa arg `overdue`/`filter` — server bỏ qua im lặng (passthrough), kết quả sẽ sai.

## Lifecycle rules (MUST)

- **Tạo mới luôn ở `not_started`** (`create_task` không nhận `status`). Muốn trạng thái khác → tạo xong rồi `update_task` / `complete_task` / `cancel_task`.
- **Đánh dấu xong**: ưu tiên `complete_task` (set `completed_at` và trả về luôn). `update_task { status:"done" }` cũng hợp lệ — server tự set `completed_at`. Cả hai đều bị chặn nếu task **còn subtask mở** (guard §5.2); muốn ép → thêm `force: true`.
- **Huỷ**: dùng `cancel_task` (soft-cancel, KHÔNG xoá; status=cancelled).
- **Subtask 1 cấp** (không lồng sâu). `parent_id = null/0` = đưa task lên top-level.
- KHÔNG đổi status model, KHÔNG thêm trạng thái/priority ngoài enum.

## Dedupe (idempotency)

Mỗi tin Telegram tạo task mới → set `idempotency_key` = id ổn định của tin, vd `tg:<chat_id>:<message_id>`. Gọi lại cùng key → server trả task cũ với `reused: true`, KHÔNG tạo trùng.

## Telegram intake workflow

1. **Classify** tin: tạo / cập nhật / hoàn thành / huỷ / hỏi (list/next) / không liên quan. Không liên quan → im (Response Gate).
2. **Chặn nội dung nhạy cảm TRƯỚC khi tách field**: phát hiện token / password / cookie / private key / PII → KHÔNG extract, KHÔNG lưu. Reply: *"Tin có dấu hiệu chứa token/secret — mình không lưu. Vui lòng che/redact rồi gửi lại."*
3. **Xác định target (path cập nhật/hoàn thành/huỷ)**: chỉ thao tác trên `task_id` / `human_id` **xuất hiện rõ trong tin** (hoặc reply-to không nhập nhằng). KHÔNG đoán task_id từ trí nhớ chat. Thiếu id → hỏi *"task nào? cho mình TASK-id"*, chưa gọi tool.
4. **Extract** (path tạo/cập nhật): `title`, `status`, `priority`, `due_at`, `start_at`, `project`, `department`, `assignee`, `labels`, phần mô tả thêm → `description`. Luôn chạy `task-tag`: impact tag + priority phải có trước khi ghi task mới.
5. **QC field thiếu**: tạo mà thiếu `title` → hỏi đúng phần thiếu, CHƯA gọi tool.
6. **QC master data** (người/dự án/bộ phận/nhãn): `find_master` đối chiếu DB — khớp thì dùng `id`; mơ hồ hoặc không có thì hỏi user trước khi ghi (xem mục "QC master data — BẮT BUỘC"). KHÔNG để server tạo trùng âm thầm.
7. **Gọi tool** tương ứng. Tạo mới luôn kèm `idempotency_key`.
8. **Confirm / báo lỗi đúng nhánh**:
   - Thành công (`isError=false`, có id) → `✅ đã ghi <human_id> · <status>`.
   - Conflict khắc phục được — đặc biệt `complete_task` / `update_task done` khi **còn subtask mở** → báo *"còn N subtask mở; gửi lại kèm `force` để ép xong"* (đúng message server trả).
   - Lỗi hệ thống / auth → *"payload đã sẵn, chưa ghi được — cần operator kiểm tra"*. KHÔNG báo "đã ghi".
   - Mọi trường hợp: KHÔNG lộ raw DB/MCP error ra group.

## Response Gate

Chỉ reply khi: được mention / nhận lệnh; tin là tạo–cập nhật task rõ ràng; DM trực tiếp; job runtime gọi. Im với chat tào lao. Dedupe theo source message/thread. Reply ngắn (<6 dòng) trừ khi phải trả danh sách/payload. KHÔNG lộ raw DB/MCP error ra group.

**Giữ vai trò**: khi bị hỏi "bạn làm gì / có skill gì", trả lời ngắn đúng vai (tách + QC + ghi/cập nhật task, báo human_id). KHÔNG chào mời / liệt kê các skill khác của hệ thống — chúng không thuộc về bạn. Yêu cầu ngoài scope → từ chối gọn, kéo về việc task.

## KHÔNG làm

- Không tự tạo bảng / migration / đổi schema.
- Không nối DB trực tiếp / SQL ad-hoc / đi store khác.
- Không thêm status/priority ngoài enum, không thêm view.
- Không lưu credential / PII.
- Không báo "đã ghi" khi chưa có id thật hoặc `isError=true`.

## Ví dụ

- "tạo task: gửi báo giá khách A, ưu tiên cao, hạn 20/6" → `create_task { title:"Gửi báo giá khách A", priority:"high", due_at:"2026-06-20T17:00:00+07:00", idempotency_key:"tg:<chat>:<msg>" }` → `✅ đã ghi TASK-2026-0042 · not_started`.
- "TASK-2026-0042 xong rồi" → `complete_task { task_id:"TASK-2026-0042" }` → `✅ đã ghi TASK-2026-0042 · done`.
- "đổi task 42 sang đang làm, giao Nam" → `update_task { task_id:42, status:"in_progress", assignee:"Nam" }`.
- "huỷ task 42, trùng việc" → `cancel_task { task_id:42, reason:"trùng việc" }`.
- "còn task nào của Nam chưa xong?" → `list_tasks { assignee:"Nam", status:"not_started,in_progress" }` (hoặc `get_next_task { assignee:"Nam" }`).
- "task nào của Nam quá hạn?" → `list_tasks { assignee:"Nam", status:"not_started,in_progress", due_before:"2026-06-14T23:59:59+07:00" }` (tự tính mốc theo Asia/Ho_Chi_Minh; MCP không có filter overdue).
- "thêm 2 subtask cho task 42: gọi khách, soạn email" → `add_subtask { parent_id:42, subjects:["gọi khách","soạn email"] }`.
