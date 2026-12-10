import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Check,
  Clock3,
  Inbox,
  Loader2,
  Search,
  Share2,
  Users,
  X,
} from "lucide-react";
import { usePeople } from "@/hooks/queries/use-masters";
import { useTask, useTasks } from "@/hooks/queries/use-tasks";
import { STATUS_META } from "@/lib/colors";
import type { TaskView } from "@/types/task";
import { ShareSheet } from "./share-sheet";
import {
  useDecideSharedProposal,
  useMarkOwnerCollaborationNotificationsRead,
  useOwnerCollaborationNotifications,
  useOwnerCollaborationRequests,
} from "@/hooks/queries/use-sharing";

const normalizeSearch = (value: string) =>
  value.trim().toLocaleLowerCase("vi-VN");

export function filterOwnerShareCandidates(
  tasks: TaskView[],
  query: string,
  limit = 24,
) {
  const needle = normalizeSearch(query);
  return [...tasks]
    .filter((task) => {
      if (!needle) return true;
      return [
        task.humanId,
        task.title,
        task.projectShortName,
        task.projectName,
        task.assigneeName,
      ].some((value) => normalizeSearch(value ?? "").includes(needle));
    })
    .sort((a, b) => {
      const activity = b.updatedAt.localeCompare(a.updatedAt);
      return activity || b.id - a.id;
    })
    .slice(0, limit);
}

