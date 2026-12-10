# Hướng dẫn sử dụng — Task Management (cho người dùng)

> Tài liệu **non-tech**: hiểu hệ thống vận hành thế nào + cách dùng dashboard. Không cần kiến thức kỹ thuật.
> Bản tương tác nằm ngay trong dashboard: tab **Hướng dẫn** ở thanh bên (route `/guide`) — cùng nội dung + diagram.

---

## 1. Hệ thống này là gì?

Một công cụ **quản lý công việc cá nhân + dự án** theo tinh thần *đơn giản tối đa*. Việc được gắn với **người · dự án · bộ phận · nhãn**, có **hạn** và **mức ưu tiên**. Bạn tạo/cập nhật việc theo 2 cách: tự thao tác trên dashboard, hoặc “nói một câu” cho **trợ lý** ghi giúp.

---

## 2. Luồng vận hành tổng thể

Mọi con đường tạo/sửa việc đều đi qua **một “cửa ghi” duy nhất** → dữ liệu luôn nhất quán dù bạn gõ tay hay nhờ trợ lý.

```mermaid
flowchart TD
  U["👤 Bạn"]
  AG["🤖 Trợ lý talent-task-de"]
  DASH["🖥️ Dashboard<br/>List · Kanban · Lịch · Gantt"]
  QC{"🔎 Tra · đối chiếu danh mục<br/>(người · dự án · bộ phận · nhãn)<br/>trước khi ghi"}
  ASK["❓ Hỏi lại khi mơ hồ<br/>hoặc để Inbox<br/>(không bịa, không tạo trùng)"]
  API["🚪 Một cửa ghi duy nhất<br/>(12 công cụ chuẩn)"]
  PROOF{"✅ Cổng kết quả<br/>có mã thật?"}
  DB[("🗄️ Dữ liệu<br/>việc · người · dự án · nhãn")]
  CLEAN["🧹 Dọn danh mục<br/>(sửa tên · gộp trùng)"]
  NHAC["⏰ Nhắc việc tự động<br/>(Telegram)"]
  U -->|"nói 1 câu"| AG
  U -->|"gõ Quick-add / kéo thẻ"| DASH
  AG --> QC
  QC -->|"rõ ràng, khớp 1 bản ghi"| API
  QC -->|"trùng / giống nhiều / thiếu"| ASK
  ASK -->|"bạn chọn / xác nhận"| API
  ASK -.->|"vẫn mơ hồ"| U
  DASH -->|"xem · lọc · sửa"| API
  API --> PROOF
  PROOF -->|"có mã → đã lưu"| DB
  PROOF -.->|"lỗi → báo chưa lưu"| AG
  CLEAN --> API
  DB -. "việc quá hạn / sắp tới" .-> NHAC
  NHAC -. "nhắc bạn" .-> U
```

- **Trợ lý** chỉ ghi qua **12 công cụ chuẩn** — luôn **tra danh mục trước**, **hỏi lại khi chưa rõ**, và chỉ báo “đã lưu” khi có mã thật (không bịa, không SQL thô).
- **Dashboard** để xem nhanh — lọc nhanh — sửa nhanh hằng ngày.
- **Nhắc việc** (Telegram) tự động điểm việc quá hạn / sắp tới — chạy ngầm.

---

## 3. Khi tạo một việc bằng trợ lý (nói 1 câu)

Khác trước, trợ lý **KHÔNG ghi ngay**. Trước khi ghi nó luôn: (a) **tra danh mục** để gán đúng người/dự án, (b) **hỏi lại 1 câu** nếu trùng tên hoặc thiếu thông tin (vẫn mơ hồ thì để **Inbox**), rồi mới ghi. Cuối cùng chỉ xác nhận “đã tạo” **khi việc thật sự đã lưu và có mã** (vd `TASK-2026-0042`).

