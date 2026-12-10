import { SELF, env } from "cloudflare:test";
import { beforeEach, describe, it, expect } from "vitest";
import {
  buildWorkflowActivity,
  syncTrackerItems,
  buildTaskDeActionMessage,
  syncMeetingCore,
  buildMeetingExtractMessage,
  enqueueMeetingItemsCore,
  drainMeetingQueueCore,
  buildTaskDeMeetingItemMessage,
  listStagedItems,
  approveStagedItems,
  type AgentEventRow,
} from "../src/services/workflow";
import {
  parseTracker,
  trackerIdemKey,
  parseMeetingDate,
  filterMeetings,
  parseExtractedItems,
  consolidateMeetingItems,
  distillKnowledge,
  meetingItemIdemKey,
  meetingIdOfItemKey,
  agentbrainConfigured,
  type TrackerItem,
  type MeetingItem,
  type ExtractedItem,
} from "../src/services/agentbrain";
import type { Env } from "../src/lib/types";
import {
  parseChatIntent,
  resolveItemRefs,
  resolveMeetingRef,
  runChatTurn,
} from "../src/services/chat";
import { createTask } from "../src/services/tasks";
import { getDb } from "../src/db/client";

const BASE = "https://test.local";
const owner = {
  Authorization: "Bearer test-owner",
  "Content-Type": "application/json",
};
const agent = {
  Authorization: "Bearer test-agent",
  "Content-Type": "application/json",
};

const post = (path: string, body: unknown, headers = owner) =>
  SELF.fetch(`${BASE}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
const patch = (path: string, body: unknown, headers = owner) =>
  SELF.fetch(`${BASE}${path}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
const put = (path: string, body: unknown, headers = owner) =>
  SELF.fetch(`${BASE}${path}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(body),
  });
const get = (path: string, headers: Record<string, string> = owner) =>
  SELF.fetch(`${BASE}${path}`, { headers });
const delReq = (path: string, headers = owner) =>
  SELF.fetch(`${BASE}${path}`, { method: "DELETE", headers });
const ensureLabel = async (name: string, color = "gray") => {
  const r = await post("/api/labels", { name, color });
  expect([201, 409]).toContain(r.status);
};

beforeEach(async () => {
  await env.DB.exec(`
    PRAGMA foreign_keys = OFF;
    DELETE FROM task_share_receipts;
    DELETE FROM task_share_recipients;
    DELETE FROM task_share_rules;
    DELETE FROM workflow_run_events;
    DELETE FROM workflow_run_items;
    DELETE FROM workflow_runs;
    DELETE FROM task_events;
    DELETE FROM task_comments;
    DELETE FROM checklist_items;
    DELETE FROM task_labels;
    DELETE FROM tasks;
    DELETE FROM labels;
    DELETE FROM projects;
    DELETE FROM people;
    DELETE FROM departments;
    DELETE FROM counters;
    DELETE FROM app_settings;
    DELETE FROM sqlite_sequence;
    PRAGMA foreign_keys = ON;
  `);
});

describe("health & auth", () => {
  it("health needs no auth", async () => {
    const r = await get("/api/health", {});
    expect(r.status).toBe(200);
    expect((await r.json()).data.ok).toBe(true);
  });

  it("allows localhost dashboard CORS preflight", async () => {
    const r = await SELF.fetch(`${BASE}/api/auth/login`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
      },
    });
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:5173",
    );
    expect(r.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("allows 127.0.0.1 dashboard CORS preflight", async () => {
    const r = await SELF.fetch(`${BASE}/api/auth/login`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://127.0.0.1:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
      },
    });
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-origin")).toBe(
      "http://127.0.0.1:5173",
    );
    expect(r.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("rejects missing token on /api/tasks", async () => {
    const r = await get("/api/tasks", {});
    expect(r.status).toBe(401);
  });

  it("logs in with G-Auth and uses the httpOnly session cookie", async () => {
    const login = await post(
      "/api/auth/login",
      { username: "nta7", password: "pw" },
      { "Content-Type": "application/json" },
    );
    expect(login.status).toBe(200);
    const loginBody = await login.json();
    expect(loginBody.data.user.username).toBe("nta7");
    expect(loginBody.data.source).toBe("primary");
    expect(loginBody.data.token).toBeUndefined();

    const setCookie = login.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("tm_gauth=");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("secure");

    const cookie = setCookie.split(";")[0];
    const tasks = await get("/api/tasks", { Cookie: cookie });
    expect(tasks.status).toBe(200);
  });

  it("separates the configured owner from a shared G-Auth member", async () => {
    const login = await post(
      "/api/auth/login",
      { username: "member-user", password: "pw" },
      { "Content-Type": "application/json" },
    );
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
    expect((await get("/api/shared/session", { Cookie: cookie })).status).toBe(200);
    const session = await (await get("/api/shared/session", { Cookie: cookie })).json();
    expect(session.data.role).toBe("member");
    expect((await get("/api/tasks", { Cookie: cookie })).status).toBe(403);
    expect((await get("/api/people", { Cookie: cookie })).status).toBe(403);
  });

  it("does not set Secure on local HTTP session cookies", async () => {
    const login = await SELF.fetch("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "nta7", password: "pw" }),
    });
    expect(login.status).toBe(200);
    const setCookie = login.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("tm_gauth=");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).not.toContain("secure");
  });

  it("falls back to UAT G-Auth only after primary returns 401", async () => {
    const login = await post(
      "/api/auth/login",
      { username: "fallback-user", password: "pw" },
      { "Content-Type": "application/json" },
    );
    expect(login.status).toBe(200);
    expect((await login.json()).data.source).toBe("fallback");

    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
    const me = await get("/api/auth/me", { Cookie: cookie });
    expect(me.status).toBe(200);
    expect((await me.json()).data.source).toBe("fallback");
  });

  it("accepts bearer-prefixed tokens from the session cookie", async () => {
    const me = await get("/api/auth/me", {
      Cookie: "tm_gauth=Bearer%20mock-primary-nta7",
    });
    expect(me.status).toBe(200);
    expect((await me.json()).data.user.username).toBe("nta7");
  });

  it("rejects bad G-Auth credentials", async () => {
    const r = await post(
      "/api/auth/login",
      { username: "bad", password: "pw" },
      { "Content-Type": "application/json" },
    );
    expect(r.status).toBe(401);
  });

  it("rejects MCP without agent key", async () => {
    const r = await post(
      "/api/mcp/v1/http",
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { "Content-Type": "application/json" },
    );
    expect(r.status).toBe(401);
  });
});

describe("tasks CRUD", () => {
  it("creates a task with resolved refs + read-back", async () => {
    const r = await post("/api/tasks", {
      title: "Test task",
      priority: "high",
      project: "Alpha",
      assignee: "NTA7",
      labels: ["gấp"],
    });
    expect(r.status).toBe(201);
    const b = await r.json();
    expect(b.data.humanId).toMatch(/^TASK-\d{4}-\d{4}$/);
    expect(b.data.projectName).toBe("Alpha");
    expect(b.data.assigneeName).toBe("NTA7");
    expect(b.data.labels).toHaveLength(1);

    const d = await (await get(`/api/tasks/${b.data.id}`)).json();
    expect(d.data.title).toBe("Test task");
    expect(d.data.events.length).toBeGreaterThanOrEqual(1);
  });

  it("400 on empty body", async () => {
    const r = await post("/api/tasks", {});
    expect(r.status).toBe(400);
  });

  it("status -> done sets completed_at + writes event", async () => {
    const c = await (await post("/api/tasks", { title: "finish me" })).json();
    const p = await patch(`/api/tasks/${c.data.id}`, { status: "done" });
    const pb = await p.json();
    expect(pb.data.statusCategory).toBe("done");
    expect(pb.data.completedAt).toBeTruthy();
  });

  it("idempotency_key returns the same row (200, not 201)", async () => {
    const body = { title: "idem", idempotencyKey: "k-abc" };
    const r1 = await (await post("/api/tasks", body)).json();
    const r2res = await post("/api/tasks", body);
    const r2 = await r2res.json();
    expect(r2res.status).toBe(200);
    expect(r2.data.id).toBe(r1.data.id);
  });

  it("deletes a task and cascades its subtasks from the list", async () => {
    const parent = await (await post("/api/tasks", { title: "delete-parent" })).json();
    const children = await (
      await post(`/api/tasks/${parent.data.id}/subtasks`, { subjects: ["delete-child"] })
    ).json();
    const childId = children.data[0].id;

    const deleted = await SELF.fetch(`${BASE}/api/tasks/${parent.data.id}`, {
      method: "DELETE",
      headers: owner,
    });
    expect(deleted.status).toBe(200);
    expect((await deleted.json()).data).toMatchObject({
      id: parent.data.id,
      deleted: true,
      subtasks: 1,
    });
    expect((await get(`/api/tasks/${parent.data.id}`)).status).toBe(404);

    const list = await (await get("/api/tasks?limit=500")).json();
    const ids = list.data.rows.map((t: any) => t.id);
    expect(ids).not.toContain(parent.data.id);
    expect(ids).not.toContain(childId);
  });

  it("filter=overdue surfaces past-due active tasks", async () => {
    await post("/api/tasks", {
      title: "overdue one",
      dueAt: "2020-01-01T00:00:00Z",
    });
    const r = await (await get("/api/tasks?filter=overdue")).json();
    expect(r.data.rows.some((t: any) => t.title === "overdue one")).toBe(true);
  });

  it("adds subtasks under a parent", async () => {
    const parent = await (await post("/api/tasks", { title: "parent" })).json();
    const r = await post(`/api/tasks/${parent.data.id}/subtasks`, {
      subjects: ["a", "b", "c"],
    });
    expect(r.status).toBe(201);
    expect((await r.json()).data).toHaveLength(3);
  });
});

describe("master data + summary", () => {
  it("creates a label", async () => {
    const r = await post("/api/labels", { name: "newlabel", color: "green" });
    expect(r.status).toBe(201);
    expect((await r.json()).data.name).toBe("newlabel");
  });

  it("summary returns counts", async () => {
    await post("/api/tasks", { title: "for summary" });
    const s = await (await get("/api/summary")).json();
    expect(typeof s.data.total).toBe("number");
    expect(s.data.total).toBeGreaterThanOrEqual(1);
  });
});

describe("MCP layer", () => {
  it("tools/list returns 12 tools", async () => {
    const r = await post(
      "/api/mcp/v1/http",
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      agent,
    );
    const b = await r.json();
    expect(b.result.tools).toHaveLength(12);
  });

  const mcp = (name: string, args: unknown, id = 9) =>
    post(
      "/api/mcp/v1/http",
      { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } },
      agent,
    );

  it("update_master renames a person (QC fix, no duplicate)", async () => {
    await post("/api/tasks", { title: "um-seed", assignee: "UmTypo" });
    const r = await mcp("update_master", { kind: "person", target: "UmTypo", name: "Um Correct" });
    const b = await r.json();
    expect(b.result.isError).toBe(false);
    expect(b.result.structuredContent.updated.name).toBe("Um Correct");
    // the renamed person is now findable under the new name
    const f = await mcp("find_master", { kind: "person", q: "Um Correct" });
    expect((await f.json()).result.structuredContent.count).toBe(1);
  });

  it("update_master sets person_kind=partner; find_master filters partners", async () => {
    await post("/api/tasks", { title: "pk-seed", assignee: "AcmePartner" });
    const u = await mcp("update_master", {
      kind: "person",
      target: "AcmePartner",
      person_kind: "partner",
    });
    const ub = await u.json();
    expect(ub.result.isError).toBe(false);
    expect(ub.result.structuredContent.updated.kind).toBe("partner");
    // listing partners returns it; default new people are 'internal' (not listed)
    const f = await mcp("find_master", { kind: "person", person_kind: "partner" });
    const rows = (await f.json()).result.structuredContent.rows;
    expect(rows.some((r: any) => r.name === "AcmePartner")).toBe(true);
    expect(rows.every((r: any) => r.kind === "partner")).toBe(true);
  });

  it("update_master with no fields → isError", async () => {
    await post("/api/tasks", { title: "um-seed2", assignee: "UmOnly" });
    const r = await mcp("update_master", { kind: "person", target: "UmOnly" });
    expect((await r.json()).result.isError).toBe(true);
  });

  it("merge_master dedupes: dry-run reports, then applies", async () => {
    const t1 = await (await post("/api/tasks", { title: "mm-1", assignee: "DupA" })).json();
    await post("/api/tasks", { title: "mm-2", assignee: "DupB" });
    const dry = await mcp("merge_master", { kind: "person", from: "DupA", to: "DupB" });
    const db = await dry.json();
    expect(db.result.structuredContent.dryRun).toBe(true);
    expect(db.result.structuredContent.affectedTasks).toBe(1);
    const real = await mcp("merge_master", { kind: "person", from: "DupA", to: "DupB", dry_run: false });
    expect((await real.json()).result.structuredContent.merged).toBe(true);
    // task now points at DupB
    const detail = await (await get(`/api/tasks/${t1.data.id}`)).json();
    expect(detail.data.assigneeName).toBe("DupB");
  });

  it("find_master looks up existing master data (no create) for QC", async () => {
    // seed a person + project via a task create, then the agent finds them
    await post("/api/tasks", { title: "qc-seed", assignee: "QcPerson", project: "QcProject" });
    const r = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "find_master", arguments: { kind: "person", q: "qcper" } },
      },
      agent,
    );
    const b = await r.json();
    expect(b.result.isError).toBe(false);
    expect(b.result.structuredContent.rows.some((x: any) => x.name === "QcPerson")).toBe(true);
    // a name that doesn't exist returns empty → signals "new, confirm before create"
    const none = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "find_master", arguments: { kind: "project", q: "zzz-nope" } },
      },
      agent,
    );
    expect((await none.json()).result.structuredContent.count).toBe(0);
  });

  it("every advertised tool has an argSchema (callTool would throw otherwise)", async () => {
    const r = await post(
      "/api/mcp/v1/http",
      { jsonrpc: "2.0", id: 11, method: "tools/list" },
      agent,
    );
    const names = (await r.json()).result.tools.map((t: any) => t.name);
    // a tool with no argSchema entry returns isError on call (safeParse of undefined)
    for (const name of names) {
      const call = await post(
        "/api/mcp/v1/http",
        { jsonrpc: "2.0", id: 12, method: "tools/call", params: { name, arguments: {} } },
        agent,
      );
      const b = await call.json();
      // either validates ok (isError false) or fails validation (isError true) —
      // but never a 500 / missing-schema runtime error
      expect(call.status).toBe(200);
      expect(typeof b.result.isError).toBe("boolean");
    }
  });

  it("create_task via tools/call returns a human_id", async () => {
    await ensureLabel("Revenue", "green");
    const r = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "create_task",
          arguments: { title: "via mcp", priority: "urgent", labels: ["Revenue"] },
        },
      },
      agent,
    );
    const b = await r.json();
    expect(b.result.isError).toBe(false);
    expect(b.result.structuredContent.human_id).toMatch(/^TASK-\d{4}-\d{4}$/);
  });

  it("create_task via tools/call rejects missing impact label", async () => {
    const r = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0",
        id: 21,
        method: "tools/call",
        params: { name: "create_task", arguments: { title: "missing impact tag" } },
      },
      agent,
    );
    const b = await r.json();
    expect(b.result.isError).toBe(true);
    expect(b.result.content[0].text).toContain("exactly one impact label");
  });

  it("tools/call validates arguments (missing title -> isError)", async () => {
    const r = await post(
      "/api/mcp/v1/http",
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "create_task", arguments: {} } },
      agent,
    );
    const b = await r.json();
    expect(b.result.isError).toBe(true);
  });

  it("agent writes are locked to the standardized label vocabulary (no auto-create)", async () => {
    // owner/dashboard path may still create labels
    await ensureLabel("Revenue", "green");
    const seed = await post("/api/labels", { name: "vh-kho-test", color: "orange" });
    expect(seed.status).toBe(201);

    // agent CAN use an existing (standardized) label
    const ok = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0", id: 71, method: "tools/call",
        params: {
          name: "create_task",
          arguments: {
            title: "agent known tag",
            labels: ["Revenue", "vh-kho-test"],
          },
        },
      },
      agent,
    );
    const okb = await ok.json();
    expect(okb.result.isError).toBe(false);
    expect(okb.result.structuredContent.human_id).toMatch(/^TASK-\d{4}-\d{4}$/);

    // agent CANNOT use only non-impact labels
    const noImpact = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0", id: 73, method: "tools/call",
        params: {
          name: "create_task",
          arguments: { title: "agent no impact tag", labels: ["vh-kho-test"] },
        },
      },
      agent,
    );
    expect((await noImpact.json()).result.isError).toBe(true);

    // agent CANNOT mint a brand-new (off-vocabulary) label
    const bad = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0", id: 72, method: "tools/call",
        params: { name: "create_task", arguments: { title: "agent junk tag", labels: ["khong-co-trong-bo-tag"] } },
      },
      agent,
    );
    expect((await bad.json()).result.isError).toBe(true);
  });

  it("streamable-http: GET returns 405 (not 404) so the client can connect", async () => {
    const r = await SELF.fetch(`${BASE}/api/mcp/v1/http`, { headers: agent });
    expect(r.status).toBe(405);
    expect(r.headers.get("allow")).toContain("POST");
  });

  it("streamable-http: initialize issues an Mcp-Session-Id; DELETE acks 204", async () => {
    const init = await post(
      "/api/mcp/v1/http",
      { jsonrpc: "2.0", id: 4, method: "initialize", params: {} },
      agent,
    );
    expect(init.headers.get("mcp-session-id")).toBeTruthy();
    const del = await SELF.fetch(`${BASE}/api/mcp/v1/http`, {
      method: "DELETE",
      headers: agent,
    });
    expect(del.status).toBe(204);
  });
});

describe("least-privilege (agent key vs owner)", () => {
  it("agent key cannot DELETE master data (403)", async () => {
    const r = await SELF.fetch(`${BASE}/api/projects/1`, {
      method: "DELETE",
      headers: agent,
    });
    expect(r.status).toBe(403);
  });

  it("agent key cannot DELETE tasks (403)", async () => {
    const t = await (await post("/api/tasks", { title: "agent-delete-blocked" })).json();
    const r = await SELF.fetch(`${BASE}/api/tasks/${t.data.id}`, {
      method: "DELETE",
      headers: agent,
    });
    expect(r.status).toBe(403);
  });

  it("agent key cannot PATCH settings (403)", async () => {
    const r = await patch("/api/settings", { telegram_bot_token: "x" }, agent);
    expect(r.status).toBe(403);
  });

  it("agent key CAN read tasks and complete (cron read-surface)", async () => {
    const t = await (await post("/api/tasks", { title: "agent-complete" })).json();
    const done = await SELF.fetch(`${BASE}/api/tasks/${t.data.id}/complete`, {
      method: "POST",
      headers: agent,
    });
    expect(done.status).toBe(200);
    expect((await get("/api/tasks", agent)).status).toBe(200);
  });
});

describe("status-model guards", () => {
  it("blocks completing a parent with open subtasks unless force=true (PRD §5.2)", async () => {
    const parent = await (await post("/api/tasks", { title: "parent-guard" })).json();
    await post(`/api/tasks/${parent.data.id}/subtasks`, { subjects: ["s1"] });

    const blocked = await SELF.fetch(
      `${BASE}/api/tasks/${parent.data.id}/complete`,
      { method: "POST", headers: owner },
    );
    expect(blocked.status).toBe(409);

    const forced = await SELF.fetch(
      `${BASE}/api/tasks/${parent.data.id}/complete?force=true`,
      { method: "POST", headers: owner },
    );
    expect(forced.status).toBe(200);
    expect((await forced.json()).data.statusCategory).toBe("done");
  });

  it("cancelling a done task clears completed_at", async () => {
    const t = await (await post("/api/tasks", { title: "done-then-cancel" })).json();
    await SELF.fetch(`${BASE}/api/tasks/${t.data.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    const cancelled = await (
      await post(`/api/tasks/${t.data.id}/cancel`, {})
    ).json();
    expect(cancelled.data.statusCategory).toBe("cancelled");
    expect(cancelled.data.completedAt).toBeNull();
  });

  it("no-op complete does not write a second status_changed event", async () => {
    const t = await (await post("/api/tasks", { title: "noop-complete" })).json();
    await SELF.fetch(`${BASE}/api/tasks/${t.data.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    await SELF.fetch(`${BASE}/api/tasks/${t.data.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    const d = await (await get(`/api/tasks/${t.data.id}`)).json();
    const statusEvents = d.data.events.filter(
      (e: any) => e.eventType === "status_changed",
    );
    expect(statusEvents).toHaveLength(1);
  });

  it("rejects an invalid status filter with 400", async () => {
    const r = await get("/api/tasks?status=todo");
    expect(r.status).toBe(400);
  });
});

describe("settings hardening", () => {
  it("rejects malformed setting keys (400)", async () => {
    const r = await patch("/api/settings", { "Bad Key!": "x" }, owner);
    expect(r.status).toBe(400);
  });

  it("owner can write settings; secret values are masked on read", async () => {
    const r = await patch(
      "/api/settings",
      { telegram_bot_token: "secret123", stale_days: "7" },
      owner,
    );
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b.data.telegram_bot_token).toBe("***set***");
    expect(b.data.stale_days).toBe("7");
  });
});

