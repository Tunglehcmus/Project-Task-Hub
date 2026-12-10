# SETUP — Pipeline "transcript → task qua agent" trên GoClaw + AgentBrain riêng

> Tài liệu **cấu hình**, không phải mô tả kiến trúc. Kiến trúc + lý do thiết kế đọc
> `docs/WORKFLOW_OPS_CONSOLE.md`; wiring agent ghi task đọc `agent-config/nta-task-de/SETUP.md`.
> Dùng khi bạn muốn chạy lại pipeline này bằng **tenant GoClaw** và **account AgentBrain của mình**
> (thay cho cấu hình đang chạy production).
>
> Soạn 2026-08-15, sau khi scan trực tiếp repo + 2 hạ tầng thật (kết quả ở §1).

---

## 1. Hiện trạng đã kiểm chứng (không phải giả định)

| Thành phần | Trạng thái thật | Bằng chứng |
|---|---|---|
| AgentBrain account | Org **GEARVN** `019e52b6-00f1-758d-bed7-f75bfa58ebad`, role `admin`, **140 knowledge** | `whoami` + `list({resourceType:"knowledge"})` |
| Nguồn transcript | **Có** `sourceKind = media_transcript` (vd `d8333f1a-c4d9-414c-9171-12a7ab997c6f`, họp "Kiến trúc Máy tính & Tối ưu Phần cứng cho AI") | `list` |
| Đọc nội dung | `read` trả `markdownContent` đủ 3 phần `## Summary` / `## Topics` / `## Key Moments` — đúng dạng `distillKnowledge()` cần | `read({resourceType:"knowledge", id})` |
| `canMcpUse: false` trên knowledge | **Không chặn** đọc bằng API key — vẫn trả markdown đầy đủ | cùng lệnh `read` |
| GoClaw endpoint đang dùng ở máy này | `https://goclaw-mcp.nta7.net/mcp/public`, token `GOCLAW_GATEWAY_TOKEN`, role `client` | `scripts/nta-goclaw-mcp.sh` |
| Agent trong scope token đó | `tai-de`, `stocktake-de`, `tu-n`, `nta-leader` — **chưa có** `task-de` / `meeting-extract` | `goclaw_agents_list` |
| Truy cập `task-de` bằng token đó | `permission denied for agent` | `goclaw_agents_get({agent:"task-de"})` |
| Task API + MCP | `https://talent-task.yoyodx95.workers.dev/api/mcp/v1/http`, 12 tool, đọc/ghi được | MCP `talent-task` |

→ Hai việc phải làm mới: **tạo 2 agent trên tenant GoClaw của bạn** và **cấp cho Worker một token
GoClaw đủ quyền wake 2 agent đó** (token `client` hiện tại không wake được).

> **Đính chính 2026-08-16.** Hai dòng "chưa có `task-de`/`meeting-extract`" và `permission denied`
> ở trên chỉ đúng cho **scope token trên máy Mac**. GoClaw thật chạy ở **máy Linux**
> (`talent-ROG-Strix-G512LI`, docker `goclaw-goclaw-1` @ `100.98.70.109:18790`, vào bằng Tailscale
> SSH `talent@…`, token admin ở `~/projects/goclaw/.env`). Ở đó cả `task-de` lẫn `meeting-extract`
> **đã tồn tại** và `task-de` đã được grant MCP `task-api`. §9 vì vậy chỉ còn lại bước 1, 4, 5, 6.
> Chi tiết + phần Telegram: `_working/2026-08-16_task-de-telegram-bind.md`.

---

## 2. Bốn khối cấu hình

```
① AgentBrain (nguồn)      ② GoClaw (2 agent)          ③ Worker (điều phối)   ④ D1 (hàng đợi + task)
   API key + org             meeting-extract              secrets + vars          workflow_runs
   knowledge media_transcript task-de (+MCP task-api)      cron gate               workflow_run_items
                                                                                   tasks
```

Nguyên tắc bất biến — **giữ nguyên khi port sang hạ tầng khác**:

1. **Trình duyệt không bao giờ giữ token GoClaw/AgentBrain.** Mọi call là server-side từ Worker.
2. **Extractor và writer là 2 agent khác nhau.** Không đưa transcript thô cho `task-de`.
3. **Thành công = tra DB theo `idempotency_key`**, không phải đọc câu trả lời của agent.
4. **Review gate (`stage:true`) là biện pháp chống prompt-injection** từ nội dung transcript.