```mermaid
sequenceDiagram
  actor U as Bạn
  participant AG as 🤖 Trợ lý
  participant API as 🚪 Một cửa ghi
  participant DB as 🗄️ Dữ liệu
  U->>AG: "Làm slide pitch Alpha, giao Nam, ưu tiên cao, hạn thứ 6"
  Note over AG: 1) Hiểu ý định + tách thông tin<br/>(tên · dự án · người · hạn · ưu tiên)
  AG->>API: 2) Tra · đối chiếu danh mục (find_master)
  API->>DB: Tìm bản ghi khớp
  DB-->>API: Kết quả khớp
  API-->>AG: Có thể trùng — Nam (Tech) hay Nam (Sales)?
  AG->>U: 3) Hỏi lại khi mơ hồ: Nam nào ạ?
  U-->>AG: Nam ở Tech
  Note over AG,U: Nếu vẫn không rõ dự án/người/hạn<br/>→ để Inbox, KHÔNG bịa, KHÔNG tạo trùng
  AG->>API: 4) Ghi việc bằng mã đã chốt (không phải tên thô)
  API->>DB: Ghi + sinh mã TASK-2026-0042 + chống ghi trùng
  DB-->>API: Đọc lại để chắc chắn + trả mã
  API-->>AG: { mã: TASK-2026-0042 }
  Note over AG: 5) Cổng kết quả: chỉ báo đã lưu<br/>KHI có mã thật. Lỗi → báo chưa lưu.
  AG-->>U: "Đã tạo TASK-2026-0042 ✓ — giao Nam (Tech), hạn thứ 6"
```

## 3b. Vì sao đôi khi trợ lý hỏi lại?

Không phải máy móc — mà để tránh sai dữ liệu:

- **Trùng tên danh mục** — vd `nta` vs `NTA7`, `Tech` vs `Technical`; gán bừa sẽ tạo 2 bản ghi loạn.
- **Nhầm người** — nhiều người tên giống nhau (Nam ở Tech khác Nam ở Sales); trợ lý đề xuất 1–2 người rồi hỏi bạn chọn thay vì đoán.
- **Thiếu hạn/dự án** — không nói rõ thì trợ lý để việc vào **Inbox** (chưa gán) chứ không bịa.

Khi mọi thứ đã rõ, trợ lý ghi luôn, không hỏi.

---

## 4. Vòng đời một việc (trạng thái)

Chỉ 4 trạng thái cho dễ nhớ: **Todo** (chưa làm) · **Doing** (đang làm) · **Done** (xong) · **Cancelled** (bỏ).

```mermaid
stateDiagram-v2
  [*] --> Todo: tạo việc
  Todo --> Doing: bắt đầu làm
  Doing --> Done: hoàn thành
  Todo --> Done: xong luôn
  Doing --> Todo: tạm dừng
  Todo --> Cancelled: bỏ
  Doing --> Cancelled: hủy
  Done --> [*]
  Cancelled --> [*]
  note right of Done
    Tự ghi ngày hoàn thành.
    Còn việc con / checklist chưa xong
    → hỏi xác nhận trước khi đóng.
  end note
```

---

## 5. Quick-add (ô “Thêm task nhanh” trên cùng)

Chỉ **tiêu đề là bắt buộc**. Gắn thêm bằng ký hiệu, hệ thống tự nhận diện thành “chip” (bấm chip để bỏ):

| Gõ | Ý nghĩa |
|----|---------|
| `#tên-dự-án` | Gắn dự án (vd `#alpha`) |
| `+tên-người` | Giao cho người (vd `+Việt`) |
| `@nhãn` | Gắn nhãn (vd `@gấp`) |
| `^bộ-phận` | Gắn bộ phận (vd `^Tech`) |
| `p1 p2 p3 p4` | Ưu tiên: p1=Khẩn → p4=Thấp |
| `mai · thứ 6 · 20/06` | Hạn (hiểu tiếng Việt + ngày tháng) |

Ví dụ: `Làm slide pitch #alpha +Việt @gấp ^Tech p1 thứ 6` → Enter để tạo.

**Sửa nhanh bằng lệnh:** gõ dấu `>` ở đầu ô để chuyển sang chế độ **sửa một việc đang có** (không tạo mới). Cú pháp `> mã-việc lệnh` — mã việc dạng `TASK-2026-0042`:

| Gõ | Ý nghĩa |
|----|---------|
| `>TASK-2026-0042 done` | Đánh dấu xong (còn việc con → Enter lần nữa để ép) |
| `>TASK-2026-0042 doing` | Chuyển Đang làm (`todo` / `cancel` tương tự) |
| `>TASK-2026-0042 cancel: lý do` | Hủy kèm lý do |
| `>TASK-2026-0042 +Mai` | Đổi người phụ trách (chỉ nhận người đã có — gõ sai không tạo mới) |
| `>TASK-2026-0042 sub: a; b; c` | Thêm việc con cho việc này (tách bằng `;`) |
| `>TASK-2026-0042 under TASK-2026-0001` | Biến thành việc con của TASK-…0001 |
| `>TASK-2026-0042 unparent` | Tách ra thành việc chính |
| `>TASK-2026-0042 title: Tên mới` | Đổi tên việc |