describe("M1.5 import payload contract (importer → API)", () => {
  // mirrors the shape emitted by tools/import-tasks.mjs (synthetic — no real data)
  const importPayload = {
    title: "Import sample task",
    status: "not_started",
    assignee: "Imported Person",
    department: "Tech",
    dueAt: "2026-05-28T00:00:00Z",
    ownerRaw: "Imported Person (200Lab) + Other",
    sourceRef: "Meeting Tech Data - X | 21-05-2026",
    source: "import",
    idempotencyKey: "import:sample-abc",
  };

  it("creates with import fields, resolving assignee/department by name", async () => {
    const r = await post("/api/tasks", importPayload);
    expect(r.status).toBe(201);
    const b = await r.json();
    expect(b.data.source).toBe("import");
    expect(b.data.assigneeName).toBe("Imported Person");
    expect(b.data.departmentName).toBe("Tech");
    expect(b.data.dueAt).toBe("2026-05-28T00:00:00Z");
    expect(b.data.ownerRaw).toBe(importPayload.ownerRaw);
  });

  it("is idempotent on re-import (same idempotency_key → reused)", async () => {
    const first = await (await post("/api/tasks", importPayload)).json();
    const again = await post("/api/tasks", importPayload);
    expect(again.status).toBe(200);
    expect((await again.json()).data.id).toBe(first.data.id);
  });
});

