import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { queryKeys } from "@/config/query-keys";
import { apiBase } from "@/lib/api";
import { workflowService } from "@/services/workflow.service";
import type { WorkflowIntakeItem, WorkflowSyncOpts } from "@/types/workflow";

export interface StreamTask {
  title: string;
  status: string;
  taskHumanId: string | null;
  index: number;
  total: number;
}

/**
 * M8 realtime — extract the next meeting + drain the whole queue in ONE streamed
 * request, surfacing each task as task-de finishes it (SSE). Streaming keeps the
 * connection alive so a long drain (minutes) does not hit the edge timeout.
 */
export function useAgentBrainStream() {
  const qc = useQueryClient();
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState("");
  const [tasks, setTasks] = useState<StreamTask[]>([]);
  const [summary, setSummary] = useState<{
    created: number;
    needsReview: number;
    pending: number;
  } | null>(null);

  const run = useCallback(
    async (opts: { approveIds?: number[] } = {}) => {
      setRunning(true);
      setTasks([]);
      setSummary(null);
      setLog("Bắt đầu…");
      try {
        const res = await fetch(`${apiBase}/api/workflows/sync-agentbrain/stream`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dryRun: false, approveIds: opts.approveIds }),
        });
        if (res.status === 401) throw new Error("Chưa đăng nhập / không có quyền");
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n\n")) >= 0) {
            const chunk = buf.slice(0, nl);
            buf = buf.slice(nl + 2);
            let event = "message";
            let data = "";
            for (const line of chunk.split("\n")) {
              if (line.startsWith("event:")) event = line.slice(6).trim();
              else if (line.startsWith("data:")) data += line.slice(5).trim();
            }
            if (!data) continue;
            let p: Record<string, unknown>;
            try {
              p = JSON.parse(data) as Record<string, unknown>;
            } catch {
              continue;
            }
            if (event === "log") setLog(String(p.msg ?? ""));
            else if (event === "extracted") {
              const enq = Number(p.enqueued) || 0;
              setLog(
                enq > 0
                  ? `Tách ${enq} việc${p.meeting ? ` · ${p.meeting}` : ""} → đang tạo…`
                  : "Hàng đợi trống — không có việc mới để tạo",
              );
            } else if (event === "task") {
              setTasks((t) => [...t, p as unknown as StreamTask]);
              qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
            } else if (event === "done") {
              setSummary({
                created: Number(p.created) || 0,
                needsReview: Number(p.needsReview) || 0,
                pending: Number(p.pending) || 0,
              });
              setLog("Xong");
            } else if (event === "error") {
              toast.error(`Realtime: ${String(p.msg ?? "lỗi")}`);
            }
          }
        }
      } catch (e) {
        toast.error(`Realtime lỗi: ${(e as Error).message}`);
      } finally {
        setRunning(false);
        qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
        qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
        qc.invalidateQueries({ queryKey: queryKeys.summary });
      }
    },
    [qc],
  );

  return { run, running, log, tasks, summary };
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

/** M10 — the conversational "Trợ lý". Holds the message log, echoes the last
 *  listed meetings back so the orchestrator can resolve "tách số 2", and
 *  refreshes the feed after a create/discard. */
