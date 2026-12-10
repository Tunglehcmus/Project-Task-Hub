import { useState } from "react";
import { Bot, Loader2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui";
import { useAskTaskDe } from "@/hooks/queries/use-workflows";

/**
 * M4 — delegate a natural-language note to GoClaw task-de. task-de does its own
 * master-data QC (and may ask a question instead of creating), then writes via
 * the Task MCP; any task it creates also shows in the read-back feed. The call
 * is synchronous (~30s). The GoClaw token lives only in the Worker.
 */
export function WorkflowAskTaskDe() {
  const [msg, setMsg] = useState("");
  const ask = useAskTaskDe();

  const submit = () => {
    const m = msg.trim();
    if (!m || ask.isPending) return;
    ask.mutate(m);
  };

  return (
    <div className="rounded-xl border border-border bg-card/40 p-4">
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-medium">
        <Bot size={15} className="text-primary" /> Giao task-de (ngôn ngữ tự
        nhiên)
      </h2>
      <p className="mb-2 text-xs text-muted-foreground">
        Gửi một ghi chú tự do; <code className="text-primary">task-de</code> kiểm
        master data, chọn nhãn rồi ghi task (có thể hỏi lại nếu mơ hồ). Mất ~30s;
        task-de chạy phía server.
      </p>
      <textarea
        value={msg}
        onChange={(e) => setMsg(e.target.value)}
        rows={3}
        placeholder="VD: Nhờ Việt chuẩn bị báo giá cho khách Alpha trước thứ 6, ưu tiên cao, nhãn Operations"
        className="w-full resize-y rounded-lg border border-border bg-card px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-primary/30"
      />
      <div className="mt-2 flex items-center gap-3">
        <Button onClick={submit} disabled={!msg.trim() || ask.isPending}>
          {ask.isPending ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Bot size={15} />
          )}
          {ask.isPending ? "task-de đang xử lý…" : "Gửi task-de"}
        </Button>
      </div>

      {ask.data && (
        <div className="mt-3 rounded-lg border border-border bg-card px-3 py-2 text-sm">
          {ask.data.taskHumanId && (
            <div className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-success">
              <ArrowRight size={12} />
              <span className="font-mono">{ask.data.taskHumanId}</span>
            </div>
          )}
          <p className="whitespace-pre-wrap break-words text-muted-foreground">
            {ask.data.content}
          </p>
        </div>
      )}
      {ask.isError && (
        <div className="mt-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          task-de lỗi: {ask.error?.message ?? "không rõ"}
        </div>
      )}
    </div>
  );
}
