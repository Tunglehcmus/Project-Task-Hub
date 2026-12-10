# Project Rules — Task Management

> **AGENT ĐỌC FILE NÀY + `project.yaml` ĐẦU MỖI PHIÊN.**
> Dự án **standalone**. Repo chính thức: **`github.com/Tunglehcmus/Project-Task-Hub`** (public, tạo 2026-12-10, remote `origin`, default branch `talent`). Repo `gearvn-com/task-management` (remote `origin`) là của NTA — **không phải** dự án này. Xem bảng "Domain & hạ tầng production" ngay dưới.

## Domain & hạ tầng production (CHỐT 2026-12-10 — chuyển sang account Cloudflare pcuranus; luật, không phải gợi ý)

| | Giá trị | Vai trò |
|---|---|---|
| **Domain chính** | **`https://project-task-hub.pages.dev/`** | **Địa chỉ duy nhất của sản phẩm.** Mọi tài liệu, QC, screenshot, test E2E, cấu hình client, hướng dẫn người dùng đều dùng host này. |
| **Repo của dự án** | **`github.com/Tunglehcmus/Project-Task-Hub`** (public, remote `origin`, default branch `talent`) | Nguồn code chính thức. Push/PR về đây. |
| Repo cũ | `github.com/gearvn-com/task-management` (remote `origin`) | Của NTA/GearVN, **khác dự án này**. Chỉ đọc lịch sử; không push code Talent Task lên đó. |
| Worker gốc | `https://project-task-hub.pcuranus.workers.dev` | Chỉ để deploy/debug hạ tầng. **Không** phải địa chỉ người dùng, không đưa vào tài liệu như "trang chính". |
| Branch deploy | `talent` | `guard-prod-branch.mjs` chặn deploy từ branch khác. |
| Cloudflare account | `edf89695a0579c01e87f9d12430bd411` (pcuranus@gmail.com) | Cả Pages project `project-task-hub` lẫn Worker `project-task-hub`. Secret prod lưu local ở `app/api/.prod-secrets.local` (gitignored). |
| D1 | `project-task-hub` = `9702c486-1fef-499d-8811-93dd1ce6e9bb` | Tạo trống 2026-12-10 (không mang data cũ). |
| Đăng nhập | G-Auth, owner + allow-list = `tungld` (`OWNER_GAUTH_PRINCIPAL_IDS`, `GAUTH_ALLOWED_USERS` trong `wrangler.jsonc`) | Để trống allow-list = cả tenant GEARVN vào được. |

Pages project `project-task-hub` phục vụ SPA và **proxy `/api/*` sang Worker `project-task-hub`**, nên với trình
duyệt thì API là **cùng origin** — đó là lý do cookie phiên `tm_gauth` (`HttpOnly` · `Secure` ·
`SameSite=Lax` · `Path=/api`) hoạt động. Đừng tách frontend sang origin khác nếu chưa đổi cookie sang
`SameSite=None`.

**Host CẤM dùng** — không phải hạ tầng của dự án này, trỏ nhầm là ghi vào DB người khác:
`talent-task.pages.dev` · `talent-task.yoyodx95.workers.dev` (hạ tầng cũ account yoyodx95, D1 `ab3b0638…`) · `nta7.net` · `task-management.theanhbk081.workers.dev` (Worker + D1 `f43bee19…` của NTA, account
`66c7a2cd…`) · `api-gauth.uat.gearvn.xyz` khi nói về "production".

⚠ Hiện có **hai bản frontend cho một backend**: Pages phục vụ bundle riêng, còn Worker tự bundle một
bản qua binding `ASSETS`. Hai bản lệch nhau. Khi sửa giao diện phải build + deploy đúng chỗ đang
phục vụ `project-task-hub.pages.dev`, nếu không sẽ "sửa xong mà không thấy đổi".

## Bối cảnh

- **Dự án làm gì:** Quản trị task cá nhân + dự án, agent-first: agent goclaw ghi/cập nhật task vào DB (D1 personal hoặc `nta-poc-postgres`), dashboard tối giản 3 view (List/Kanban/Calendar) để xem nhanh — lọc nhanh — sửa nhanh, agent follow-up nhắc việc.
- **Người phụ trách:** TBD (chốt trong Q&A).
- **Backup:** TBD.
- **Liên quan dự án con khác:** Tham khảo pattern goclaw + dashboard từ `promotion-system`; tham khảo (không bê nguyên) `Project-management-system` và `Media-planning-system`.
- **Data classification mặc định:** internal.

## Triết lý thiết kế (MUST follow)

1. **Simple minimalism** — ưu tiên đơn giản tuyệt đối. Mỗi tính năng phải biện minh được tại sao cần. Khi phân vân giữa 2 phương án → chọn cái ít state, ít bảng, ít trạng thái hơn.
2. **Status model tối giản** — mặc định 4 trạng thái: `todo` · `doing` · `done` · `cancelled` (xem PRD). Không thêm trạng thái mới nếu chưa có lý do vận hành rõ ràng.
3. **Agent-first, DB-contract rõ ràng** — agent chỉ ghi DB qua skill/contract chuẩn, không tự chế SQL ad-hoc. Báo lại id sau khi ghi thành công.
4. **4 view, không hơn** — ListView, KanbanView, CalendarView, GanttView (timeline). _(Gantt thêm 2026-06-21 — owner đồng ý + PRD §10.2 cập nhật; điều hướng view nằm ở sidebar.)_ Mọi view khác là out-of-scope giai đoạn đầu.
5. **Bộ chuẩn UI đóng gói** — khi sửa giao diện, tuân thủ `docs/UI_DESIGN_STANDARD.md`: owner-speed, title-first, searchable dropdown, identity tag màu cho Dự án/Người/Bộ phận, full-width shell, dark-mode token, và checklist verify/deploy.