describe("admin: merge + bulk-assign", () => {
  it("merges a person: reassigns tasks and deletes the source", async () => {
    await post("/api/people", { name: "MergeFrom" });
    await post("/api/people", { name: "MergeTo" });
    const t = await (await post("/api/tasks", { title: "m1", assignee: "MergeFrom" })).json();

    const dry = await (
      await post("/api/admin/merge", { entity: "person", from: "MergeFrom", to: "MergeTo" })
    ).json();
    expect(dry.data.dryRun).toBe(true);
    expect(dry.data.affectedTasks).toBe(1);

    const r = await post("/api/admin/merge", {
      entity: "person",
      from: "MergeFrom",
      to: "MergeTo",
      dryRun: false,
    });
    expect(r.status).toBe(200);
    const detail = await (await get(`/api/tasks/${t.data.id}`)).json();
    expect(detail.data.assigneeName).toBe("MergeTo");
    // source person gone from the list
    const people = await (await get("/api/people")).json();
    expect(people.data.rows.some((p: any) => p.name === "MergeFrom")).toBe(false);
  });

  it("merges a label: dedupes task label links and deletes the source", async () => {
    await post("/api/labels", { name: "DupLabelFrom", color: "orange" });
    await post("/api/labels", { name: "DupLabelTo", color: "green" });
    const a = await (
      await post("/api/tasks", { title: "label-merge-a", labels: ["DupLabelFrom"] })
    ).json();
    const b = await (
      await post("/api/tasks", { title: "label-merge-b", labels: ["DupLabelFrom", "DupLabelTo"] })
    ).json();

    const dry = await (
      await post("/api/admin/merge", { entity: "label", from: "DupLabelFrom", to: "DupLabelTo" })
    ).json();
    expect(dry.data.dryRun).toBe(true);
    expect(dry.data.affectedTasks).toBe(2);

    const r = await post("/api/admin/merge", {
      entity: "label",
      from: "DupLabelFrom",
      to: "DupLabelTo",
      dryRun: false,
    });
    expect(r.status).toBe(200);

    const detailA = await (await get(`/api/tasks/${a.data.id}`)).json();
    const detailB = await (await get(`/api/tasks/${b.data.id}`)).json();
    expect(detailA.data.labels.map((l: any) => l.name)).toEqual(["DupLabelTo"]);
    expect(detailB.data.labels.map((l: any) => l.name)).toEqual(["DupLabelTo"]);
    const labels = await (await get("/api/labels")).json();
    expect(labels.data.rows.some((l: any) => l.name === "DupLabelFrom")).toBe(false);
  });

  it("rejects merge with from === to (400)", async () => {
    await post("/api/people", { name: "Same" });
    const r = await post("/api/admin/merge", {
      entity: "person",
      from: "Same",
      to: "Same",
      dryRun: false,
    });
    expect(r.status).toBe(400);
  });

  it("admin is owner-only — agent key gets 403", async () => {
    const r = await post(
      "/api/admin/merge",
      { entity: "person", from: "a", to: "b" },
      agent,
    );
    expect(r.status).toBe(403);
  });

  it("bulk-assign sets project on all tasks matching a department filter", async () => {
    await post("/api/tasks", { title: "ba1", department: "BADept" });
    await post("/api/tasks", { title: "ba2", department: "BADept" });

    const dry = await (
      await post("/api/admin/bulk-assign", {
        filter: { department: "BADept" },
        set: { project: "BAProj" },
      })
    ).json();
    expect(dry.data.dryRun).toBe(true);
    expect(dry.data.matched).toBe(2);

    const r = await post("/api/admin/bulk-assign", {
      filter: { department: "BADept" },
      set: { project: "BAProj" },
      dryRun: false,
    });
    const body = await r.json();
    expect(body.data.updated).toBe(2);
    const chk = await (await get(`/api/tasks?project_id=${body.data.set.projectId}`)).json();
    expect(chk.data.total).toBe(2);
  });

  it("rejects bulk-assign with an empty filter (400)", async () => {
    const r = await post("/api/admin/bulk-assign", {
      filter: {},
      set: { project: "X" },
    });
    expect(r.status).toBe(400);
  });

  it("bulk-assign source_ref_prefix matches only the right meeting cluster", async () => {
    await post("/api/tasks", { title: "sp1", sourceRef: "Meeting Tech Data - X | 21-05" });
    await post("/api/tasks", { title: "sp2", sourceRef: "Meeting Finance - Y | 12-04" });
    const dry = await (
      await post("/api/admin/bulk-assign", {
        filter: { sourceRefPrefix: "Meeting Tech" },
        set: { department: "Tech" },
      })
    ).json();
    expect(dry.data.matched).toBe(1);
  });
});

