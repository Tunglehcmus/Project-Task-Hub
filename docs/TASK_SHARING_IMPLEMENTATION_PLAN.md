# Chia sẻ task/subtask nội bộ — Implementation, architecture và QC

> Status: **V1 live; V2 co-work implemented and fully audited locally on branch `talent`; not deployed**
>
> Scope: `talent-task.pages.dev` / Worker `talent-task` / D1 `talent-task`
>
> Last verified: 2026-07-13

## QC correction — Owner route (2026-07-10)

User production screenshot exposed two defects missed by the initial QC:

1. Owner `/shared` was mounted outside the standard app `Layout`, so clicking the sidebar destination removed the Sidebar/Topbar.
2. The default page was a recipient inbox with zero production shares and no Owner action, leaving a large dead-end empty state.

The first report's production UI PASS is superseded for this route. Its evidence mixed local/mock recipient coverage with a Worker-domain owner check and did not execute the exact Owner click on the Pages hostname.

Corrected information architecture:

- Owner `/shared`: standard shell + searchable real-task picker + `Thiết lập chia sẻ` Share Sheet actions.
- Owner `/shared/inbox`: incoming inbox with role-aware actionable empty state.
- Member `/shared`: isolated recipient shell, unchanged least-privilege boundary.
- Sidebar wording: `Chia sẻ`; incoming inbox is explicitly `Hộp thư được chia sẻ với tôi`.

Correction QC: route regression tests for Owner vs Member shell; web typecheck; 120/120 tests; production build; exact authenticated `talent-task.pages.dev/shared` desktop check; 390×844 check (`scrollWidth=innerWidth=390`); real task search; Share Sheet load with 9 people and complete controls; empty-state CTA round trip; console 0 warning/error. No production write was performed. Source closeout commit: `e43dfdc`; latest deployment: `https://017860b0.talent-task.pages.dev`, production asset `assets/index-DcNoH37v.js` (served hash matches local build).

## 1. Outcome và phạm vi V1

Task Management vẫn là nguồn sự thật duy nhất. V1 không copy task, không tạo mirror và không cấp quyền sửa task/status cho người nhận.

| Capability | V1 đã triển khai |
|---|---|
| Identity | G-Auth `user.id` canonical, map 1:1 với `people.principal_id` |
| Recipient | Người nội bộ active, có principal hợp lệ |
| Scope | Chỉ task hoặc cả subtree hiện tại/tương lai |
| Permission | Viewer: xem + ack; Commenter: Viewer + shared comment |
| Distribution | Deep link/copy link; chưa gửi Lark |
| Recipient UI | `/shared`, `/shared/tasks/:id` |
| Public/guest/edit | Ngoài V1 |

Production tuyệt đối là `https://talent-task.pages.dev`, không phải `talent-task.pages.dev`.

## 2. Tech stack và kiến trúc

| Layer | Stack | Vai trò sharing |
|---|---|---|
| Web | React, Vite, TanStack Query, Tailwind | Share Sheet, shared inbox/detail, owner/member routing |
| Edge UI | Cloudflare Pages + Pages Functions | Host SPA và same-origin `/api/*` proxy |
| API | Cloudflare Worker, Hono, Zod | Auth/capability, owner/recipient contracts, redaction |
| Data | Cloudflare D1/SQLite, Drizzle schema | Rules, recipients, receipts, visibility, audit events |
| Identity | G-Auth | Canonical principal and first-party session cookie |
| Code intelligence | GitNexus | Pre-edit impact, compare blast radius, graph reindex |

```mermaid
flowchart LR
  O["Owner trên talent-task.pages.dev"] --> S["Task Drawer / Share Sheet"]
  S --> P["Pages Function /api proxy"]
  P --> W["Worker talent-task"]
  W --> D["D1 talent-task"]
  D --> R["Rule + recipients + receipts + events"]
  M["G-Auth member"] --> I["/shared inbox/detail"]
  I --> P
  W --> X["Redacted shared DTO"]
  X --> I
```

Same-origin proxy là quyết định quan trọng: cookie đăng nhập ở Pages là first-party, tránh lỗi SameSite giữa Pages và Worker. Frontend production dùng Pages origin làm API base; proxy mới gọi Worker.

