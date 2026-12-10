# Quy tắc cho Agent — Task Management

> Nguồn luật đầy đủ: `CLAUDE.md`. File này nhấn mạnh luật GitNexus cho mọi agent.

## Domain chính (CHỐT 2026-12-10)

**`https://project-task-hub.pages.dev/`** là địa chỉ duy nhất của sản phẩm — dùng nó trong mọi tài liệu,
QC, screenshot, test và hướng dẫn. `project-task-hub.pcuranus.workers.dev` chỉ để deploy/debug hạ tầng.
Tuyệt đối không dùng hạ tầng cũ `talent-task.*` (account yoyodx95), `nta7.net` hay `task-management.theanhbk081.workers.dev` (hạ tầng của NTA, DB
khác). Chi tiết đầy đủ ở bảng "Domain & hạ tầng production" trong `CLAUDE.md`.

## Agent Knowledge & Tracking

Trước khi làm việc có ý nghĩa, đọc thêm `docs/AGENT_PROJECT_MANAGEMENT_FRAMEWORK.md` để biết checklist verify. Memory/session log của chủ cũ (`.agent/`, `memory/`, `_working/`, `PROGRESS.md`, `HANDOFF.md`) đã được dọn khi chuyển sang repo Project-Task-Hub (2026-12-10); work log mới ghi ở `log/`. Nếu tài liệu cũ mâu thuẫn với runtime live, ghi nhận drift thay vì đoán.

## Talent Task sharing / co-work

Khi sửa chia sẻ, quyền người nhận, `/shared`, comment phối hợp, claim, proposal hoặc notification, đọc và làm theo `.claude/skills/talent-task-cowork-qc/SKILL.md`. Production target duy nhất của capability này là `project-task-hub.pages.dev`, không phải `nta7.net`. Không được kết luận UI PASS chỉ từ route-shell mock; phải test component/page thật và exact role + route + hostname nếu có deploy.

## GitNexus — BẮT BUỘC khai thác tối đa (trước · trong · sau)

Áp dụng cho **bất kỳ agent nào** (kể cả subagent) khi đụng tới code. GitNexus là nguồn hiểu code **ưu tiên trước** grep/đọc file mò.

**TRƯỚC khi làm:** đọc `gitnexus://repo/task-management/context` (check index freshness; stale → `node .gitnexus/run.cjs analyze`) → `query`/`context` để hiểu code trước khi grep → **MUST `impact({target, direction:"upstream"})`** cho mọi symbol định sửa, cảnh báo nếu HIGH/CRITICAL và chờ xác nhận.

**TRONG khi làm:** đổi tên → dùng `rename` (KHÔNG find-and-replace); gặp code lạ → quay lại `query`/`context`; thay đổi cấu trúc lớn → cân nhắc re-`analyze`.

**SAU khi làm:** **MUST `detect_changes()`** trước commit (`detect_changes({scope:"compare", base_ref:"main"})` để review hồi quy) → re-`analyze` (hook tự chạy sau commit/merge) → ghi `log/` nếu có bất ngờ.

Chi tiết tool/resource xem block GitNexus bên dưới (do GitNexus tự quản lý).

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