**Không cần nhớ mã việc:** gõ `>` rồi gõ **vài chữ trong tên việc** — thanh hiện **gợi ý theo từng bước** (chọn việc → chọn lệnh → chọn người / việc cha). Dùng `↑` `↓` chọn, `Enter`/`Tab` điền, `Enter` lần nữa để chạy, `Esc` đóng gợi ý.

> Gợi ý tìm trong danh sách đang mở (tối đa 500 dòng). Việc ngoài bộ lọc hiện tại sẽ không thấy — bỏ lọc rồi thử lại.

**Lọc nhanh bằng tìm kiếm:** gõ dấu `/` ở đầu ô rồi gõ **vài chữ** — thanh tìm khắp **dự án · người · bộ phận · nhãn** (mỗi gợi ý có chấm màu + loại ở bên phải). Chọn một mục (`↑` `↓`, `Enter`/`Tab`, hoặc bấm chuột) → **lọc ngay bảng** theo mục đó, không cần mở từng menu lọc. Cùng một loại thì chọn mục mới sẽ thay mục cũ; khác loại thì cộng dồn (vd lọc dự án **và** người). Dùng nút **Xóa lọc** trên thanh công cụ để bỏ.

Ví dụ: `/báo` → chọn dự án “Báo cáo Q3” · `/mai` → chọn người “Mai” · `/gấp` → chọn nhãn.

---

## 6. Bốn cách xem (cùng một danh sách việc)

- **List** — bảng dạng **cây**: việc con thụt vào dưới việc chính, có nút **thu/mở** và **tiến độ** `done/tổng`. Bấm ô trạng thái để đổi ngay. **Kéo tay nắm `⠿`** ở đầu dòng để **sắp xếp thứ tự**; kéo **sang phải** = biến thành việc con; kéo **sang trái** (hoặc nút `↥`) = tách ra việc chính.
- **Kanban** — cột theo trạng thái; **kéo thẻ** sang cột khác để đổi trạng thái. Thẻ việc con có nhãn `↳`, thẻ việc cha có tiến độ `done/tổng`. (Muốn sắp xếp thứ tự thì dùng **List**.)
- **Lịch** — việc hiện trên ô ngày theo hạn (việc con có dấu `↳`); **kéo thẻ sang ô ngày khác để đổi hạn**; chuyển tháng / về “Hôm nay”.
- **Gantt** — dòng thời gian theo cột-ngày, **nhóm theo dự án**: mỗi việc là thanh **bắt đầu → hạn** (việc chỉ có hạn = hình thoi mốc), màu theo trạng thái. **Kéo thân thanh** để dời cả ngày bắt đầu & hạn, **kéo mép phải** để đổi hạn, **bấm thanh** để mở chi tiết. Việc không có ngày / ngoài khoảng hiển thị được tóm tắt số lượng.

Chọn cách xem ở **sidebar bên trái** (nhóm *Workspace*: List · Kanban · Lịch · Gantt). Bộ lọc (dự án, người, trạng thái, tìm tên) **giữ nguyên** khi đổi cách xem và nằm trong URL → bookmark / chia sẻ được. Nếu việc cha có việc con bị bộ lọc giấu, dòng vẫn hiện nhãn *“N việc con · 0 khớp lọc”* để khỏi hiểu nhầm.

---

## 7. Thao tác nhanh hằng ngày

- **Ô thống kê** trên cùng (Đang mở / Quá hạn / Đến hạn hôm nay / Done / Tổng): bấm để lọc nhanh.
- **Đổi trạng thái**: bấm ô chọn ở List, hoặc kéo thẻ ở Kanban — lưu ngay.
- **Quản lý danh mục**: trang **Dự án · Người · Bộ phận · Nhãn** ở thanh bên — thêm / sửa / xóa (xóa khi còn việc tham chiếu sẽ hỏi xác nhận). Trang **Người** có cột **Loại** (Nội bộ / Đối tác / Vai trò) + **bộ lọc** — gắn 1 người là **Đối tác** để lọc/đếm riêng mà không cần dựng cấu trúc mới.
- **Cài đặt**: cấu hình nhắc việc (Telegram). **Chế độ tối**: nút cuối thanh bên.

---

## 8. Câu hỏi thường gặp

