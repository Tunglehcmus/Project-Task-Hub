import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { queryKeys } from "@/config/query-keys";
import {
  sharingService,
  type SaveShareInput,
} from "@/services/sharing.service";
import type { SharedTaskDetail } from "@/types/sharing";

export const useSharingSession = () =>
  useQuery({
    queryKey: queryKeys.sharing.session,
    queryFn: sharingService.session,
    staleTime: 5 * 60_000,
  });

export const useSharedInbox = () =>
  useQuery({
    queryKey: queryKeys.sharing.inbox,
    queryFn: sharingService.inbox,
  });

export const useSharedTask = (taskId: number | null) =>
  useQuery({
    queryKey: queryKeys.sharing.detail(taskId ?? 0),
    queryFn: () => sharingService.detail(taskId as number),
    enabled: taskId != null,
  });

export const useTaskShareState = (taskId: number | null) =>
  useQuery({
    queryKey: queryKeys.sharing.ownerState(taskId ?? 0),
    queryFn: () => sharingService.ownerState(taskId as number),
    enabled: taskId != null,
  });

export const useOwnerCollaborationRequests = () =>
  useQuery({
    queryKey: queryKeys.sharing.ownerRequests,
    queryFn: sharingService.ownerRequests,
  });

export const useOwnerCollaborationNotifications = () =>
  useQuery({
    queryKey: queryKeys.sharing.ownerNotifications,
    queryFn: sharingService.ownerNotifications,
  });

export function useMarkOwnerCollaborationNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sharingService.markOwnerNotificationsRead,
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.sharing.ownerNotifications }),
    onError: (error: Error) => toast.error(error.message),
  });
}

export const useSharedNotifications = () =>
  useQuery({
    queryKey: queryKeys.sharing.notifications,
    queryFn: sharingService.notifications,
  });

export function useMarkSharedNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sharingService.markNotificationsRead,
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.sharing.notifications }),
    onError: (error: Error) => toast.error(error.message),
  });
}

function useSharedAction<TVariables>(
  taskId: number,
  successMessage: string,
  mutationFn: (variables: TVariables) => Promise<unknown>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.sharing.detail(taskId) });
      client.invalidateQueries({ queryKey: queryKeys.sharing.inbox });
      client.invalidateQueries({ queryKey: queryKeys.sharing.notifications });
      if (successMessage.includes("đề xuất")) toast.success(successMessage);
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

export function useRespondSharedTask(taskId: number) {
  return useSharedAction(taskId, "Đã cập nhật phản hồi tham gia", (response: "accepted" | "declined") => sharingService.respond(taskId, response));
}

export function useClaimSharedTask(taskId: number) {
  return useSharedAction(taskId, "Đã nhận việc", () => sharingService.claim(taskId));
}

export function useSetSharedWorkStatus(taskId: number) {
  return useSharedAction(taskId, "Đã cập nhật trạng thái việc", (status: "in_progress" | "done") => sharingService.setWorkStatus(taskId, status));
}

export function useToggleSharedChecklist(taskId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, done }: { itemId: number; done: boolean }) =>
      sharingService.toggleChecklist(taskId, itemId, done),
    onMutate: async ({ itemId, done }) => {
      const key = queryKeys.sharing.detail(taskId);
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<SharedTaskDetail>(key);
      client.setQueryData<SharedTaskDetail>(key, (current) => {
        if (!current) return current;
        const checklist = current.checklist.map((item) =>
          item.id === itemId ? { ...item, done } : item,
        );
        return {
          ...current,
          checklist,
          task: {
            ...current.task,
            checklist: {
              total: checklist.length,
              done: checklist.filter((item) => item.done).length,
            },
          },
        };
      });
      return { previous };
    },
    onError: (error: Error, _variables, context) => {
      if (context?.previous)
        client.setQueryData(queryKeys.sharing.detail(taskId), context.previous);
      toast.error(error.message);
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: queryKeys.sharing.detail(taskId) }),
  });
}

export function useCreateSharedProposal(taskId: number) {
  return useSharedAction(taskId, "Đã gửi đề xuất cho owner", (input: {
    field: "status_category" | "due_at";
    proposedValue: string | null;
    reason: string;
    idempotencyKey?: string;
  }) => sharingService.propose(taskId, input));
}

export function useWithdrawSharedProposal(taskId: number) {
  return useSharedAction(taskId, "Đã rút đề xuất", (proposalId: number) => sharingService.withdrawProposal(taskId, proposalId));
}

export function useDecideSharedProposal() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ proposalId, decision, reason }: { proposalId: number; decision: "approved" | "rejected"; reason?: string }) =>
      sharingService.decideProposal(proposalId, decision, reason),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.sharing.ownerRequests });
      client.invalidateQueries({ queryKey: queryKeys.tasks.lists });
      toast.success("Đã xử lý đề xuất");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

export function useSaveTaskShare(taskId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveShareInput) => sharingService.save(taskId, input),
    onSuccess: (state) => {
      client.setQueryData(queryKeys.sharing.ownerState(taskId), state);
      client.invalidateQueries({ queryKey: queryKeys.sharing.inbox });
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

export function useRevokeTaskShare(taskId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => sharingService.revoke(taskId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.sharing.ownerState(taskId) });
      client.invalidateQueries({ queryKey: queryKeys.sharing.inbox });
      toast.success("Đã thu hồi quyền chia sẻ");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

export function useAcknowledgeSharedTask(taskId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => sharingService.acknowledge(taskId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.sharing.detail(taskId) });
      client.invalidateQueries({ queryKey: queryKeys.sharing.inbox });
      toast.success("Đã xác nhận bạn đã nắm thông tin");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

export function useAddSharedComment(taskId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ body, kind = "comment" }: { body: string; kind?: "comment" | "blocker" }) =>
      kind === "blocker"
        ? sharingService.blocker(taskId, body)
        : sharingService.comment(taskId, body),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.sharing.detail(taskId) });
      toast.success("Đã gửi phản hồi");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}