export function useWorkflowChat() {
  const qc = useQueryClient();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text:
        "Chào! Mình là trợ lý tạo task từ biên bản họp.\n" +
        "Gõ “liệt kê meeting” để xem cuộc họp gần đây, rồi “tách số N” → “bỏ N” → “tạo”.",
    },
  ]);
  const [sending, setSending] = useState(false);
  // a hint shown while a long turn runs (tách ~1min, tạo ~1-2min)
  const [hint, setHint] = useState("Trợ lý đang xử lý…");
  const lastMeetings = useRef<
    { id: string; title: string; date: string }[] | undefined
  >(undefined);

  const send = useCallback(
    async (raw: string): Promise<boolean> => {
      const text = raw.trim();
      if (!text) return false;
      const low = text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "");
      setHint(
        /tach|chon|extract/.test(low)
          ? "Đang đọc biên bản và tách việc… (~1 phút, đừng đóng tab)"
          : /(^|\s)(tao|ok|duyet|dong y|chot)/.test(low)
            ? "task-de đang tạo từng việc… (~1-2 phút, đừng đóng tab)"
            : "Trợ lý đang xử lý…",
      );
      setMessages((m) => [...m, { role: "user", text }]);
      setSending(true);
      try {
        const r = await workflowService.chat(text, lastMeetings.current);
        if (r.meetings) lastMeetings.current = r.meetings;
        setMessages((m) => [...m, { role: "assistant", text: r.reply }]);
        if (["create", "discard", "keep", "deselect"].includes(r.intent)) {
          qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
          qc.invalidateQueries({ queryKey: ["workflows", "staged"] });
          qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
        }
        return true;
      } catch (e) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: `Lỗi: ${(e as Error).message}. Gõ lại lệnh giúp mình nhé.`,
          },
        ]);
        return false;
      } finally {
        setSending(false);
      }
    },
    [qc],
  );

  return { messages, send, sending, hint };
}

/** M9 — the items currently staged (extracted, awaiting approval). Polls while
 *  there are staged items so a refresh restores the review checklist. */
export function useStagedItems(enabled = true) {
  return useQuery({
    queryKey: ["workflows", "staged"],
    queryFn: () => workflowService.staged(),
    select: (d) => d.staged,
    enabled,
    refetchInterval: 4000,
  });
}

export function useClearStagedItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => workflowService.clearStaged(),
    onSuccess: (r) => {
      toast.success(`Đã xóa phiên duyệt (${r.discarded} việc)`);
      qc.invalidateQueries({ queryKey: ["workflows", "staged"] });
      qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
    },
    onError: (e: Error) => toast.error(`Xóa phiên lỗi: ${e.message}`),
  });
}

// All four hooks read the SAME query (one fetch of /api/workflows/activity,
// shared cache) and each derives its slice via `select`.
const KEY = queryKeys.workflows.activity;
const fetchActivity = () => workflowService.activity();

export function useWorkflows() {
  return useQuery({
    queryKey: KEY,
    queryFn: fetchActivity,
    select: (d) => d.workflows,
  });
}

export function useWorkflow(slug: string | undefined) {
  return useQuery({
    queryKey: KEY,
    queryFn: fetchActivity,
    enabled: !!slug,
    select: (d) => d.workflows.find((w) => w.slug === slug) ?? null,
  });
}

export function useWorkflowRuns(workflowId: number | undefined) {
  return useQuery({
    queryKey: KEY,
    queryFn: fetchActivity,
    enabled: workflowId != null,
    select: (d) => d.runs.filter((r) => r.workflowId === workflowId),
  });
}

export function useAllWorkflowRuns() {
  return useQuery({
    queryKey: KEY,
    queryFn: fetchActivity,
    select: (d) => d.runs,
  });
}

export function useWorkflowCapabilities() {
  return useQuery({
    queryKey: queryKeys.workflows.capabilities,
    queryFn: () => workflowService.capabilities(),
    staleTime: 5 * 60_000,
  });
}

export function useAskTaskDe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (message: string) => workflowService.askTaskDe(message),
    onSuccess: (r) => {
      toast.success(
        r.taskHumanId ? `task-de: đã tạo ${r.taskHumanId}` : "task-de đã phản hồi",
      );
      qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
      qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
      qc.invalidateQueries({ queryKey: queryKeys.summary });
    },
    onError: (e: Error) => toast.error(`task-de lỗi: ${e.message}`),
  });
}

