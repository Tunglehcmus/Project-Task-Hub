import type { ReactNode } from "react";
import { Mermaid } from "@/components/mermaid";

/* ----------------------------- diagrams ----------------------------- */

const FLOW = `flowchart TD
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
  NHAC -. "nhắc bạn" .-> U`;

const SEQ = `sequenceDiagram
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
  AG-->>U: "Đã tạo TASK-2026-0042 ✓ — giao Nam (Tech), hạn thứ 6"`;

const STATE = `stateDiagram-v2
  [*] --> Todo: tạo việc
  Todo --> Done: xong luôn
  Done --> Todo: mở lại
  Done --> [*]
  note right of Done
    Tự ghi ngày hoàn thành.
    Còn việc con / checklist chưa xong
    → hỏi xác nhận trước khi đóng.
  end note`;

/* ----------------------------- helpers ------------------------------ */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-2 text-base font-semibold text-foreground">{title}</h2>
      <div className="text-sm leading-relaxed text-foreground/90">{children}</div>
    </section>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-muted px-1.5 py-0.5 text-[13px] text-primary">
      {children}
    </code>
  );
}

type Tone = "done" | "partial" | "todo";

const TONE_CLS: Record<Tone, string> = {
  done: "bg-success/15 text-success",
  partial: "bg-warning/15 text-warning",
  todo: "bg-muted text-muted-foreground",
};