- **Không gắn người/dự án?** Việc vào “Inbox” (chưa gán) — vẫn quản lý bình thường.
- **Đánh dấu xong mà còn việc con?** Hệ thống hỏi xác nhận trước khi đóng.
- **Lỡ tay?** Mọi đổi trạng thái đều ghi lịch sử; dữ liệu sao lưu khôi phục theo thời điểm (xem `RUNBOOK.md`).

## 8b. Tạo task từ biên bản họp (mục **Luồng xử lý**)

Vào **Luồng xử lý** (`/workflows`) → mở luồng → có 2 cách, cùng một kết quả:

**Cách 1 — Trợ lý (chat, dễ nhất).** Tab **Trợ lý**, trò chuyện:
1. `liệt kê meeting` → trợ lý liệt kê các cuộc họp gần đây (đánh số).
2. `tách số 2` (hoặc `tách Chế tài`) → đọc biên bản, tách ra **danh sách việc**
   (chưa tạo task). Mất ~1 phút — đừng đóng tab.
3. Lọc: `bỏ 3` · `chỉ giữ 1 và 2`.
4. `tạo` (hoặc `tạo việc 1 và 2`) → **task-de** tạo từng task, báo kết quả ngay
   trong chat (✅ mã task). Nhiều việc thì gõ `tạo tiếp`.
5. `trạng thái` để xem còn lại · `hủy` để bỏ hết.

**Cách 2 — Nút bấm (tab Tiếp nhận → “Đồng bộ AgentBrain”).**
**Xem trước** (chọn cuộc họp) → **Tách** → **tick bỏ việc rác** → **Tạo** (chạy
realtime, hiện từng task). Refresh giữa chừng không mất tiến trình.

Điểm quan trọng: hệ **chỉ tạo việc bạn duyệt** — không tự quét/tạo bừa. Một cuộc
họp ra **vài task gọn** (1 task “Soạn văn bản quy định” gom các điều khoản đã chốt
+ các việc vận hành), không phải 20 task rác. Task tạo xong xem ở tab **Runs**.

---

> Phần dưới đây dành cho ai muốn nắm **tình trạng dự án**.
> ✅ Xong · 🟡 Một phần · ⛔ Chờ / Tùy chọn — _cập nhật theo work log `_working/2026-06-13_subtask-dnd-quickcmd.md`._

## 9. Tính năng & trạng thái thực hiện

