import { useState } from "react";
import {
  Database,
  Loader2,
  Eye,
  Scissors,
  Bot,
  CheckCircle2,
  AlertCircle,
  CheckSquare,
  Square,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui";
import {
  useSyncAgentBrain,
  useAgentBrainStream,
  useStagedItems,
  useClearStagedItems,
} from "@/hooks/queries/use-workflows";
import type { WorkflowSyncResult } from "@/types/workflow";

type MeetingRow = NonNullable<WorkflowSyncResult["meetings"]>[number];
type WorkflowAgentBrainSyncProps = {
  agentbrainEnabled?: boolean;
  taskDeEnabled?: boolean;
};

/**
 * M9 — AgentBrain meeting pipeline with a REVIEW GATE (controlled, no garbage):
 *   ① Xem trước  → list meetings in the window (owner picks, no auto-scan).
 *   ② Tách       → extract ONE chosen meeting into a list of items (no task yet).
 *   ③ Duyệt      → tick off the garbage.
 *   ④ Tạo        → task-de creates only the approved items (realtime; survives
 *                  refresh via waitUntil + the staged list is restored on reload).
 */
export function WorkflowAgentBrainSync({
  agentbrainEnabled = true,
  taskDeEnabled = true,
}: WorkflowAgentBrainSyncProps) {
  const sync = useSyncAgentBrain();
  const stream = useAgentBrainStream();
  const clearStaged = useClearStagedItems();
  const stagedQ = useStagedItems();
  const staged = stagedQ.data ?? [];

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [meetings, setMeetings] = useState<MeetingRow[]>([]);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [deselected, setDeselected] = useState<Set<number>>(new Set());

  const busy = sync.isPending || stream.running || clearStaged.isPending;
  const selectedIds = staged.filter((s) => !deselected.has(s.id)).map((s) => s.id);

  const preview = async () => {
    if (!agentbrainEnabled) return;
    const r = await sync.mutateAsync({
      dryRun: true,
      phase: "extract",
      from: from || null,
      to: to || null,
    });
    setMeetings(r.meetings ?? []);
  };

  const extractMeeting = async (id: string) => {
    if (!agentbrainEnabled) return;
    setExtractingId(id);
    try {
      await sync.mutateAsync({ dryRun: false, phase: "extract", meetingId: id, stage: true });
      setDeselected(new Set());
      await stagedQ.refetch();
    } finally {
      setExtractingId(null);
    }
  };

  const createSelected = async () => {
    if (!taskDeEnabled) return;
    await stream.run({ approveIds: selectedIds });
    await stagedQ.refetch();
  };

  const clearReviewSession = async () => {
    await clearStaged.mutateAsync();
    setDeselected(new Set());
    await stagedQ.refetch();
  };

  const toggle = (id: number) =>
    setDeselected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="rounded-xl border border-border bg-card/40 p-4">
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-medium">
        <Database size={15} className="text-primary" /> Đồng bộ action items từ
        AgentBrain
      </h2>
      <p className="mb-2.5 text-xs text-muted-foreground">
        Luồng có kiểm soát: <b>① Xem trước</b> chọn meeting → <b>② Tách</b> ra
        danh sách việc (chưa tạo task) → <b>③ Duyệt</b> bỏ việc rác → <b>④ Tạo</b>{" "}
        qua task-de (realtime, không mất khi refresh). Không tự quét meeting cũ.
      </p>
      {(!agentbrainEnabled || !taskDeEnabled) && (
        <p className="mb-2.5 rounded-md border border-warning/30 bg-warning/10 px-2 py-1.5 text-xs text-warning">
          Local đang thiếu secret {[
            !agentbrainEnabled ? "AgentBrain" : null,
            !taskDeEnabled ? "task-de" : null,
          ]
            .filter(Boolean)
            .join(" + ")}
          ; vẫn xem/xóa được phiên duyệt đã tách, nhưng chưa gọi được bước mới.
        </p>
      )}

      {/* ① filters + preview */}
      <div className="mb-2.5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          Từ ngày
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            disabled={!agentbrainEnabled}
            className="rounded-md border border-border bg-card px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          Đến ngày
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            disabled={!agentbrainEnabled}
            className="rounded-md border border-border bg-card px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
        </label>
        <Button variant="outline" onClick={preview} disabled={busy || !agentbrainEnabled}>
          {sync.isPending && !extractingId ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Eye size={15} />
          )}
          ① Xem trước
        </Button>
      </div>

      {/* ② meetings to pick */}
      {meetings.length > 0 && (
        <div className="mb-3 rounded-lg border border-border bg-card px-3 py-2">
          <p className="mb-1 text-xs font-medium text-muted-foreground">
            Chọn meeting để tách ({meetings.length}):
          </p>
          <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm">
            {meetings.map((m, i) => (
              <li key={m.id ?? i} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {m.date && <span className="text-muted-foreground">{m.date} · </span>}
                  {m.meeting ?? "(không rõ)"}
                </span>
                <Button
                  variant="outline"
                  className="h-7 shrink-0 px-2 py-0 text-xs"
                  onClick={() => m.id && extractMeeting(m.id)}
                  disabled={busy || !m.id || !agentbrainEnabled}
                >
                  {extractingId === m.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Scissors size={13} />
                  )}
                  Tách
                </Button>
              </li>
            ))}
          </ul>
          {extractingId && (
            <p className="mt-1 text-xs text-muted-foreground">
              Đang tách (~1 phút)…
            </p>
          )}
        </div>
      )}

      {/* ③ review checklist */}
      {staged.length > 0 && (
        <div className="mb-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-primary">
              Duyệt việc — đã chọn {selectedIds.length}/{staged.length}
            </p>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
              <button
                type="button"
                className="inline-flex h-7 items-center rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                onClick={() =>
                  setDeselected(
                    selectedIds.length > 0 ? new Set(staged.map((s) => s.id)) : new Set(),
                  )
                }
                disabled={busy}
              >
                {selectedIds.length > 0 ? "Bỏ chọn hết" : "Chọn hết"}
              </button>
              <button
                type="button"
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-destructive transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                onClick={clearReviewSession}
                disabled={busy}
                title="Xóa phiên duyệt hiện tại để danh sách không tự tải lại sau refresh"
              >
                {clearStaged.isPending ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Trash2 size={13} />
                )}
                Xóa phiên
              </button>
            </div>
          </div>
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {staged.map((s) => {
              const checked = !deselected.has(s.id);
              return (
                <li
                  key={s.id}
                  onClick={() => toggle(s.id)}
                  className={`flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-sm ${
                    checked ? "border-border bg-card" : "border-border/50 bg-card/30 opacity-60"
                  }`}
                >
                  {checked ? (
                    <CheckSquare size={15} className="mt-0.5 shrink-0 text-primary" />
                  ) : (
                    <Square size={15} className="mt-0.5 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <p className={checked ? "" : "line-through"}>{s.title}</p>
                    {s.note && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {s.note}
                      </p>
                    )}
                    {(s.owner || s.deadline) && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {s.owner && <>👤 {s.owner} </>}
                        {s.deadline && <>· ⏰ {s.deadline}</>}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-2">
            <Button
              onClick={createSelected}
              disabled={busy || selectedIds.length === 0 || !taskDeEnabled}
            >
              {stream.running ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Bot size={15} />
              )}
              ④ Tạo {selectedIds.length} việc đã chọn qua task-de
            </Button>
          </div>
        </div>
      )}

      {/* realtime create progress */}
      {(stream.running || stream.tasks.length > 0 || stream.summary) && (
        <div className="mt-1 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-primary">
            <Bot size={13} />
            {stream.log || "Đang chạy…"}
            {stream.running && (
              <Loader2 size={12} className="animate-spin text-muted-foreground" />
            )}
          </p>
          {stream.tasks.length > 0 && (
            <ul className="flex max-h-60 flex-col gap-0.5 overflow-y-auto text-xs">
              {stream.tasks.map((t, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  {t.status === "succeeded" ? (
                    <CheckCircle2 size={13} className="shrink-0 text-success" />
                  ) : (
                    <AlertCircle size={13} className="shrink-0 text-warning" />
                  )}
                  <span className="text-muted-foreground">
                    {t.index}/{t.total}
                  </span>
                  {t.taskHumanId && (
                    <span className="font-mono text-success">{t.taskHumanId}</span>
                  )}
                  <span className="min-w-0 truncate">{t.title}</span>
                </li>
              ))}
            </ul>
          )}
          {stream.summary && (
            <p className="mt-1 text-xs text-muted-foreground">
              Tạo <b className="text-success">{stream.summary.created}</b>
              {stream.summary.needsReview > 0 && (
                <span className="text-warning"> · {stream.summary.needsReview} cần duyệt</span>
              )}
              . Xem ở tab Runs.
            </p>
          )}
        </div>
      )}

      {sync.isError && (
        <div className="mt-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          AgentBrain lỗi: {sync.error?.message ?? "không rõ"}
        </div>
      )}
    </div>
  );
}