function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${TONE_CLS[tone]}`}
    >
      {children}
    </span>
  );
}

/* --- build-status data (cập nhật theo work log _working/2026-06-13_*) --- */

const FEATURES: { group: string; name: string; tone: Tone; status: string }[] = [
  { group: "Dữ liệu & API", name: "Cơ sở dữ liệu 10 bảng + migration", tone: "done", status: "Xong" },
  { group: "Dữ liệu & API", name: "API tạo/sửa việc + danh mục (REST)", tone: "done", status: "Xong" },
  { group: "Dữ liệu & API", name: "Trợ lý ghi việc qua 12 công cụ (MCP)", tone: "done", status: "Xong" },
  { group: "Dữ liệu & API", name: "Phân quyền chủ sở hữu / trợ lý", tone: "done", status: "Xong" },
  { group: "Dữ liệu & API", name: "Đọc nhanh việc quá hạn / ì", tone: "done", status: "Xong" },
  { group: "Dữ liệu & API", name: "Chống ghi trùng + lịch sử thay đổi", tone: "done", status: "Xong" },
  { group: "Dữ liệu & API", name: "Kiểm thử tự động", tone: "done", status: "50 API + 44 web ✓" },
  { group: "Trợ lý (Agent)", name: "Trợ lý talent-task-de (cấu hình split-role)", tone: "done", status: "Xong" },
  { group: "Trợ lý (Agent)", name: "Kỹ năng tạo/sửa/truy vấn (gắn cứng)", tone: "done", status: "Xong" },
  { group: "Trợ lý (Agent)", name: "QC + dọn master data (tra · sửa · gộp trùng)", tone: "done", status: "Xong" },
  { group: "Trợ lý (Agent)", name: "Bộ định nghĩa người → dự đoán PIC (USER_PREDEFINED)", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Xem dạng List", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Xem dạng Kanban (kéo–thả)", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Xem dạng Lịch", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Xem dạng Gantt (dòng thời gian · kéo đổi hạn)", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Điều hướng view ở sidebar (List · Kanban · Lịch · Gantt)", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Thêm việc nhanh (ký hiệu + hiểu tiếng Việt)", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Ô thống kê + lọc nhanh", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Quản lý Người · Dự án · Bộ phận · Nhãn", tone: "done", status: "Xong" },
  { group: "Dashboard", name: "Chế độ tối + trang Hướng dẫn", tone: "done", status: "Xong" },
  { group: "Việc con & kéo-thả", name: "Hiển thị việc con dạng cây + tiến độ (rollup)", tone: "done", status: "Xong" },
  { group: "Việc con & kéo-thả", name: "Kéo sắp xếp thứ tự (reorder) ở List", tone: "done", status: "Xong" },
  { group: "Việc con & kéo-thả", name: "Kéo chuyển cấp: nest việc con / tách ra việc chính", tone: "done", status: "Xong" },
  { group: "Việc con & kéo-thả", name: "Sửa nhanh bằng lệnh “>” (trạng thái · người · việc con · chuyển cấp)", tone: "done", status: "Xong" },
  { group: "Việc con & kéo-thả", name: "Quick-bar: tìm task theo tên + gợi ý từng bước", tone: "done", status: "Xong" },
  { group: "Việc con & kéo-thả", name: "Quick-bar “/”: tìm & lọc nhanh dự án · người · bộ phận · nhãn", tone: "done", status: "Xong" },
  { group: "Việc con & kéo-thả", name: "Kéo đổi hạn ở Lịch (reschedule)", tone: "done", status: "Xong" },
  { group: "Nhập liệu", name: "Nhập + làm sạch dữ liệu cũ", tone: "done", status: "1425 việc" },
  { group: "Nhập liệu", name: "Đẩy dữ liệu lên bản online (D1 remote)", tone: "done", status: "1427 việc ✓" },
  { group: "Quản trị dữ liệu", name: "Công cụ gộp (merge) + gán hàng loạt + CLI", tone: "done", status: "Xong" },
  { group: "Quản trị dữ liệu", name: "Dọn trùng người (gộp theo owner xác nhận)", tone: "done", status: "127 → 56" },
  { group: "Quản trị dữ liệu", name: "Phân loại người: Nội bộ · Đối tác · Vai trò (cờ kind)", tone: "done", status: "Xong" },
  { group: "Quản trị dữ liệu", name: "Gán bộ phận cho từng người (suy từ task)", tone: "done", status: "Xong" },
  { group: "Quản trị dữ liệu", name: "Bộ tag chuẩn hóa (8 nhãn) + retro-tag việc cũ", tone: "done", status: "958 việc" },
  { group: "Vận hành", name: "API online (Cloudflare Worker + D1 remote)", tone: "done", status: "Đã deploy" },
  { group: "Vận hành", name: "Dashboard chạy DB thật (production)", tone: "done", status: "Đã chuyển" },
  { group: "Vận hành", name: "Agent ghi task qua MCP online (goclaw)", tone: "done", status: "Live" },
  { group: "Vận hành", name: "Deploy web dashboard ra hosting (tĩnh)", tone: "todo", status: "Tùy chọn" },
  { group: "Vận hành", name: "Sao lưu / khôi phục dữ liệu", tone: "done", status: "Xong" },
  { group: "Vận hành", name: "Nhắc việc tự động (Telegram)", tone: "todo", status: "Tùy chọn" },
  { group: "Vận hành", name: "Tóm tắt AI định kỳ (cron)", tone: "todo", status: "Tùy chọn" },
];

const BUILD_LOG: { tag: string; title: string; tone: Tone; status: string; detail: ReactNode }[] = [
  {
    tag: "M1",
    title: "Dữ liệu + API",
    tone: "done",
    status: "Xong · đã kiểm thử",
    detail: (
      <>
        Cơ sở dữ liệu 10 bảng + “một cửa ghi duy nhất” cho cả người dùng lẫn trợ lý;
        chống ghi trùng, tự sinh mã việc, ghi lịch sử mọi thay đổi.{" "}
        <b>Kiểm thử lại thật: 41/41 test API ✓ + 11 test web ✓ + kiểm tra kiểu dữ liệu ✓.</b>
      </>
    ),
  },
  {
    tag: "M1.5",
    title: "Nhập & làm sạch dữ liệu cũ",
    tone: "done",
    status: "Xong (trên máy)",
    detail: (
      <>
        Đọc &amp; làm sạch danh sách việc cũ rồi nạp <b>1425 việc · 127 người · 10 bộ phận</b>{" "}
        (0 lỗi) vào bản chạy trên máy. Nạp lên bản <b>online</b> sẽ chạy sau khi triển khai.
      </>
    ),
  },
  {
    tag: "M2",
    title: "Dashboard",
    tone: "done",
    status: "Xong",
    detail: (
      <>
        Ba cách xem List · Kanban (kéo–thả) + ô “Thêm việc nhanh” hiểu ký hiệu &amp;
        tiếng Việt + ô thống kê + quản lý danh mục + chế độ tối. Đổi trạng thái lưu ngay.
      </>
    ),
  },
  {
    tag: "M3",
    title: "Trợ lý (agent + kỹ năng)",
    tone: "done",
    status: "Xong",
    detail: (
      <>
        Trợ lý <Kbd>talent-task-de</Kbd> + kỹ năng tạo/sửa/truy vấn, gắn cứng đúng{" "}
        <b>các công cụ</b> với cơ sở dữ liệu — đã đối chiếu khớp 100%, không có công cụ
        “thừa” hay “thiếu”. (Sau nâng lên <b>12 công cụ</b> — xem các mục dưới.)
      </>
    ),
  },
  {
    tag: "M4",
    title: "Lịch + đọc nhanh",
    tone: "done",
    status: "Xong",
    detail: (
      <>
        Thêm cách xem <b>Lịch</b> (việc theo ngày hạn) và kênh “đọc nhanh” việc quá
        hạn / việc ì để phục vụ nhắc việc tự động.
      </>
    ),
  },
  {
    tag: "M5",
    title: "Hoàn thiện",
    tone: "partial",
    status: "Một phần",
    detail: (
      <>
        Đã có: chế độ tối, sổ tay vận hành (sao lưu/khôi phục), trang Hướng dẫn này +
        sơ đồ. <b>Còn lại:</b> timeline / Gantt, tóm tắt bằng AI (tùy chọn).
      </>
    ),
  },
  {
    tag: "T-010",
    title: "Việc con + kéo–thả + sửa nhanh bằng lệnh",
    tone: "done",
    status: "Xong · đã kiểm thử",
    detail: (
      <>
        <b>Việc con (subtask)</b> giờ hiện dạng cây ở List (thu/mở + tiến độ{" "}
        <i>done/tổng</i>), kèm chip <Kbd>↳</Kbd> ở Kanban &amp; Lịch — không còn nằm
        phẳng lẫn với việc chính. <b>Kéo–thả</b> ở List: kéo để sắp xếp thứ tự, kéo
        sang phải để biến thành việc con, kéo sang trái / nút <Kbd>↥</Kbd> để tách ra
        việc chính (bảo đảm quy tắc “việc con 1 cấp” + không đóng nhầm cha còn việc mở).{" "}
        <b>Sửa nhanh bằng lệnh</b>: gõ <Kbd>&gt;</Kbd> ngay ô thêm việc — đổi trạng
        thái, đổi người (PIC), thêm việc con cho một việc, chuyển cấp… Mỗi thao tác
        dùng chung “một cửa ghi” với trợ lý.{" "}
        <b>Không đổi cấu trúc dữ liệu; kiểm thử +10 API (41/41) + +24 web (35/35) ✓.</b>{" "}
        Vòng sau bổ sung: <b>kéo sắp xếp trong cột Kanban</b>, <b>kéo đổi hạn ở Lịch</b>,
        và một vòng tối ưu/đối-soát (sửa 1 lỗi §5.2, gọn code optimistic) → tổng{" "}
        <b>43 API + 37 web test ✓</b>.
      </>
    ),
  },
  {
    tag: "Dọn DL",
    title: "Làm sạch + công cụ merge",
    tone: "done",
    status: "Xong (trên máy)",
    detail: (
      <>
        Công cụ <b>gộp (merge)</b> + <b>gán hàng loạt</b> + CLI (đi qua “một cửa ghi”,
        có nhật ký <Kbd>task_events</Kbd> + bản sao lưu): đã gỡ <b>54</b> mục là
        nhóm/vai-trò bị nhận nhầm thành người (<b>người 127 → 70</b>), gộp 3 biến thể
        tên, gán <b>3 dự án</b> đầu tiên (161 việc). Gộp tên mơ hồ + danh mục dự án đầy
        đủ để chủ sở hữu duyệt (mỗi việc 1 lệnh).
      </>
    ),
  },
  {
    tag: "Prod",
    title: "Lên production (Cloudflare) + DB thật",
    tone: "done",
    status: "Đã go-live",
    detail: (
      <>
        Đưa <b>API lên Cloudflare</b> (Worker + D1 remote), nạp <b>1427 việc</b> +
        người / dự án / bộ phận lên DB online. <b>Dashboard giờ chạy thẳng DB thật</b>{" "}
        (không còn bản trên máy). Dashboard và trợ lý dùng <b>chung một backend</b> —
        trợ lý ghi việc là dashboard thấy ngay, và ngược lại.
      </>
    ),
  },
  {
    tag: "Agent",
    title: "Trợ lý online + QC & dự đoán người",
    tone: "done",
    status: "Live",
    detail: (
      <>
        Trợ lý ghi việc qua <b>MCP online</b> (đã chuẩn Streamable-HTTP) — đã kết nối,
        thấy đủ <b>12 công cụ</b>. Bộ QC danh mục: <Kbd>find_master</Kbd> (đối chiếu
        người/dự án/bộ phận/nhãn <b>trước khi ghi</b>), <Kbd>update_master</Kbd> (sửa /
        gán lại), <Kbd>merge_master</Kbd> (gộp trùng, dry-run). Có{" "}
        <b>bộ định nghĩa người</b> (alias, "dễ nhầm", roster theo bộ phận) để trợ lý{" "}
        <b>dự đoán đúng người (PIC)</b>. <b>50 API + 44 web test ✓.</b>
      </>
    ),
  },
  {
    tag: "Data",
    title: "Dọn trùng người + phân loại đối tác",
    tone: "done",
    status: "Xong",
    detail: (
      <>
        Gộp các bản người trùng theo owner xác nhận (<b>127 → 56</b>; vd nta/NTA7
        thông → NTA7, Quỳnh/Qing/ThanhLH → "Thanh (Qing)"), giữ riêng 3 người tên Nam.
        Mỗi người gắn <b>loại</b>: <b>Nội bộ · Đối tác · Vai trò</b> (cờ <Kbd>kind</Kbd>)
        — đối tác (Acer, Brother…) vẫn là "người" làm đầu mối, lọc/đếm được ở trang Người
        mà không phình cấu trúc. Mỗi người cũng được gán bộ phận (suy từ task).
      </>
    ),
  },
  {
    tag: "Data",
    title: "Bộ tag chuẩn hóa (8 nhãn) + retro-tag việc cũ",
    tone: "done",
    status: "958 việc",
    detail: (
      <>
        Scan 1.429 việc thật → chốt <b>8 nhãn cắt-ngang</b> (loại công việc:{" "}
        <Kbd>vận-hành-kho</Kbd> <Kbd>dev</Kbd> <Kbd>data-ai</Kbd> <Kbd>qa</Kbd>{" "}
        <Kbd>tài-liệu</Kbd> <Kbd>nội-dung</Kbd>; chủ đề: <Kbd>kế-toán-vận-hành</Kbd>{" "}
        <Kbd>đối-tác</Kbd>), cố ý <b>không</b> đẻ nhãn trùng cột (gấp→ưu tiên, tên
        phòng→bộ phận, bảo mật/hàng-cũ→dự án). Tự gắn nhãn cho <b>958/1429 việc</b> cũ
        (67%; tối đa 2 nhãn/việc) — còn lại để trống là đúng, <b>không nhồi cho ngợp</b>.
        Trợ lý bị <b>khóa vào đúng 8 nhãn</b> (nhãn lạ bị từ chối). Chi tiết:{" "}
        <Kbd>agent-config/&lt;agent&gt;/TAGS.md</Kbd>.
      </>
    ),
  },
];

const PENDING: ReactNode[] = [
  <>
    <b>Bổ sung biệt danh / vai trò thật</b> vào bộ định nghĩa người (chỉ owner biết) — để
    trợ lý dự đoán PIC chuẩn hơn. Trùng còn sót thì nhắn "X = Y" để gộp tiếp.
  </>,
  <>
    <b>Nhắc việc tự động</b> (cron Telegram) — phần đọc nhanh đã sẵn sàng; lịch nhắc do
    trợ lý riêng của chủ sở hữu đảm nhiệm (tùy chọn).
  </>,
  <>
    <b>Deploy web dashboard ra hosting tĩnh</b> (hiện chạy local trỏ API prod) — tùy chọn.
  </>,
];

/* ------------------------------- page ------------------------------- */

export default function GuidePage() {
  return (
    <div className="mx-auto max-w-3xl pb-12">
      <h1 className="mb-1 text-xl font-semibold">Hướng dẫn sử dụng</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Tài liệu cho người dùng — hiểu hệ thống vận hành thế nào và dùng dashboard
        ra sao. Không cần kiến thức kỹ thuật.
      </p>

      <Section title="1. Hệ thống này là gì?">
        <p>
          Một công cụ <b>quản lý công việc cá nhân + dự án</b> theo tinh thần{" "}
          <i>đơn giản tối đa</i>. Việc được gắn với <b>người</b>, <b>dự án</b>,{" "}
          <b>bộ phận</b>, <b>nhãn</b>; có <b>hạn</b> và <b>mức ưu tiên</b>. Bạn có
          thể tạo/cập nhật việc theo 2 cách: tự thao tác trên dashboard, hoặc
          “nói một câu” cho trợ lý ghi giúp.
        </p>
      </Section>

      <Section title="2. Luồng vận hành tổng thể">
        <p className="mb-1">
          Mọi con đường tạo/sửa việc đều đi qua <b>một “cửa ghi” duy nhất</b>. Riêng
          trợ lý, <b>trước khi ghi luôn TRA &amp; ĐỐI CHIẾU danh mục</b> (người / dự án /
          bộ phận / nhãn) — gặp tên trùng hoặc giống nhiều thì <b>hỏi lại</b>, không tự
          bịa — nhờ vậy dữ liệu sạch, không loạn tên trùng.
        </p>
        <Mermaid chart={FLOW} />
        <ul className="ml-5 list-disc space-y-1">
          <li>
            <b>Trợ lý</b> chỉ ghi qua <b>12 công cụ chuẩn</b> — luôn tra danh mục
            trước, hỏi lại khi chưa rõ, và chỉ báo “đã lưu” khi có mã thật (không bịa,
            không SQL thô).
          </li>
          <li>
            <b>Dashboard</b> để xem nhanh — lọc nhanh — sửa nhanh hằng ngày.
          </li>
          <li>
            <b>Nhắc việc</b> (qua Telegram) tự động điểm các việc quá hạn / sắp tới
            — chạy ngầm, bạn không phải tự canh.
          </li>
        </ul>
      </Section>

      <Section title="3. Khi tạo một việc bằng trợ lý (nói 1 câu)">
        <p className="mb-1">
          Khác trước, trợ lý <b>KHÔNG ghi ngay</b>. Trước khi ghi nó luôn: (a) <b>tra
          danh mục</b> để gán đúng người/dự án, (b) <b>hỏi lại 1 câu</b> nếu trùng tên
          hoặc thiếu thông tin (vẫn mơ hồ thì để <b>Inbox</b>), rồi mới ghi. Cuối cùng
          chỉ xác nhận “đã tạo” <b>khi việc thật sự đã lưu và có mã</b> (vd{" "}
          <Kbd>TASK-2026-0042</Kbd>).
        </p>
        <Mermaid chart={SEQ} />
      </Section>

      <Section title="3b. Vì sao đôi khi trợ lý hỏi lại?">
        <p className="mb-1">
          Trợ lý hỏi lại không phải máy móc, mà để tránh sai dữ liệu:
        </p>
        <ul className="ml-5 list-disc space-y-1">
          <li>
            <b>Trùng tên danh mục</b> — vd <Kbd>nta</Kbd> vs <Kbd>NTA7</Kbd>,{" "}
            <Kbd>Tech</Kbd> vs <Kbd>Technical</Kbd>; gán bừa sẽ tạo 2 bản ghi loạn.
          </li>
          <li>
            <b>Nhầm người</b> — có nhiều người tên giống nhau (Nam ở Tech khác Nam ở
            Sales); trợ lý đề xuất 1–2 người rồi hỏi bạn chọn thay vì đoán.
          </li>
          <li>
            <b>Thiếu hạn/dự án</b> — bạn không nói rõ thì trợ lý để việc vào{" "}
            <b>Inbox</b> (chưa gán) chứ không bịa.
          </li>
        </ul>
        <p className="mt-1">Khi mọi thứ đã rõ, trợ lý ghi luôn, không hỏi.</p>
      </Section>

      <Section title="4. Vòng đời một việc (trạng thái)">
        <p className="mb-1">
          Chỉ có 2 trạng thái để thao tác nhanh: <b>Todo</b> (cần làm) và{" "}
          <b>Done</b> (xong). Bấm trạng thái một lần để đổi qua lại.
        </p>
        <Mermaid chart={STATE} />
      </Section>

      <Section title="5. Dùng Quick-add (ô “Thêm task nhanh” trên cùng)">
        <p className="mb-2">
          Chỉ <b>tiêu đề là bắt buộc</b>. Gắn thêm thông tin bằng ký hiệu, hệ thống
          tự nhận diện thành “chip” (bấm vào chip để bỏ):
        </p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Gõ</th>
                <th className="px-3 py-2 text-left font-medium">Ý nghĩa</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["#tên-dự-án", "Gắn dự án (vd #alpha)"],
                ["+tên-người", "Giao cho người (vd +Việt)"],
                ["@nhãn", "Gắn nhãn (vd @gấp)"],
                ["^bộ-phận", "Gắn bộ phận (vd ^Tech)"],
                ["p1 p2 p3 p4", "Ưu tiên: p1=Khẩn → p4=Thấp"],
                ["mai · thứ 6 · 20/06", "Hạn (hiểu tiếng Việt + ngày tháng)"],
              ].map(([a, b]) => (
                <tr key={a} className="border-t border-border">
                  <td className="px-3 py-2">
                    <Kbd>{a}</Kbd>
                  </td>
                  <td className="px-3 py-2 text-foreground/90">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2">
          Ví dụ:{" "}
          <Kbd>Làm slide pitch #alpha +Việt @gấp ^Tech p1 thứ 6</Kbd> → Enter để
          tạo.
        </p>

        <p className="mb-2 mt-4">
          <b>Sửa nhanh bằng lệnh:</b> gõ dấu <Kbd>&gt;</Kbd> ở đầu ô để chuyển ô
          thêm việc sang chế độ <b>sửa một việc đang có</b> (không tạo mới). Cú pháp:{" "}
          <Kbd>&gt; mã-việc lệnh</Kbd> — mã việc dạng <Kbd>TASK-2026-0042</Kbd>:
        </p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Gõ</th>
                <th className="px-3 py-2 text-left font-medium">Ý nghĩa</th>
              </tr>
            </thead>
            <tbody>
              {[
                [">TASK-2026-0042 done", "Đánh dấu xong (còn việc con → Enter lần nữa để ép)"],
                [">TASK-2026-0042 todo", "Mở lại về Todo"],
                [">TASK-2026-0042 +Mai", "Đổi người phụ trách (chỉ nhận người đã có)"],
                [">TASK-2026-0042 sub: a; b; c", "Thêm việc con cho việc này (tách bằng ;)"],
                [">TASK-2026-0042 under TASK-2026-0001", "Biến thành việc con của TASK-…0001"],
                [">TASK-2026-0042 unparent", "Tách ra thành việc chính"],
                [">TASK-2026-0042 title: Tên mới", "Đổi tên việc"],
              ].map(([a, b]) => (
                <tr key={a} className="border-t border-border align-top">
                  <td className="whitespace-nowrap px-3 py-2">
                    <Kbd>{a}</Kbd>
                  </td>
                  <td className="px-3 py-2 text-foreground/90">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2">
          <b>Không cần nhớ mã việc.</b> Gõ <Kbd>&gt;</Kbd> rồi gõ <b>vài chữ trong
          tên việc</b> — thanh sẽ hiện <b>gợi ý theo từng bước</b>: chọn việc → chọn
          lệnh → chọn người / việc cha. Dùng <Kbd>↑</Kbd> <Kbd>↓</Kbd> chọn,{" "}
          <Kbd>Enter</Kbd>/<Kbd>Tab</Kbd> để điền, <Kbd>Enter</Kbd> lần nữa để chạy,{" "}
          <Kbd>Esc</Kbd> để đóng gợi ý.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Gợi ý tìm trong danh sách đang mở (tối đa 500 dòng). Nếu việc nằm ngoài
          bộ lọc hiện tại sẽ không thấy — bỏ lọc rồi thử lại.
        </p>
        <p className="mt-3">
          <b>Lọc nhanh bằng tìm kiếm.</b> Gõ dấu <Kbd>/</Kbd> ở đầu ô rồi gõ{" "}
          <b>vài chữ</b> — thanh tìm khắp <b>dự án · người · bộ phận · nhãn</b>{" "}
          (mỗi gợi ý có chấm màu theo loại). Chọn một mục (<Kbd>↑</Kbd> <Kbd>↓</Kbd>,{" "}
          <Kbd>Enter</Kbd>/<Kbd>Tab</Kbd>, hoặc bấm chuột) để <b>lọc ngay bảng</b>{" "}
          theo mục đó — khỏi mở từng menu lọc. Cùng loại thì thay mục cũ; khác loại
          thì cộng dồn (vd lọc dự án <i>và</i> người). Bấm <b>Xóa lọc</b> để bỏ.
        </p>
      </Section>

      <Section title="6. Bốn cách xem (cùng một danh sách việc)">
        <ul className="ml-5 list-disc space-y-1">
          <li>
            <b>List</b> — bảng dạng cây: việc con thụt vào dưới việc chính, có nút{" "}
            <b>thu/mở</b> và <b>tiến độ</b> <Kbd>done/tổng</Kbd>. Bấm ô trạng thái để
            đổi ngay. <b>Kéo tay nắm</b> <Kbd>⠿</Kbd> ở đầu dòng để{" "}
            <b>sắp xếp thứ tự</b>; kéo <b>sang phải</b> để biến thành việc con; kéo{" "}
            <b>sang trái</b> (hoặc nút <Kbd>↥</Kbd>) để tách ra việc chính.
          </li>
          <li>
            <b>Kanban</b> — cột theo trạng thái; <b>kéo thẻ</b> sang cột khác để đổi
            trạng thái. Thẻ việc con có nhãn <Kbd>↳</Kbd>, thẻ việc cha có tiến độ{" "}
            <Kbd>done/tổng</Kbd>. (Sắp xếp thứ tự: dùng <b>List</b>.)
          </li>
          <li>
            <b>Lịch</b> — việc hiện trên ô ngày theo hạn (việc con có dấu{" "}
            <Kbd>↳</Kbd>); <b>kéo thẻ sang ô ngày khác để đổi hạn</b>; chuyển tháng /
            về “Hôm nay”.
          </li>
          <li>
            <b>Gantt</b> — dòng thời gian theo cột-ngày, <b>nhóm theo dự án</b>: mỗi
            việc là thanh <b>bắt đầu → hạn</b> (việc chỉ có hạn = hình thoi mốc), màu
            theo trạng thái. <b>Kéo thân thanh</b> để dời cả ngày bắt đầu &amp; hạn,{" "}
            <b>kéo mép phải</b> để đổi hạn, <b>bấm thanh</b> để mở chi tiết. Việc
            không có ngày / nằm ngoài khoảng hiển thị được tóm tắt số lượng ở cuối.
          </li>
        </ul>
        <p className="mt-1">
          Chọn cách xem ở <b>sidebar bên trái</b> (nhóm <i>Workspace</i>:
          List · Kanban · Lịch · Gantt). Bộ lọc (dự án, người, trạng thái, tìm theo
          tên) <b>giữ nguyên</b> khi đổi cách xem, và nằm trong địa chỉ URL nên có thể
          bookmark / chia sẻ. Nếu một việc cha có việc con nhưng bị bộ lọc giấu mất,
          dòng vẫn hiện nhãn <i>“N việc con · 0 khớp lọc”</i> để không hiểu nhầm là
          không có việc con.
        </p>
      </Section>

      <Section title="7. Thao tác nhanh hằng ngày">
        <ul className="ml-5 list-disc space-y-1">
          <li>
            <b>Ô thống kê</b> trên cùng (Đang mở / Quá hạn / Đến hạn hôm nay / Done
            / Tổng): bấm để lọc nhanh.
          </li>
          <li>
            <b>Đổi trạng thái</b>: bấm ô chọn ở List, kéo thẻ ở Kanban, hoặc kéo chip
            sang ngày khác ở Lịch để đổi hạn — đều lưu ngay.
          </li>
          <li>
            <b>Lệnh nhanh “&gt;”</b>: gõ <Kbd>&gt;TASK-2026-0042 done</Kbd> (hoặc{" "}
            <Kbd>+Việt</Kbd>, <Kbd>sub: a; b</Kbd>, <Kbd>under TASK-…</Kbd>) ngay ô
            “Thêm task nhanh” để sửa nhanh; có gợi ý từng bước.
          </li>
          <li>
            <b>Kéo–sắp xếp / việc con</b> ở List: kéo để đổi thứ tự, kéo sang phải để
            lồng thành việc con, kéo sang trái để tách ra việc chính.
          </li>
          <li>
            <b>Quản lý danh mục</b>: các trang <b>Dự án · Người · Bộ phận · Nhãn</b>{" "}
            ở thanh bên — thêm / sửa / xóa (xóa khi còn việc tham chiếu sẽ hỏi xác
            nhận). Trang <b>Người</b> có cột <b>Loại</b> (Nội bộ / Đối tác / Vai trò) +
            <b> bộ lọc</b> — gắn 1 người là <b>Đối tác</b> để lọc/đếm riêng mà không
            cần dựng cấu trúc mới.
          </li>
          <li>
            <b>Cài đặt</b>: cấu hình nhắc việc (Telegram). <b>Chế độ tối</b>: nút ở
            cuối thanh bên.
          </li>
          <li>
            <b>Khi nhờ trợ lý</b>: nói rõ người/dự án (và hạn nếu có) sẽ ghi nhanh
            hơn — thiếu thông tin thì trợ lý hỏi lại hoặc để Inbox để bạn gán sau.
          </li>
        </ul>
      </Section>

      <Section title="8. Câu hỏi thường gặp">
        <ul className="ml-5 list-disc space-y-1">
          <li>
            <b>Không gắn người/dự án thì sao?</b> Việc vào “Inbox” (chưa gán) — vẫn
            quản lý bình thường.
          </li>
          <li>
            <b>Đánh dấu xong mà còn việc con?</b> Hệ thống hỏi xác nhận trước khi
            đóng (tránh đóng nhầm).
          </li>
          <li>
            <b>Lỡ tay?</b> Mọi thay đổi trạng thái đều được ghi lịch sử; dữ liệu có
            sao lưu khôi phục theo thời điểm.
          </li>
        </ul>
      </Section>

      <hr className="my-8 border-border" />
      <p className="mb-6 text-xs text-muted-foreground">
        Phần dưới đây dành cho ai muốn nắm <b>tình trạng dự án</b>: hệ thống đã làm được
        gì, còn lại gì.{" "}
        <Badge tone="done">✅ Xong</Badge> · <Badge tone="partial">🟡 Một phần</Badge> ·{" "}
        <Badge tone="todo">⛔ Chờ / Tùy chọn</Badge>
      </p>

      <Section title="9. Tính năng & trạng thái thực hiện">
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Nhóm</th>
                <th className="px-3 py-2 text-left font-medium">Tính năng</th>
                <th className="px-3 py-2 text-left font-medium">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {FEATURES.map((f, i) => {
                const firstOfGroup = i === 0 || FEATURES[i - 1].group !== f.group;
                return (
                  <tr key={f.name} className="border-t border-border align-top">
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {firstOfGroup ? f.group : ""}
                    </td>
                    <td className="px-3 py-2 text-foreground/90">{f.name}</td>
                    <td className="px-3 py-2">
                      <Badge tone={f.tone}>
                        {f.tone === "done" ? "✅ " : f.tone === "partial" ? "🟡 " : "⛔ "}
                        {f.status}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="10. Nhật ký xây dựng (chi tiết)">
        <p className="mb-3">
          Hệ thống được dựng theo từng mốc (M1 → M5) + các bổ sung sau đó. Tóm tắt
          từng mốc kèm trạng thái:
        </p>
        <ol className="space-y-3">
          {BUILD_LOG.map((m) => (
            <li
              key={m.tag}
              className="rounded-lg border border-border bg-card/50 p-3"
            >
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <Kbd>{m.tag}</Kbd>
                <span className="font-medium text-foreground">{m.title}</span>
                <Badge tone={m.tone}>
                  {m.tone === "done" ? "✅ " : m.tone === "partial" ? "🟡 " : "⛔ "}
                  {m.status}
                </Badge>
              </div>
              <p className="text-foreground/90">{m.detail}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 mb-1 font-medium text-foreground">Còn lại (cần chủ sở hữu):</p>
        <ul className="ml-5 list-disc space-y-1">
          {PENDING.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          Nhật ký kỹ thuật đầy đủ: <Kbd>_working/</Kbd> (work log theo ngày) ·{" "}
          <Kbd>PROGRESS.md</Kbd> · <Kbd>docs/ARCHITECTURE.md</Kbd>.
        </p>
      </Section>
    </div>
  );
}