## 3. Data model đã triển khai

Migration `0008_task_sharing_foundation.sql`:

- `people.principal_id`: nullable unique, canonical mapping tới G-Auth.
- `task_share_rules`: root task, scope `task|subtree`, state `active|revoked`, owner audit timestamps.
- `task_share_recipients`: person, permission `viewer|commenter`, lifecycle/revoke.
- `task_share_receipts`: last viewed, acknowledged, idempotent timestamps.
- `task_comments.visibility`: `owner|shared`; dữ liệu cũ mặc định `owner`.

Quan hệ được chuẩn hoá thay vì nhét JSON vào `tasks`: FK/index rõ, revoke/ack có lifecycle, subtree không cần duplicate child rows và lịch sử không mất khi đổi recipient.

## 4. Authorization và resolver

1. `sharing-auth` resolve G-Auth identity một lần/request, canonical theo `user.id`.
2. Owner allow-list được cấu hình bởi `OWNER_GAUTH_PRINCIPAL_IDS`; owner bearer/agent giữ hành vi cũ.
3. Member không được vào `/tasks`, `/people`, admin, workflow hoặc owner dashboard; chỉ `/api/shared/*`.
4. Shared access resolve rule trực tiếp và ancestor. `task` loại child; `subtree` nhận descendant hiện tại/tương lai.
5. Direct rule trên child override inherited rule tại child. Rule revoked mất hiệu lực ngay.
6. Non-recipient/revoked trả 404 thay vì 403 để không lộ task tồn tại.
7. Shared DTO loại source ref, idempotency key, owner raw, raw audit payload, private comments và owner controls.

GitNexus báo `Actor`/`Env` là HIGH, 28 direct dependents. Vì vậy hai hub type này không bị đổi; capability sharing nằm trong module riêng, giảm regression lên REST/MCP/cron hiện hữu.

## 5. API contract

### Owner

| Method | Route | Contract |
|---|---|---|
| GET | `/api/tasks/:id/share` | Direct/inherited recipient state and share count |
| PUT | `/api/tasks/:id/share` | Atomic validate/upsert scope + recipient permissions |
| POST | `/api/tasks/:id/share/revoke` | Revoke root rule and audit |

### Recipient

| Method | Route | Contract |
|---|---|---|
| GET | `/api/shared/session` | Owner/member role and mapped-person state |
| GET | `/api/shared` | Shared inbox for canonical principal |
| GET | `/api/shared/tasks/:id` | Redacted direct/inherited detail |
| POST | `/api/shared/tasks/:id/ack` | Idempotent acknowledgement |
| POST | `/api/shared/tasks/:id/comments` | Commenter-only `visibility=shared` comment |

## 6. UI/Page/content

### Owner Share Sheet

- Task Drawer có CTA `Chia sẻ task` và count.
- Chỉ hiện người nội bộ active; nhập/mapping G-Auth principal rõ ràng.
- Chọn Viewer/Commenter và task/subtree; preview nêu title, trạng thái, PIC, deadline, progress và việc cần phản hồi.
- `Lưu & sao chép link`, revoke và Undo 5 giây; mobile dùng sticky action, không overflow ở 390px.

### Recipient

- `/shared`: inbox riêng, không biến thành board view thứ năm.
- `/shared/tasks/:id`: breadcrumb, snapshot, progress tree read-only, ack, safe comments.
- Không render status toggle, edit, drag/drop, raw events hay owner-only notes.

### Deep-link content

```text
[TASK-2026-xxxx] Tiêu đề
Trạng thái · PIC · Hạn
Tiến độ: 2/5 việc con hoàn tất — còn 3 việc mở
Việc cần bạn: Xác nhận đã nắm / phản hồi blocker
Mở chi tiết: https://talent-task.pages.dev/shared/tasks/<id>
```

## 7. Lộ trình thực thi và trạng thái