export function useSyncAgentBrain() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: WorkflowSyncOpts) => workflowService.syncAgentBrain(v),
    onSuccess: (r) => {
      if (r.dryRun) {
        if (r.phase === "drain") {
          toast.success(`Hàng đợi: ${r.pendingTotal ?? 0} action item chờ tạo`);
        } else {
          toast.success(
            `Xem trước: ${r.scanned} meeting · ${r.inWindow} trong khung · ${r.inWindow - r.alreadyExists} chưa tách`,
          );
        }
      } else if (r.phase === "drain") {
        const parts = [`tạo ${r.created}`];
        if (r.needsReview) parts.push(`${r.needsReview} cần duyệt`);
        if (r.failed) parts.push(`${r.failed} lỗi`);
        toast.success(`task-de: ${parts.join(" · ")} · còn ${r.pendingTotal ?? 0} chờ`);
        qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
        qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
        qc.invalidateQueries({ queryKey: queryKeys.summary });
      } else if (r.staged) {
        // M9: extracted + staged for review (not created yet)
        toast.success(`Đã tách ${r.staged.length} việc — duyệt rồi bấm Tạo`);
        qc.invalidateQueries({ queryKey: ["workflows", "staged"] });
      } else {
        toast.success(
          `Đã tách ${r.enqueued ?? 0} action item vào hàng đợi (${r.pendingTotal ?? 0} chờ tạo)`,
        );
        qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
      }
    },
    onError: (e: Error) => toast.error(`AgentBrain lỗi: ${e.message}`),
  });
}

/**
 * M8 Phase B — drain the action-item queue through task-de, auto-continuing
 * until empty. Each request clears a small concurrent batch (safe under the edge
 * timeout); this loops them so the owner clicks ONCE and watches progress. Stops
 * on empty, on no-progress (stuck item), an error, or a hard iteration cap.
 */
export function useDrainQueueLoop() {
  const qc = useQueryClient();
  const [draining, setDraining] = useState(false);
  const [progress, setProgress] = useState<{
    created: number;
    pending: number;
    needsReview: number;
  } | null>(null);

  const run = useCallback(async () => {
    setDraining(true);
    setProgress({ created: 0, pending: 0, needsReview: 0 });
    let created = 0;
    let needsReview = 0;
    let finalPending = 0;
    let prevPending = Number.POSITIVE_INFINITY;
    try {
      for (let i = 0; i < 60; i++) {
        const r = await workflowService.syncAgentBrain({
          dryRun: false,
          phase: "drain",
          limit: 4,
        });
        created += r.created;
        needsReview += r.needsReview ?? 0;
        finalPending = r.pendingTotal ?? 0;
        setProgress({ created, pending: finalPending, needsReview });
        qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
        if (finalPending <= 0) break;
        if (finalPending >= prevPending) break; // no progress → stuck, stop
        prevPending = finalPending;
      }
      qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
      qc.invalidateQueries({ queryKey: queryKeys.summary });
      const parts = [`tạo ${created}`];
      if (needsReview) parts.push(`${needsReview} cần duyệt`);
      toast.success(
        `task-de: ${parts.join(" · ")}${finalPending > 0 ? ` · còn ${finalPending} (bấm lại)` : " · xong hàng đợi"}`,
      );
    } catch (e) {
      toast.error(`Tạo task lỗi: ${(e as Error).message}`);
    } finally {
      setDraining(false);
    }
  }, [qc]);

  return { run, draining, progress };
}

export function useWorkflowIntake() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: WorkflowIntakeItem[]) =>
      workflowService.intake(items, true),
    onSuccess: (run) => {
      const parts = [`${run.itemsSucceeded} tạo`];
      if (run.itemsNeedsReview) parts.push(`${run.itemsNeedsReview} cần duyệt`);
      if (run.itemsFailed) parts.push(`${run.itemsFailed} lỗi`);
      toast.success(`Run #${run.id}: ${parts.join(" · ")}`);
      // refresh both the console feed and the board/summary (new tasks landed)
      qc.invalidateQueries({ queryKey: queryKeys.workflows.activity });
      qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
      qc.invalidateQueries({ queryKey: queryKeys.summary });
    },
    onError: (e: Error) => toast.error(`Tiếp nhận lỗi: ${e.message}`),
  });
}
