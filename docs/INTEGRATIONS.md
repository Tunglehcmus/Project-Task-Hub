# Bài học vận hành & tích hợp

> Dành cho agent/operator làm tiếp dự án Task Management. Cập nhật 2026-06-14.

Tài liệu này ghi lại các điểm dễ nhầm khi debug, deploy, xác thực và gọi MCP. Mục tiêu là phiên sau không lặp lại cùng lỗi.

## 1. Source of truth

| Hạng mục | Nguồn đúng | Ghi chú |
|---|---|---|
| G-Auth | AIHub rule `NTA G-Auth — Source-of-Truth & Auth Debugging` | Không đoán endpoint từ code cũ. |
| Task API | `app/api/` | Worker Hono, route production `talent-task.pages.dev/api/*`. |
| Dashboard web | `app/web/` | Pages project production đang là `nta7-home`. |
| Task MCP | `app/api/src/services/mcp.ts` | MCP nghiệp vụ task, không phải GoClaw admin. |
| GoClaw admin MCP | `/Users/nta7/NTA_PROJECT/nta-goclaw*` | Quản trị agents/skills/mcp-servers. |
| Worklog mới nhất | `_working/2026-06-14_task-detail-click-deploy.md` | Ghi lại fix Kanban/Calendar task detail click + Pages deploy. |

## 2. Bài học G-Auth

### Luồng đúng

Frontend không gọi G-Auth trực tiếp.

1. Dashboard gọi same-origin `POST /api/auth/login`.
2. Worker gọi G-Auth với `X-Tenant-ID`.
3. Worker lưu access token trong HttpOnly cookie `tm_gauth`.
4. Frontend gọi API bằng `credentials: "include"`.
5. Protected API đọc bearer hoặc cookie rồi validate qua `/v1/me`.

### Cấu hình đang dùng

| Key | Value |
|---|---|
| Primary base URL | `https://gauth-api.gearvn.xyz` |
| Fallback base URL | `https://api-gauth.uat.gearvn.xyz` |
| Login path | `/v1/admin/auth/login/username` |
| Me path | `/v1/me` |
| Tenant header | `X-Tenant-ID` |
| Tenant ID | `019b01a2-3647-7a8f-98ad-67cc00c35d8c` |

### Quy tắc fallback

- Chỉ fallback sang UAT khi primary trả `401`.
- Không fallback khi primary lỗi mạng, `5xx`, sai schema hoặc thiếu tenant.
- Không log password, access token, cookie hoặc full response có token.

### Điều dễ nhầm

- `VITE_API_TOKEN` đã bỏ khỏi frontend. Đừng thêm lại.
- Login thành công thật cần credential G-Auth thật. Không có credential thì chỉ verify được anonymous `401` + mock tests.
- Cookie path là `/api`, nên cookie chỉ đi cùng API route. Đây là chủ ý.

## 3. Bài học Cloudflare deploy

| Thành phần | Production |
|---|---|
| Domain | `https://talent-task.pages.dev` |
| Worker route | `talent-task.pages.dev/api/*` |
| Worker name | `task-management` |
| Pages project | `nta7-home` |
| Cloudflare account | `66c7a2cd2dfc18cf735cc0209cf34979` |

### Deploy API

```bash
cd app/api
CLOUDFLARE_ACCOUNT_ID=66c7a2cd2dfc18cf735cc0209cf34979 \
  npx wrangler deploy \
  --route "talent-task.pages.dev/api/*" \
  --var ENVIRONMENT:production \
  --var CORS_ORIGIN:https://talent-task.pages.dev \
  --var STALE_DAYS:5 \
  --var GAUTH_BASE_URL:https://gauth-api.gearvn.xyz \
  --var GAUTH_FALLBACK_BASE_URL:https://api-gauth.uat.gearvn.xyz \
  --var GAUTH_LOGIN_PATH:/v1/admin/auth/login/username \
  --var GAUTH_ME_PATH:/v1/me \
  --var GAUTH_TENANT_ID:019b01a2-3647-7a8f-98ad-67cc00c35d8c
```

### Build + deploy web