---

## 3. ① AgentBrain — cấu hình nguồn

### 3.1 Biến

| Biến (Worker) | Giá trị cho account của bạn | Loại |
|---|---|---|
| `AGENTBRAIN_API_KEY` | API key của org GEARVN | **secret** |
| `AGENTBRAIN_MCP_URL` | `https://agent-brain-mcp.hi.gearvn.xyz/mcp` (mặc định trong code) | var |
| `AGENTBRAIN_TRACKER_ID` | chỉ cần nếu dùng luồng tracker cũ (M6); pipeline meeting **không cần** | var |

### 3.2 Giao thức Worker đang nói với AgentBrain

`services/agentbrain.ts` tự cài MCP streamable-http, không dùng SDK:

```
POST {AGENTBRAIN_MCP_URL}   header: X-API-Key: <key>, Accept: application/json, text/event-stream
  1) initialize (protocolVersion 2025-03-26)  → lấy header Mcp-Session-Id
  2) notifications/initialized                 (kèm Mcp-Session-Id)
  3) tools/call { name, arguments }            (kèm Mcp-Session-Id)
kết quả nằm ở  result._meta.data.data      ← không phải result.content
timeout 30s
```

Tool dùng đúng 2 cái: `list({resourceType:"knowledge", query:{limit:25, page:N}})` (quét tối đa 5
trang, lọc `sourceKind === "media_transcript"`) và `read({resourceType:"knowledge", id})`.

### 3.3 Điều kiện nguồn phải thoả

- Transcript phải có `sourceKind = "media_transcript"` — `filterMeetings()` bỏ qua mọi kind khác.
- Ngày họp lấy từ `createdAt` (10 ký tự đầu). Không có `createdAt` → item bị loại.
- Nên có `## Key Moments`: `distillKnowledge()` cắt từ đó trở đi, chỉ đưa Summary + Topics cho
  extractor (giảm nhiễu + chi phí). Không có mục này thì gửi nguyên bài, vẫn chạy.

**Nếu đổi sang AgentBrain khác:** phải kiểm tra lại 2 chỗ hard-code là `sourceKind` và đường
unwrap `result._meta.data.data`. Gateway khác trả `result.content[0].text` → phải sửa `mcpCall`.

---

## 4. ② GoClaw — tạo 2 agent

### 4.1 `meeting-extract` (tách action item)

Cấu hình **khoá cứng**, đã trả giá để tìm ra:

| Trường | Giá trị | Lý do |
|---|---|---|
| `agent_key` | `meeting-extract` | trùng `EXTRACTOR_AGENT_KEY` trong `services/goclaw.ts:18` |
| `model` / `provider` | `gpt-5.5` / `04a-codex` | đã validate trên transcript thật |
| `self_evolve` | **OFF** | tự tiến hoá làm trôi prompt |
| `max_tool_iterations` | **8** (tối thiểu 3) | thấp hơn → agent đốt vòng lặp vào housekeeping rồi trả lời `"..."` |

> ⚠ Bẫy đã dính: gọi `goclaw_agents_update` chỉ với `agent_description` từng **âm thầm reset** agent
> về opus/claude-cli/self_evolve. Mỗi lần sửa phải truyền lại đủ `model` + `provider` + `self_evolve`.

Yêu cầu đầu ra của prompt: JSON các action item, **mỗi item có `kind = action | decision`**.
Parser (`parseExtractedItems`) đã chịu được schema drift nên không cần ép cứng tên field:

- bọc ngoài chấp nhận: mảng trần, hoặc `{action_items|actionItems|items|tasks|actions: [...]}`
- alias field: `title|action|action_item|task|name|item` · `owner|assignee|responsible|who` ·
  `deadline|due|due_at|due_date|dueDate|when` · `project|topic|area` · `note|notes|context|description|detail`
- giá trị rỗng nghĩa: `null|none|n/a|tbd|chưa rõ|không có|-|—` → tự quy về null

Nhãn `kind` để `consolidateMeetingItems()` gộp: **≥3 `decision` trong một họp** → gom thành 1 task
"Soạn, hoàn thiện & ban hành văn bản «…»" (các điều khoản nằm trong note) + giữ các action thật.
Đây là fix cho sự cố 1 cuộc họp chính sách đẻ ra 22 task.