| Phase | Scope | Gate | Status |
|---|---|---|---|
| P0 | Stable principal + owner/member boundary | Member cannot enumerate owner workspace | DONE |
| P1 | D1 migration + resolver + audit | Local migration/FK/auth matrix | DONE |
| P2 | Recipient API + redacted DTO | Direct/inherited/revoked/privacy/ack/comment tests | DONE |
| P3 | Owner Share Sheet | Save/copy/revoke/undo, keyboard/mobile | DONE |
| P4 | Recipient inbox/detail | Two-account read/ack/comment and no owner controls | DONE |
| P5 | Worker/Pages/D1 production | Exact target, CORS/auth/deep-link/live UI smoke | DONE |
| Future | Lark provider and delivery ledger | Separate credentials/idempotency/PII review | NOT IN V1 |
| Future | Expiring public/guest share | Separate threat model and owner approval | NOT IN V1 |

## 8. QC/audit result

| Family | Evidence | Result |
|---|---|---|
| API | typecheck; 130/130 tests | PASS |
| Web | typecheck; 116/116 tests | PASS |
| Dependency | API/web `npm audit` | PASS, 0 vulnerabilities |
| Migration | local + remote 0008; no pending; `foreign_key_check` empty | PASS |
| Authorization | owner/member, direct/inherited/task/subtree/revoked/non-recipient | PASS |
| Permission | Viewer 403 comment; Commenter 201; ack idempotent | PASS |
| Privacy | source/idempotency/raw/private comment redaction | PASS |
| Browser | two-account flow, revoke, 390×844 layout | PASS |
| Worker | production health/CORS/401 | PASS |
| Pages | new asset, same-origin health, `/shared` deep-link | PASS |
| Production owner UI | 42 tasks; sidebar + Task Drawer Share CTA | PASS |

No production task/share content was created during QC. Live task inspection was read-only.

## 9. Deploy evidence và vận hành

- Worker `talent-task`: version `9a52205e-8cf7-4247-bd88-1fa864d68617`.
- Pages: deployment `https://1a7b488a.talent-task.pages.dev`; alias `https://talent-task.pages.dev`.
- Bundle: `assets/index-DsNcIQjt.js`; contains Pages origin, zero `talent-task.pages.dev`, zero localhost and zero Worker-origin API base.
- D1: `talent-task`, migration 0008 applied, no pending.
- First visit on Pages requires one login because the cookie is intentionally first-party to Pages.

Operational smoke after future deploys:

1. Confirm Pages asset hash and `/shared` deep link 200.
2. Confirm Pages `/api/health` returns `service=talent-task-api`, production.
3. Confirm `/api/shared/session` unauthenticated returns 401.
4. Confirm CORS allows Pages origin and PUT only on Worker boundary.
5. Run owner/member/revoked matrix without creating real share data unless explicitly approved.

## 10. Residual risks/non-goals

- G-Auth principal mapping remains an owner-admin responsibility; display names are never authorization keys.
- V1 is not public, anonymous, guest-editable or multi-editor.
- No Lark token/open-id/delivery table exists yet.
- Share detail deliberately does not bypass the parent-Done/subtask guard; recipient sees progress only.
- A green test matrix means no known blocking defect in the exercised scope, not a mathematical guarantee that no future/environmental defect can exist.

## 11. V2 co-work architecture (2026-07-13)

V2 keeps the V1 authenticated/redacted boundary and adds controlled participation:

```mermaid
flowchart LR
  O["Owner shares task/subtree"] --> P["Collaborator pending"]
  P -->|Accept| A["Accepted collaborator"]
  P -->|Decline| D["Read-only until revoke"]
  A --> C["Claim unassigned subtask"]
  A --> W["Update own work + checklist"]
  A --> M["Comment / blocker"]
  A --> R["Propose status / due date"]
  R --> G{"Owner decision"}
  G -->|Current value = base| X["Approve and apply"]
  G -->|Value changed| S["Superseded / 409"]
  G -->|Reject| J["Rejected"]
```

Data additions in migration `0009_task_collaboration_v2.sql`:

- `task_share_recipients.participation_state/responded_at` for participation lifecycle.
- `task_comments.kind/resolved_at/resolved_by` for blocker lifecycle while preserving `visibility`.
- `task_share_proposals` for status/due proposals, base-value conflict detection, idempotency and decision audit.
- `collaboration_notifications` for deduplicated in-app owner/member feedback.

