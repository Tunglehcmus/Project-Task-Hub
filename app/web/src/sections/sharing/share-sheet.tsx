import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, Loader2, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/ui";
import {
  useRevokeTaskShare,
  useSaveTaskShare,
  useTaskShareState,
} from "@/hooks/queries/use-sharing";
import { shareUrl } from "@/services/sharing.service";
import { sharingService } from "@/services/sharing.service";
import { queryKeys } from "@/config/query-keys";
import { STATUS_META } from "@/lib/colors";
import type { Person, TaskDetail } from "@/types/task";
import type { SharePermission, ShareScope } from "@/types/sharing";

type PersonWithPrincipal = Person & { principalId?: string | null };
type RecipientDraft = {
  personId: number;
  permission: SharePermission;
  principalId: string;
};

export function ShareSheet({
  open,
  onClose,
  task,
  people,
}: {
  open: boolean;
  onClose: () => void;
  task: TaskDetail;
  people: Person[];
}) {
  const { data: state, isLoading } = useTaskShareState(open ? task.id : null);
  const save = useSaveTaskShare(task.id);
  const revoke = useRevokeTaskShare(task.id);
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<ShareScope>("subtree");
  const [recipients, setRecipients] = useState<RecipientDraft[]>([]);

  useEffect(() => {
    if (!open || !state) return;
    setScope(state.scope);
    setRecipients(
      state.recipients.map((recipient) => ({
        personId: recipient.personId,
        permission: recipient.permission,
        principalId: recipient.principalId ?? "",
      })),
    );
  }, [open, state]);

  const activePeople = useMemo(
    () =>
      (people as PersonWithPrincipal[]).filter(
        (person) => person.isActive && person.kind === "internal",
      ),
    [people],
  );
  const selectedIds = new Set(recipients.map((recipient) => recipient.personId));
  const valid = recipients.length > 0 && recipients.every((recipient) => recipient.principalId.trim());

  const togglePerson = (person: PersonWithPrincipal) => {
    setRecipients((current) =>
      current.some((recipient) => recipient.personId === person.id)
        ? current.filter((recipient) => recipient.personId !== person.id)
        : [
            ...current,
            {
              personId: person.id,
              permission: "viewer",
              principalId: person.principalId ?? "",
            },
          ],
    );
  };

  const patchRecipient = (personId: number, patch: Partial<RecipientDraft>) =>
    setRecipients((current) =>
      current.map((recipient) =>
        recipient.personId === personId ? { ...recipient, ...patch } : recipient,
      ),
    );

  const saveAndCopy = () => {
    if (!valid) return;
    const previous = state;
    save.mutate(
      {
        scope,
        recipients: recipients.map((recipient) => ({
          ...recipient,
          principalId: recipient.principalId.trim(),
        })),
      },
      {
        onSuccess: async (next) => {
          const url = shareUrl(next.sharePath);
          let copied = false;
          try {
            await navigator.clipboard.writeText(url);
            copied = true;
          } catch {
            copied = false;
          }
          toast.success(copied ? "Đã lưu và sao chép link" : "Đã lưu quyền chia sẻ", {
            duration: 5_000,
            description: copied ? undefined : url,
            action: {
              label: "Hoàn tác",
              onClick: async () => {
                if (previous?.active) {
                  await sharingService.save(task.id, {
                    scope: previous.scope,
                    recipients: previous.recipients.map((recipient) => ({
                      personId: recipient.personId,
                      permission: recipient.permission,
                      principalId: recipient.principalId,
                    })),
                  });
                } else {
                  await sharingService.revoke(task.id);
                }
                await Promise.all([
                  queryClient.invalidateQueries({
                    queryKey: queryKeys.sharing.ownerState(task.id),
                  }),
                  queryClient.invalidateQueries({
                    queryKey: queryKeys.sharing.inbox,
                  }),
                ]);
                toast.success("Đã hoàn tác quyền chia sẻ");
              },
            },
          });
          onClose();
        },
      },
    );
  };

  const handleRevoke = () => {
    if (!confirm(`Thu hồi toàn bộ quyền chia sẻ của “${task.title}”?`)) return;
    revoke.mutate(undefined, { onSuccess: onClose });
  };

  const openCount = task.subtasks.reduce((count, item) => {
    const stack = [item];
    let total = count;
    while (stack.length) {
      const current = stack.pop()!;
      if (current.statusCategory !== "done" && current.statusCategory !== "cancelled") total += 1;
      stack.push(...(current.children ?? []));
    }
    return total;
  }, 0);

  return (
    <Modal open={open} onClose={onClose} title="Chia sẻ task" className="max-h-[92vh] max-w-2xl overflow-y-auto">
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 size={17} className="animate-spin" /> Đang tải quyền chia sẻ…
        </div>
      ) : (
        <div className="space-y-5">
          <section>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <Users size={16} /> Người nhận
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-border p-2">
              {activePeople.length === 0 && (
                <p className="px-2 py-5 text-center text-sm text-muted-foreground">
                  Chưa có người nội bộ đang hoạt động.
                </p>
              )}
              {activePeople.map((person) => {
                const selected = selectedIds.has(person.id);
                const draft = recipients.find((recipient) => recipient.personId === person.id);
                return (
                  <div key={person.id} className="rounded-lg border border-border/70 bg-background p-2.5">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => togglePerson(person)}
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {person.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{person.name}</span>
                      {person.principalId && !selected && (
                        <span className="text-xs text-success">Đã map G-Auth</span>
                      )}
                    </label>
                    {selected && draft && (
                      <div className="mt-2 grid gap-2 border-t border-border/60 pt-2 sm:grid-cols-[1fr_9rem]">
                        <label className="text-xs text-muted-foreground">
                          G-Auth user ID / username
                          <input
                            value={draft.principalId}
                            onChange={(event) =>
                              patchRecipient(person.id, { principalId: event.target.value })
                            }
                            placeholder="vd. user-id hoặc username"
                            className="mt-1 h-10 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/30"
                          />
                        </label>
                        <label className="text-xs text-muted-foreground">
                          Quyền
                          <select
                            value={draft.permission}
                            onChange={(event) =>
                              patchRecipient(person.id, {
                                permission: event.target.value as SharePermission,
                              })
                            }
                            className="mt-1 h-10 w-full rounded-md border border-border bg-card px-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/30"
                          >
                            <option value="viewer">Chỉ xem</option>
                            <option value="commenter">Cộng tác</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Phạm vi</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ["subtree", "Task + toàn bộ việc con", "Tự áp dụng cho subtask tạo sau"],
                ["task", "Chỉ task này", "Không hiển thị việc con"],
              ] as const).map(([value, label, hint]) => (
                <label key={value} className="flex min-h-14 cursor-pointer gap-3 rounded-lg border border-border p-3 hover:bg-muted/40">
                  <input
                    type="radio"
                    name="share-scope"
                    value={value}
                    checked={scope === value}
                    onChange={() => setScope(value)}
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="text-xs text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {(state?.inherited.length ?? 0) > 0 && (
            <section className="rounded-lg border border-warning/30 bg-warning/5 p-3">
              <div className="text-sm font-medium">Quyền kế thừa từ task cha</div>
              <p className="mt-1 text-xs text-muted-foreground">
                {state!.inherited.reduce((sum, item) => sum + item.recipients.length, 0)} người nhận kế thừa vẫn có quyền theo rule của task cha và không bị thay đổi ở đây.
              </p>
            </section>
          )}

          <section className="rounded-lg border border-border bg-muted/25 p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <Link2 size={15} /> Nội dung người nhận thấy
            </div>
            <div className="space-y-1 text-sm">
              <div className="font-medium">[{task.humanId}] {task.title}</div>
              <div className="text-muted-foreground">
                {task.statusLabel ?? STATUS_META[task.statusCategory].label} · PIC {task.assigneeName ?? "Chưa gán"} · Hạn {task.dueAt ? new Date(task.dueAt).toLocaleDateString("vi-VN") : "Chưa có"}
              </div>
              <div className="text-muted-foreground">
                Tiến độ: {task.subtasks.filter((item) => item.statusCategory === "done").length}/{task.subtasks.length} việc con hoàn tất · còn {openCount} việc mở
              </div>
              <div className="flex items-center gap-1.5 pt-1 text-primary"><Check size={14} /> Cộng tác viên cần xác nhận nhận phối hợp trước khi thao tác</div>
            </div>
          </section>

          <div className="sticky bottom-0 -mx-4 flex flex-col-reverse gap-2 border-t border-border bg-card px-4 pb-1 pt-4 sm:static sm:mx-0 sm:flex-row sm:justify-between sm:px-0 sm:pb-0">
            {state?.active ? (
              <button
                type="button"
                onClick={handleRevoke}
                disabled={revoke.isPending}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-destructive/30 px-4 text-sm font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
              >
                <Trash2 size={15} /> Thu hồi
              </button>
            ) : <span />}
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-border px-4 text-sm hover:bg-muted">
                Hủy
              </button>
              <button
                type="button"
                onClick={saveAndCopy}
                disabled={!valid || save.isPending}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40 sm:flex-none"
              >
                {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <Copy size={15} />}
                Lưu & sao chép link
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
