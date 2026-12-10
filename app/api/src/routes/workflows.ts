import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { zValidator } from "@hono/zod-validator";
import type { AppContext } from "../lib/types";
import { ok, created, clampLimit, fail } from "../lib/response";
import { ApiError } from "../lib/errors";
import { requireOwner } from "../lib/auth";
import {
  intakeSchema,
  askTaskDeSchema,
  syncAgentBrainSchema,
  workflowChatSchema,
} from "../validators/schemas";
import { runChatTurn } from "../services/chat";
import {
  getWorkflowActivity,
  createIntakeRun,
  extractMeetingsToQueue,
  drainMeetingTaskQueue,
  listStagedItems,
  cancelStagedItems,
  approveStagedItems,
} from "../services/workflow";
import { wakeTaskDe, goclawConfigured } from "../services/goclaw";
import { agentbrainConfigured } from "../services/agentbrain";

/** Mounted at /api/workflows — Ops Console activity + manual intake. */
export const workflowsRoute = new Hono<AppContext>();

// Read-only feed: persisted intake runs merged with agent read-back.
workflowsRoute.get("/activity", async (c) => {
  const limit = clampLimit(c.req.query("limit"), 300);
  return ok(c, await getWorkflowActivity(c.var.db, { limit }));
});

// Which optional integrations are configured (drives the UI).
workflowsRoute.get("/capabilities", (c) =>
  ok(c, {
    taskDe: goclawConfigured(c.env),
    agentbrain: agentbrainConfigured(c.env),
  }),
);

// M8 — AgentBrain meeting sync, two-phase (owner-only; dryRun = preview):
//   phase "extract" (default): meeting-extract tách transcript → queue items.
//   phase "drain": task-de tạo task từ các item đang chờ trong hàng đợi.
workflowsRoute.post(
  "/sync-agentbrain",
  requireOwner,
  zValidator("json", syncAgentBrainSchema),
  async (c) => {
    const { limit, dryRun, from, to, excludeProcessed, phase, meetingId, stage } =
      c.req.valid("json");
    const opts = {
      limit,
      dryRun,
      from,
      to,
      excludeProcessed,
      meetingId,
      stage,
      triggeredBy: c.var.actor.id ?? "owner",
    };
    try {
      const result =
        phase === "drain"
          ? await drainMeetingTaskQueue(c.var.db, c.env, opts)
          : await extractMeetingsToQueue(c.var.db, c.env, opts);
      return ok(c, result);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      // surface the real cause to the owner instead of a generic 500
      throw new ApiError(500, `Sync lỗi: ${(err as Error)?.message ?? String(err)}`);
    }
  },
);

// M9 review gate — list the items staged (extracted, awaiting approval).
workflowsRoute.get("/sync-agentbrain/staged", requireOwner, async (c) =>
  ok(c, { staged: await listStagedItems(c.var.db) }),
);

// Owner clears the current review session without creating tasks. This removes
// the durable staged checklist so a refresh no longer restores old items.
workflowsRoute.delete("/sync-agentbrain/staged", requireOwner, async (c) => {
  const staged = await listStagedItems(c.var.db);
  await cancelStagedItems(c.var.db, staged.map((s) => s.id));
  return ok(c, { discarded: staged.length });
});

// M9 streaming CREATE — approve the selected staged items, then drain them
// through task-de, emitting realtime SSE progress. Extraction is NOT done here
// (it's the separate, owner-picked phase), so this can no longer pull in an
// unintended meeting. The work runs under waitUntil + the SSE merely tails a
// buffer, so refreshing/navigating away ends the view but the create KEEPS
// RUNNING to completion (the queue is durable).
workflowsRoute.post(
  "/sync-agentbrain/stream",
  requireOwner,
  zValidator("json", syncAgentBrainSchema),
  (c) => {
    const { approveIds } = c.req.valid("json");
    const db = c.var.db;
    const env = c.env;
    const triggeredBy = c.var.actor.id ?? "owner";

    const buffer: { event: string; data: string }[] = [];
    let finished = false;
    const push = (event: string, data: unknown) =>
      buffer.push({ event, data: JSON.stringify(data) });

    const work = (async () => {
      try {
        if (approveIds && approveIds.length > 0) {
          const n = await approveStagedItems(db, approveIds);
          push("log", { msg: `Duyệt ${n} việc → đang tạo task…` });
        } else {
          push("log", { msg: "Đang tạo task qua task-de…" });
        }
        const dr = await drainMeetingTaskQueue(db, env, { limit: 60, triggeredBy }, (e) => {
          push("task", e);
        });
        push("done", {
          created: dr.created,
          needsReview: dr.needsReview ?? 0,
          pending: dr.pendingTotal ?? 0,
        });
      } catch (err) {
        push("error", {
          msg: err instanceof ApiError ? err.message : (err as Error)?.message ?? "Sync lỗi",
        });
      } finally {
        finished = true;
      }
    })();
    c.executionCtx.waitUntil(work);

    return streamSSE(c, async (stream) => {
      let i = 0;
      let idleMs = 0;
      try {
        for (;;) {
          let wrote = false;
          while (i < buffer.length) {
            await stream.writeSSE(buffer[i++]);
            wrote = true;
          }
          if (finished && i >= buffer.length) break;
          if (wrote) {
            idleMs = 0;
          } else if ((idleMs += 250) >= 15000) {
            await stream.writeSSE({ event: "ping", data: "{}" }); // keep-alive
            idleMs = 0;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        /* client disconnected — `work` keeps running via waitUntil */
      }
    });
  },
);

// M10 — conversational "Trợ lý" turn (owner-only): one turn drives the
// meeting → tasks workflow. If it kicked off a create, the drain runs in the
// background (waitUntil) so the chat stays responsive (poll with "trạng thái").
workflowsRoute.post(
  "/chat",
  requireOwner,
  zValidator("json", workflowChatSchema),
  async (c) => {
    const { message, from, to, meetings } = c.req.valid("json");
    try {
      const result = await runChatTurn(c.var.db, c.env, { message, from, to, meetings });
      return ok(c, result);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(500, `Trợ lý lỗi: ${(err as Error)?.message ?? String(err)}`);
    }
  },
);

// M4 — delegate a natural-language note to GoClaw task-de (owner-only, ~30s).
workflowsRoute.post(
  "/ask-task-de",
  requireOwner,
  zValidator("json", askTaskDeSchema),
  async (c) => {
    if (!goclawConfigured(c.env))
      return fail(c, "GoClaw chưa được cấu hình (thiếu secret)", 503);
    try {
      return ok(c, await wakeTaskDe(c.env, c.req.valid("json").message));
    } catch (err) {
      if (err instanceof ApiError)
        return fail(c, err.message, err.status, err.details);
      throw err;
    }
  },
);

// Manual intake — owner-only (it creates tasks via the write-boundary).
workflowsRoute.post(
  "/intake",
  requireOwner,
  zValidator("json", intakeSchema),
  async (c) => {
    const { items, process } = c.req.valid("json");
    const run = await createIntakeRun(c.var.db, c.var.actor, items, {
      process: process ?? true,
    });
    return created(c, run);
  },
);
