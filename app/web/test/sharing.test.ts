import { describe, expect, it } from "vitest";
import { filterSharedInbox } from "../src/sections/sharing/shared-inbox-page";
import { filterOwnerShareCandidates } from "../src/sections/sharing/owner-sharing-page";
import type { SharedInboxItem } from "../src/types/sharing";
import type { TaskView } from "../src/types/task";

const item = (
  id: number,
  input: { acknowledgedAt?: string | null; dueAt?: string | null; updatedAt?: string },
): SharedInboxItem => ({
  recipientId: id,
  permission: "viewer",
  participationState: "pending",
  respondedAt: null,
  scope: "subtree",
  acknowledgedAt: input.acknowledgedAt ?? null,
  lastViewedAt: null,
  task: {
    id,
    humanId: `TASK-2026-${id}`,
    title: `Task ${id}`,
    description: null,
    statusCategory: "not_started",
    statusLabel: null,
    priority: "none",
    projectName: null,
    projectShortName: null,
    projectColor: null,
    assigneeName: null,
    assigneeId: null,
    departmentName: null,
    parentTaskId: null,
    startAt: null,
    dueAt: input.dueAt ?? null,
    updatedAt: input.updatedAt ?? "2026-07-01T00:00:00Z",
    completedAt: null,
    labels: [],
    checklist: { total: 0, done: 0 },
    subtasks: { total: 0, done: 0 },
  },
});

const ownerTask = (
  id: number,
  input: Omit<Partial<TaskView>, "title" | "updatedAt"> &
    Pick<TaskView, "title" | "updatedAt">,
): TaskView => {
  const { title, updatedAt, ...overrides } = input;
  return {
    id,
    humanId: `TASK-2026-${id}`,
    title,
    description: null,
    statusCategory: "not_started",
    statusLabel: null,
    priority: "none",
    projectId: null,
    departmentId: null,
    assigneeId: null,
    ownerRaw: null,
    parentTaskId: null,
    startAt: null,
    dueAt: null,
    dueText: null,
    sortOrder: 0,
    source: "manual",
    createdAt: updatedAt,
    updatedAt,
    completedAt: null,
    projectName: null,
    projectHumanId: null,
    projectColor: null,
    assigneeName: null,
    departmentName: null,
    labels: [],
    checklist: { total: 0, done: 0 },
    subtasks: { total: 0, done: 0 },
    ...overrides,
  };
};

describe("owner sharing task picker", () => {
  const rows = [
    ownerTask(1, {
      title: "Review tài liệu vận hành ALD",
      projectShortName: "OPD",
      assigneeName: "Tài",
      updatedAt: "2026-07-09T00:00:00Z",
    }),
    ownerTask(2, {
      title: "Kiểm kê demo",
      projectShortName: "Digital Perf",
      assigneeName: "Nam",
      updatedAt: "2026-07-10T00:00:00Z",
    }),
  ];

  it("shows recently updated tasks first when no search is entered", () => {
    expect(filterOwnerShareCandidates(rows, "").map((task) => task.id)).toEqual([2, 1]);
  });

  it("finds tasks by title, human id, project or PIC", () => {
    expect(filterOwnerShareCandidates(rows, "vận hành").map((task) => task.id)).toEqual([1]);
    expect(filterOwnerShareCandidates(rows, "TASK-2026-2").map((task) => task.id)).toEqual([2]);
    expect(filterOwnerShareCandidates(rows, "opd").map((task) => task.id)).toEqual([1]);
    expect(filterOwnerShareCandidates(rows, "nam").map((task) => task.id)).toEqual([2]);
  });
});

describe("shared inbox filters", () => {
  const now = new Date("2026-07-10T00:00:00Z");
  const rows = [
    item(1, { dueAt: "2026-07-12T00:00:00Z", updatedAt: "2026-07-09T00:00:00Z" }),
    item(2, {
      acknowledgedAt: "2026-07-08T00:00:00Z",
      dueAt: "2026-08-01T00:00:00Z",
      updatedAt: "2026-06-01T00:00:00Z",
    }),
  ];

  it("keeps only unacknowledged rows in the default filter", () => {
    expect(filterSharedInbox(rows, "pending", now).map((row) => row.recipientId)).toEqual([1]);
  });

  it("detects due-soon and recently-updated rows independently", () => {
    expect(filterSharedInbox(rows, "due", now).map((row) => row.recipientId)).toEqual([1]);
    expect(filterSharedInbox(rows, "recent", now).map((row) => row.recipientId)).toEqual([1]);
  });
});
