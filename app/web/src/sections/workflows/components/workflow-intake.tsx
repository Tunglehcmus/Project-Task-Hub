import { useMemo, useState } from "react";
import { Play, AlertTriangle, Hash, ArrowRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";
import { parseIntakeLines, previewToItem } from "@/lib/workflow-intake";
import { useWorkflowIntake } from "@/hooks/queries/use-workflows";
import { PRIORITY_META } from "@/lib/colors";
import type { WorkflowRun } from "@/types/workflow";

const MAX_ITEMS = 50; // mirror the server cap (intakeSchema)

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] text-muted-foreground">
      {children}
    </span>
  );
}

/**
 * Manual intake: paste action items (one per line, quick-add tokens supported),
 * review the parsed preview, then create a task per line (idempotent +
 * read-back on the server). Lines with no title are flagged and skipped.
 */
export function WorkflowIntake({
  onCreated,
}: {
  onCreated?: (run: WorkflowRun) => void;
}) {
  const [text, setText] = useState("");
  const intake = useWorkflowIntake();

  const rows = useMemo(() => parseIntakeLines(text), [text]);
  const ready = rows.filter((r) => r.hasTitle);
  const needsTitle = rows.length - ready.length;
  const overLimit = ready.length > MAX_ITEMS;

  const onText = (v: string) => {
    setText(v);
    if (intake.isError) intake.reset(); // clear a stale error once they edit
  };

  const submit = () => {
    if (ready.length === 0 || overLimit || intake.isPending) return;
    // On success we ALWAYS clear + jump to Runs (outcomes show there). We never
    // keep the text to "retry failed lines": the idempotency key is per-run, so
    // re-submitting would duplicate the lines that already succeeded. A hard
    // error (nothing created) keeps the text — see onError, which doesn't clear.
    intake.mutate(rows.map(previewToItem), {
      onSuccess: (run) => {
        setText("");
        onCreated?.(run);
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <section>
        <h2 className="mb-1.5 text-sm font-medium text-muted-foreground">
          Dán action items (mỗi dòng một việc)
        </h2>
        <textarea
          value={text}
          onChange={(e) => onText(e.target.value)}
          rows={6}
          placeholder={
            "Mỗi dòng = một việc. Có thể gắn nhanh bằng ký hiệu:\n" +
            "Làm slide demo #Alpha +Việt p1 thứ 6\n" +
            "Gọi nhà cung cấp xác nhận đơn @gấp"
          }
          className="w-full resize-y rounded-lg border border-border bg-card px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-primary/30"
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{rows.length} dòng</span>
          <span>·</span>
          <span className="text-success">{ready.length} sẽ tạo</span>
          {needsTitle > 0 && (
            <>
              <span>·</span>
              <span className="text-warning">{needsTitle} thiếu tiêu đề</span>
            </>
          )}
        </div>
        {overLimit && (
          <p className="mt-1 text-xs text-destructive">
            Tối đa {MAX_ITEMS} việc mỗi lần (đang có {ready.length}). Tách bớt rồi
            thử lại.
          </p>
        )}
      </section>

      {rows.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {rows.map((r, i) => (
            <li
              key={i}
              className={cn(
                "rounded-lg border px-3 py-2 text-sm",
                r.hasTitle
                  ? "border-border bg-card"
                  : "border-warning/40 bg-warning/5",
              )}
            >
              <div className="flex items-start gap-2">
                {!r.hasTitle && (
                  <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning" />
                )}
                <span className="min-w-0 flex-1 break-words">
                  {r.hasTitle ? (
                    r.title
                  ) : (
                    <span className="text-muted-foreground">
                      Thiếu tiêu đề — sẽ bỏ qua:{" "}
                      <span className="italic">{r.rawText}</span>
                    </span>
                  )}
                </span>
              </div>
              {r.hasTitle &&
                (r.project ||
                  r.assignee ||
                  r.department ||
                  r.labels.length > 0 ||
                  r.priority ||
                  r.dueAt) && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {r.project && (
                      <Tag>
                        <Hash size={11} />
                        {r.project}
                      </Tag>
                    )}
                    {r.assignee && <Tag>+{r.assignee}</Tag>}
                    {r.department && <Tag>^{r.department}</Tag>}
                    {r.labels.map((l) => (
                      <Tag key={l}>@{l}</Tag>
                    ))}
                    {r.priority && r.priority !== "none" && (
                      <Tag>{PRIORITY_META[r.priority].label}</Tag>
                    )}
                    {r.dueAt && <Tag>📅 {r.dueAt.slice(0, 10)}</Tag>}
                  </div>
                )}
            </li>
          ))}
        </ul>
      )}

      {intake.isError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          Tiếp nhận lỗi: {intake.error?.message ?? "không rõ"}. Chưa tạo gì —
          nội dung vẫn được giữ, thử lại.
        </div>
      )}

      <div className="flex items-center gap-3">
        <Button
          onClick={submit}
          disabled={ready.length === 0 || overLimit || intake.isPending}
        >
          {intake.isPending ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Play size={15} />
          )}
          Tạo &amp; xử lý {ready.length} việc
        </Button>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <ArrowRight size={12} /> Tạo task thật (đọc lại để xác nhận), hiện ở tab
          Runs.
        </span>
      </div>
    </div>
  );
}
