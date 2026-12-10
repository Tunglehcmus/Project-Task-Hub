import type { ChecklistItem, LabelChip, StatusCategory } from "./task";

export type ShareScope = "task" | "subtree";
export type SharePermission = "viewer" | "commenter";
export type ParticipationState = "pending" | "accepted" | "declined";
export type ProposalField = "status_category" | "due_at";
export type ProposalState = "pending" | "approved" | "rejected" | "withdrawn" | "superseded";

export interface SharingSession {
  principalId: string;
  role: "owner" | "member";
  user: {
    id?: string;
    username?: string;
    name?: string;
    email?: string;
    avatarUrl?: string;
  };
}

export interface ShareRecipient {
  id: number;
  ruleId: number;
  personId: number;
  personName: string;
  principalId: string | null;
  permission: SharePermission;
  participationState: ParticipationState;
  respondedAt: string | null;
  acknowledgedAt: string | null;
  lastViewedAt: string | null;
}

export interface TaskShareState {
  taskId: number;
  active: boolean;
  scope: ShareScope;
  recipients: ShareRecipient[];
  inherited: Array<{
    rootTaskId: number;
    scope: ShareScope;
    recipients: ShareRecipient[];
  }>;
  sharePath: string;
}

export interface SafeSharedTask {
  id: number;
  humanId: string | null;
  title: string;
  description: string | null;
  statusCategory: StatusCategory;
  statusLabel: string | null;
  priority: string;
  projectName: string | null;
  projectShortName: string | null;
  projectColor: string | null;
  assigneeName: string | null;
  assigneeId: number | null;
  departmentName: string | null;
  parentTaskId: number | null;
  startAt: string | null;
  dueAt: string | null;
  updatedAt: string;
  completedAt: string | null;
  labels: LabelChip[];
  checklist: { total: number; done: number };
  subtasks: { total: number; done: number };
  children?: SafeSharedTask[];
}

export interface SharedInboxItem {
  recipientId: number;
  permission: SharePermission;
  participationState: ParticipationState;
  respondedAt: string | null;
  scope: ShareScope;
  acknowledgedAt: string | null;
  lastViewedAt: string | null;
  task: SafeSharedTask;
}

export interface SharedComment {
  id: number;
  taskId: number;
  body: string;
  authorId: string | null;
  authorName: string | null;
  kind: "comment" | "blocker";
  resolvedAt: string | null;
  resolvedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedTaskDetail {
  access: {
    permission: SharePermission;
    participationState: ParticipationState;
    scope: ShareScope;
    rootTaskId: number;
    direct: boolean;
    acknowledgedAt: string | null;
    personId: number;
    assignedToMe: boolean;
    capabilities: {
      canComment: boolean;
      canRespond: boolean;
      canClaimSubtask: boolean;
      canUpdateOwnWork: boolean;
      canToggleOwnChecklist: boolean;
      canPropose: boolean;
    };
  };
  task: SafeSharedTask & { children: SafeSharedTask[] };
  ancestors: SafeSharedTask[];
  checklist: ChecklistItem[];
  comments: SharedComment[];
  events: Array<{
    id: number;
    eventType: string;
    oldStatus: string | null;
    newStatus: string | null;
    createdAt: string;
  }>;
  proposals: SharedProposal[];
}

export interface SharedProposal {
  id: number;
  taskId: number;
  shareRecipientId: number;
  field: ProposalField;
  baseValue: string | null;
  proposedValue: string | null;
  reason: string;
  state: ProposalState;
  idempotencyKey: string | null;
  decidedBy: string | null;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerCollaborationRequest {
  id: number;
  taskId: number;
  taskHumanId: string | null;
  taskTitle: string;
  personName: string;
  field: ProposalField;
  baseValue: string | null;
  proposedValue: string | null;
  reason: string;
  state: ProposalState;
  createdAt: string;
}

export interface CollaborationNotification {
  id: number;
  principalId: string;
  type: string;
  entityType: string;
  entityId: number | null;
  taskId: number | null;
  message: string;
  readAt: string | null;
  createdAt: string;
}