```bash
cd app/web
VITE_API_BASE=https://talent-task.pages.dev npm run build

CLOUDFLARE_ACCOUNT_ID=66c7a2cd2dfc18cf735cc0209cf34979 \
  npx wrangler pages deploy dist \
  --project-name nta7-home \
  --branch main \
  --commit-dirty=true
```

### Bài học CORS

- Production phải gọi same-origin `https://talent-task.pages.dev/api/...`.
- Local `.env.local` có thể đang trỏ `workers.dev`; kiểm tra trước khi debug CORS.
- Nếu browser báo CORS từ `talent-task.yoyodx95.workers.dev`, đó là lỗi API base local/build, không phải lỗi G-Auth.
- Kiểm nhanh:

```bash
rg "workers\\.dev|task-management\\.theanhbk081" app/web/dist
```

### Verify Pages deploy

Deploy Pages báo success chưa đủ. Sau deploy phải kiểm custom domain đang serve asset mới:

```bash
curl -fsS https://talent-task.pages.dev/ | rg -o 'assets/index-[A-Za-z0-9_-]+\\.js|assets/index-[A-Za-z0-9_-]+\\.css'
curl -fsS https://talent-task.pages.dev/assets/<hash>.js | rg -o "Mở chi tiết"
```

Ví dụ deployment `2026-06-14` cho fix task detail click:

- Pages preview: `https://0daa2aa3.nta7-home.pages.dev`
- Production JS: `assets/index-Gr6smA8R.js`
- JS production chứa text `Mở chi tiết`.

## 4. Có hai MCP khác nhau

| | Task MCP | GoClaw admin MCP |
|---|---|---|
| Server name | `talent-task-de` | `nta-goclaw-admin` |
| Mục đích | Nghiệp vụ task | Quản trị nền tảng GoClaw |
| Endpoint | `POST {API_BASE}/api/mcp/v1/:transport` | local `http://127.0.0.1:18790/mcp/admin` · canonical `https://goclaw-mcp.nta7.net/mcp/admin` |
| Auth | `Authorization: Bearer $TASK_AGENT_KEY` | `Bearer $GOCLAW_GATEWAY_TOKEN` + `X-GoClaw-User-Id` |
| Số tool gần nhất | 12 | 19 vào 2026-06-14 |
| Source | `app/api/` | `/Users/nta7/NTA_PROJECT/nta-goclaw` và `/Users/nta7/NTA_PROJECT/nta-goclaw-mcp` |

## 5. Cách đếm MCP tool cho đúng

Hỏi “MCP có bao nhiêu tool” thì phải gọi `tools/list` live trên đúng server.

Không làm:

- Không đếm từ catalog tĩnh nếu chưa `git pull`.
- Không suy server down từ `curl GET` trả `000` hoặc `4xx`.
- Không in token vào log để ép gọi live.

### Task MCP

```bash
cd app/api
npx wrangler dev --port 8787 --local

curl -s -X POST \
  -H "Authorization: Bearer $TASK_AGENT_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' \
  http://localhost:8787/api/mcp/v1/http
```

### GoClaw admin MCP

```bash
cd /Users/nta7/NTA_PROJECT/nta-goclaw-mcp
git pull
make snapshot
```

`make snapshot` tự lấy token từ môi trường và không in token ra output.

## 6. Checklist verify trước khi báo xong

Chạy tối thiểu:

```bash
cd app/api && npm run typecheck && npm test
cd app/web && npm run typecheck && npm test
cd app/web && VITE_API_BASE=https://talent-task.pages.dev npm run build
```

Smoke production:

```bash
curl -fsS https://talent-task.pages.dev/api/health
curl -i -s https://talent-task.pages.dev/api/auth/me | head -n 20
curl -i -s https://talent-task.pages.dev/api/tasks | head -n 20
```

Kỳ vọng khi chưa login:

- `/api/health` trả `200`.
- `/api/auth/me` trả `401`.
- `/api/tasks` trả `401`.
- Browser production render login page.
- Network gọi `https://talent-task.pages.dev/api/auth/me`, không gọi `workers.dev`.

## 7. GitNexus bắt buộc khi đụng code

Trước khi sửa code:

1. Đọc `gitnexus://repo/task-management/context`.
2. Dùng `query` hoặc `context` để hiểu luồng.
3. Chạy `impact({ target, direction: "upstream" })` cho symbol sẽ sửa.
4. Nếu `HIGH` hoặc `CRITICAL`, báo rõ và chờ xác nhận.