export function OwnerSharingPage() {
  const [query, setQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const {
    data: tasks,
    isLoading: tasksLoading,
    error: tasksError,
    refetch: refetchTasks,
  } = useTasks({});
  const { data: people, isLoading: peopleLoading } = usePeople();
  const { data: requests, isLoading: requestsLoading } = useOwnerCollaborationRequests();
  const { data: ownerNotifications } = useOwnerCollaborationNotifications();
  const markOwnerNotificationsRead = useMarkOwnerCollaborationNotificationsRead();
  const decideProposal = useDecideSharedProposal();
  const { data: selectedTask, isLoading: selectedTaskLoading } =
    useTask(selectedTaskId);
  const candidates = useMemo(
    () => filterOwnerShareCandidates(tasks ?? [], query),
    [tasks, query],
  );
  const eligiblePeople = (people ?? []).filter(
    (person) => person.isActive && person.kind === "internal",
  ).length;
  const unreadOwnerNotifications = ownerNotifications?.rows.filter((item) => !item.readAt) ?? [];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            <Share2 size={13} /> Trung tâm chia sẻ
          </div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Chia sẻ task cho người liên quan
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            Chọn task, cấp quyền xem hoặc phản hồi, rồi gửi deep link. Task gốc vẫn là nguồn sự thật duy nhất.
          </p>
        </div>
        <Link
          to="/shared/inbox"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium transition-colors hover:bg-muted"
        >
          <Inbox size={16} /> Hộp thư được chia sẻ với tôi
          <ArrowRight size={15} />
        </Link>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-semibold">Cần owner quyết định</h2>
            <p className="mt-1 text-xs text-muted-foreground">Đề xuất đổi trạng thái hoặc deadline từ người phối hợp.</p>
          </div>
          <span className="w-fit rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            {requests?.total ?? 0} chờ duyệt
          </span>
        </div>
        {requestsLoading ? (
          <div className="flex min-h-24 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Đang tải đề xuất…</div>
        ) : (requests?.rows.length ?? 0) === 0 ? (
          <div className="px-5 py-6 text-sm text-muted-foreground">Chưa có đề xuất nào cần xử lý.</div>
        ) : (
          <div className="divide-y divide-border">
            {requests!.rows.map((request) => (
              <div key={request.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{request.taskHumanId}</span><span>{request.personName}</span><span>{new Date(request.createdAt).toLocaleString("vi-VN")}</span></div>
                  <div className="mt-1 font-medium">{request.taskTitle}</div>
                  <div className="mt-1 text-sm text-muted-foreground">{request.field === "due_at" ? "Đề xuất hạn" : "Đề xuất trạng thái"}: <span className="font-medium text-foreground">{request.proposedValue ?? "Bỏ hạn"}</span></div>
                  <p className="mt-1 text-sm leading-6">{request.reason}</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => decideProposal.mutate({ proposalId: request.id, decision: "rejected" })} disabled={decideProposal.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-destructive/30 px-3 text-sm font-medium text-destructive hover:bg-destructive/5"><X size={15} /> Từ chối</button>
                  <button type="button" onClick={() => decideProposal.mutate({ proposalId: request.id, decision: "approved" })} disabled={decideProposal.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"><Check size={15} /> Duyệt</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {unreadOwnerNotifications.length > 0 && (
        <section className="rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Bell size={16} className="text-primary" /> Cập nhật từ người phối hợp ({unreadOwnerNotifications.length})</h2>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {unreadOwnerNotifications.slice(0, 4).map((item) => (
                  <div key={item.id} className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
                    <div className="line-clamp-2">{item.message}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString("vi-VN")}</div>
                  </div>
                ))}
              </div>
            </div>
            <button type="button" onClick={() => markOwnerNotificationsRead.mutate()} disabled={markOwnerNotificationsRead.isPending} className="min-h-11 shrink-0 rounded-lg border border-primary/30 bg-card px-3 text-sm font-medium text-primary hover:bg-primary/5 disabled:opacity-50">Đánh dấu đã đọc</button>
          </div>
        </section>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="border-b border-border p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <label className="block min-w-0 flex-1">
                <span className="text-sm font-semibold">Chọn task cần chia sẻ</span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  Tìm theo mã, tiêu đề, dự án hoặc PIC.
                </span>
                <span className="relative mt-3 block">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Ví dụ: Review tài liệu, TASK-2026…, Tài…"
                    className="h-11 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none transition-shadow focus:ring-2 focus:ring-primary/30"
                  />
                </span>
              </label>
              <div className="flex shrink-0 gap-2 text-xs text-muted-foreground">
                <span className="rounded-full bg-muted px-2.5 py-1">
                  {tasks?.length ?? 0} task
                </span>
                <span className="rounded-full bg-muted px-2.5 py-1">
                  {eligiblePeople} người nội bộ
                </span>
              </div>
            </div>
          </div>

          {tasksLoading || peopleLoading ? (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 size={18} className="animate-spin" /> Đang tải task và người nhận…
            </div>
          ) : tasksError ? (
            <div className="grid min-h-64 place-items-center p-5 text-center">
              <div className="max-w-sm">
                <div className="font-semibold text-destructive">Không tải được danh sách task</div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {(tasksError as Error).message}
                </p>
                <button
                  type="button"
                  onClick={() => void refetchTasks()}
                  className="mt-4 min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted"
                >
                  Thử lại
                </button>
              </div>
            </div>
          ) : candidates.length === 0 ? (
            <div className="grid min-h-64 place-items-center px-4 text-center">
              <div className="max-w-sm py-8">
                <Search className="mx-auto text-muted-foreground" size={28} />
                <div className="mt-3 font-semibold">Không tìm thấy task phù hợp</div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Thử từ khóa ngắn hơn hoặc xóa nội dung tìm kiếm.
                </p>
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="mt-4 min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted"
                >
                  Xóa tìm kiếm
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {candidates.map((task) => {
                const opening =
                  selectedTaskId === task.id && selectedTaskLoading;
                return (
                  <div
                    key={task.id}
                    className="grid gap-3 p-4 transition-colors hover:bg-muted/30 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-medium">{task.humanId}</span>
                        {task.parentTaskId && (
                          <span className="rounded-full bg-muted px-2 py-0.5">Subtask</span>
                        )}
                        <span>{STATUS_META[task.statusCategory].label}</span>
                      </div>
                      <div className="mt-1 line-clamp-2 font-medium leading-6">
                        {task.title}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>{task.projectShortName ?? task.projectName ?? "Inbox"}</span>
                        <span>PIC: {task.assigneeName ?? "Chưa gán"}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock3 size={12} />
                          {task.dueAt
                            ? new Date(task.dueAt).toLocaleDateString("vi-VN")
                            : "Chưa có hạn"}
                        </span>
                        {task.subtasks.total > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 size={12} /> {task.subtasks.done}/{task.subtasks.total} việc con
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedTaskId(task.id)}
                      disabled={opening}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {opening ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Share2 size={15} />
                      )}
                      Thiết lập chia sẻ
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Users size={16} /> Luồng thao tác
            </h2>
            <ol className="mt-4 space-y-4 text-sm">
              {[
                ["1", "Chọn task", "Tìm task hoặc subtask cần gửi."],
                ["2", "Cấp quyền", "Chọn người, phạm vi và quyền phản hồi."],
                ["3", "Gửi link", "Lưu và sao chép deep link cho người nhận."],
              ].map(([step, title, description]) => (
                <li key={step} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {step}
                  </span>
                  <div>
                    <div className="font-medium">{title}</div>
                    <div className="mt-0.5 text-xs leading-5 text-muted-foreground">
                      {description}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
            <div className="font-semibold">Quyền cộng tác có kiểm soát</div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Chỉ xem dùng để theo dõi. Cộng tác có thể nhận subtask, cập nhật việc mình phụ trách và gửi đề xuất; thay đổi nhạy cảm vẫn cần owner duyệt.
            </p>
          </section>
        </aside>
      </div>

      {selectedTask && (
        <ShareSheet
          open={selectedTaskId != null}
          onClose={() => setSelectedTaskId(null)}
          task={selectedTask}
          people={people ?? []}
        />
      )}
    </div>
  );
}