The API returns capability flags (`canComment`, `canRespond`, `canClaimSubtask`, `canUpdateOwnWork`, `canToggleOwnChecklist`, `canPropose`). The web app renders these flags and never treats a UI label as authorization.

## 12. V2 API and workflow

Recipient routes add respond, claim, own-work status, own checklist, create/withdraw proposal and notifications. Owner routes add pending request listing, proposal decision, two-way shared reply and blocker resolution.

Safety rules:

1. Claim is an atomic conditional update where `assignee_id IS NULL`; racing losers receive 409.
2. Only a mapped accepted collaborator assigned to the task may update status/checklist.
3. Direct status progression is `not_started → in_progress → done`; no direct reopen/cancel/root mutation.
4. Done always calls the existing completion guard and never passes `force=true`.
5. Proposal approve compares the current task field with `base_value`, conditionally claims the pending decision, then uses `updateTask` for invariants/audit.
6. Revoke returns shared access to 404 and supersedes all pending proposals for the revoked rule.

## 13. V2 responsive information architecture

- Mobile order: task snapshot → action center → checklist → task tree → collaboration tabs.
- Desktop/laptop at `lg+`: main task content plus 22rem sticky collaboration rail.
- Metadata is 2×2 on phones and 4 columns from `sm`; task-tree indentation is capped at 24px.
- Shared comment inputs use 16px on mobile to prevent iOS zoom; action targets are at least 44px.
- Owner `/shared` keeps the normal Sidebar/Topbar and gains a pending-decision queue above the task picker.
- Task Drawer comments separate **Nội bộ** and **Phối hợp**, with shared owner replies and blocker resolution.

## 14. V2 QC gates and release boundary

Required automated coverage includes role × participation × action, direct/inherited/task-only/revoked, claim race, not-own writes, completion guard, comment privacy, blocker lifecycle, proposal idempotency/double-decision/stale conflict/revoke, notification direction and actual SharedTaskPage rendering.

Required visual viewports: 320, 375, 390, 768, 1024, 1366, 1440 and 1920 in light/dark mode. Browser QC must prove no horizontal overflow, mobile action order, desktop sticky rail, visible focus and preserved navigation.

The branch does not authorize remote D1 migration, Worker/Pages deploy, live task/share mutation or push. Production remains V1 at `talent-task.pages.dev` until separately approved and verified on the exact authenticated role + route + hostname.

## 15. V2 final local audit result (2026-07-13)

| Gate | Result |
|---|---|
| API contract and invariants | Typecheck PASS; 133/133 tests PASS |
| Data migration | 0000–0009 PASS on fresh local D1; `foreign_key_check` empty |
| Web behavior | Typecheck PASS; 122/122 tests PASS across 19 files |
| Supply chain | API and Web `npm audit --audit-level=high`: 0 vulnerabilities |
| Production bundle | PASS with `VITE_API_BASE` and public origin = `https://talent-task.pages.dev`; 2 target-host markers, 0 `talent-task.pages.dev`, 0 localhost/127 |
| Pages Functions | Worker compile PASS |
| Browser E2E | Member accept → claim → work/checklist → comment → proposal; Owner sidebar + decision; all PASS |
| Responsive/a11y | 320/375 dark/390/768/1024/1366/1440/1920; overflow 0; focus visible; mobile action center before tree; desktop sticky rail |
| Production read-only smoke | `/api/health` production PASS; `/shared` 200; unauthenticated `/api/shared/session` 401 |

Three defects were found by browser QC and fixed before closeout: success-toast stacking blocked later actions, optimistic checklist state snapped back after invalidation, and completed work left an empty action-center card. The remaining build warning is the pre-existing main-chunk size (about 699 kB minified / 203 kB gzip); it is a performance debt, not a sharing correctness blocker.

Release remains a separate authorized operation: apply remote migration 0009, deploy Worker/Pages from the reviewed commit, then run exact authenticated Owner and Member production workflows on `talent-task.pages.dev`. A local production build is never evidence that production has changed.
