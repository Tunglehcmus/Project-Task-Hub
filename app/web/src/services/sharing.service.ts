import { api } from "@/lib/api";
import type { ListResult } from "@/types/task";
import type {
  SharePermission,
  ShareScope,
  SharedComment,
  SharedProposal,
  OwnerCollaborationRequest,
  CollaborationNotification,
  SharedInboxItem,
  SharedTaskDetail,
  SharingSession,
  TaskShareState,
} from "@/types/sharing";

export type SaveShareInput = {
  scope: ShareScope;
  recipients: Array<{
    personId: number;
    permission: SharePermission;
    principalId?: string | null;
  }>;
};

const publicBase = () =>
  (import.meta.env.VITE_PUBLIC_APP_URL ?? window.location.origin).replace(/\/$/, "");

export const shareUrl = (path: string) => `${publicBase()}${path}`;

export const sharingService = {
  session: () => api.get<SharingSession>("/api/shared/session"),
  inbox: () => api.get<ListResult<SharedInboxItem>>("/api/shared"),
  detail: (taskId: number) =>
    api.get<SharedTaskDetail>(`/api/shared/tasks/${taskId}`),
  ownerState: (taskId: number) =>
    api.get<TaskShareState>(`/api/tasks/${taskId}/share`),
  save: (taskId: number, input: SaveShareInput) =>
    api.put<TaskShareState>(`/api/tasks/${taskId}/share`, input),
  revoke: (taskId: number) =>
    api.post<{ taskId: number; revoked: boolean }>(
      `/api/tasks/${taskId}/share/revoke`,
    ),
  acknowledge: (taskId: number) =>
    api.post<{ taskId: number; acknowledgedAt: string; created: boolean }>(
      `/api/shared/tasks/${taskId}/ack`,
    ),
  comment: (taskId: number, body: string) =>
    api.post<SharedComment>(`/api/shared/tasks/${taskId}/comments`, { body }),
  blocker: (taskId: number, body: string) =>
    api.post<SharedComment>(`/api/shared/tasks/${taskId}/comments`, { body, kind: "blocker" }),
  respond: (taskId: number, response: "accepted" | "declined") =>
    api.post<{ taskId: number; participationState: "accepted" | "declined"; respondedAt: string }>(
      `/api/shared/tasks/${taskId}/respond`,
      { response },
    ),
  claim: (taskId: number) =>
    api.post<{ taskId: number; claimed: boolean }>(`/api/shared/tasks/${taskId}/claim`),
  setWorkStatus: (taskId: number, status: "in_progress" | "done") =>
    api.patch(`/api/shared/tasks/${taskId}/status`, { status }),
  toggleChecklist: (taskId: number, itemId: number, done: boolean) =>
    api.patch(`/api/shared/tasks/${taskId}/checklist/${itemId}`, { done }),
  propose: (
    taskId: number,
    input: {
      field: "status_category" | "due_at";
      proposedValue: string | null;
      reason: string;
      idempotencyKey?: string;
    },
  ) => api.post<SharedProposal>(`/api/shared/tasks/${taskId}/proposals`, input),
  withdrawProposal: (taskId: number, proposalId: number) =>
    api.post<SharedProposal>(`/api/shared/tasks/${taskId}/proposals/${proposalId}/withdraw`),
  notifications: () =>
    api.get<ListResult<CollaborationNotification>>("/api/shared/notifications"),
  markNotificationsRead: () =>
    api.post<{ updated: number }>("/api/shared/notifications/read"),
  ownerRequests: () =>
    api.get<ListResult<OwnerCollaborationRequest>>("/api/tasks/collaboration/requests"),
  ownerNotifications: () =>
    api.get<ListResult<CollaborationNotification>>("/api/tasks/collaboration/notifications"),
  markOwnerNotificationsRead: () =>
    api.post<{ updated: number }>("/api/tasks/collaboration/notifications/read"),
  decideProposal: (
    proposalId: number,
    decision: "approved" | "rejected",
    reason?: string,
  ) => api.post<SharedProposal>(`/api/tasks/collaboration/proposals/${proposalId}/decision`, { decision, reason }),
};
