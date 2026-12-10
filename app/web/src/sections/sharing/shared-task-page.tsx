import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  CirclePlay,
  Clock3,
  Hand,
  Loader2,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  useAcknowledgeSharedTask,
  useAddSharedComment,
  useClaimSharedTask,
  useCreateSharedProposal,
  useRespondSharedTask,
  useSetSharedWorkStatus,
  useSharedTask,
  useToggleSharedChecklist,
  useWithdrawSharedProposal,
} from "@/hooks/queries/use-sharing";
import type { ProposalField, SafeSharedTask } from "@/types/sharing";
import { STATUS_META } from "@/lib/colors";

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString("vi-VN") : "Chưa có";
}

function TaskTree({ tasks, depth = 0 }: { tasks: SafeSharedTask[]; depth?: number }) {
  return (
    <div className="space-y-2">
      {tasks.map((task) => (
        <div key={task.id}>
          <Link
            to={`/shared/tasks/${task.id}`}
            className="group flex min-h-14 items-start gap-2 rounded-lg border border-border/70 bg-background px-3 py-2.5 transition-colors hover:border-primary/30 hover:bg-primary/5"
            style={{ marginLeft: Math.min(depth, 2) * 12 }}
          >
            <span
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                task.statusCategory === "done"
                  ? "bg-success"
                  : task.statusCategory === "in_progress"
                    ? "bg-primary"
                    : "bg-muted-foreground/50"
              }`}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium leading-5 group-hover:text-primary">
                {task.title}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {task.assigneeName ?? "Chưa gán PIC"}
                {task.dueAt ? ` · Hạn ${formatDate(task.dueAt)}` : ""}
              </span>
            </span>
            <ChevronRight size={16} className="mt-1 shrink-0 text-muted-foreground" />
          </Link>
          {(task.children?.length ?? 0) > 0 && (
            <TaskTree tasks={task.children ?? []} depth={depth + 1} />
          )}
        </div>
      ))}
    </div>
  );
}

type CollaborationTab = "conversation" | "proposal" | "activity";

export function SharedTaskPage() {
  const rawId = Number(useParams().id);
  const taskId = Number.isInteger(rawId) && rawId > 0 ? rawId : null;
  const { data, isLoading, error } = useSharedTask(taskId);
  const acknowledge = useAcknowledgeSharedTask(taskId ?? 0);
  const addComment = useAddSharedComment(taskId ?? 0);
  const respond = useRespondSharedTask(taskId ?? 0);
  const claim = useClaimSharedTask(taskId ?? 0);
  const setStatus = useSetSharedWorkStatus(taskId ?? 0);
  const toggleChecklist = useToggleSharedChecklist(taskId ?? 0);
  const createProposal = useCreateSharedProposal(taskId ?? 0);
  const withdrawProposal = useWithdrawSharedProposal(taskId ?? 0);
  const [tab, setTab] = useState<CollaborationTab>("conversation");
  const [comment, setComment] = useState("");
  const [commentKind, setCommentKind] = useState<"comment" | "blocker">("comment");
  const [proposalField, setProposalField] = useState<ProposalField>("status_category");
  const [proposalValue, setProposalValue] = useState("in_progress");
  const [proposalReason, setProposalReason] = useState("");

  const pendingProposals = useMemo(
    () => data?.proposals.filter((proposal) => proposal.state === "pending") ?? [],
    [data?.proposals],
  );

  if (isLoading)
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
        <Loader2 className="animate-spin" size={18} /> Đang tải không gian phối hợp…
      </div>
    );
  if (error || !data)
    return (
      <div className="space-y-4">
        <Link to="/shared" className="inline-flex min-h-11 items-center gap-2 text-sm text-primary">
          <ArrowLeft size={16} /> Quay lại
        </Link>
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {(error as Error | undefined)?.message ?? "Task không còn được chia sẻ"}
        </div>
      </div>
    );

  const { task, access } = data;
  const collaborator = access.permission === "commenter";
  const canClaim =
    access.capabilities.canClaimSubtask && task.parentTaskId != null && task.assigneeId == null;

  const submitComment = (event: React.FormEvent) => {
    event.preventDefault();
    const body = comment.trim();
    if (!body) return;
    addComment.mutate({ body, kind: commentKind }, {
      onSuccess: () => {
        setComment("");
        setCommentKind("comment");
      },
    });
  };

  const submitProposal = (event: React.FormEvent) => {
    event.preventDefault();
    const reason = proposalReason.trim();
    if (!reason) return;
    createProposal.mutate(
      {
        field: proposalField,
        proposedValue: proposalValue || null,
        reason,
        idempotencyKey: crypto.randomUUID(),
      },
      { onSuccess: () => setProposalReason("") },
    );
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-0">
      <Link
        to="/shared"
        className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft size={16} /> Danh sách được chia sẻ
      </Link>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <main className="contents min-w-0 lg:block lg:space-y-5">
          <section className="order-1 rounded-xl border border-border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{task.humanId}</span>
              {!access.direct && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">Kế thừa từ task cha</span>
              )}
              <span className="rounded-full bg-muted px-2 py-0.5">
                {collaborator ? "Cộng tác" : "Chỉ xem"}
              </span>
            </div>
            <h1 className="mt-2 text-xl font-semibold leading-snug sm:text-2xl">{task.title}</h1>
            {task.description && (
              <details className="mt-3" open={task.description.length < 260}>
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-primary sm:hidden">
                  Xem mô tả công việc
                </summary>
                <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{task.description}</p>
              </details>
            )}
            <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 text-sm sm:grid-cols-4">
              <div><div className="text-xs text-muted-foreground">Trạng thái</div><div className="mt-1 font-medium">{task.statusLabel ?? STATUS_META[task.statusCategory].label}</div></div>
              <div><div className="text-xs text-muted-foreground">PIC</div><div className="mt-1 truncate font-medium">{task.assigneeName ?? "Chưa gán"}</div></div>
              <div><div className="text-xs text-muted-foreground">Dự án</div><div className="mt-1 truncate font-medium">{task.projectShortName ?? task.projectName ?? "Inbox"}</div></div>
              <div><div className="text-xs text-muted-foreground">Hạn</div><div className="mt-1 inline-flex items-center gap-1 font-medium"><Clock3 size={14} /> {formatDate(task.dueAt)}</div></div>
            </div>
            <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm text-muted-foreground">Tiến độ {task.subtasks.done}/{task.subtasks.total} việc con hoàn tất</div>
              {access.acknowledgedAt ? (
                <span className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-success"><CheckCircle2 size={17} /> Đã xác nhận</span>
              ) : (
                <button
                  type="button"
                  onClick={() => acknowledge.mutate()}
                  disabled={acknowledge.isPending}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-primary/30 px-4 text-sm font-semibold text-primary hover:bg-primary/5 disabled:opacity-50"
                >
                  <Check size={16} /> Xác nhận đã nắm
                </button>
              )}
            </div>
          </section>

          {data.checklist.length > 0 && (
            <section className="order-3 rounded-xl border border-border bg-card p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-semibold">Checklist</h2>
              <div className="space-y-1">
                {data.checklist.map((item) => (
                  <label key={item.id} className="flex min-h-11 items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/40">
                    <input
                      type="checkbox"
                      checked={item.done}
                      disabled={!access.capabilities.canToggleOwnChecklist || !access.assignedToMe || toggleChecklist.isPending}
                      onChange={(event) => toggleChecklist.mutate({ itemId: item.id, done: event.target.checked })}
                      className="mt-0.5 h-5 w-5 accent-[var(--primary)]"
                    />
                    <span className={item.done ? "text-sm text-muted-foreground line-through" : "text-sm"}>{item.text}</span>
                  </label>
                ))}
              </div>
            </section>
          )}

          {task.children.length > 0 && (
            <section className="order-4 rounded-xl border border-border bg-card p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Việc con</h2>
                <span className="text-xs text-muted-foreground">Chọn việc để thao tác</span>
              </div>
              <TaskTree tasks={task.children} />
            </section>
          )}
        </main>

        <aside className="contents min-w-0 lg:sticky lg:top-20 lg:block lg:space-y-4">
          <section className="order-2 rounded-xl border border-primary/20 bg-card p-4 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={16} className="text-primary" /> Trung tâm hành động</div>
            {!collaborator ? (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">Bạn có quyền xem. Owner có thể nâng lên Cộng tác để cùng thực hiện công việc.</p>
            ) : access.participationState === "pending" ? (
              <div className="mt-3 space-y-3">
                <p className="text-sm leading-6 text-muted-foreground">Xác nhận tham gia để nhận việc, cập nhật tiến độ và gửi đề xuất.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => respond.mutate("declined")} disabled={respond.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium hover:bg-muted"><X size={15} /> Từ chối</button>
                  <button type="button" onClick={() => respond.mutate("accepted")} disabled={respond.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground"><Check size={15} /> Nhận phối hợp</button>
                </div>
              </div>
            ) : access.participationState === "declined" ? (
              <p className="mt-3 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">Bạn đã từ chối phối hợp. Nội dung vẫn ở chế độ xem cho đến khi owner thu hồi.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {canClaim && (
                  <button type="button" onClick={() => claim.mutate(undefined)} disabled={claim.isPending} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground"><Hand size={16} /> Nhận việc này</button>
                )}
                {access.assignedToMe && task.statusCategory === "not_started" && (
                  <button type="button" onClick={() => setStatus.mutate("in_progress")} disabled={setStatus.isPending} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground"><CirclePlay size={16} /> Bắt đầu làm</button>
                )}
                {access.assignedToMe && task.statusCategory === "in_progress" && (
                  <button type="button" onClick={() => setStatus.mutate("done")} disabled={setStatus.isPending} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-success px-3 text-sm font-semibold text-white"><CheckCircle2 size={16} /> Hoàn tất việc</button>
                )}
                {access.assignedToMe && task.statusCategory === "done" && (
                  <div className="flex min-h-11 items-center gap-2 rounded-lg bg-success/10 px-3 text-sm font-medium text-success">
                    <CheckCircle2 size={16} /> Bạn đã hoàn tất việc này
                  </div>
                )}
                {task.statusCategory === "cancelled" && (
                  <div className="flex min-h-11 items-center gap-2 rounded-lg bg-muted px-3 text-sm font-medium text-muted-foreground">
                    <X size={16} /> Task đã được hủy
                  </div>
                )}
                {!canClaim && !access.assignedToMe && task.statusCategory !== "done" && task.statusCategory !== "cancelled" && (
                  <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">Chọn một subtask chưa có PIC để nhận việc, hoặc dùng đề xuất bên dưới.</p>
                )}
                {!access.assignedToMe && task.statusCategory === "done" && (
                  <div className="flex min-h-11 items-center gap-2 rounded-lg bg-success/10 px-3 text-sm font-medium text-success">
                    <CheckCircle2 size={16} /> Task đã hoàn tất
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="order-5 overflow-hidden rounded-xl border border-border bg-card">
            <div className="grid grid-cols-3 border-b border-border bg-muted/30 p-1" role="tablist" aria-label="Phối hợp task">
              {([
                ["conversation", "Trao đổi"],
                ["proposal", `Đề xuất${pendingProposals.length ? ` ${pendingProposals.length}` : ""}`],
                ["activity", "Hoạt động"],
              ] as Array<[CollaborationTab, string]>).map(([value, label]) => (
                <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={`min-h-11 rounded-md px-1 text-xs font-medium ${tab === value ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
              ))}
            </div>

            {tab === "conversation" && (
              <div className="p-4">
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {data.comments.length === 0 && <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">Chưa có trao đổi phối hợp.</p>}
                  {data.comments.map((item) => (
                    <div key={item.id} className={`rounded-lg border p-3 ${item.kind === "blocker" ? "border-warning/40 bg-warning/5" : "border-border/70"}`}>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{item.kind === "blocker" && <AlertTriangle size={13} className="text-warning" />} {item.authorName ?? item.authorId ?? "Người dùng"} · {new Date(item.createdAt).toLocaleString("vi-VN")}</div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm">{item.body}</p>
                    </div>
                  ))}
                </div>
                {access.capabilities.canComment ? (
                  <form onSubmit={submitComment} className="mt-3 space-y-2">
                    <div className="flex gap-1">
                      <button type="button" onClick={() => setCommentKind("comment")} className={`min-h-11 rounded-lg border px-3 text-xs ${commentKind === "comment" ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>Bình luận</button>
                      <button type="button" onClick={() => setCommentKind("blocker")} className={`min-h-11 rounded-lg border px-3 text-xs ${commentKind === "blocker" ? "border-warning bg-warning/10 text-warning" : "border-border"}`}>Báo blocker</button>
                    </div>
                    <div className="flex items-end gap-2">
                      <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={2} maxLength={5000} placeholder={commentKind === "blocker" ? "Mô tả vướng mắc và hỗ trợ cần thiết…" : "Trao đổi thông tin liên quan…"} className="min-h-12 flex-1 resize-y rounded-lg border border-border bg-background px-3 py-2 text-base outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm" />
                      <button type="submit" disabled={!comment.trim() || addComment.isPending} aria-label="Gửi phản hồi" className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40"><Send size={16} /></button>
                    </div>
                  </form>
                ) : <p className="mt-3 text-xs text-muted-foreground">Quyền hiện tại không cho phép gửi phản hồi.</p>}
              </div>
            )}

            {tab === "proposal" && (
              <div className="space-y-4 p-4">
                {pendingProposals.map((proposal) => (
                  <div key={proposal.id} className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">
                    <div className="font-medium">{proposal.field === "due_at" ? "Đổi hạn" : "Đổi trạng thái"}: {proposal.proposedValue ?? "Bỏ hạn"}</div>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{proposal.reason}</p>
                    <button type="button" onClick={() => withdrawProposal.mutate(proposal.id)} disabled={withdrawProposal.isPending} className="mt-2 min-h-11 text-xs font-medium text-destructive">Rút đề xuất</button>
                  </div>
                ))}
                {access.capabilities.canPropose ? (
                  <form onSubmit={submitProposal} className="space-y-3">
                    <label className="block text-xs text-muted-foreground">Loại đề xuất
                      <select value={proposalField} onChange={(event) => { const value = event.target.value as ProposalField; setProposalField(value); setProposalValue(value === "due_at" ? "" : "in_progress"); }} className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                        <option value="status_category">Đổi trạng thái</option><option value="due_at">Đổi hạn</option>
                      </select>
                    </label>
                    <label className="block text-xs text-muted-foreground">Giá trị đề xuất
                      {proposalField === "due_at" ? <input type="date" value={proposalValue} onChange={(event) => setProposalValue(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-3 text-base sm:text-sm" /> : <select value={proposalValue} onChange={(event) => setProposalValue(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"><option value="not_started">Todo</option><option value="in_progress">Đang làm</option><option value="done">Hoàn tất</option><option value="cancelled">Hủy</option></select>}
                    </label>
                    <label className="block text-xs text-muted-foreground">Lý do
                      <textarea value={proposalReason} onChange={(event) => setProposalReason(event.target.value)} rows={2} maxLength={2000} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-base sm:text-sm" placeholder="Nêu lý do để owner quyết định nhanh…" />
                    </label>
                    <button type="submit" disabled={!proposalReason.trim() || createProposal.isPending} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-40"><CalendarClock size={15} /> Gửi đề xuất</button>
                  </form>
                ) : <p className="text-sm text-muted-foreground">Nhận phối hợp trước khi gửi đề xuất.</p>}
              </div>
            )}

            {tab === "activity" && (
              <div className="max-h-96 space-y-3 overflow-y-auto p-4">
                {data.events.length === 0 && <p className="text-sm text-muted-foreground">Chưa có hoạt động.</p>}
                {data.events.map((event) => (
                  <div key={event.id} className="border-l-2 border-border pl-3 text-sm">
                    <div className="font-medium">{event.eventType.replaceAll("_", " ")}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{new Date(event.createdAt).toLocaleString("vi-VN")}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
