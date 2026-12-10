# UI Design Standard — Task Management

> Cập nhật: 2026-07-13. Nguồn đúc kết: các vòng build List/Kanban/Gantt/Workflow/Task Drawer/sharing co-work, `.agent/sessions/`, `_working/`, PRD và live UI.

## 1. Nguyên tắc lõi

- **Owner-speed first:** ưu tiên thao tác nhanh, ít bước, ít trạng thái. Không thêm màn hình hoặc mode nếu một control inline xử lý được.
- **Title-first:** tên task/subtask là thông tin chính. ID, PIC, hạn, tag và trạng thái chỉ là metadata hỗ trợ scan.
- **Readable identity first:** Dự án/Người/Bộ phận trong bảng và dropdown phải ưu tiên tên hoặc shortname người dùng hiểu được; mã kỹ thuật như `PRJ-*`/human-id chỉ dùng làm hint phụ hoặc tooltip, không làm nhãn chính trong cột hẹp.
- **Dense but calm:** giao diện nghiệp vụ cần dày thông tin vừa đủ, nhiều `min-w-0`, truncate hợp lý, không layout marketing/card lồng card.
- **One data model, many renderers:** List/Kanban/Calendar/Gantt chỉ là 4 cách nhìn cùng tập task và cùng URL filter state.
- **Searchable controls:** dropdown chọn dữ liệu vận hành phải dùng `Combobox` có search/focus, không quay lại native select cho bề mặt thao tác thường xuyên.

## 2. Chuẩn nhận diện bằng màu

- **Status:** chỉ hiển thị người dùng là `Todo` / `Done`; dùng vòng tròn checkbox và nền/rail rất nhẹ để scan nhanh.
- **Priority:** dùng cờ/màu hot-to-cool; không để priority chen lấn title.
- **Label:** dùng palette Notion 10 màu qua `labelColor()`.
- **Dự án · Người/PIC · Bộ phận:** luôn hiển thị dạng identity tag khi nằm trong dropdown, toolbar filter, List row hoặc Task Drawer:
  - dot màu ở đầu;
  - nền tint nhẹ;
  - text màu tương phản theo dark/light token;
  - project ưu tiên `project.color`, nếu trống dùng màu ổn định theo id/name;
  - person ưu tiên màu bộ phận nếu có, nếu trống dùng màu ổn định theo id/name;
  - department ưu tiên `department.color`, nếu trống dùng màu ổn định theo id/name.
- Không dùng màu như nguồn sự thật duy nhất. Luôn kèm label text/hint (`Dự án`, `Nội bộ`, `Đối tác`, `Vai trò`, mã dự án hoặc tên bộ phận).
- Trong cột bảng hẹp, identity tag chỉ hiển thị nhãn chính dễ đọc; mã/human-id đưa vào tooltip hoặc hint ở bề mặt đủ rộng.

## 3. Dropdown và chọn nhanh

- Click vào dropdown phải mở popover có ô tìm kiếm đã focus.
- Option cần có cấu trúc scan được: `icon/dot` → tên → tag loại → hint phụ.
- Popover render bằng portal, z-index cao hơn sticky header và không bị clipped bởi container scroll.
- Trigger nên hiển thị giá trị hiện tại như pill/tag, không chỉ plain text, nếu domain là Dự án/Người/Bộ phận/Label/Priority.
- Có `allowClear` cho bộ lọc và quan hệ nullable; clear label phải nói rõ phạm vi như `Dự án: tất cả`, `— Chưa giao —`.
- Kéo thả tree/list phải có drop intent trực quan. Reparent chỉ xảy ra khi thả vào vùng giữa/bên trong task target; vùng trên/dưới chỉ là reorder cùng cấp và không đổi parent ngầm.
- Popover luôn kẹp trong viewport (clamp left/right, flip trên/dưới) — không được tràn mép màn hình trên tablet/mobile.
- **Native date picker ẩn:** KHÔNG dùng `sr-only` cho `<input type="date">` kích hoạt qua `showPicker()` — picker neo theo rect của input, rect 1px lệch lane làm picker bung ngoài màn hình khi list scroll ngang. Chuẩn: wrapper `relative`, input `absolute inset-0 opacity-0 pointer-events-none` (rect trùng nút bấm) + `scrollIntoView({nearest})` trước rồi `focus({preventScroll:true})` (Chromium bỏ qua preventScroll với shadow field của date input).
- Kéo thả trên cảm ứng: dùng `useBoardSensors()` (`lib/dnd-sensors.ts`) — Mouse distance 5px, Touch **long-press 250ms**; phần tử kéo dùng `touch-manipulation` (không `touch-none`, trừ grip handle nhỏ chuyên dụng).

## 4. Task surfaces