describe("reparent (PATCH parentTaskId) — multi-level + cycle + §5.2 guards", () => {
  const mk = async (title: string, body: Record<string, unknown> = {}) =>
    (await (await post("/api/tasks", { title, ...body })).json()).data;

  it("demotes a top-level task under a parent, then promotes it back to null", async () => {
    const parent = await mk("rp-parent");
    const task = await mk("rp-child");

    const demoted = await (
      await patch(`/api/tasks/${task.id}`, { parentTaskId: parent.id })
    ).json();
    expect(demoted.data.parentTaskId).toBe(parent.id);
    // parent's detail now lists the subtask
    const pd = await (await get(`/api/tasks/${parent.id}`)).json();
    expect(pd.data.subtasks.some((s: any) => s.id === task.id)).toBe(true);

    const promoted = await (
      await patch(`/api/tasks/${task.id}`, { parentTaskId: null })
    ).json();
    expect(promoted.data.parentTaskId).toBeNull();
  });

  it("allows parenting under an existing subtask and exposes nested detail", async () => {
    const parent = await mk("sl-parent");
    const sub = (
      await (await post(`/api/tasks/${parent.id}/subtasks`, { subjects: ["sl-sub"] })).json()
    ).data[0];
    const other = await mk("sl-other");
    const r = await patch(`/api/tasks/${other.id}`, { parentTaskId: sub.id });
    expect(r.status).toBe(200);

    const pd = await (await get(`/api/tasks/${parent.id}`)).json();
    const nested = pd.data.subtasks.find((s: any) => s.id === sub.id);
    expect(nested.children.some((s: any) => s.id === other.id)).toBe(true);

    const childDetail = await (await get(`/api/tasks/${other.id}`)).json();
    expect(childDetail.data.ancestors.map((a: any) => a.id)).toEqual([
      parent.id,
      sub.id,
    ]);
  });

  it("allows moving a task branch under another parent", async () => {
    const hasKids = await mk("hk-parent");
    await post(`/api/tasks/${hasKids.id}/subtasks`, { subjects: ["hk-1"] });
    const target = await mk("hk-target");
    const r = await patch(`/api/tasks/${hasKids.id}`, { parentTaskId: target.id });
    expect(r.status).toBe(200);
  });

  it("rejects a task becoming its own parent (400)", async () => {
    const t = await mk("self-parent");
    const r = await patch(`/api/tasks/${t.id}`, { parentTaskId: t.id });
    expect(r.status).toBe(400);
  });

  it("rejects parenting under a descendant (cycle, 400)", async () => {
    const parent = await mk("cycle-parent");
    const sub = (
      await (await post(`/api/tasks/${parent.id}/subtasks`, { subjects: ["cycle-sub"] })).json()
    ).data[0];
    const r = await patch(`/api/tasks/${parent.id}`, { parentTaskId: sub.id });
    expect(r.status).toBe(400);
  });

  it("rejects reparenting an open task under a done parent (PRD §5.2, 409)", async () => {
    const doneParent = await mk("dp-parent");
    await SELF.fetch(`${BASE}/api/tasks/${doneParent.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    const open = await mk("dp-open");
    const r = await patch(`/api/tasks/${open.id}`, { parentTaskId: doneParent.id });
    expect(r.status).toBe(409);
  });

  it("rejects reparent+reopen in one patch under a done parent (§5.2 effective status, 409)", async () => {
    const doneParent = await mk("dpr-parent");
    await SELF.fetch(`${BASE}/api/tasks/${doneParent.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    // child is itself DONE — the guard must use the EFFECTIVE (post-patch) status,
    // else {parentTaskId, status:'in_progress'} slips an open child under a done parent
    const child = await mk("dpr-child");
    await SELF.fetch(`${BASE}/api/tasks/${child.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    const r = await patch(`/api/tasks/${child.id}`, {
      parentTaskId: doneParent.id,
      status: "in_progress",
    });
    expect(r.status).toBe(409);
  });

  it("allows a done task to be parented under a done parent (no open child)", async () => {
    const doneParent = await mk("ddp-parent");
    await SELF.fetch(`${BASE}/api/tasks/${doneParent.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    const doneChild = await mk("ddp-child");
    await SELF.fetch(`${BASE}/api/tasks/${doneChild.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    const r = await patch(`/api/tasks/${doneChild.id}`, {
      parentTaskId: doneParent.id,
    });
    expect(r.status).toBe(200);
  });

  it("rejects add_subtask under a done parent (PRD §5.2, 409)", async () => {
    const doneParent = await mk("ds-parent");
    await SELF.fetch(`${BASE}/api/tasks/${doneParent.id}/complete`, {
      method: "POST",
      headers: owner,
    });
    const r = await post(`/api/tasks/${doneParent.id}/subtasks`, { subjects: ["nope"] });
    expect(r.status).toBe(409);
  });
});

describe("reorder (batch sortOrder)", () => {
  it("rewrites sortOrder for a batch and reflects new order in the list", async () => {
    const a = (await (await post("/api/tasks", { title: "ro-A" })).json()).data;
    const b = (await (await post("/api/tasks", { title: "ro-B" })).json()).data;
    const r = await post("/api/tasks/reorder", {
      items: [
        { id: a.id, sortOrder: 50 },
        { id: b.id, sortOrder: 20 },
      ],
    });
    expect(r.status).toBe(200);
    expect((await r.json()).data.updated).toBe(2);
    // list is ordered by sortOrder asc → B (20) before A (50)
    const list = await (await get("/api/tasks?limit=500")).json();
    const ids = list.data.rows.map((t: any) => t.id);
    expect(ids.indexOf(b.id)).toBeLessThan(ids.indexOf(a.id));
  });

  it("no-ops a since-deleted id without over-reporting (updated counts real rows)", async () => {
    const a = (await (await post("/api/tasks", { title: "ro-real" })).json()).data;
    const r = await post("/api/tasks/reorder", {
      items: [
        { id: a.id, sortOrder: 5 },
        { id: 999999, sortOrder: 6 },
      ],
    });
    expect(r.status).toBe(200);
    expect((await r.json()).data.updated).toBe(1);
  });

  it("reorder_tasks MCP tool resolves human_id refs", async () => {
    const a = (await (await post("/api/tasks", { title: "mcp-ro" })).json()).data;
    const r = await post(
      "/api/mcp/v1/http",
      {
        jsonrpc: "2.0",
        id: 21,
        method: "tools/call",
        params: {
          name: "reorder_tasks",
          arguments: { items: [{ task_id: a.humanId, sort_order: 7 }] },
        },
      },
      agent,
    );
    const body = await r.json();
    expect(body.result.isError).toBe(false);
    expect(body.result.structuredContent.updated).toBe(1);
  });
});

describe("comments (notes thread)", () => {
  const del = (path: string, headers = owner) =>
    SELF.fetch(`${BASE}${path}`, { method: "DELETE", headers });

  it("owner adds a comment; it appears in the task detail (oldest-first)", async () => {
    const t = (await (await post("/api/tasks", { title: "cm-add" })).json()).data;
    const c1 = await post(`/api/tasks/${t.id}/comments`, { body: "  first note  " });
    expect(c1.status).toBe(201);
    const b1 = (await c1.json()).data;
    expect(b1.body).toBe("first note"); // trimmed
    expect(b1.authorType).toBe("user");
    expect(b1.taskId).toBe(t.id);

    await post(`/api/tasks/${t.id}/comments`, { body: "second note" });

    const detail = (await (await get(`/api/tasks/${t.id}`)).json()).data;
    expect(detail.comments).toHaveLength(2);
    expect(detail.comments.map((c: any) => c.body)).toEqual([
      "first note",
      "second note",
    ]);
  });

  it("rejects an empty / whitespace-only comment (400)", async () => {
    const t = (await (await post("/api/tasks", { title: "cm-empty" })).json()).data;
    expect((await post(`/api/tasks/${t.id}/comments`, { body: "" })).status).toBe(400);
    expect((await post(`/api/tasks/${t.id}/comments`, { body: "   " })).status).toBe(400);
  });

  it("enforces the 5000-char body cap on create and edit (400)", async () => {
    const t = (await (await post("/api/tasks", { title: "cm-max" })).json()).data;
    const big = "x".repeat(5001);
    expect((await post(`/api/tasks/${t.id}/comments`, { body: big })).status).toBe(400);
    // a 5000-char body is the exact boundary — accepted
    const ok = await post(`/api/tasks/${t.id}/comments`, { body: "y".repeat(5000) });
    expect(ok.status).toBe(201);
    const c = (await ok.json()).data;
    expect((await patch(`/api/comments/${c.id}`, { body: big })).status).toBe(400);
  });

  it("404 when commenting on a missing task", async () => {
    const r = await post(`/api/tasks/999999/comments`, { body: "ghost" });
    expect(r.status).toBe(404);
  });

  it("owner edits a comment (body changes, marked edited)", async () => {
    const t = (await (await post("/api/tasks", { title: "cm-edit" })).json()).data;
    const c = (await (await post(`/api/tasks/${t.id}/comments`, { body: "v1" })).json()).data;
    const r = await patch(`/api/comments/${c.id}`, { body: "v2" });
    expect(r.status).toBe(200);
    const updated = (await r.json()).data;
    expect(updated.body).toBe("v2");

    // empty / whitespace-only edits are rejected (route min(1) + service trim)
    expect((await patch(`/api/comments/${c.id}`, { body: "" })).status).toBe(400);
    expect((await patch(`/api/comments/${c.id}`, { body: "   " })).status).toBe(400);

    const detail = (await (await get(`/api/tasks/${t.id}`)).json()).data;
    expect(detail.comments[0].body).toBe("v2");
  });

  it("owner deletes a comment", async () => {
    const t = (await (await post("/api/tasks", { title: "cm-del" })).json()).data;
    const c = (await (await post(`/api/tasks/${t.id}/comments`, { body: "bye" })).json()).data;
    const r = await del(`/api/comments/${c.id}`);
    expect(r.status).toBe(200);
    const detail = (await (await get(`/api/tasks/${t.id}`)).json()).data;
    expect(detail.comments).toHaveLength(0);
    // editing a now-deleted comment 404s
    expect((await patch(`/api/comments/${c.id}`, { body: "zombie" })).status).toBe(404);
    // re-deleting (and deleting a never-existed id) 404s — deleteComment guard
    expect((await del(`/api/comments/${c.id}`)).status).toBe(404);
    expect((await del(`/api/comments/999999`)).status).toBe(404);
  });

  it("agent key cannot add/edit/delete comments (403, owner-only)", async () => {
    const t = (await (await post("/api/tasks", { title: "cm-agent" })).json()).data;
    const c = (await (await post(`/api/tasks/${t.id}/comments`, { body: "owner-only" })).json()).data;
    expect((await post(`/api/tasks/${t.id}/comments`, { body: "nope" }, agent)).status).toBe(403);
    expect((await patch(`/api/comments/${c.id}`, { body: "nope" }, agent)).status).toBe(403);
    expect((await del(`/api/comments/${c.id}`, agent)).status).toBe(403);
  });

  it("deleting the task cascades its comments away", async () => {
    const t = (await (await post("/api/tasks", { title: "cm-cascade" })).json()).data;
    const c = (await (await post(`/api/tasks/${t.id}/comments`, { body: "doomed" })).json()).data;
    const gone = await del(`/api/tasks/${t.id}`);
    expect(gone.status).toBe(200);
    // the comment is gone with its task (FK ON DELETE CASCADE)
    expect((await patch(`/api/comments/${c.id}`, { body: "orphan" })).status).toBe(404);
  });
});

describe("buildWorkflowActivity (pure)", () => {
  const row = (o: Partial<AgentEventRow> & Pick<AgentEventRow, "eventId" | "createdAt">): AgentEventRow => ({
    eventType: "created",
    actorId: "talent-task-de",
    newStatus: null,
    taskId: o.eventId,
    humanId: `TASK-2026-${1000 + o.eventId}`,
    title: `task ${o.eventId}`,
    statusCategory: "not_started",
    idempotencyKey: null,
    ...o,
  });

  it("returns empty for no events", () => {
    expect(buildWorkflowActivity([])).toEqual({ workflows: [], runs: [] });
  });

  it("groups time-bursts into runs (newest first) and reads back task ids", () => {
    const rows: AgentEventRow[] = [
      // later burst (2 events, 24s apart)
      row({ eventId: 11, createdAt: "2026-06-20 10:29:05" }),
      row({
        eventId: 10,
        createdAt: "2026-06-20 10:28:41",
        idempotencyKey: "tg:5894479966:mo-phong:20260620",
      }),
      // earlier burst (>5min gap → separate run): a completion + a merge
      row({
        eventId: 5,
        createdAt: "2026-06-20 07:00:24",
        eventType: "status_changed",
        newStatus: "done",
        statusCategory: "done",
        idempotencyKey: "codex-rerun-x",
      }),
      row({
        eventId: 6,
        createdAt: "2026-06-20 07:00:30",
        eventType: "merged",
        taskId: null,
        humanId: null,
        title: null,
      }),
    ];
    const { workflows, runs } = buildWorkflowActivity(rows);

    expect(workflows).toHaveLength(1);
    expect(workflows[0].slug).toBe("action-items-task-de");
    expect(workflows[0].steps).toHaveLength(4);

    expect(runs).toHaveLength(2);
    // newest run first = the 10:28 burst
    expect(runs[0].startedAt).toMatch(/^2026-06-20T10:28:41/);
    expect(runs[0].items).toHaveLength(2);
    expect(runs[0].source).toBe("telegram");
    // every read-back item is a success with a real task id
    expect(runs[0].items.every((i) => i.status === "succeeded")).toBe(true);
    expect(runs[0].items.map((i) => i.taskHumanId)).toContain("TASK-2026-1010");
    // tg chat-id is masked in the displayed dedupe key
    const tgItem = runs[0].items.find((i) => i.taskHumanId === "TASK-2026-1010")!;
    expect(tgItem.idempotencyKey).toBe("tg:•••:mo-phong:20260620");

    // earlier run: completion → action "complete"; merge (null task) → update
    const earlier = runs[1];
    expect(earlier.source).toBe("codex");
    const complete = earlier.items.find((i) => i.taskHumanId === "TASK-2026-1005")!;
    expect(complete.action).toBe("complete");
    const merge = earlier.items.find((i) => i.taskHumanId === null)!;
    expect(merge.action).toBe("update");
    expect(merge.title).toBe("Gộp dữ liệu master");
  });

  it("masks negative group/supergroup and bare telegram chat ids", () => {
    const rows: AgentEventRow[] = [
      row({ eventId: 1, createdAt: "2026-06-20 10:00:00", idempotencyKey: "tg:-1001234567890:slug:20260620" }),
      row({ eventId: 2, createdAt: "2026-06-20 10:00:05", idempotencyKey: "tg:-123456789:slug:20260620" }),
      row({ eventId: 3, createdAt: "2026-06-20 10:00:10", idempotencyKey: "tg:5894479966" }),
      row({ eventId: 4, createdAt: "2026-06-20 10:00:12", idempotencyKey: "telegram:-100999:x" }),
    ];
    const idems = buildWorkflowActivity(rows).runs[0].items.map((i) => i.idempotencyKey);
    expect(idems).toContain("tg:•••:slug:20260620"); // both negative ids collapse here
    expect(idems).toContain("tg:•••"); // bare id (no trailing colon) masked
    expect(idems).toContain("telegram:•••:x");
    // no real chat-id digits survive anywhere in the masked output
    expect(idems.join("|")).not.toMatch(/1001234567890|123456789|5894479966|100999/);
  });

  it("merges everything into one run when the gap window is wide", () => {
    const rows: AgentEventRow[] = [
      row({ eventId: 1, createdAt: "2026-06-20 07:00:00" }),
      row({ eventId: 2, createdAt: "2026-06-20 10:00:00" }),
    ];
    expect(buildWorkflowActivity(rows, { gapMs: 6 * 3600_000 }).runs).toHaveLength(1);
  });
});

describe("GET /api/workflows/activity (real read-back)", () => {
  it("requires auth", async () => {
    expect((await get("/api/workflows/activity", {})).status).toBe(401);
  });

  it("surfaces agent-written tasks as a run, read back by human id", async () => {
    // agent writes require exactly one standardized impact label (PRD §6.3)
    await ensureLabel("Operations");
    const titleA = `WF-realtest alpha ${Date.now()}`;
    const a = await post("/api/tasks", { title: titleA, labels: ["Operations"] }, agent);
    const b = await post(
      "/api/tasks",
      { title: `WF-realtest beta ${Date.now()}`, labels: ["Operations"] },
      agent,
    );
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    const res = await get("/api/workflows/activity"); // owner cookie/token
    expect(res.status).toBe(200);
    const data = (await res.json()).data;
    expect(data.workflows.length).toBeGreaterThanOrEqual(1);
    expect(data.runs.length).toBeGreaterThanOrEqual(1);

    const items = data.runs.flatMap((r: { items: unknown[] }) => r.items);
    const mine = items.find(
      (i: { title: string }) => i.title === titleA,
    ) as { taskHumanId: string; status: string; action: string } | undefined;
    expect(mine).toBeTruthy();
    expect(mine!.taskHumanId).toMatch(/^TASK-\d{4}-\d{4}$/);
    expect(mine!.status).toBe("succeeded");
    expect(mine!.action).toBe("create");
  });
});

describe("POST /api/workflows/intake (manual intake → create + read-back)", () => {
  it("is owner-only (agent → 403)", async () => {
    const r = await post(
      "/api/workflows/intake",
      { items: [{ title: "nope" }] },
      agent,
    );
    expect(r.status).toBe(403);
  });

  it("creates a run, creates+reads-back a task per item, and shows it in /activity", async () => {
    const t1 = `Intake one ${Date.now()}`;
    const t2 = `Intake two ${Date.now()}`;
    const r = await post("/api/workflows/intake", {
      items: [{ title: t1 }, { title: t2, rawText: t2 }],
      process: true,
    });
    expect(r.status).toBe(201);
    const run = (await r.json()).data;
    expect(run.status).toBe("succeeded");
    expect(run.itemsTotal).toBe(2);
    expect(run.itemsSucceeded).toBe(2);
    expect(run.items.every((i: { status: string }) => i.status === "succeeded")).toBe(true);
    const one = run.items.find((i: { title: string }) => i.title === t1);
    expect(one.taskHumanId).toMatch(/^TASK-\d{4}-\d{4}$/);

    // read-back: the task genuinely exists
    const tasksList = await (await get(`/api/tasks?q=${encodeURIComponent(t1)}`)).json();
    expect(tasksList.data.rows.some((row: { title: string }) => row.title === t1)).toBe(true);

    // and the run is surfaced by the merged activity feed
    const act = (await (await get("/api/workflows/activity")).json()).data;
    expect(act.runs.some((rr: { id: number }) => rr.id === run.id)).toBe(true);
  });

  it("parks an empty-title line as needs_review (skips it, doesn't fail the run)", async () => {
    const ok = `Intake ok ${Date.now()}`;
    const r = await post("/api/workflows/intake", {
      items: [{ title: "" }, { title: ok }],
    });
    expect(r.status).toBe(201);
    const run = (await r.json()).data;
    expect(run.itemsNeedsReview).toBe(1);
    expect(run.itemsSucceeded).toBe(1);
    expect(run.status).toBe("needs_review");
    const skipped = run.items.find((i: { status: string }) => i.status === "needs_review");
    expect(skipped.reviewReason).toContain("Thiếu tiêu đề");
    expect(skipped.taskHumanId).toBeNull();
  });

  it("passes parsed fields through to the created task (owner auto-creates refs)", async () => {
    const title = `Intake proj ${Date.now()}`;
    const project = `WF-Proj-${Date.now()}`;
    const r = await post("/api/workflows/intake", {
      items: [{ title, project, priority: "high" }],
    });
    expect(r.status).toBe(201);
    const run = (await r.json()).data;
    expect(run.items[0].status).toBe("succeeded");
    const found = await (await get(`/api/tasks?q=${encodeURIComponent(title)}`)).json();
    const row = found.data.rows.find((x: { title: string }) => x.title === title);
    expect(row).toBeTruthy();
    expect(row.projectName).toBe(project);
    expect(row.priority).toBe("high");
  });

  it("rejects a non-date dueAt (no garbage into tasks.due_at)", async () => {
    const r = await post("/api/workflows/intake", {
      items: [{ title: "bad due", dueAt: "next friday" }],
    });
    expect(r.status).toBe(400);
  });

  it("rejects a paste over the item cap", async () => {
    const items = Array.from({ length: 51 }, (_, i) => ({ title: `cap ${i}` }));
    const r = await post("/api/workflows/intake", { items });
    expect(r.status).toBe(400);
  });
});

describe("M4 GoClaw task-de delegation", () => {
  it("capabilities reports task-de off when no secret is configured", async () => {
    const r = await get("/api/workflows/capabilities");
    expect(r.status).toBe(200);
    expect((await r.json()).data.taskDe).toBe(false);
  });

  it("ask-task-de is owner-only (agent → 403)", async () => {
    const r = await post("/api/workflows/ask-task-de", { message: "hi" }, agent);
    expect(r.status).toBe(403);
  });

  it("ask-task-de returns 503 when GoClaw is not configured (test env)", async () => {
    const r = await post("/api/workflows/ask-task-de", { message: "tạo task X" });
    expect(r.status).toBe(503);
  });

  it("ask-task-de rejects an empty message", async () => {
    const r = await post("/api/workflows/ask-task-de", { message: "" });
    expect(r.status).toBe(400);
  });
});

describe("parseTracker (AgentBrain tracker, pure)", () => {
  const md = [
    "# Tracker",
    "## Pending Actions",
    "### From Meeting Tech Data - Test | 21-05-2026",
    "- [ ] Tạo PostgreSQL riêng (sandbox) — Đặt rule chung — Owner: Nam (200Lab) | Deadline: 28/05 | Source: Meeting Tech Data",
    "- [ ] Việc không có meta",
    "- [x] Đã xong — Owner: A | Deadline: 1/1 | Source: M",
    "### From Meeting HR | 16-05",
    "- [ ] Họp C&B — Owner: HR | Deadline: 20/05 | Source: Meeting HR",
    "không phải checklist",
  ].join("\n");

  it("parses pending items + meeting/date, ignores done lines", () => {
    const items = parseTracker(md);
    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({
      title: "Tạo PostgreSQL riêng (sandbox) — Đặt rule chung",
      owner: "Nam (200Lab)",
      deadline: "28/05",
      source: "Meeting Tech Data",
      meeting: "Tech Data - Test",
      meetingDate: "2026-05-21",
    });
    expect(items[1].meeting).toBe("Tech Data - Test");
    expect(items[2].meeting).toBe("HR");
    expect(items[2].meetingDate).toBe("2026-05-16"); // year-less header → 2026
  });

  it("parseMeetingDate handles DD-MM-YYYY / DD-MM / DD/MM/YYYY", () => {
    expect(parseMeetingDate("21-05-2026")).toBe("2026-05-21");
    expect(parseMeetingDate("03/05/2026")).toBe("2026-05-03");
    expect(parseMeetingDate("16-05")).toBe("2026-05-16");
    expect(parseMeetingDate("nope")).toBeNull();
  });

  it("idempotency key is stable and content-derived", () => {
    const [a] = parseTracker(md);
    expect(trackerIdemKey(a)).toBe(trackerIdemKey(a));
    expect(trackerIdemKey(a)).toMatch(/^agentbrain:tracker:/);
  });
});

describe("syncTrackerItems (create path + filters, local D1)", () => {
  const db = getDb(env.DB);
  const RUN = Date.now();
  const mk = (n: string, meeting: string, date: string | null): TrackerItem => ({
    title: `AB-${RUN}-${n}`,
    owner: "X",
    deadline: "1/1",
    source: meeting,
    meeting,
    meetingDate: date,
  });

  it("creates a task per fresh item, idempotent on re-run", async () => {
    const items = [mk("a", "M-old", "2026-05-01"), mk("b", "M-new", "2026-06-01")];
    const r1 = await syncTrackerItems(db, items, {});
    expect(r1.created).toBe(2);
    expect(r1.failed).toBe(0);
    expect(r1.runId).toBeTruthy();
    // re-run → idempotent (no new tasks)
    const r2 = await syncTrackerItems(db, items, {});
    expect(r2.created).toBe(0);
    expect(r2.alreadyExists).toBe(2);
  });

  it("date window filters by meeting date", async () => {
    const items = [mk("c", "M1", "2026-05-01"), mk("d", "M2", "2026-06-15")];
    const r = await syncTrackerItems(db, items, { dryRun: true, from: "2026-06-01" });
    expect(r.scanned).toBe(2);
    expect(r.inWindow).toBe(1); // only the 2026-06-15 item
  });

  it("excludeProcessed skips meetings that already ran", async () => {
    const a = mk("e", "MX", "2026-05-05");
    await syncTrackerItems(db, [a], {}); // MX now has a created item
    const more = [a, mk("f", "MX", "2026-05-05"), mk("g", "MY", "2026-05-06")];
    const r = await syncTrackerItems(db, more, { dryRun: true, excludeProcessed: true });
    expect(r.inWindow).toBe(1); // MX excluded → only MY's item
  });

  it("routes through the writer; run-log ledger dedups task-de items on re-run", async () => {
    const items = [mk("td1", "M-td", "2026-05-09"), mk("td2", "M-td", "2026-05-09")];
    let calls = 0;
    const stub = async () => {
      calls++;
      return { status: "succeeded" as const, taskHumanId: "TASK-2026-9999", reviewReason: null, error: null };
    };
    const r1 = await syncTrackerItems(db, items, { limit: 5 }, stub);
    expect(r1.created).toBe(2);
    expect(calls).toBe(2);
    // task-de tasks carry task-de's own key, so dedup relies on the run-log
    // ledger: re-run skips them and never calls the writer again.
    const r2 = await syncTrackerItems(db, items, { limit: 5 }, stub);
    expect(r2.created).toBe(0);
    expect(calls).toBe(2);
  });

  it("records a needs_review outcome (task-de asked) and won't re-send it", async () => {
    const items = [mk("nr1", "M-nr", "2026-05-08")];
    const stub = async () => ({
      status: "needs_review" as const,
      taskHumanId: null,
      reviewReason: "task-de hỏi: dự án nào?",
      error: null,
    });
    const r = await syncTrackerItems(db, items, { limit: 5 }, stub);
    expect(r.created).toBe(0);
    expect(r.failed).toBe(0);
    const r2 = await syncTrackerItems(db, items, { dryRun: true }, stub);
    expect(r2.inWindow - r2.alreadyExists).toBe(0); // needs_review is in the ledger
  });

  it("filterMeetings keeps only media_transcript in the date window", () => {
    const rows = [
      { id: "a", title: "M today", createdAt: "2026-06-22T10:00:00Z", sourceKind: "media_transcript" },
      { id: "b", title: "manual doc", createdAt: "2026-06-21T10:00:00Z", sourceKind: "manual" },
      { id: "c", title: "M old", createdAt: "2026-05-10T10:00:00Z", sourceKind: "media_transcript" },
    ];
    expect(filterMeetings(rows).map((m) => m.id)).toEqual(["a", "c"]);
    expect(filterMeetings(rows, { from: "2026-06-01" }).map((m) => m.id)).toEqual(["a"]);
    expect(filterMeetings(rows, { to: "2026-05-31" }).map((m) => m.id)).toEqual(["c"]);
  });

  it("buildMeetingExtractMessage embeds title, per-meeting idem prefix, impact hint, transcript", () => {
    const m: MeetingItem = { id: "x", title: "Họp A", date: "2026-06-22", sourceKind: "media_transcript" };
    const msg = buildMeetingExtractMessage(m, "Nội dung biên bản chi tiết...");
    expect(msg).toContain('biên bản họp "Họp A"');
    expect(msg).toContain("agentbrain:meeting:x:");
    expect(msg).toContain("Nội dung biên bản");
    expect(msg).toMatch(/Operations\/Revenue\/Profit/);
  });

  it("syncMeetingCore sums task-de task counts and dedups meetings on re-run", async () => {
    const meetings: MeetingItem[] = [
      { id: `mt-${RUN}-1`, title: "Meeting 1", date: "2026-06-22", sourceKind: "media_transcript" },
      { id: `mt-${RUN}-2`, title: "Meeting 2", date: "2026-06-21", sourceKind: "media_transcript" },
    ];
    let calls = 0;
    const proc = async () => {
      calls++;
      return { status: "succeeded" as const, taskHumanId: "TASK-2026-1000", createdCount: 3, reviewReason: null, error: null };
    };
    const r1 = await syncMeetingCore(db, meetings, { limit: 5 }, proc);
    expect(r1.created).toBe(6); // 2 meetings × 3 tasks
    expect(calls).toBe(2);
    const r2 = await syncMeetingCore(db, meetings, { limit: 5 }, proc);
    expect(r2.created).toBe(0); // both meetings in the ledger → skipped
    expect(calls).toBe(2);
  });

  it("buildTaskDeActionMessage carries title / owner / idem key / impact hint", () => {
    const msg = buildTaskDeActionMessage(
      {
        title: "Làm X",
        owner: "Việt",
        deadline: "1/6",
        source: "M",
        meeting: "M",
        meetingDate: "2026-06-01",
      },
      "agentbrain:tracker:abc",
    );
    expect(msg).toContain('Tiêu đề: "Làm X"');
    expect(msg).toContain("Phụ trách: Việt");
    expect(msg).toContain('idempotency_key="agentbrain:tracker:abc"');
    expect(msg).toMatch(/Operations\/Revenue\/Profit/);
  });
});

describe("M10 chat orchestrator", () => {
  it("parseChatIntent classifies the common phrasings", () => {
    expect(parseChatIntent("liệt kê meeting")).toBe("list");
    expect(parseChatIntent("có cuộc họp nào gần đây")).toBe("list");
    expect(parseChatIntent("lấy việc từ buổi họp hôm qua")).toBe("list"); // bare "lấy" ≠ pick
    expect(parseChatIntent("tách số 2")).toBe("pick");
    expect(parseChatIntent("chọn cái Chế tài")).toBe("pick");
    expect(parseChatIntent("bỏ 3")).toBe("deselect");
    expect(parseChatIntent("loại việc truyền thông")).toBe("deselect");
    expect(parseChatIntent("tạo")).toBe("create");
    expect(parseChatIntent("ok tạo hết đi")).toBe("create");
    expect(parseChatIntent("ừ làm đi")).toBe("create"); // affirmation
    expect(parseChatIntent("tạo việc 1 và 2")).toBe("create");
    expect(parseChatIntent("hủy hết")).toBe("discard");
    expect(parseChatIntent("trạng thái")).toBe("status");
    expect(parseChatIntent("xong chưa")).toBe("status");
    expect(parseChatIntent("alo")).toBe("help");
    // regression guards from the adversarial review:
    expect(parseChatIntent("giữ lại cái 2 thôi")).toBe("keep"); // NOT discard-all
    expect(parseChatIntent("chỉ giữ 1 và 2")).toBe("keep");
    expect(parseChatIntent("không tạo nữa")).toBe("status"); // NOT create
    expect(parseChatIntent("khoan đã")).toBe("status");
  });

  it("resolveItemRefs maps numbers (1-based) and title keywords", () => {
    const items = [
      { id: 11, title: "Chạy thử kịch bản" },
      { id: 22, title: "Phối hợp HR cập nhật văn bản" },
      { id: 33, title: "Truyền thông nội bộ" },
    ];
    expect(resolveItemRefs("bỏ 2", items).sort()).toEqual([22]);
    expect(resolveItemRefs("bỏ 1 và 3", items).sort()).toEqual([11, 33]);
    expect(resolveItemRefs("loại truyền thông", items)).toEqual([33]);
    expect(resolveItemRefs("bỏ cái không có", items)).toEqual([]);
  });

  it("resolveMeetingRef picks by number or name", () => {
    const ms = [
      { id: "a", title: "Họp Chế tài", date: "2026-06-22" },
      { id: "b", title: "Họp Marketing", date: "2026-06-21" },
    ];
    expect(resolveMeetingRef("tách số 2", ms)?.id).toBe("b");
    expect(resolveMeetingRef("chọn marketing", ms)?.id).toBe("b");
    expect(resolveMeetingRef("tách cái nào đó lạ", ms)).toBeNull();
  });

  it("runChatTurn: deselect → status → create over a real staged queue", async () => {
    const db = getDb(env.DB);
    // clear any leftover staged items first
    for (let i = 0; i < 20; i++) {
      const s = await runChatTurn(db, env, { message: "hủy hết" });
      if (s.intent === "discard" && /không có/i.test(s.reply)) break;
    }
    const RUN = Date.now();
    const m = { id: `chat-${RUN}`, title: "Họp X", date: "2026-06-16", sourceKind: "media_transcript" };
    await enqueueMeetingItemsCore(
      db,
      [m],
      { meetingId: m.id, stage: true },
      async () => [
        { title: `${RUN} A`, owner: null, deadline: null, project: null, impact: null, note: null },
        { title: `${RUN} B`, owner: null, deadline: null, project: null, impact: null, note: null },
        { title: `${RUN} C`, owner: null, deadline: null, project: null, impact: null, note: null },
      ],
    );

    const status1 = await runChatTurn(db, env, { message: "trạng thái" });
    expect(status1.intent).toBe("status");
    expect(status1.staged).toHaveLength(3);

    const del = await runChatTurn(db, env, { message: "bỏ 2" });
    expect(del.intent).toBe("deselect");
    expect(del.staged).toHaveLength(2);

    // discard the rest (DB-only; "tạo" would wake task-de over the network)
    const discard = await runChatTurn(db, env, { message: "hủy hết" });
    expect(discard.intent).toBe("discard");
    const status2 = await runChatTurn(db, env, { message: "trạng thái" });
    expect(status2.staged ?? []).toHaveLength(0);
  });

  it("runChatTurn: 'chỉ giữ 1 và 3' keeps those, cancels the rest", async () => {
    const db = getDb(env.DB);
    await runChatTurn(db, env, { message: "hủy hết" }); // clear
    const RUN = Date.now();
    const m = { id: `keep-${RUN}`, title: "Họp Y", date: "2026-06-15", sourceKind: "media_transcript" };
    await enqueueMeetingItemsCore(
      db,
      [m],
      { meetingId: m.id, stage: true },
      async () => [
        { title: `${RUN} K1`, owner: null, deadline: null, project: null, impact: null, note: null },
        { title: `${RUN} K2`, owner: null, deadline: null, project: null, impact: null, note: null },
        { title: `${RUN} K3`, owner: null, deadline: null, project: null, impact: null, note: null },
      ],
    );
    const keep = await runChatTurn(db, env, { message: "chỉ giữ 1 và 3" });
    expect(keep.intent).toBe("keep");
    expect(keep.staged?.map((s) => s.title)).toEqual([`${RUN} K1`, `${RUN} K3`]);
    await runChatTurn(db, env, { message: "hủy hết" }); // cleanup
  });
});

describe("M8 parseExtractedItems (tolerant, pure)", () => {
  it("parses the {action_items:[...]} wrapper the agent actually emits", () => {
    const reply = JSON.stringify({
      meeting_title: "Họp",
      action_items: [
        { id: "AI-1", action: "Điều chỉnh bảng điểm phạt", owner: "Chưa xác định", deadline: "Trước 01/07", priority: "High", context: "thang điểm theo số đơn" },
        { id: "AI-2", action: "Bỏ chính sách nâng lương", owner: "HR", deadline: null },
      ],
    });
    const items = parseExtractedItems(reply);
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe("Điều chỉnh bảng điểm phạt");
    expect(items[0].owner).toBeNull(); // "Chưa xác định" → null
    expect(items[0].deadline).toBe("Trước 01/07");
    expect(items[0].note).toBe("thang điểm theo số đơn"); // context → note
    expect(items[1].owner).toBe("HR");
  });

  it("parses a bare array, a ```json fence, and field aliases", () => {
    const bare = parseExtractedItems('[{"title":"Việc A","assignee":"Nam","due":"thứ 6"}]');
    expect(bare[0]).toMatchObject({ title: "Việc A", owner: "Nam", deadline: "thứ 6" });
    const fenced = parseExtractedItems('```json\n[{"task":"Việc B"}]\n```');
    expect(fenced[0].title).toBe("Việc B");
  });

  it("keeps a valid impact label, drops priority noise, dedups by title, tolerates prose", () => {
    const items = parseExtractedItems(
      'Đây là kết quả:\n[{"title":"X","impact":"Revenue"},{"title":"Y","impact":"High"},{"title":"x"}]\nHết.',
    );
    expect(items).toHaveLength(2); // "X" and "x" dedup
    expect(items[0].impact).toBe("Revenue");
    expect(items[1].impact).toBeNull(); // "High" is not an impact label
  });

  it("returns [] for empty array, no-JSON, or items without a title", () => {
    expect(parseExtractedItems("[]")).toEqual([]);
    expect(parseExtractedItems("Không có action item nào.")).toEqual([]);
    expect(parseExtractedItems('[{"owner":"A"}]')).toEqual([]);
  });

  it("parses the kind label + the action_item/description/date drift schema", () => {
    const reply = JSON.stringify([
      { kind: "action", action_item: "Chạy thử kịch bản", description: "ngữ cảnh", date: "2026-07-01" },
      { kind: "decision", title: "Reset điểm theo từng loại" },
    ]);
    const items = parseExtractedItems(reply);
    expect(items[0]).toMatchObject({ title: "Chạy thử kịch bản", kind: "action", note: "ngữ cảnh" });
    expect(items[1].kind).toBe("decision");
  });

  it("consolidateMeetingItems collapses many decisions into ONE document task + keeps actions", () => {
    const items: ExtractedItem[] = [
      { title: "Chạy thử kịch bản tính điểm", kind: "action", owner: null, deadline: null, project: "Quy định Chế tài", impact: null, note: null },
      { title: "Phối hợp HR cập nhật văn bản", kind: "action", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Truyền thông nội bộ", kind: "action", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Phát triển hệ thống ticket", kind: "action", owner: null, deadline: null, project: null, impact: null, note: null },
      ...Array.from({ length: 18 }, (_, i): ExtractedItem => ({
        title: `Quy định điều khoản ${i + 1}`,
        kind: i % 4 === 0 ? "proposal" : "decision",
        owner: null, deadline: null, project: null, impact: null, note: null,
      })),
    ];
    const out = consolidateMeetingItems(items, "Cuộc họp Chế tài");
    expect(out).toHaveLength(5); // 1 document task + 4 actions (18 decisions folded in)
    expect(out[0].title).toContain("Soạn, hoàn thiện & ban hành văn bản");
    expect(out[0].title).toContain("Quy định Chế tài"); // doc name from a decided item's project
    expect(out[0].note).toContain("Quy định điều khoản 1");
    expect(out[0].note).toContain("Quy định điều khoản 18");
    expect(out.slice(1).every((i) => i.kind === "action")).toBe(true);
  });

  it("consolidateMeetingItems merges decisions into the model's OWN doc task (no duplicate)", () => {
    // with the skill, the model emits its own "Soạn … văn bản" action
    const items: ExtractedItem[] = [
      { title: "Soạn, hoàn thiện và ban hành văn bản Quy định Chế tài", kind: "action", owner: null, deadline: null, project: "Quy định Chế tài", impact: "Operations", note: null },
      { title: "Chạy thử kịch bản", kind: "action", owner: null, deadline: null, project: null, impact: null, note: null },
      ...Array.from({ length: 5 }, (_, i): ExtractedItem => ({
        title: `Quy định điều khoản ${i + 1}`, kind: "decision",
        owner: null, deadline: null, project: null, impact: null, note: null,
      })),
    ];
    const out = consolidateMeetingItems(items, "Họp Chế tài");
    expect(out).toHaveLength(2); // doc task + chạy thử — NOT a 2nd doc task
    expect(out.filter((i) => /^Soạn/.test(i.title))).toHaveLength(1);
    expect(out[0].note).toContain("Quy định điều khoản 1");
    expect(out[0].note).toContain("Quy định điều khoản 5");
  });

  it("consolidateMeetingItems recovers ops actions the model mislabelled as decision", () => {
    // gpt-5.5 once tagged every item (incl. real actions) as decision → only the
    // doc task survived. A reliable ops verb must override the wrong label.
    const items: ExtractedItem[] = [
      { title: "Chạy thử kịch bản với dữ liệu cửa hàng", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Phối hợp HR cập nhật văn bản", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Truyền thông nội bộ", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Phát triển hệ thống ticket", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Bổ sung mức điểm phạt mất hàng", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Định nghĩa điều kiện reset điểm", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Chốt hệ số nhân đôi", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
    ];
    const out = consolidateMeetingItems(items, "Họp Chế tài");
    expect(out).toHaveLength(5); // 1 doc + 4 recovered ops actions
    expect(out.slice(1).map((i) => i.title)).toEqual([
      "Chạy thử kịch bản với dữ liệu cửa hàng",
      "Phối hợp HR cập nhật văn bản",
      "Truyền thông nội bộ",
      "Phát triển hệ thống ticket",
    ]);
  });

  it("consolidateMeetingItems leaves an ordinary action-list meeting untouched", () => {
    const items: ExtractedItem[] = [
      { title: "Gửi báo cáo tuần", kind: "action", owner: "Nam", deadline: null, project: null, impact: null, note: null },
      { title: "Chốt ngân sách Q3", kind: "decision", owner: null, deadline: null, project: null, impact: null, note: null },
    ];
    expect(consolidateMeetingItems(items, "Họp tuần")).toHaveLength(2); // <3 decisions → unchanged
  });

  it("consolidateMeetingItems falls back to leading-verb when kind is missing", () => {
    const items: ExtractedItem[] = [
      { title: "Chạy thử với dữ liệu thật", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Bổ sung quy định mất hàng", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Định nghĩa điều kiện reset", owner: null, deadline: null, project: null, impact: null, note: null },
      { title: "Chốt hệ số nhân đôi", owner: null, deadline: null, project: null, impact: null, note: null },
    ];
    const out = consolidateMeetingItems(items, "Họp X");
    expect(out).toHaveLength(2); // 1 doc + "Chạy thử" (an ops verb)
    expect(out[1].title).toContain("Chạy thử");
  });

  it("distillKnowledge keeps Summary+Topics, drops raw Key Moments", () => {
    const md = "# Họp\n## Summary\nNội dung tóm tắt đủ dài để vượt ngưỡng 300 ký tự. " +
      "x".repeat(300) + "\n## Topics\n- điểm A\n## Key Moments\n- [00:00] Speaker 1: blah blah raw quote";
    const out = distillKnowledge(md);
    expect(out).toContain("## Topics");
    expect(out).not.toContain("Key Moments");
    expect(distillKnowledge("# Họp\nKhông có section")).toContain("Không có section");
  });

  it("meetingItemIdemKey / meetingIdOfItemKey round-trip the meeting id", () => {
    const key = meetingItemIdemKey("uuid-123", "Việc A");
    expect(key.startsWith("agentbrain:meeting:uuid-123:item:")).toBe(true);
    expect(meetingIdOfItemKey(key)).toBe("uuid-123");
    expect(meetingIdOfItemKey("agentbrain:meeting:uuid-123")).toBeNull(); // meeting marker, not item
  });

  it("buildTaskDeMeetingItemMessage carries title/owner/note/idem/impact + meeting", () => {
    const it: ExtractedItem = { title: "Làm X", owner: "Việt", deadline: "1/7", project: "Chế tài", impact: null, note: "ngữ cảnh" };
    const msg = buildTaskDeMeetingItemMessage(it, "agentbrain:meeting:m1:item:abc", "Họp Chế tài");
    expect(msg).toContain('Tiêu đề: "Làm X"');
    expect(msg).toContain("Phụ trách: Việt");
    expect(msg).toContain("Ngữ cảnh: ngữ cảnh");
    expect(msg).toContain('"Họp Chế tài"');
    expect(msg).toContain('idempotency_key="agentbrain:meeting:m1:item:abc"');
    expect(msg).toMatch(/Operations\/Revenue\/Profit/);
  });
});

describe("M8 extract → queue → drain (local D1)", () => {
  const db = getDb(env.DB);
  const RUN = Date.now();
  const meeting = (n: string, date: string): MeetingItem => ({
    id: `m8-${RUN}-${n}`,
    title: `Meeting ${n}`,
    date,
    sourceKind: "media_transcript",
  });
  // The queue is global (all `…:item:…` keys), so isolate a drain test from
  // earlier tests' leftover pending items by clearing the queue first.
  const drainAll = async () => {
    for (let i = 0; i < 30; i++) {
      const r = await drainMeetingQueueCore(db, { limit: 8 }, async () => ({
        status: "succeeded" as const,
        taskHumanId: "TASK-2026-0000",
        reviewReason: null,
        error: null,
      }));
      if ((r.pendingTotal ?? 0) === 0) break;
    }
  };

  it("Phase A queues one item per extracted action, then won't re-extract the meeting", async () => {
    const meetings = [meeting("a", "2026-06-22"), meeting("b", "2026-06-21")];
    const extract = async (m: MeetingItem): Promise<ExtractedItem[]> => [
      { title: `${m.id} việc 1`, owner: "Nam", deadline: null, project: null, impact: "Operations", note: null },
      { title: `${m.id} việc 2`, owner: null, deadline: "1/7", project: null, impact: null, note: "ctx" },
    ];
    const r1 = await enqueueMeetingItemsCore(db, meetings, { limit: 2 }, extract);
    expect(r1.phase).toBe("extract");
    expect(r1.enqueued).toBe(4); // 2 meetings × 2 items
    expect(r1.pendingTotal).toBeGreaterThanOrEqual(4);

    // re-run: both meetings now in the extract ledger → nothing new queued
    const r2 = await enqueueMeetingItemsCore(db, meetings, { limit: 2 }, extract);
    expect(r2.enqueued).toBe(0);
    expect(r2.alreadyExists).toBe(2);
  });

  it("a zero-item meeting is marked so it is not re-extracted", async () => {
    const m = [meeting("z", "2026-06-20")];
    const r1 = await enqueueMeetingItemsCore(db, m, { limit: 1 }, async () => []);
    expect(r1.enqueued).toBe(0);
    const r2 = await enqueueMeetingItemsCore(db, m, { dryRun: true, limit: 1 }, async () => []);
    expect(r2.alreadyExists).toBe(1); // marker keeps it out of the fresh set
  });

  it("Phase B drains queued items through the writer, capped, and finishes the rest on re-run", async () => {
    await drainAll(); // isolate: clear any pending items from earlier tests
    const meetings = [meeting("drain", "2026-06-19")];
    const extract = async (): Promise<ExtractedItem[]> => [
      { title: `${RUN} d1`, owner: null, deadline: null, project: null, impact: null, note: null },
      { title: `${RUN} d2`, owner: null, deadline: null, project: null, impact: null, note: null },
      { title: `${RUN} d3`, owner: null, deadline: null, project: null, impact: null, note: null },
    ];
    await enqueueMeetingItemsCore(db, meetings, { limit: 1 }, extract);

    let calls = 0;
    // drain verifies success by DB (not the reply), so the writer must actually
    // create a task carrying the item's idempotency key (as task-de does).
    const writer = async (_it: ExtractedItem, idem: string) => {
      calls++;
      await createTask(db, { type: "cron", id: "test" }, { title: `drain ${idem}`, idempotencyKey: idem });
      return { status: "succeeded" as const, taskHumanId: null, reviewReason: null, error: null };
    };
    const d1 = await drainMeetingQueueCore(db, { limit: 2 }, writer);
    expect(d1.phase).toBe("drain");
    expect(d1.created).toBe(2);
    expect(calls).toBe(2);

    // re-run drains the remaining one; a third pass has nothing left
    const d2 = await drainMeetingQueueCore(db, { limit: 2 }, writer);
    expect(d2.created).toBe(1);
    expect(calls).toBe(3);
    expect(d2.pendingTotal).toBe(0);
    const d3 = await drainMeetingQueueCore(db, { limit: 2 }, writer);
    expect(d3.created).toBe(0);
    expect(calls).toBe(3);
  });

  it("M9 review gate: stage a picked meeting → list → approve subset → drain only approved", async () => {
    await drainAll();
    const m = meeting("stage", "2026-06-17");
    const extract = async (): Promise<ExtractedItem[]> => [
      { title: `${RUN} keep A`, owner: null, deadline: null, project: null, impact: null, note: "ctx" },
      { title: `${RUN} keep B`, owner: null, deadline: null, project: null, impact: null, note: null },
      { title: `${RUN} drop C`, owner: null, deadline: null, project: null, impact: null, note: null },
    ];
    // stage (needs_review) for a specific meeting id — nothing pending yet
    const ex = await enqueueMeetingItemsCore(db, [m], { meetingId: m.id, stage: true }, extract);
    expect(ex.staged).toHaveLength(3);
    expect(ex.pendingTotal).toBe(0); // staged, not pending
    expect(ex.staged?.[0]).toMatchObject({ meetingId: m.id, title: `${RUN} keep A`, note: "ctx" });

    const listed = await listStagedItems(db);
    expect(listed.map((s) => s.title)).toEqual([`${RUN} keep A`, `${RUN} keep B`, `${RUN} drop C`]);

    // approve A + B, discard C
    const approveIds = listed.filter((s) => s.title.includes("keep")).map((s) => s.id);
    const n = await approveStagedItems(db, approveIds);
    expect(n).toBe(2);
    expect(await listStagedItems(db)).toHaveLength(0); // none left needs_review

    // only the 2 approved are pending → drain creates exactly those
    let calls = 0;
    const writer = async (_it: ExtractedItem, idem: string) => {
      calls++;
      await createTask(db, { type: "cron", id: "test" }, { title: `s ${idem}`, idempotencyKey: idem });
      return { status: "succeeded" as const, taskHumanId: null, reviewReason: null, error: null };
    };
    const d = await drainMeetingQueueCore(db, { limit: 8 }, writer);
    expect(d.created).toBe(2);
    expect(calls).toBe(2);
  });

  it("a needs_review drain outcome is recorded and settles the item (not retried)", async () => {
    await drainAll(); // isolate
    const meetings = [meeting("nr", "2026-06-18")];
    await enqueueMeetingItemsCore(db, meetings, { limit: 1 }, async () => [
      { title: `${RUN} nr1`, owner: null, deadline: null, project: null, impact: null, note: null },
    ]);
    const writer = async () => ({
      status: "needs_review" as const,
      taskHumanId: null,
      reviewReason: "task-de hỏi: dự án nào?",
      error: null,
    });
    const d = await drainMeetingQueueCore(db, { limit: 5 }, writer);
    expect(d.needsReview).toBe(1);
    expect(d.created).toBe(0);
    expect(d.pendingTotal).toBe(0); // needs_review is settled → out of the queue
  });
});

describe("M6 AgentBrain sync route", () => {
  it("capabilities reports agentbrain off when no key is configured", async () => {
    const r = await get("/api/workflows/capabilities");
    expect((await r.json()).data.agentbrain).toBe(false);
  });

  it("does not treat local preview placeholders as configured AgentBrain keys", () => {
    expect(agentbrainConfigured({ AGENTBRAIN_API_KEY: "local-preview" } as Env)).toBe(
      false,
    );
    expect(agentbrainConfigured({ AGENTBRAIN_API_KEY: "dummy" } as Env)).toBe(false);
    expect(agentbrainConfigured({ AGENTBRAIN_API_KEY: "real-looking-key" } as Env)).toBe(
      true,
    );
  });

  it("sync-agentbrain is owner-only (agent → 403)", async () => {
    const r = await post("/api/workflows/sync-agentbrain", { dryRun: true }, agent);
    expect(r.status).toBe(403);
  });

  it("sync-agentbrain returns 503 when AgentBrain is not configured (test env)", async () => {
    const r = await post("/api/workflows/sync-agentbrain", { dryRun: true });
    expect(r.status).toBe(503);
  });

  it("owner can clear the staged review session without creating tasks", async () => {
    const db = getDb(env.DB);
    const run = Date.now();
    const m: MeetingItem = {
      id: `clear-staged-${run}`,
      title: "clear staged",
      date: "2026-06-19",
      source: "test",
      content: "clear staged",
    };
    await enqueueMeetingItemsCore(db, [m], { meetingId: m.id, stage: true }, async () => [
      { title: `${run} clear A`, owner: null, deadline: null, project: null, impact: null, note: null },
      { title: `${run} clear B`, owner: null, deadline: null, project: null, impact: null, note: null },
    ]);
    expect(await listStagedItems(db)).toHaveLength(2);

    const denied = await delReq("/api/workflows/sync-agentbrain/staged", agent);
    expect(denied.status).toBe(403);

    const cleared = await delReq("/api/workflows/sync-agentbrain/staged");
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).data.discarded).toBe(2);
    expect(await listStagedItems(db)).toHaveLength(0);
  });
});

describe("internal task sharing", () => {
  const loginCookie = async (username: string) => {
    const login = await post(
      "/api/auth/login",
      { username, password: "pw" },
      { "Content-Type": "application/json" },
    );
    expect(login.status).toBe(200);
    return (login.headers.get("set-cookie") ?? "").split(";")[0];
  };

  const createShareFixture = async () => {
    const person = await (
      await post("/api/people", { name: "Shared Member", kind: "internal" })
    ).json();
    const parent = await (
      await post("/api/tasks", {
        title: "Share root",
        description: "Safe description",
        sourceRef: "private-source-ref",
        idempotencyKey: "private-idem-key",
        ownerRaw: "private-owner-raw",
      })
    ).json();
    const children = await (
      await post(`/api/tasks/${parent.data.id}/subtasks`, {
        subjects: ["Shared child"],
      })
    ).json();
    await post(`/api/tasks/${parent.data.id}/comments`, {
      body: "owner-only note",
    });
    return {
      personId: person.data.id as number,
      parentId: parent.data.id as number,
      childId: children.data[0].id as number,
    };
  };

  it("supports inherited read, redaction, ack, commenter write and revoke", async () => {
    const fixture = await createShareFixture();
    const saved = await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "subtree",
      recipients: [
        {
          personId: fixture.personId,
          principalId: "member-user",
          permission: "viewer",
        },
      ],
    });
    expect(saved.status).toBe(200);
    expect((await saved.json()).data.recipients).toHaveLength(1);

    const cookie = await loginCookie("member-user");
    const memberHeaders = {
      Cookie: cookie,
      "Content-Type": "application/json",
    };

    const inbox = await get("/api/shared", { Cookie: cookie });
    expect(inbox.status).toBe(200);
    expect((await inbox.json()).data.rows[0].task.id).toBe(fixture.parentId);

    const childDetail = await get(`/api/shared/tasks/${fixture.childId}`, {
      Cookie: cookie,
    });
    expect(childDetail.status).toBe(200);
    const detailBody = await childDetail.json();
    expect(detailBody.data.access.direct).toBe(false);
    expect(detailBody.data.access.rootTaskId).toBe(fixture.parentId);
    expect(detailBody.data.comments).toEqual([]);
    const serialized = JSON.stringify(detailBody.data);
    expect(serialized).not.toContain("owner-only note");
    expect(serialized).not.toContain("private-source-ref");
    expect(serialized).not.toContain("private-idem-key");
    expect(serialized).not.toContain("private-owner-raw");
    expect(serialized).not.toContain('"payload"');

    const deniedComment = await post(
      `/api/shared/tasks/${fixture.childId}/comments`,
      { body: "viewer cannot write" },
      memberHeaders,
    );
    expect(deniedComment.status).toBe(403);

    const ack1 = await post(
      `/api/shared/tasks/${fixture.childId}/ack`,
      {},
      memberHeaders,
    );
    const ack2 = await post(
      `/api/shared/tasks/${fixture.childId}/ack`,
      {},
      memberHeaders,
    );
    expect((await ack1.json()).data.created).toBe(true);
    expect((await ack2.json()).data.created).toBe(false);

    await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "subtree",
      recipients: [
        {
          personId: fixture.personId,
          principalId: "member-user",
          permission: "commenter",
        },
      ],
    });
    const sharedComment = await post(
      `/api/shared/tasks/${fixture.childId}/comments`,
      { body: "shared blocker" },
      memberHeaders,
    );
    expect(sharedComment.status).toBe(201);
    expect((await sharedComment.json()).data.authorId).toBe("member-user");

    const sharedRead = await (
      await get(`/api/shared/tasks/${fixture.childId}`, { Cookie: cookie })
    ).json();
    expect(sharedRead.data.comments.map((item: { body: string }) => item.body)).toEqual([
      "shared blocker",
    ]);
    const ownerRead = await (
      await get(`/api/tasks/${fixture.childId}`)
    ).json();
    expect(ownerRead.data.comments.map((item: { body: string }) => item.body)).toEqual([
      "shared blocker",
    ]);
    const ownerRootRead = await (
      await get(`/api/tasks/${fixture.parentId}`)
    ).json();
    expect(ownerRootRead.data.comments.map((item: { body: string }) => item.body)).toEqual([
      "owner-only note",
    ]);

    const otherCookie = await loginCookie("not-a-recipient");
    expect(
      (await get(`/api/shared/tasks/${fixture.parentId}`, { Cookie: otherCookie })).status,
    ).toBe(404);

    expect((await post(`/api/tasks/${fixture.parentId}/share/revoke`, {})).status).toBe(
      200,
    );
    expect(
      (await get(`/api/shared/tasks/${fixture.parentId}`, { Cookie: cookie })).status,
    ).toBe(404);
  });

  it("task-only scope excludes children and a direct child rule can grant access", async () => {
    const fixture = await createShareFixture();
    await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "task",
      recipients: [
        {
          personId: fixture.personId,
          principalId: "scope-member",
          permission: "viewer",
        },
      ],
    });
    const cookie = await loginCookie("scope-member");
    expect(
      (await get(`/api/shared/tasks/${fixture.parentId}`, { Cookie: cookie })).status,
    ).toBe(200);
    expect(
      (await get(`/api/shared/tasks/${fixture.childId}`, { Cookie: cookie })).status,
    ).toBe(404);

    await put(`/api/tasks/${fixture.childId}/share`, {
      scope: "task",
      recipients: [
        {
          personId: fixture.personId,
          principalId: "scope-member",
          permission: "commenter",
        },
      ],
    });
    const direct = await (
      await get(`/api/shared/tasks/${fixture.childId}`, { Cookie: cookie })
    ).json();
    expect(direct.data.access.direct).toBe(true);
    expect(direct.data.access.permission).toBe("commenter");
  });

  it("runs the collaborator lifecycle end to end with guarded work actions", async () => {
    const fixture = await createShareFixture();
    await post(`/api/tasks/${fixture.childId}/checklist`, { items: ["QC output"] });
    await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "subtree",
      recipients: [{ personId: fixture.personId, principalId: "cowork-member", permission: "commenter" }],
    });
    const cookie = await loginCookie("cowork-member");
    const memberHeaders = { Cookie: cookie, "Content-Type": "application/json" };

    const pending = await (await get(`/api/shared/tasks/${fixture.childId}`, { Cookie: cookie })).json();
    expect(pending.data.access.participationState).toBe("pending");
    expect(pending.data.access.capabilities.canRespond).toBe(true);
    expect(pending.data.access.capabilities.canClaimSubtask).toBe(false);
    expect((await post(`/api/shared/tasks/${fixture.childId}/claim`, {}, memberHeaders)).status).toBe(403);

    const accepted = await post(
      `/api/shared/tasks/${fixture.childId}/respond`,
      { response: "accepted" },
      memberHeaders,
    );
    expect(accepted.status).toBe(200);
    expect((await accepted.json()).data.participationState).toBe("accepted");

    expect((await post(`/api/shared/tasks/${fixture.parentId}/claim`, {}, memberHeaders)).status).toBe(400);
    expect((await post(`/api/shared/tasks/${fixture.childId}/claim`, {}, memberHeaders)).status).toBe(200);
    const claimedAgain = await post(`/api/shared/tasks/${fixture.childId}/claim`, {}, memberHeaders);
    expect((await claimedAgain.json()).data.claimed).toBe(false);

    const started = await patch(
      `/api/shared/tasks/${fixture.childId}/status`,
      { status: "in_progress" },
      memberHeaders,
    );
    expect(started.status).toBe(200);
    const blockedDone = await patch(
      `/api/shared/tasks/${fixture.childId}/status`,
      { status: "done" },
      memberHeaders,
    );
    expect(blockedDone.status).toBe(409);
    expect((await blockedDone.json()).error.details.openChecklist).toBe(1);

    const detail = await (await get(`/api/shared/tasks/${fixture.childId}`, { Cookie: cookie })).json();
    const checklistId = detail.data.checklist[0].id as number;
    expect(
      (
        await patch(
          `/api/shared/tasks/${fixture.childId}/checklist/${checklistId}`,
          { done: true },
          memberHeaders,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await patch(
          `/api/shared/tasks/${fixture.childId}/status`,
          { status: "done" },
          memberHeaders,
        )
      ).status,
    ).toBe(200);

    const blocker = await post(
      `/api/shared/tasks/${fixture.childId}/comments`,
      { body: "Need owner unblock", kind: "blocker" },
      memberHeaders,
    );
    expect(blocker.status).toBe(201);
    const blockerId = (await blocker.json()).data.id as number;
    expect(
      (
        await post(
          `/api/tasks/${fixture.childId}/collaboration/blockers/${blockerId}/resolve`,
          {},
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await post(`/api/tasks/${fixture.childId}/collaboration/comments`, {
          body: "Owner response is visible",
        })
      ).status,
    ).toBe(201);
    const finalShared = await (await get(`/api/shared/tasks/${fixture.childId}`, { Cookie: cookie })).json();
    expect(finalShared.data.task.statusCategory).toBe("done");
    expect(finalShared.data.comments.map((row: { body: string }) => row.body)).toEqual([
      "Need owner unblock",
      "Owner response is visible",
    ]);
    expect(finalShared.data.comments[0].resolvedAt).toBeTruthy();
    const notifications = await (await get("/api/shared/notifications", { Cookie: cookie })).json();
    expect(notifications.data.rows.some((row: { type: string }) => row.type === "blocker_resolved")).toBe(true);
    expect(notifications.data.rows.some((row: { type: string }) => row.type === "owner_comment_added")).toBe(true);
    const ownerNotifications = await (
      await get("/api/tasks/collaboration/notifications")
    ).json();
    expect(ownerNotifications.data.rows.some((row: { type: string }) => row.type === "task_claimed")).toBe(true);
    expect(ownerNotifications.data.rows.some((row: { type: string }) => row.type === "blocker_added")).toBe(true);
    const markedRead = await post("/api/tasks/collaboration/notifications/read", {});
    expect((await markedRead.json()).data.updated).toBeGreaterThan(0);
  });

  it("keeps proposals idempotent, conflict-safe and single-decision", async () => {
    const fixture = await createShareFixture();
    await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "subtree",
      recipients: [{ personId: fixture.personId, principalId: "proposal-member", permission: "commenter" }],
    });
    const cookie = await loginCookie("proposal-member");
    const memberHeaders = { Cookie: cookie, "Content-Type": "application/json" };
    await post(`/api/shared/tasks/${fixture.childId}/respond`, { response: "accepted" }, memberHeaders);

    const proposalBody = {
      field: "due_at",
      proposedValue: "2026-08-20",
      reason: "Need more time",
      idempotencyKey: "proposal-idem-1",
    };
    const first = await post(`/api/shared/tasks/${fixture.childId}/proposals`, proposalBody, memberHeaders);
    const replay = await post(`/api/shared/tasks/${fixture.childId}/proposals`, proposalBody, memberHeaders);
    expect(first.status).toBe(201);
    expect((await replay.json()).data.id).toBe((await first.clone().json()).data.id);

    const requests = await (await get("/api/tasks/collaboration/requests")).json();
    expect(requests.data.rows).toHaveLength(1);
    const proposalId = requests.data.rows[0].id as number;
    expect(
      (
        await post(`/api/tasks/collaboration/proposals/${proposalId}/decision`, {
          decision: "approved",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await post(`/api/tasks/collaboration/proposals/${proposalId}/decision`, {
          decision: "approved",
        })
      ).status,
    ).toBe(409);
    const task = await (await get(`/api/tasks/${fixture.childId}`)).json();
    expect(task.data.dueAt).toBe("2026-08-20");

    const stale = await post(
      `/api/shared/tasks/${fixture.childId}/proposals`,
      {
        field: "due_at",
        proposedValue: "2026-09-01",
        reason: "Stale proposal test",
        idempotencyKey: "proposal-idem-2",
      },
      memberHeaders,
    );
    const staleId = (await stale.json()).data.id as number;
    await patch(`/api/tasks/${fixture.childId}`, { dueAt: "2026-08-25" });
    const conflictDecision = await post(
      `/api/tasks/collaboration/proposals/${staleId}/decision`,
      { decision: "approved" },
    );
    expect(conflictDecision.status).toBe(409);
    expect((await conflictDecision.json()).error.details.current).toBe("2026-08-25");

    const withdrawn = await post(
      `/api/shared/tasks/${fixture.childId}/proposals`,
      {
        field: "status_category",
        proposedValue: "in_progress",
        reason: "Temporary idea",
        idempotencyKey: "proposal-withdraw",
      },
      memberHeaders,
    );
    const withdrawnId = (await withdrawn.json()).data.id as number;
    expect(
      (
        await post(
          `/api/shared/tasks/${fixture.childId}/proposals/${withdrawnId}/withdraw`,
          {},
          memberHeaders,
        )
      ).status,
    ).toBe(200);

    const rejected = await post(
      `/api/shared/tasks/${fixture.childId}/proposals`,
      {
        field: "due_at",
        proposedValue: "2026-09-10",
        reason: "Owner should reject",
        idempotencyKey: "proposal-reject",
      },
      memberHeaders,
    );
    const rejectedId = (await rejected.json()).data.id as number;
    expect(
      (
        await post(`/api/tasks/collaboration/proposals/${rejectedId}/decision`, {
          decision: "rejected",
          reason: "Keep committed deadline",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await post(`/api/tasks/collaboration/proposals/${rejectedId}/decision`, {
          decision: "rejected",
        })
      ).status,
    ).toBe(409);

    const pending = await post(
      `/api/shared/tasks/${fixture.childId}/proposals`,
      {
        field: "status_category",
        proposedValue: "cancelled",
        reason: "No longer needed",
        idempotencyKey: "proposal-idem-3",
      },
      memberHeaders,
    );
    expect(pending.status).toBe(201);
    await post(`/api/tasks/${fixture.parentId}/share/revoke`, {});
    const ownerRequests = await (await get("/api/tasks/collaboration/requests")).json();
    expect(ownerRequests.data.rows).toHaveLength(0);
  });

  it("makes subtask claim atomic across collaborators and denies not-own writes", async () => {
    const fixture = await createShareFixture();
    const second = await (
      await post("/api/people", { name: "Second Collaborator", kind: "internal" })
    ).json();
    await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "subtree",
      recipients: [
        { personId: fixture.personId, principalId: "claim-one", permission: "commenter" },
        { personId: second.data.id, principalId: "claim-two", permission: "commenter" },
      ],
    });
    const cookieOne = await loginCookie("claim-one");
    const cookieTwo = await loginCookie("claim-two");
    const headersOne = { Cookie: cookieOne, "Content-Type": "application/json" };
    const headersTwo = { Cookie: cookieTwo, "Content-Type": "application/json" };
    await post(`/api/shared/tasks/${fixture.childId}/respond`, { response: "accepted" }, headersOne);
    await post(`/api/shared/tasks/${fixture.childId}/respond`, { response: "accepted" }, headersTwo);

    const [claimOne, claimTwo] = await Promise.all([
      post(`/api/shared/tasks/${fixture.childId}/claim`, {}, headersOne),
      post(`/api/shared/tasks/${fixture.childId}/claim`, {}, headersTwo),
    ]);
    expect([claimOne.status, claimTwo.status].sort()).toEqual([200, 409]);
    const losingHeaders = claimOne.status === 409 ? headersOne : headersTwo;
    expect(
      (
        await patch(
          `/api/shared/tasks/${fixture.childId}/status`,
          { status: "in_progress" },
          losingHeaders,
        )
      ).status,
    ).toBe(403);

    await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "subtree",
      recipients: [{ personId: fixture.personId, principalId: "claim-one", permission: "viewer" }],
    });
    expect(
      (
        await post(
          `/api/shared/tasks/${fixture.childId}/respond`,
          { response: "accepted" },
          headersOne,
        )
      ).status,
    ).toBe(403);

    await put(`/api/tasks/${fixture.parentId}/share`, {
      scope: "subtree",
      recipients: [{ personId: fixture.personId, principalId: "claim-one", permission: "commenter" }],
    });
    const reshared = await (
      await get(`/api/shared/tasks/${fixture.childId}`, { Cookie: cookieOne })
    ).json();
    expect(reshared.data.access.participationState).toBe("pending");
    expect(reshared.data.access.capabilities.canClaimSubtask).toBe(false);
  });
});
