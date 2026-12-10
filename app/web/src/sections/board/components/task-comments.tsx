import { useState } from "react";
import { Pencil, Trash2, Check, X, Lock, Users } from "lucide-react";
import {
  useAddComment,
  useEditComment,
  useDeleteComment,
  useResolveSharedBlocker,
} from "@/hooks/queries/use-task-mutations";
import { cn } from "@/lib/cn";
import type { TaskComment } from "@/types/task";

/**
 * SQLite `datetime('now')` returns "YYYY-MM-DD HH:MM:SS" in UTC with no zone
 * marker. Normalise to an ISO-UTC instant so the browser renders it in local
 * time (otherwise the space-form parses as local and shifts by the TZ offset).
 */
function parseDbTime(s: string): Date {
  const hasZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(s);
  return new Date(hasZone ? s : s.replace(" ", "T") + "Z");
}

function formatTime(s: string): string {
  const d = parseDbTime(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function authorLabel(c: TaskComment): string {
  if (c.authorId) return c.authorId;
  if (c.authorType === "agent") return "Agent";
  if (c.authorType === "cron") return "Hệ thống";
  return "Bạn";
}

function CommentRow({
  taskId,
  comment,
}: {
  taskId: number;
  comment: TaskComment;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const edit = useEditComment();
  const del = useDeleteComment();
  const resolveBlocker = useResolveSharedBlocker();

  const edited = comment.updatedAt && comment.updatedAt !== comment.createdAt;

  const save = () => {
    const body = draft.trim();
    if (!body) return;
    if (body === comment.body) {
      setEditing(false);
      return;
    }
    edit.mutate(
      { taskId, commentId: comment.id, body },
      { onSuccess: () => setEditing(false) },
    );
  };

  const handleDelete = () => {
    if (!confirm("Xóa ghi chú này?")) return;
    del.mutate({ taskId, commentId: comment.id });
  };

  return (
    <div className="group rounded-md border border-border bg-card px-2.5 py-1.5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground/80">
          {authorLabel(comment)}
        </span>
        <span title={comment.createdAt}>{formatTime(comment.createdAt)}</span>
        {edited && <span className="italic">(đã sửa)</span>}
        {!editing && (
          <span className="ml-auto flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button
              onClick={() => {
                setDraft(comment.body);
                setEditing(true);
              }}
              title="Sửa"
              aria-label="Sửa ghi chú"
              className="rounded p-0.5 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Pencil size={13} />
            </button>
            <button
              onClick={handleDelete}
              disabled={del.isPending}
              title="Xóa"
              aria-label="Xóa ghi chú"
              className="rounded p-0.5 text-destructive/80 hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 disabled:opacity-40"
            >
              <Trash2 size={13} />
            </button>
          </span>
        )}
      </div>

      {editing ? (
        <div className="mt-1">
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
              }
            }}
            rows={2}
            className="w-full resize-y rounded-md border border-border bg-card px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
          <div className="mt-1 flex items-center gap-1.5">
            <button
              onClick={save}
              disabled={edit.isPending || !draft.trim()}
              className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/20 disabled:opacity-40"
            >
              <Check size={12} /> Lưu
            </button>
            <button
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
            >
              <X size={12} /> Hủy
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">
            {comment.body}
          </p>
          {comment.kind === "blocker" && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-warning/10 px-2 py-1.5 text-xs">
              <span>{comment.resolvedAt ? `Đã xử lý bởi ${comment.resolvedBy ?? "owner"}` : "Blocker đang mở"}</span>
              {!comment.resolvedAt && (
                <button
                  type="button"
                  onClick={() => resolveBlocker.mutate({ taskId, commentId: comment.id })}
                  disabled={resolveBlocker.isPending}
                  className="min-h-11 rounded-md px-2 font-medium text-primary hover:bg-primary/10 disabled:opacity-40"
                >
                  Đánh dấu đã xử lý
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function TaskComments({
  taskId,
  comments,
}: {
  taskId: number;
  comments: TaskComment[];
}) {
  const [draft, setDraft] = useState("");
  const [visibility, setVisibility] = useState<"owner" | "shared">("owner");
  const add = useAddComment();
  const visibleComments = comments.filter((comment) => comment.visibility === visibility);

  const submit = () => {
    const body = draft.trim();
    if (!body) return;
    add.mutate({ taskId, body, visibility }, { onSuccess: () => setDraft("") });
  };

  return (
    <div className="mt-4">
      <div className="mb-2 flex gap-1 rounded-lg bg-muted/50 p-1" role="tablist" aria-label="Loại trao đổi">
        <button
          type="button"
          role="tab"
          aria-selected={visibility === "owner"}
          onClick={() => setVisibility("owner")}
          className={cn("inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium", visibility === "owner" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
        >
          <Lock size={13} /> Nội bộ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={visibility === "shared"}
          onClick={() => setVisibility("shared")}
          className={cn("inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium", visibility === "shared" ? "bg-card text-primary shadow-sm" : "text-muted-foreground")}
        >
          <Users size={13} /> Phối hợp
        </button>
      </div>

      <div className="mb-1.5 text-xs text-muted-foreground">
        {visibility === "owner" ? "Chỉ owner thấy" : "Người được chia sẻ cũng thấy và phản hồi"}
        {visibleComments.length > 0 && ` · ${visibleComments.length} trao đổi`}
      </div>

      <div className="flex flex-col gap-1.5">
        {visibleComments.map((c) => (
          <CommentRow key={c.id} taskId={taskId} comment={c} />
        ))}

        {visibleComments.length === 0 && (
          <div className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
            {visibility === "owner" ? "Chưa có ghi chú nội bộ." : "Chưa có trao đổi phối hợp."}
          </div>
        )}

        <div className="mt-0.5">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={2}
            placeholder={visibility === "owner" ? "Thêm ghi chú nội bộ…" : "Trả lời người phối hợp…"}
            className="w-full resize-y rounded-md border border-border bg-card px-2.5 py-2 text-base outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30 sm:text-sm"
          />
          <div className="mt-1 flex justify-end">
            <button
              onClick={submit}
              disabled={add.isPending || !draft.trim()}
              className={cn(
                "rounded-md bg-primary/10 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20",
                "disabled:opacity-40",
              )}
            >
              Gửi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
