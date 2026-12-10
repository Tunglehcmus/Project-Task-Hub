import { useEffect, useRef, useState } from "react";
import { Send, Bot, User, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { useWorkflowChat } from "@/hooks/queries/use-workflows";

const QUICK = ["liệt kê meeting", "tách số 1", "trạng thái", "tạo", "hủy"];

/**
 * M10 — "Trợ lý" chat panel. The owner converses to drive the meeting → tasks
 * workflow: list meetings → pick one → review the extracted items → confirm →
 * task-de creates them. The orchestrator formats each reply as readable text, so
 * the panel just renders the message log.
 */
export function WorkflowChat() {
  const { messages, send, sending, hint } = useWorkflowChat();
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  // auto-scroll only when already near the bottom (don't yank the user back
  // down while they re-read an earlier meeting list)
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140)
      endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const submit = async () => {
    if (!input.trim() || sending) return;
    const text = input;
    setInput("");
    const ok = await send(text);
    if (!ok) setInput(text); // restore on failure so the user can edit + retry
  };

  return (
    <div className="rounded-xl border border-border bg-card/40 p-4">
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-medium">
        <Bot size={15} className="text-primary" /> Trợ lý tạo task từ họp
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Trò chuyện để tách việc từ biên bản họp → duyệt → task-de tạo task. Ví dụ:{" "}
        <i>“liệt kê meeting” → “tách số 1” → “bỏ 3” → “tạo”</i>.
      </p>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-busy={sending}
        className="flex max-h-[30rem] min-h-[18rem] flex-col gap-2.5 overflow-y-auto rounded-lg border border-border bg-background/40 p-3"
      >
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex gap-2 ${m.role === "user" ? "flex-row-reverse" : ""}`}
          >
            <span
              className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                m.role === "user"
                  ? "bg-primary/15 text-primary"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {m.role === "user" ? <User size={13} /> : <Bot size={13} />}
            </span>
            <div
              className={`max-w-[82%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                m.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex items-center gap-1.5 pl-8 text-xs text-muted-foreground">
            <Loader2 size={13} className="animate-spin" /> {hint}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {QUICK.map((q) => (
          <button
            key={q}
            onClick={() => !sending && send(q)}
            disabled={sending}
            className="rounded-full border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="mt-2 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // don't submit on the Enter that confirms a Vietnamese IME composition
            if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.shiftKey)
              submit();
          }}
          placeholder="Nhắn cho trợ lý… (vd: tách số 1)"
          disabled={sending}
          className="flex-1 rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
        />
        <Button onClick={submit} disabled={sending || !input.trim()} aria-label="Gửi">
          {sending ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Send size={15} />
          )}
        </Button>
      </div>
    </div>
  );
}