### 4.2 `task-de` (ghi task)

- `agent_key` = `task-de` (khớp `wakeTaskDe`).
- Gắn MCP server `task-api`:

```jsonc
{ "mcpServers": { "task-api": {
  "transport": "http",
  "url": "https://talent-task.yoyodx95.workers.dev/api/mcp/v1/http",
  "headers": { "Authorization": "Bearer <TASK_AGENT_KEY của Worker>" }
} } }
```

- Skill hard-bind theo `skills/agent-skill-bindings.yaml`: `task-create`, `task-update`,
  `task-query`, `task-tag`. Guardrail: chỉ ghi qua MCP, không raw SQL, chỉ báo thành công khi có
  `human_id`, luôn set `idempotency_key`.
- Luật nghiệp vụ bắt buộc (server ép): **đúng 1 nhãn impact** `Revenue | Profit | Operations`;
  người/dự án/bộ phận phải `find_master` trước, agent **không** được tạo master mới.

> ⚠ Bẫy MCP streamable-http: endpoint phải trả **405 cho GET** (không server-push), phát
> `Mcp-Session-Id` khi initialize, **204 cho DELETE**. Trả 404 cho GET → client MCP throw → agent
> thấy 0 tool dù server đang "enabled". Sửa xong phải toggle server off/on để GoClaw reconnect.

### 4.3 Token wake cho Worker

Worker gọi: `POST {GOCLAW_HTTP_BASE}/v1/agents/{agent_key}/wake`

```
Authorization: Bearer <GOCLAW_TASK_DE_WAKE_TOKEN>
X-GoClaw-User-Id: <GOCLAW_USER_ID hoặc "system">
body: { message, session_key: "tm-<agent>:<ts>", metadata: { source } }
→ { content, run_id }
```

Token này **rộng — wake được mọi agent trong scope**, nên giữ như secret Worker, không đưa ra
browser. Token `role: client` đang dùng cho MCP admin ở máy bạn **không đủ quyền** (đã test:
`permission denied for agent`). Cần mint token có quyền wake `task-de` + `meeting-extract`.

Timeout: wake thường 55s, extract 130s (một họp/lần). Đây là lý do pipeline chia pha.

---

## 5. ③ Worker — secrets, vars, cron

### 5.1 Secrets (`wrangler secret put <NAME>`, không commit)

| Secret | Dùng cho |
|---|---|
| `TASK_API_TOKEN` | owner: dashboard + mọi route `requireOwner` (kể cả `/sync-agentbrain*`) |
| `TASK_AGENT_KEY` | agent: MCP `/api/mcp/*` + read-surface cron |
| `GOCLAW_TASK_DE_WAKE_TOKEN` | wake `task-de` **và** `meeting-extract` |
| `AGENTBRAIN_API_KEY` | đọc knowledge |

### 5.2 Vars (`wrangler.jsonc`)

`GOCLAW_HTTP_BASE` (mặc định `https://goclaw-mcp.nta7.net`), `GOCLAW_USER_ID`,
`AGENTBRAIN_MCP_URL`, `CORS_ORIGIN`, `STALE_DAYS`, cụm `GAUTH_*`.

`GET /api/workflows/capabilities` trả `{taskDe, agentbrain}` — chính là 2 cờ
`goclawConfigured(env)` / `agentbrainConfigured(env)`. `agentbrainConfigured` **từ chối** các key
rác `changeme|dummy|local-preview|test`, nên đặt key thật mới bật được UI.

### 5.3 D1

Bảng cần có: `tasks`, `workflow_runs`, `workflow_run_items` (migration `0004` trở đi),
`app_settings`. Chạy `npm run db:migrate:remote`.

### 5.4 Cron (mặc định vô hiệu)

`triggers.crons = ["0 * * * *"]`. Handler chỉ chạy khi `app_settings.agentbrain_cron_enabled = 'true'`;
mỗi tick: extract 1 họp + drain 4 item. Bật bằng upsert D1:

```bash
wrangler d1 execute task-management --remote \
  --command "INSERT INTO app_settings(key,value) VALUES('agentbrain_cron_enabled','true') \
             ON CONFLICT(key) DO UPDATE SET value='true'"
```

Khuyến nghị: để **OFF** cho tới khi chạy tay sạch ít nhất 1 cuộc họp.