- **List:** task title là lane lớn nhất; metadata ngắn, inline editable; row dùng tint/rail theo status.
- **Task Drawer:** drawer resizable, title auto-grow, status one-click, subtasks là checklist/list gọn; PIC/hạn là chip nhẹ dưới title.
- **Kanban:** chỉ hai cột user-facing (`Todo`, `Done`) trừ khi PRD thay đổi; card compact, delete/secondary action chỉ hiện khi cần.
- **Gantt/Calendar:** tự render CSS/native Date khi đủ nhu cầu; không thêm dependency chỉ để đổi skin.
- **Workflow:** activity/run rows dùng type chip và semantic left border để đọc nhanh, không mở rộng thành dashboard trang trí.
- **Shared co-work:** task identity/snapshot ở đầu; action center phải xuất hiện trước cây subtask dài trên mobile và thành sticky rail ở `lg+`. Comment composer, nhận việc, trạng thái và proposal không được nằm sau toàn bộ subtree.
- Tách rõ `Chỉ xem` và `Cộng tác`; tách tiếp quyền khỏi trạng thái tham gia `Chờ phản hồi/Đã nhận/Từ chối`. UI dùng capability flags từ API, không tự suy luận quyền từ label.
- Owner luôn giữ workspace Sidebar/Topbar trên `/shared`; Member dùng shell tối giản riêng. Không được đổi navigation hierarchy khi vào deep link.
- Metadata mobile mặc định lưới 2 cột; tree indent tối đa 24px; input/textarea mobile tối thiểu 16px; mọi nút/icon action tối thiểu 44×44px.
- Ghi chú `Nội bộ` và thread `Phối hợp` phải là hai tab/visibility rõ ràng. Nội dung cũ không tự chuyển sang shared.

## 5. Layout và responsive

- Authenticated shell routes dùng full width (`w-full min-w-0`); page nào cần narrow tự giới hạn bên trong.
- Board/list/grid phải có track ổn định (`minmax`, fixed action lanes, `min-w-0`) để text không đẩy layout.
- Không đặt card trong card. Dùng card cho item/panel thật sự, không dùng card làm nền section.
- Khi màn hẹp, ưu tiên đưa metadata xuống dòng phụ thay vì bóp title.
- **App-shell không cuộn tài liệu:** shell gốc `App.tsx` dùng `fixed inset-0` (ra khỏi flow) + `html, body { overflow: hidden }` trong `index.css`. Mọi cuộn nằm trong `main` (`overflow-y-auto`) hoặc inner scroller. Lý do: `overflow:hidden` **không** chặn được touch-pan khi `documentElement` còn overflow — chỉ `fixed` shell mới đảm bảo document không bao giờ trôi ra nền trắng trên cảm ứng.
- **Không ép một layout "fixed shell + inner scroll" cho cả desktop lẫn mobile** khi có vùng cao xếp dọc (cockpit stack dưới `lg`). Chuẩn: khoá shell chỉ `lg:` (`lg:h-full lg:min-h-0 lg:overflow-hidden`); dưới `lg` để `main` cuộn cả board, list cao tự nhiên. Inner scroller **không được nuốt vuốt dọc** — đặt `overscroll-contain` **chỉ ở `lg`** để scroll chain xuống `main`; mobile chỉ giữ cuộn ngang cho bảng rộng.
- **Kéo-thả (dnd-kit) trên cảm ứng:** luôn dùng `lib/dnd-sensors.ts` `useBoardSensors()` — Mouse `distance 5px`, Touch **long-press 250ms** (vuốt = scroll). Phần tử kéo dùng `touch-manipulation` (KHÔNG `touch-none`, trừ grip handle nhỏ chuyên dụng) + `select-none`.

## 6. Theme và token

- Mọi màu domain đi qua semantic token hoặc palette helper; không hard-code màu mới nếu đã có token.
- Dark mode phải kiểm tra text contrast, scrollbar, hover/focus và background tint.
- Màu nhận diện phải dùng tint nhẹ, không phủ cả bề mặt bằng một màu đậm.

## 7. Verification bắt buộc cho UI

- GitNexus impact trước khi sửa symbol code.
- `npm run typecheck`
- `npm test -- --run`
- `VITE_API_BASE=https://talent-task.pages.dev npm run build`
- Bundle check: `localhost:8787=0`, `https://talent-task.pages.dev>=1`.
- Với dropdown/popover: kiểm tra z-index, search focus, clear action và selected trigger.
- **Cảm ứng/mobile:** QC bằng Playwright + CDP `Input.dispatchTouchEvent` ở viewport hẹp (390) + iPad (1024), mock `/api/**` để render board thật vượt G-Auth. Kiểm: (1) vuốt trong/ngoài list = **scroll** (`window.scrollY` giữ 0, `main.scrollTop` tăng); (2) nhấn-giữ 250ms = **drag**; (3) tap = mở drawer; (4) date picker khi list scroll ngang **không slam scroll** và anchor nằm trong viewport. Chrome DevTools MCP thường không kết nối → Playwright/Chromium là cách QC thay thế.
- Nếu deploy Pages: smoke `https://talent-task.pages.dev/`, `/api/health`, unauth `/api/auth/me=401`.
- Với Talent Task sharing/co-work: dùng `.claude/skills/talent-task-cowork-qc/SKILL.md`; build/smoke đúng `https://talent-task.pages.dev`, tuyệt đối không thay bằng `talent-task.pages.dev`.
- Test trang/component thật với dữ liệu pending/accepted/declined, tree dài, checklist, comment, blocker, proposal và owner decision. Route-shell mock chỉ kiểm tra navigation, không được dùng làm bằng chứng page QC.