## ONBOARDING

1. Đọc `project.yaml` để biết owner, status, priority, next action.
2. Đọc `README.md` để hiểu phạm vi.
3. Đọc `docs/AGENT_PROJECT_MANAGEMENT_FRAMEWORK.md` để biết source-of-truth ladder, tracking, knowledge capture và verification matrix.
4. Đọc `docs/PRD.md` + `docs/RESEARCH.md` trước khi thiết kế/triển khai.
5. `git pull --rebase` trước khi sửa.
6. Tiếp tục task "In Progress" hoặc task kế tiếp.

## Luật riêng (MUST DO)

1. Giữ project ở `not-scoped` cho đến khi có owner, backup, và chốt DB target.
2. Ghi work log vào `log/` (định dạng `YYYY-MM-DD-session-NN.md`) sau task quan trọng.
3. Cập nhật `project.yaml` khi owner/status/priority/next action/source of truth thay đổi.
4. **KHAI THÁC GITNEXUS TỐI ĐA — trước · trong · sau mọi task code** (xem section dưới). Đây là luật BẮT BUỘC, áp dụng cho **mọi agent** làm việc trên repo này.

## GitNexus — BẮT BUỘC khai thác tối đa (trước · trong · sau)

> Áp dụng cho **bất kỳ agent nào** (kể cả subagent) khi đụng tới code. GitNexus là nguồn hiểu code **ưu tiên trước** grep/đọc file mò. Chi tiết tool/resource xem block `gitnexus` ở cuối file (do GitNexus tự quản lý).

**TRƯỚC khi làm (hiểu & lên kế hoạch — KHÔNG được bỏ qua):**
- Đọc `gitnexus://repo/task-management/context` đầu phiên để kiểm tra index còn mới không; nếu stale → `node .gitnexus/run.cjs analyze` (hoặc `npx gitnexus analyze`).
- Hiểu vùng code liên quan bằng `query({query: "khái niệm"})` và `context({name: "symbol"})` **trước khi** grep hay đọc file thủ công.
- **MUST `impact({target: "symbol", direction: "upstream"})` cho MỌI symbol định sửa** — báo blast radius (callers, flows, risk) cho user. Nếu HIGH/CRITICAL → **cảnh báo và chờ xác nhận** trước khi sửa.

**TRONG khi làm (làm đúng & an toàn):**
- Đổi tên symbol → dùng `rename` (hiểu call graph), **TUYỆT ĐỐI không** find-and-replace.
- Khi mở rộng sang code lạ giữa chừng → quay lại `query`/`context` thay vì đoán.
- Sau mỗi thay đổi lớn về cấu trúc → cân nhắc re-`analyze` để graph phản ánh đúng hiện trạng.

**SAU khi làm (kiểm chứng trước khi commit):**
- **MUST `detect_changes()`** để xác nhận thay đổi chỉ chạm đúng symbol/flow dự kiến; review hồi quy: `detect_changes({scope: "compare", base_ref: "main"})`.
- Re-`analyze` (PostToolUse hook tự chạy sau `git commit`/`git merge`, giữ embeddings) để index luôn khớp code mới.
- Ghi lại vào work log `log/` nếu impact analysis phát hiện điều bất ngờ.

## Nguồn dữ liệu

| Cần gì | Đọc / nguồn | Ghi chú |
|--------|-------------|---------|
| Tổng quan tài liệu | `docs/README.md` | Index tài liệu dự án |
| Nghiên cứu tham khảo + landscape | `docs/RESEARCH.md` | Đối chiếu 3 dự án + repo GitHub phổ biến |
| Đặc tả sản phẩm | `docs/PRD.md` | Data model, skill/API contract, UI, lộ trình |
| Khung quản lý agent | `docs/AGENT_PROJECT_MANAGEMENT_FRAMEWORK.md` | Source-of-truth ladder, tracking, knowledge capture, verification |
| Dữ liệu seed/sample | `data/README.md` | Phải phân loại trước khi commit |

## KHÔNG làm

- KHÔNG commit credential / token / PII / file nhạy cảm.
- KHÔNG xóa/đè file mà không backup.
- KHÔNG chuyển status khỏi `not-scoped` nếu chưa có owner, backup, và DB target.
- KHÔNG thêm bảng/trạng thái/màn hình ngoài PRD nếu chưa cập nhật PRD và được owner đồng ý.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **task-management** (3935 symbols, 8471 relationships, 289 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> Index stale? Run `node .gitnexus/run.cjs analyze` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? `npx gitnexus analyze` (npm 11 crash → `npm i -g gitnexus`; #1939).

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows. For regression review, compare against the default branch: `detect_changes({scope: "compare", base_ref: "main"})`.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `context({name: "symbolName"})`.

## Never Do

- NEVER edit a function, class, or method without first running `impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit changes without running `detect_changes()` to check affected scope.

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/task-management/context` | Codebase overview, check index freshness |
| `gitnexus://repo/task-management/clusters` | All functional areas |
| `gitnexus://repo/task-management/processes` | All execution flows |
| `gitnexus://repo/task-management/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