---

## 6. Verify theo từng chặng (làm đúng thứ tự)

| # | Kiểm | Lệnh | Đạt khi |
|---|---|---|---|
| 1 | AgentBrain đọc được | MCP `list` + `read` một knowledge | có `markdownContent`, `sourceKind=media_transcript` |
| 2 | Worker thấy đủ tích hợp | `GET /api/workflows/capabilities` (owner token) | `{"taskDe":true,"agentbrain":true}` |
| 3 | Wake được extractor | `POST /api/workflows/sync-agentbrain {"phase":"extract","dryRun":true}` | trả `meetings[]` + `dataFrom/dataTo` |
| 4 | Tách thật, có review gate | `{"phase":"extract","meetingId":"<id>","stage":true}` → `GET /sync-agentbrain/staged` | staged ra item sạch, chưa tạo task nào |
| 5 | Ghi được qua task-de | `POST /sync-agentbrain/stream {"approveIds":[…]}` (SSE) | event `task` từng dòng, kết `done` |
| 6 | Task có thật | `list_tasks` hoặc tra `tasks.idempotency_key = agentbrain:meeting:<mid>:item:<hash>` | có `human_id` `TASK-YYYY-NNNN` |

Chặng 5→6 là chỗ dễ ngộ nhận nhất: item `needs_review` **không** nghĩa là hỏng — nghĩa là agent
trả lời mà DB không có row mang đúng key. Xử lý bằng cách xem `reviewReason` (500 ký tự đầu câu
trả lời của agent), không phải chạy lại mù.

---

## 7. Bẫy đã trả giá — đừng lặp lại

| Bẫy | Hậu quả thật | Cách tránh |
|---|---|---|
| Tin lời agent báo "đã tạo" | task-de báo 14 task khi chỉ có 4 | verify bằng `select tasks where idempotency_key = ?` |
| Drain concurrency 4 | task-de abort ở 55s | sync 2 / streaming 1 |
| Update agent chỉ với description | agent bị reset sang opus + self_evolve | luôn truyền lại model/provider/self_evolve |
| Đưa transcript thô cho task-de | chậm, không review được, sai vai trò | extract riêng, mỗi wake 1 item sạch |
| Gộp extract vào nút "tạo" | kéo nhầm cuộc họp ngoài ý muốn | `stream` chỉ drain; extract là pha riêng owner chọn |
| `LIKE '<uuid đầy đủ>'` trên D1 | query chết | lọc bằng pattern `%:item:%` rồi filter trong JS |
| Lỗi wake → đánh `failed` | mất item, hoặc tạo trùng khi retry | giữ `pending`, idempotency key lo phần trùng |
| In key ra log/session | đã từng lộ `AGENTBRAIN_API_KEY` một lần | rotate + `wrangler secret put` lại |

---

## 8. Port sang hạ tầng khác — bảng đổi giá trị

| Chỗ | File | Đổi thành |
|---|---|---|
| Agent key extractor | `services/goclaw.ts:18` | agent_key bạn đặt |
| Base GoClaw | var `GOCLAW_HTTP_BASE` | gateway của bạn |
| MCP AgentBrain | var `AGENTBRAIN_MCP_URL` | gateway của bạn |
| Lọc nguồn | `filterMeetings()` | `sourceKind` tương ứng |
| Unwrap MCP | `mcpCall()` | đường dẫn kết quả của gateway |
| Nhãn impact | `services/mcp.ts` + `TAGS.md` | bộ nhãn của bạn (server đang khoá 3 nhãn) |
| Idempotency key | `meetingItemIdemKey()` | giữ nguyên format nếu muốn tận dụng ledger |

---

## 9. Việc cần làm cho tenant của bạn (theo thứ tự)

1. Mint GoClaw token có quyền wake, đặt `wrangler secret put GOCLAW_TASK_DE_WAKE_TOKEN`.
2. Tạo agent `meeting-extract` đúng cấu hình khoá ở §4.1.
3. Tạo/gắn agent `task-de` + MCP `task-api` + 4 skill (§4.2).
4. `wrangler secret put AGENTBRAIN_API_KEY` (key org GEARVN).
5. Chạy verify §6 chặng 1→6 trên **một** cuộc họp, giữ `stage:true`.
6. Chỉ khi 6/6 đạt mới cân nhắc bật cron (§5.4).