Sau khi sửa:

1. Chạy `detect_changes()`.
2. Nếu review hồi quy, chạy `detect_changes({ scope: "compare", base_ref: "main" })`.
3. Chạy `node .gitnexus/run.cjs analyze`.

Lưu ý: worktree hiện có nhiều thay đổi từ nhiều phiên. `detect_changes(compare main)` có thể báo `critical` vì cả nhánh lớn, không riêng phần vừa sửa.

## 8. Bài học UI layout

### Draggable card/chip vẫn có thể click mở detail

Lỗi đã gặp: Kanban và Calendar hỗ trợ drag/drop nhưng chưa click mở task detail. Fix đúng là sửa leaf component đang draggable:

- Kanban: `KanbanCard`.
- Calendar: `CalendarChip`.

Quy tắc:

- Nếu leaf component đã có `task.id`, gọi `useTaskDrawer((s) => s.open)` ngay tại leaf.
- Tránh truyền callback qua parent nếu parent có impact cao và không cần đổi.
- Không override `onKeyDown` sau `{...listeners}` / `{...attributes}` của `@dnd-kit`; có thể làm mất keyboard sensor. Với Kanban đang có `KeyboardSensor`, chỉ thêm `onClick` là đủ.
- Dùng `title="Mở chi tiết: ..."` để hỗ trợ tooltip đơn giản và giúp browser verification có selector ổn định.
- Verify cả 2 path: click Kanban card mở `TaskDrawer`, click Calendar chip mở `TaskDrawer`.

### Cột action trong grid không được phụ thuộc vào cell optional

Lỗi đã gặp: cột xóa trong list task bị lệch. Dòng có `DueBadge` thì nút xóa nằm đúng cột cuối; dòng không có hạn thì `DueBadge` render `null`, row chỉ còn 7 child trong khi `ROW_GRID` có 8 lane, nên CSS grid auto-place nút xóa vào lane "Hạn".

Quy tắc khi làm UI dạng table bằng CSS grid:

- Header và row phải có số lane ổn định.
- Cell optional nên render placeholder, hoặc action cuối phải được gán vị trí grid rõ ràng như `col-start-8`.
- Không chỉ nhìn screenshot. Dùng DevTools đo `row.children.length`, `getComputedStyle(button).gridColumnStart` và `getBoundingClientRect()` của các dòng có/không có dữ liệu optional.
- Nếu symbol row component có impact HIGH, ưu tiên fix scoped ở wrapper/list view khi đủ an toàn. Ví dụ fix trong `ListView`: `[&>.group>:last-child]:col-start-8`.

### Scroll ngang của bảng phải nằm trong card

Lỗi đã gặp: bảng task rộng làm page scroll ngang và nội dung bị trượt dưới sidebar.

Quy tắc:

- Layout chính dùng `min-w-0` và `overflow-x-hidden`.
- Card/list chứa bảng mới dùng `overflow-x-auto`.
- Sau khi sửa, verify bằng browser runtime: `document.documentElement.scrollWidth === document.documentElement.clientWidth`; riêng table scroller có thể có `scrollWidth > clientWidth`.
- Chụp screenshot ở ít nhất 2 viewport desktop, ví dụ 1365px và 2048px.

## 9. Tóm tắt “đừng lặp lại”

- Đừng đưa G-Auth token xuống frontend.
- Đừng thêm lại `VITE_API_TOKEN`.
- Đừng gọi G-Auth trực tiếp từ browser.
- Đừng fallback UAT ngoài trường hợp primary `401`.
- Đừng debug production bằng local `.env.local` chưa kiểm tra.
- Đừng nhầm Task MCP với GoClaw admin MCP.
- Đừng báo deploy xong nếu chưa curl health + mở browser production.
- Đừng báo Pages deploy xong nếu chưa kiểm custom domain đang serve asset hash mới.
- Đừng báo test pass nếu chưa chạy test trong chính lượt làm đó.
- Đừng để CSS grid dạng table phụ thuộc vào child có thể render `null`.
- Đừng override handler keyboard của `@dnd-kit` khi chỉ cần click mở detail.
