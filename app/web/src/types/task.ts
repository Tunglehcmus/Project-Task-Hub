export type StatusCategory =
  | "not_started"
  | "in_progress"
  | "done"
  | "cancelled";
export type Priority = "none" | "low" | "medium" | "high" | "urgent";

export interface LabelChip {
  id: number;
  name: string;
  color: string;
}

export interface TaskView {
  id: number;
  humanId: string | null;
  title: string;
  description: string | null;
  statusCategory: StatusCategory;
  statusLabel: string | null;
  priority: Priority;
  projectId: number | null;
  departmentId: number | null;
  assigneeId: number | null;
  ownerRaw: string | null;
  parentTaskId: number | null;
  startAt: string | null;
  dueAt: string | null;
  dueText: string | null;
  sortOrder: number;
  source: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  // denormalized
  projectName: string | null;
  projectShortName?: string | null;
  projectHumanId: string | null;
  projectColor: string | null;
  assigneeName: string | null;
  departmentName: string | null;
  labels: LabelChip[];
  checklist: { total: number; done: number };
  subtasks: { total: number; done: number };
}

export interface TaskTreeNode extends TaskView {
  children?: TaskTreeNode[];
}

// GET /api/tasks/:id returns the view with subtasks/checklist as ARRAYS + events
export interface TaskDetail extends Omit<TaskView, "subtasks" | "checklist"> {
  ancestors: TaskView[];
  subtasks: TaskTreeNode[];
  checklist: ChecklistItem[];
  comments: TaskComment[];
  events: TaskEvent[];
}

export interface ChecklistItem {
  id: number;
  taskId: number;
  text: string;
  done: boolean;
  sortOrder: number;
}
export interface TaskComment {
  id: number;
  taskId: number;
  body: string;
  authorType: string;
  authorId: string | null;
  visibility: "owner" | "shared";
  kind: "comment" | "blocker";
  resolvedAt: string | null;
  resolvedBy: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface TaskEvent {
  id: number;
  eventType: string;
  actorType: string;
  oldStatus: string | null;
  newStatus: string | null;
  createdAt: string;
}

export interface Project {
  id: number;
  humanId: string | null;
  shortName?: string | null;
  name: string;
  description: string | null;
  departmentId: number | null;
  ownerId: number | null;
  status: string;
  color: string | null;
}
export type PersonKind = "internal" | "partner" | "role";
export interface Person {
  id: number;
  name: string;
  kind: PersonKind;
  departmentId: number | null;
  telegramChatId: string | null;
  isActive: boolean;
}
export interface Department {
  id: number;
  name: string;
  color: string | null;
}
export interface Label {
  id: number;
  name: string;
  color: string;
}

export interface Summary {
  total: number;
  byStatus: Record<StatusCategory, number>;
  overdue: number;
  dueToday: number;
  noDue: number;
  active: number;
  byProject: { projectId: number | null; projectName: string; count: number }[];
}

export interface ListResult<T> {
  rows: T[];
  total: number;
  limit: number;
  offset: number;
}

/* ------------------------------------------------------------------ */
/* Raw API shapes (wire format) — only fields that differ from the UI  */
/* type need a distinct shape. SQLite stores booleans as 0/1, so the   */
/* Worker returns them as numbers; adapters normalise to boolean.      */
/* ------------------------------------------------------------------ */

export interface ApiPerson extends Omit<Person, "isActive"> {
  isActive: number;
}
export interface ApiChecklistItem extends Omit<ChecklistItem, "done"> {
  done: number;
}
export interface ApiTaskDetail extends Omit<TaskDetail, "checklist"> {
  checklist: ApiChecklistItem[];
}
