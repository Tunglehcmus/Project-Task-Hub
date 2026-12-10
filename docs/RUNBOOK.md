# RUNBOOK — Task Management (ops, backup, restore)

> Vận hành hệ Task Management (Worker API `app/api` + dashboard `app/web` + agent `talent-task-de`). PRD §13 (non-functional), §3 (backup = D1 Time Travel).

## 1. Deploy (owner — cần Cloudflare auth)

> 🚨 **CHỈ DEPLOY TỪ BRANCH `talent`.** Worker production chạy commit `8825500` (tip của `talent`). Commit đó **không nằm trong `main`** — `main` thiếu tính năng chia sẻ task, migration `0008`/`0009` và binding `ASSETS`. Deploy từ branch khác sẽ **đè mất production**; đã xảy ra một lần (deployment Cloudflare 2026-07-21: *"Restore Talent sharing V2 source 8825500 after accidental overwrite"*).
>
> `npm run deploy`, `db:migrate:remote`, `db:seed:remote` đã gắn chốt chặn (`app/api/tools/guard-prod-branch.mjs`) — sai branch là dừng. Ép chạy: `ALLOW_PROD_FROM_ANY_BRANCH=1`.
>
> **KHÔNG merge branch này vào `main` khi chưa được chủ repo (NTA7) đồng ý.**

> ✅ **Hạ tầng hiện hành (verify 2026-08-15, `wrangler whoami` + `d1 list`):** account Cloudflare `b429cce0d3901b7126da18171d899e27` (**yoyodx95@gmail.com**), D1 `talent-task` = `ab3b0638-542a-404d-8e4f-154d73308ab8`, Worker live `https://talent-task.yoyodx95.workers.dev`, UI `https://talent-task.pages.dev`. Block dưới là runbook from-scratch / disaster-recovery — bỏ `d1 create` (DB đã tồn tại); `npm run deploy` chỉ re-deploy.

```bash
cd app/api
git checkout talent                        # BẮT BUỘC — production deploy từ branch này
wrangler login                             # tài khoản yoyodx95@gmail.com
wrangler d1 create talent-task             # BỎ QUA — đã tồn tại (id ab3b0638-…); chỉ cho env mới
npm run db:generate && npm run db:migrate:remote
wrangler secret put TASK_API_TOKEN          # token dashboard/owner
wrangler secret put TASK_AGENT_KEY          # key agent/cron (least-privilege)
npm run deploy                              # → https://talent-task.yoyodx95.workers.dev
```

Dashboard: đặt `app/web/.env.local` (`VITE_API_BASE` = URL Worker, `VITE_API_TOKEN` = TASK_API_TOKEN) → `npm run build` → host `dist/` (Cloudflare Pages / static).

Health: `GET /api/health` → `{ data: { ok: true } }`.

## 2. Backup = D1 Time Travel (built-in, không tự build)

D1 giữ lịch sử point-in-time (mặc định ~30 ngày). Không cần job backup riêng.

```bash
# xem điểm khôi phục hiện có
wrangler d1 time-travel info task-management --remote

# khôi phục về 1 thời điểm (ISO) hoặc bookmark
wrangler d1 time-travel restore task-management --timestamp=2026-06-13T00:00:00Z
wrangler d1 time-travel restore task-management --bookmark=<bookmark-id>
```

**Export định kỳ (tùy chọn, để giữ bản SQL ngoài D1):**
```bash
wrangler d1 export task-management --remote --output=backup-$(date +%F).sql
# KHÔNG commit file này (chứa dữ liệu nội bộ — xem data/README.md)
```

**Local dev:** state ở `app/api/.wrangler/state/v3/d1` (gitignored). Xóa để reset; `db:migrate:local` + `db:seed:local` để dựng lại.

## 3. Khôi phục sau sự cố
1. `time-travel info` → chọn timestamp/bookmark trước sự cố.
2. `time-travel restore`.
3. Verify: `wrangler d1 execute task-management --remote --command "SELECT count(*) FROM tasks;"` + `GET /api/summary`.
4. `task_events` (append-only) giúp truy vết "ai/khi nào đổi gì".

## 4. Rotate secret
```bash
wrangler secret put TASK_API_TOKEN     # cập nhật lại VITE_API_TOKEN ở dashboard
wrangler secret put TASK_AGENT_KEY      # cập nhật lại config agent talent-task-de + cron
```

## 5. Quan sát / sức khỏe
- `GET /api/summary` — counts tổng quan.
- `GET /api/tasks?filter=overdue|stale` — read-surface cho cron goclaw của owner (§8).
- Worker logs: `wrangler tail task-management` (observability bật trong wrangler.jsonc).

## 6. Còn để mở (Phase sau — PRD §12 M5)
- Timeline/Gantt tab (tự render CSS bar).
- Subtask-thật + dependency (`task_deps`) — hiện chỉ subtask 1 cấp + checklist nhẹ.
- LLM summary cron hằng ngày (nếu owner muốn; mặc định để goclaw system của owner lo).
