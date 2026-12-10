import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { Route, Routes } from "react-router-dom";
import { StaticRouter } from "react-router-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedTaskDetail } from "../src/types/sharing";

const mutation = { mutate: vi.fn(), isPending: false };
let detail: SharedTaskDetail;

vi.mock("../src/hooks/queries/use-sharing", () => ({
  useSharedTask: () => ({ data: detail, isLoading: false, error: null }),
  useAcknowledgeSharedTask: () => mutation,
  useAddSharedComment: () => mutation,
  useRespondSharedTask: () => mutation,
  useClaimSharedTask: () => mutation,
  useSetSharedWorkStatus: () => mutation,
  useToggleSharedChecklist: () => mutation,
  useCreateSharedProposal: () => mutation,
  useWithdrawSharedProposal: () => mutation,
}));

import { SharedTaskPage } from "../src/sections/sharing/shared-task-page";

const makeDetail = (overrides: Partial<SharedTaskDetail["access"]> = {}): SharedTaskDetail => ({
  access: {
    permission: "commenter",
    participationState: "pending",
    scope: "subtree",
    rootTaskId: 51,
    direct: true,
    acknowledgedAt: null,
    personId: 7,
    assignedToMe: false,
    capabilities: {
      canComment: true,
      canRespond: true,
      canClaimSubtask: false,
      canUpdateOwnWork: false,
      canToggleOwnChecklist: false,
      canPropose: false,
    },
    ...overrides,
  },
  task: {
    id: 51,
    humanId: "TASK-2026-0051",
    title: "PC AI GVN",
    description: "Research listing PC AI GVN",
    statusCategory: "not_started",
    statusLabel: null,
    priority: "medium",
    projectName: "Web-V2",
    projectShortName: "Web-V2",
    projectColor: null,
    assigneeName: null,
    assigneeId: null,
    departmentName: null,
    parentTaskId: null,
    startAt: null,
    dueAt: "2026-07-17",
    updatedAt: "2026-07-13T00:00:00Z",
    completedAt: null,
    labels: [],
    checklist: { total: 1, done: 0 },
    subtasks: { total: 1, done: 0 },
    children: [
      {
        id: 52,
        humanId: "TASK-2026-0052",
        title: "Research cấu hình PC AI",
        description: null,
        statusCategory: "not_started",
        statusLabel: null,
        priority: "none",
        projectName: "Web-V2",
        projectShortName: "Web-V2",
        projectColor: null,
        assigneeName: null,
        assigneeId: null,
        departmentName: null,
        parentTaskId: 51,
        startAt: null,
        dueAt: null,
        updatedAt: "2026-07-13T00:00:00Z",
        completedAt: null,
        labels: [],
        checklist: { total: 0, done: 0 },
        subtasks: { total: 0, done: 0 },
        children: [],
      },
    ],
  },
  ancestors: [],
  checklist: [{ id: 1, taskId: 51, text: "QC output", done: false, sortOrder: 10 }],
  comments: [],
  events: [],
  proposals: [],
});

function renderPage() {
  const client = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <StaticRouter location="/shared/tasks/51">
        <Routes><Route path="/shared/tasks/:id" element={<SharedTaskPage />} /></Routes>
      </StaticRouter>
    </QueryClientProvider>,
  );
}

describe("shared co-work page", () => {
  beforeEach(() => {
    mutation.mutate.mockReset();
    detail = makeDetail();
  });

  it("puts participation and collaboration actions above the long task tree", () => {
    const html = renderPage();
    expect(html).toContain("Trung tâm hành động");
    expect(html).toContain("Nhận phối hợp");
    expect(html).toContain("order-2 rounded-xl");
    expect(html).toContain("order-4 rounded-xl");
    expect(html).toContain("lg:grid-cols-[minmax(0,1fr)_22rem]");
    expect(html).toContain("grid-cols-2");
    expect(html).toContain("min-h-11");
  });

  it("shows guarded direct work controls only after acceptance and assignment", () => {
    detail = makeDetail({
      participationState: "accepted",
      assignedToMe: true,
      capabilities: {
        canComment: true,
        canRespond: false,
        canClaimSubtask: true,
        canUpdateOwnWork: true,
        canToggleOwnChecklist: true,
        canPropose: true,
      },
    });
    detail.task.assigneeId = 7;
    detail.task.assigneeName = "Tuấn";
    const html = renderPage();
    expect(html).toContain("Bắt đầu làm");
    expect(html).toContain(">Đề xuất<");
    expect(html).not.toContain("Nhận phối hợp");
    expect(html).not.toContain('<input type="checkbox" disabled');
  });
});
