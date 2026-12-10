import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Bell, CheckCircle2, ChevronRight, Clock3, Inbox, Loader2, MessageSquare, RefreshCw, Share2 } from "lucide-react";
import { useMarkSharedNotificationsRead, useSharedInbox, useSharedNotifications } from "@/hooks/queries/use-sharing";
import type { SharedInboxItem } from "@/types/sharing";

type Filter = "pending" | "due" | "recent" | "all";

export function filterSharedInbox(items: SharedInboxItem[], filter: Filter, now = new Date()) {
  if (filter === "pending")
    return items.filter(
      (item) =>
        !item.acknowledgedAt ||
        (item.permission === "commenter" && item.participationState === "pending"),
    );
  if (filter === "due") {
    const upper = now.getTime() + 7 * 86_400_000;
    return items.filter((item) => {
      const due = item.task.dueAt ? Date.parse(item.task.dueAt) : Number.NaN;
      return Number.isFinite(due) && due >= now.getTime() && due <= upper;
    });
  }
  if (filter === "recent") {
    const since = now.getTime() - 7 * 86_400_000;
    return items.filter((item) => Date.parse(item.task.updatedAt) >= since);
  }
  return items;
}

export function SharedInboxPage({ ownerMode = false }: { ownerMode?: boolean }) {
  const { data, isLoading, error, refetch, isFetching } = useSharedInbox();
  const { data: notifications } = useSharedNotifications();
  const markNotificationsRead = useMarkSharedNotificationsRead();
  const [filter, setFilter] = useState<Filter>("pending");
  const allItems = data?.rows ?? [];
  const items = useMemo(
    () => filterSharedInbox(allItems, filter),
    [allItems, filter],
  );
  const unreadNotifications = notifications?.rows.filter((item) => !item.readAt) ?? [];

  if (isLoading) return <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground"><Loader2 className="animate-spin" size={18} /> Đang tải task được chia sẻ…</div>;
  if (error) return <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{(error as Error).message}</div>;

  const filters: Array<[Filter, string]> = [
    ["pending", "Cần xử lý"],
    ["due", "Sắp đến hạn"],
    ["recent", "Vừa cập nhật"],
    ["all", "Tất cả"],
  ];

  return (
    <div className="space-y-5">
      {ownerMode && (
        <Link
          to="/shared"
          className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft size={16} /> Quay lại trung tâm chia sẻ
        </Link>
      )}
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Được chia sẻ với tôi</h1>
        <p className="mt-1 text-sm text-muted-foreground">Theo dõi tiến độ, xác nhận đã nắm và phản hồi khi được cấp quyền.</p>
      </div>
      {unreadNotifications.length > 0 && (
        <section className="rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5" aria-label="Thông báo phối hợp chưa đọc">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Bell size={16} className="text-primary" /> Cập nhật phối hợp ({unreadNotifications.length})</h2>
              <div className="mt-2 space-y-1.5">
                {unreadNotifications.slice(0, 3).map((item) => (
                  <Link key={item.id} to={item.taskId ? `/shared/tasks/${item.taskId}` : "/shared"} className="block min-h-11 rounded-lg bg-card px-3 py-2 text-sm hover:text-primary">
                    <span className="line-clamp-2">{item.message}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString("vi-VN")}</span>
                  </Link>
                ))}
              </div>
            </div>
            <button type="button" onClick={() => markNotificationsRead.mutate()} disabled={markNotificationsRead.isPending} className="min-h-11 shrink-0 rounded-lg border border-primary/30 bg-card px-3 text-sm font-medium text-primary hover:bg-primary/5 disabled:opacity-50">Đánh dấu đã đọc</button>
          </div>
        </section>
      )}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {filters.map(([value, label]) => (
          <button key={value} onClick={() => setFilter(value)} className={`min-h-11 shrink-0 rounded-lg border px-3 text-sm transition-colors ${filter === value ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:bg-muted"}`}>
            {label}
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="grid min-h-64 place-items-center rounded-xl border border-dashed border-border bg-card/50 px-4 text-center">
          <div className="max-w-md py-8">
            <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-muted text-muted-foreground">
              <Inbox size={24} />
            </span>
            <div className="font-semibold">
              {allItems.length === 0
                ? "Chưa có task được chia sẻ với bạn"
                : "Không có task trong bộ lọc này"}
            </div>
            <div className="mt-2 text-sm leading-6 text-muted-foreground">
              {allItems.length === 0
                ? ownerMode
                  ? "Đây là hộp thư nhận task. Để gửi task cho người khác, quay lại trung tâm chia sẻ và chọn task cần gửi."
                  : "Khi Owner cấp quyền, task sẽ xuất hiện tại đây để bạn xem, xác nhận hoặc phản hồi."
                : "Thử xem tất cả task hoặc chọn một bộ lọc khác."}
            </div>
            <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
              {allItems.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Xem tất cả
                </button>
              ) : ownerMode ? (
                <Link
                  to="/shared"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Share2 size={16} /> Chọn task để chia sẻ
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => void refetch()}
                disabled={isFetching}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
              >
                <RefreshCw size={15} className={isFetching ? "animate-spin" : undefined} />
                Tải lại
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {items.map((item) => (
            <Link key={item.recipientId} to={`/shared/tasks/${item.task.id}`} className="group grid gap-3 p-4 transition-colors hover:bg-muted/50 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">{item.task.humanId}</span>
                  {!item.acknowledgedAt ? <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">Cần xác nhận</span> : <span className="inline-flex items-center gap-1 text-[11px] text-success"><CheckCircle2 size={12} /> Đã nắm</span>}
                  {item.permission === "commenter" && item.participationState === "pending" ? <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"><MessageSquare size={12} /> Cần phản hồi tham gia</span> : item.permission === "commenter" ? <span className="inline-flex items-center gap-1 text-[11px] text-primary"><MessageSquare size={12} /> Cộng tác</span> : null}
                </div>
                <div className="mt-1 truncate font-medium group-hover:text-primary">{item.task.title}</div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>PIC: {item.task.assigneeName ?? "Chưa gán"}</span>
                  <span>{item.task.subtasks.done}/{item.task.subtasks.total} việc con hoàn tất</span>
                  <span className="inline-flex items-center gap-1"><Clock3 size={12} /> {item.task.dueAt ? new Date(item.task.dueAt).toLocaleDateString("vi-VN") : "Chưa có hạn"}</span>
                </div>
              </div>
              <ChevronRight size={18} className="hidden text-muted-foreground sm:block" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
