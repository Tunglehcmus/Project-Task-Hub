# SETUP — nối agent `talent-task-de` vào "cổng ghi task" thật

## 0. Trạng thái: ĐÃ DEPLOY (2026-06-14)
- **API live:** `https://talent-task.yoyodx95.workers.dev` (Cloudflare Worker, account Theanhbk081 cá nhân, D1 `task-management` id `f43bee19-…`, region APAC).
- Contract hiện tại: health OK · `tools/list` phải có 12 tool · `create_task` qua agent key trả `TASK-...` · key sai → 401. Ghi chú: log 2026-06-14 là trước khi bổ sung master-data tools.
- `TASK_AGENT_KEY` + `TASK_API_TOKEN` = secret trên Worker (đặt bằng `wrangler secret put`, KHÔNG commit). Lấy/đổi key: `wrangler secret put TASK_AGENT_KEY`.
- **Goclaw đã wire (2026-06-14):** MCP server `task-api` (id `019ec413-…`) đã có trong tenant. Sửa 2 lớp:
  1. `url` trỏ `localhost:8787` → đổi sang endpoint deploy + prod agent key (`goclaw_mcp_servers_update`).
  2. **Streamable-HTTP compliance (nguyên nhân chính):** endpoint cũ trả **404 cho GET** (stream SSE server→client). MCP StreamableHTTP client **throw khi GET ≠ 405** → kết nối fail → agent không thấy tool nào (dù server enabled). Đã sửa `routes/mcp.ts`: **GET → 405** (no server-push), initialize phát `Mcp-Session-Id`, DELETE → 204. Redeploy + toggle server off/on để goclaw reconnect.
  - Verify live: `GET → 405`, `POST tools/list → 12 tool`, initialize có session id.
  - → Agent `task-de` **mở chat mới** và re-gọi là thấy 12 tool + ghi được.
- Lưu ý: D1 remote **đã có task thật** (import + agent ghi, vd `TASK-2026-1435`). `vars.CORS_ORIGIN` đã gồm `https://talent-task.pages.dev` + `http://localhost:5173`. MCP server-to-server không cần CORS.

### Block goclaw điền sẵn (chỉ cần dán + set TASK_AGENT_KEY)
```jsonc
{ "mcpServers": { "task-api": {
  "transport": "http",
  "url": "https://talent-task.yoyodx95.workers.dev/api/mcp/v1/http",
  "headers": { "Authorization": "Bearer <TASK_AGENT_KEY của Worker>" }
} } }
```
env runtime: `TASK_API_BASE=https://talent-task.yoyodx95.workers.dev`, `TASK_AGENT_KEY=<secret>`.

---


> Triệu chứng: agent tách payload đúng nhưng báo *"chưa ghi được vào hệ thống task — runtime
> chưa expose cổng ghi task thật"*. Đây **không phải lỗi skill** — skill + API đều đúng
> (đã test: MCP `create_task` qua agent key trả `human_id` thật). Lỗi nằm ở **runtime
> chưa trỏ tới / chưa đăng ký MCP endpoint**. Tài liệu này là phần wiring còn thiếu.

## 1. Agent cần đúng 2 thứ
| Biến | Là gì | Lấy ở đâu |
|---|---|---|
| `TASK_API_BASE` | URL gốc của Worker API (phải **reachable từ runtime goclaw**, KHÔNG phải `localhost`) | sau khi deploy / mở tunnel (mục 2) |
| `TASK_AGENT_KEY` | agent key (scope read+write task, least-privilege) | secret của Worker (mục 2) — local dev = `dev-agent-key` trong `app/api/.dev.vars` |

MCP endpoint = `${TASK_API_BASE}/api/mcp/v1/http` · auth `Authorization: Bearer ${TASK_AGENT_KEY}`.

## 2. Làm cho API reachable — chọn 1

### A. Production (Cloudflare) — bền vững. Cần tài khoản Cloudflare của owner.
```bash
cd app/api
wrangler login                                   # hoặc export CLOUDFLARE_API_TOKEN=...
wrangler d1 create task-management               # BỎ QUA nếu đã có (id f43bee19-…); chỉ cho env mới
#  database_id đã wire trong wrangler.jsonc (f43bee19-f5f8-45ae-a3e1-8426c93e2beb)
npm run db:migrate:remote                         # tạo schema trên D1 remote
npm run db:seed:remote                            # (tuỳ chọn) seed dữ liệu
wrangler secret put TASK_AGENT_KEY                # nhập key mạnh (KHÔNG dùng dev-agent-key)
wrangler secret put TASK_API_TOKEN                # owner token (cho dashboard/CRUD)
wrangler deploy                                   # -> URL: https://task-management.<acct>.workers.dev
```
→ `TASK_API_BASE = https://task-management.<acct>.workers.dev`.
Nhớ set `vars.CORS_ORIGIN` = origin web production (cho dashboard trình duyệt; MCP server-to-server không cần CORS).

### B. Test nhanh ngay — tunnel ra API local đang chạy (`:8787`)
```bash
cloudflared tunnel --url http://localhost:8787   # -> https://<random>.trycloudflare.com
```
→ `TASK_API_BASE = https://<random>.trycloudflare.com`, `TASK_AGENT_KEY = dev-agent-key` (theo `.dev.vars`).
⚠️ Tunnel để URL local lộ ra internet — chỉ dùng test, tắt sau khi xong; dữ liệu/seed là local.

## 3. Đăng ký MCP server trong goclaw (phần runtime còn thiếu)
Trong cấu hình MCP của agent runtime, thêm 1 server (tên ví dụ `task-api`) trỏ đúng endpoint:
```jsonc
{
  "mcpServers": {
    "task-api": {
      "transport": "http",
      "url": "${TASK_API_BASE}/api/mcp/v1/http",
      "headers": { "Authorization": "Bearer ${TASK_AGENT_KEY}" }
    }
  }
}
```
Sau đó set 2 env `TASK_API_BASE`, `TASK_AGENT_KEY` cho runtime agent. Skill bind sẵn ở
`skills/agent-skill-bindings.yaml` (12 tool) — không cần sửa.

## 4. Verify (phải trả `human_id` thật)
```bash
curl -s -X POST "$TASK_API_BASE/api/mcp/v1/http" \
  -H "Authorization: Bearer $TASK_AGENT_KEY" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"create_task","arguments":{"title":"ping từ agent","idempotency_key":"setup-verify-1"}}}'
# -> result.structuredContent.human_id = "TASK-2026-XXXX"  => cổng ghi đã thông
```
`tools/list` phải trả **12 tool**: `create_task`, `update_task`, `add_subtask`,
`complete_task`, `cancel_task`, `add_checklist`, `list_tasks`, `get_next_task`,
`reorder_tasks`, `find_master`, `update_master`, `merge_master`.

## 5. Checklist gỡ lỗi nhanh
- `401 Unauthorized` → `TASK_AGENT_KEY` sai / chưa set, hoặc thiếu header Bearer.
- `403` khi gọi REST master-data/settings → đúng (agent least-privilege); agent chỉ dùng 12 MCP tool task.
- Agent vẫn báo "chưa expose cổng ghi" → MCP server `task-api` chưa được runtime đăng ký (mục 3) hoặc `TASK_API_BASE` còn là localhost (runtime không tới được).
- Kết nối được nhưng tool fail → đọc `result.content[0].text` (server trả message rõ; vd 409 done-guard cần `force:true`).