| Nhóm | Tính năng | Trạng thái |
|------|-----------|------------|
| Dữ liệu & API | Cơ sở dữ liệu 10 bảng + migration | ✅ Xong |
| Dữ liệu & API | API tạo/sửa việc + danh mục (REST) | ✅ Xong |
| Dữ liệu & API | Trợ lý ghi việc qua 12 công cụ (MCP) | ✅ Xong |
| Dữ liệu & API | Phân quyền chủ sở hữu / trợ lý | ✅ Xong |
| Dữ liệu & API | Đọc nhanh việc quá hạn / ì | ✅ Xong |
| Dữ liệu & API | Chống ghi trùng + lịch sử thay đổi | ✅ Xong |
| Dữ liệu & API | Kiểm thử tự động | ✅ 50 API + 44 web ✓ |
| Trợ lý (Agent) | Trợ lý `talent-task-de` (cấu hình split-role) | ✅ Xong |
| Trợ lý (Agent) | Kỹ năng tạo/sửa/truy vấn (gắn cứng) | ✅ Xong |
| Trợ lý (Agent) | QC + dọn master data (tra · sửa · gộp trùng) | ✅ Xong |
| Trợ lý (Agent) | Bộ định nghĩa người → dự đoán PIC (USER_PREDEFINED) | ✅ Xong |
| Quản trị dữ liệu | Dọn trùng người (gộp theo owner xác nhận) | ✅ 127 → 56 |
| Quản trị dữ liệu | Phân loại người: Nội bộ · Đối tác · Vai trò (cờ kind) | ✅ Xong |
| Quản trị dữ liệu | Bộ tag chuẩn hóa (8 nhãn) + retro-tag việc cũ | ✅ 958 việc |
| Dashboard | Xem dạng List | ✅ Xong |
| Dashboard | Xem dạng Kanban (kéo–thả) | ✅ Xong |
| Dashboard | Xem dạng Lịch | ✅ Xong |
| Dashboard | Xem dạng Gantt (dòng thời gian · kéo đổi hạn) | ✅ Xong |
| Dashboard | Điều hướng view ở sidebar | ✅ Xong |
| Dashboard | Thêm việc nhanh (ký hiệu + hiểu tiếng Việt) | ✅ Xong |
| Dashboard | Ô thống kê + lọc nhanh | ✅ Xong |
| Dashboard | Quản lý Người · Dự án · Bộ phận · Nhãn | ✅ Xong |
| Dashboard | Chế độ tối + trang Hướng dẫn | ✅ Xong |
| Việc con & kéo-thả | Hiển thị việc con dạng cây + tiến độ (rollup) | ✅ Xong |
| Việc con & kéo-thả | Kéo sắp xếp thứ tự (reorder) ở List | ✅ Xong |
| Việc con & kéo-thả | Kéo chuyển cấp: nest việc con / tách ra việc chính | ✅ Xong |
| Việc con & kéo-thả | Sửa nhanh bằng lệnh “>” (trạng thái · người · việc con · chuyển cấp) | ✅ Xong |
| Việc con & kéo-thả | Quick-bar: tìm task theo tên + gợi ý từng bước | ✅ Xong |
| Việc con & kéo-thả | Quick-bar “/”: tìm & lọc nhanh dự án · người · bộ phận · nhãn | ✅ Xong |
| Việc con & kéo-thả | Kéo đổi hạn ở Lịch (reschedule) | ✅ Xong |
| Nhập liệu | Nhập + làm sạch dữ liệu cũ | ✅ 1425 việc |
| Nhập liệu | Đẩy dữ liệu lên bản online (D1 remote) | ✅ 1427 việc ✓ |
| Quản trị dữ liệu | Gộp (merge) + gán hàng loạt + CLI | ✅ Xong |
| Vận hành | API online (Cloudflare Worker + D1 remote) | ✅ Đã deploy |
| Vận hành | Dashboard chạy DB thật (production) | ✅ Đã chuyển |
| Vận hành | Agent ghi task qua MCP online (goclaw) | ✅ Live (12 công cụ) |
| Vận hành | Sao lưu / khôi phục dữ liệu | ✅ Xong |
| Vận hành | Deploy web ra hosting tĩnh · Nhắc việc Telegram · tóm tắt AI | ⛔ Tùy chọn |

---

## 10. Nhật ký xây dựng (chi tiết)

Hệ thống được dựng theo từng mốc (M1 → M5) + các bổ sung sau đó:

- **M1 — Dữ liệu + API** — ✅ Xong · đã kiểm thử. Cơ sở dữ liệu 10 bảng + “một cửa ghi duy nhất” cho cả người dùng lẫn trợ lý; chống ghi trùng, tự sinh mã việc, ghi lịch sử mọi thay đổi. **Kiểm thử lại thật: 50/50 test API ✓ + 44 test web ✓ + kiểm tra kiểu dữ liệu ✓.**
- **M1.5 — Nhập & làm sạch dữ liệu cũ** — ✅ Xong (trên máy). Đọc & làm sạch danh sách việc cũ rồi nạp **1425 việc · 127 người · 10 bộ phận** (0 lỗi) vào bản chạy trên máy. Nạp lên bản **online** sẽ chạy sau khi triển khai.
- **M2 — Dashboard** — ✅ Xong. Ba cách xem List · Kanban (kéo–thả) + ô “Thêm việc nhanh” hiểu ký hiệu & tiếng Việt + ô thống kê + quản lý danh mục + chế độ tối. Đổi trạng thái lưu ngay.
- **M3 — Trợ lý (agent + kỹ năng)** — ✅ Xong. Trợ lý `talent-task-de` + kỹ năng tạo/sửa/truy vấn, gắn cứng đúng các công cụ với cơ sở dữ liệu (sau nâng lên **12 công cụ**) — đã đối chiếu khớp 100%, không có công cụ “thừa” hay “thiếu”.
- **M4 — Lịch + đọc nhanh** — ✅ Xong. Thêm cách xem **Lịch** (việc theo ngày hạn) và kênh “đọc nhanh” việc quá hạn / việc ì để phục vụ nhắc việc tự động.
- **M5 — Hoàn thiện** — 🟡 Một phần. Đã có: chế độ tối, sổ tay vận hành (sao lưu/khôi phục), trang Hướng dẫn này + sơ đồ, **Gantt (dòng thời gian) + điều hướng view ra sidebar** (2026-06-21). Còn lại (tùy chọn): tóm tắt bằng AI.
- **Dọn DL — Làm sạch + công cụ merge** — ✅ Xong (trên máy). Công cụ gộp (merge) + gán hàng loạt + CLI (đi qua “một cửa ghi”, có nhật ký + sao lưu): gỡ 54 mục nhóm/vai-trò nhận nhầm thành người (127 → 70), gán 3 dự án đầu (161 việc).
- **T-010 — Việc con + kéo–thả + sửa nhanh bằng lệnh** — ✅ Xong · đã kiểm thử. Việc con hiện **dạng cây** ở List (thu/mở + tiến độ `done/tổng`), chip `↳` ở Kanban & Lịch — không còn nằm phẳng lẫn với việc chính. **Kéo–thả** ở List: sắp xếp thứ tự, kéo phải = thành việc con, kéo trái / nút `↥` = tách ra (giữ quy tắc “việc con 1 cấp” + không đóng nhầm cha còn việc mở). **Sửa nhanh bằng lệnh** `>` (trạng thái · người · việc con · chuyển cấp) + **tìm task theo tên, gợi ý từng bước**. Không đổi cấu trúc dữ liệu. Kèm **kéo sắp xếp trong cột Kanban**, **kéo đổi hạn ở Lịch**, và một vòng tối ưu/đối-soát (sửa 1 lỗi §5.2, gọn code optimistic).
- **Production — Lên Cloudflare + DB thật** — ✅ Go-live. Đưa **API lên Cloudflare** (Worker + D1 remote), nạp **1427 việc** + người/dự án/bộ phận lên DB online. **Dashboard giờ chạy thẳng DB thật** (không còn bản trên máy); dashboard và trợ lý dùng **chung một backend** — trợ lý ghi là dashboard thấy ngay.
- **Agent online + QC & dự đoán người** — ✅ Live. Trợ lý ghi qua **MCP online** (đã chuẩn Streamable-HTTP), đã kết nối thấy đủ **12 công cụ**. QC danh mục: `find_master` (đối chiếu trước khi ghi), `update_master` (sửa/gán lại), `merge_master` (gộp trùng, dry-run). Có **bộ định nghĩa người** (`USER_PREDEFINED.md`: alias, "dễ nhầm", roster theo bộ phận) để trợ lý **dự đoán đúng người (PIC)**. **50 API + 44 web test ✓.**
- **Dọn trùng người + phân loại đối tác** — ✅ Xong. Gộp các bản người trùng theo owner xác nhận (**127 → 56**; vd nta → NTA7, Quỳnh/Qing/ThanhLH → "Thanh (Qing)"), giữ riêng 3 người tên Nam. Mỗi người gắn **loại** (Nội bộ · Đối tác · Vai trò, cờ `kind`) — đối tác (Acer, Brother…) vẫn là "người" làm đầu mối, lọc/đếm được ở trang Người mà **không phình cấu trúc**.
- **Bộ tag chuẩn hóa (8 nhãn) + retro-tag việc cũ** — ✅ Xong. Scan 1.429 việc thật → chốt **8 nhãn cắt-ngang phòng/dự án**: loại công việc `vận-hành-kho` · `dev` · `data-ai` · `qa` · `tài-liệu` · `nội-dung`; chủ đề `kế-toán-vận-hành` · `đối-tác`. Cố ý **không** đẻ nhãn trùng cột (gấp→ưu tiên, tên phòng→bộ phận, bảo mật/hàng-cũ→dự án). Tự gắn nhãn cho **958/1429 việc** cũ (67%; tối đa 2 nhãn/việc), phần còn lại để trống — **không nhồi cho ngợp**. Trợ lý bị **khóa vào đúng 8 nhãn** (nhãn lạ → từ chối, không âm thầm tạo). Bộ định nghĩa: `agent-config/talent-task-de/TAGS.md`.

**Còn lại:**

- **Bổ sung biệt danh / vai trò thật** vào bộ định nghĩa người (chỉ owner biết) để trợ lý dự đoán PIC chuẩn hơn; trùng còn sót thì nhắn "X = Y" để gộp tiếp.
- **Nhắc việc tự động** (cron Telegram) — phần đọc nhanh đã sẵn sàng; lịch nhắc do trợ lý riêng của chủ sở hữu đảm nhiệm (tùy chọn).
- **Deploy web dashboard ra hosting tĩnh** (hiện chạy local trỏ API prod) — tùy chọn.

> Nhật ký kỹ thuật đầy đủ: `_working/` (work log theo ngày) · `PROGRESS.md` · `docs/ARCHITECTURE.md`.
