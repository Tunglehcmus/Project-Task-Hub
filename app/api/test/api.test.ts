import { SELF, env } from "cloudflare:test";
import { beforeEach, describe, it, expect } from "vitest";
import type { Env } from "../src/lib/types";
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
