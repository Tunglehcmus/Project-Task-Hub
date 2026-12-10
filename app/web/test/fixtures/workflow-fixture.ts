import type {
  WorkflowDefinition,
  WorkflowEvent,
  WorkflowRun,
  WorkflowRunItem,
  WorkflowStep,
} from "@/types/workflow";

/**
 * M1 seed data — read-only demo so the Ops Console UI shape can be confirmed
 * before the backend run-log tables (M2) exist. Timestamps are derived from a
 * caller-supplied `now` so "recent runs" stay recent and the data is
 * deterministic to test. NOTHING here is live and no secrets are present.
 */

const STEPS: WorkflowStep[] = [
  { key: "input", label: "Action Items", kind: "input" },
  { key: "review", label: "Duyệt dòng mơ hồ", kind: "review" },
  { key: "task-de", label: "GoClaw task-de", kind: "agent" },
  { key: "task", label: "Task Management", kind: "output" },
];

/** Derive item-count rollups from the items array so they can never disagree. */
function makeRun(
  base: Omit<
    WorkflowRun,
    "itemsTotal" | "itemsSucceeded" | "itemsFailed" | "itemsNeedsReview"
  >,
): WorkflowRun {
  const { items } = base;
  return {
    ...base,
    itemsTotal: items.length,
    itemsSucceeded: items.filter((i) => i.status === "succeeded").length,
    itemsFailed: items.filter((i) => i.status === "failed").length,
    itemsNeedsReview: items.filter((i) => i.status === "needs_review").length,
  };
}

export function seedWorkflowData(now: Date): {
  workflows: WorkflowDefinition[];
  runs: WorkflowRun[];
} {
  const ago = (mins: number) =>
    new Date(now.getTime() - mins * 60_000).toISOString();

  const workflows: WorkflowDefinition[] = [
    {
      id: 1,
      slug: "action-items-task-de",
      name: "Action Items → task-de",
      description:
        "Nhận action item (từ AgentBrain, dán thủ công, hoặc webhook), tách dòng, " +
        "duyệt dòng mơ hồ, rồi gọi GoClaw task-de để kiểm master data và ghi task. " +
        "Mỗi dòng có idempotency key chống tạo trùng; chỉ báo thành công khi đã đọc lại được task.",
      enabled: true,
      source: "agentbrain",
      writeBoundary: "goclaw:task-de",
      steps: STEPS,
      createdAt: ago(60 * 24 * 9),
      updatedAt: ago(120),
    },
    {
      id: 2,
      slug: "meeting-notes-intake",
      name: "Meeting Notes intake",
      description:
        "Bản nháp: trích action item từ biên bản họp dài rồi đẩy vào luồng task-de. " +
        "Chưa bật — chờ chốt nguồn webhook.",
      enabled: false,
      source: "manual",
      writeBoundary: "goclaw:task-de",
      steps: STEPS,
      createdAt: ago(60 * 24 * 3),
      updatedAt: ago(60 * 24 * 2),
    },
  ];

  const item = (p: Partial<WorkflowRunItem> & Pick<WorkflowRunItem, "id" | "runId" | "title" | "status">): WorkflowRunItem => ({
    itemKey: `item-${p.id}`,
    idempotencyKey: `ai-20260622-${p.runId}-${p.id}`,
    action: "create",
    taskHumanId: null,
    goclawRunId: null,
    goclawTraceId: null,
    reviewReason: null,
    error: null,
    ...p,
  });

  const ev = (
    id: number,
    runId: number,
    level: WorkflowEvent["level"],
    message: string,
    mins: number,
  ): WorkflowEvent => ({ id, runId, level, message, createdAt: ago(mins) });

  const runs: WorkflowRun[] = [
    makeRun({
      id: 104,
      workflowId: 1,
      status: "running",
      source: "agentbrain",
      triggeredBy: "agentbrain",
      startedAt: ago(5),
      finishedAt: null,
      error: null,
      items: [
        item({ id: 1, runId: 104, title: "Gửi báo giá lại cho khách hàng Beta", status: "succeeded", taskHumanId: "TASK-2026-1455", goclawRunId: "gcr_5b90", goclawTraceId: "tr_9d77a2" }),
        item({ id: 2, runId: 104, title: "Cập nhật tiến độ sprint cho team Data", action: "update", status: "running", goclawRunId: "gcr_5b91" }),
        item({ id: 3, runId: 104, title: "Đặt lịch review thiết kế landing page", status: "pending" }),
      ],
      events: [
        ev(1, 104, "info", "Nhận 3 action item từ AgentBrain knowledge", 5),
        ev(2, 104, "info", "Dòng #1 → task-de tạo TASK-2026-1455 (read-back khớp)", 4),
        ev(3, 104, "info", "Dòng #2 đang chờ task-de phản hồi", 3),
      ],
    }),
    makeRun({
      id: 103,
      workflowId: 1,
      status: "succeeded",
      source: "agentbrain",
      triggeredBy: "agentbrain",
      startedAt: ago(150),
      finishedAt: ago(146),
      error: null,
      items: [
        item({ id: 1, runId: 103, title: "Chuẩn bị slide demo cho khách hàng Alpha", status: "succeeded", taskHumanId: "TASK-2026-1442", goclawRunId: "gcr_8f21", goclawTraceId: "tr_a1b2c3" }),
        item({ id: 2, runId: 103, title: "Tổng hợp số liệu doanh thu tháng 6", status: "succeeded", taskHumanId: "TASK-2026-1443", goclawRunId: "gcr_8f22", goclawTraceId: "tr_a1b2c4" }),
        item({ id: 3, runId: 103, title: "Liên hệ nhà cung cấp về đơn hàng trễ", status: "succeeded", taskHumanId: "TASK-2026-1444", goclawRunId: "gcr_8f23", goclawTraceId: "tr_a1b2c5" }),
        item({ id: 4, runId: 103, title: "Rà soát hợp đồng đối tác Gamma", status: "succeeded", taskHumanId: "TASK-2026-1445", goclawRunId: "gcr_8f24", goclawTraceId: "tr_a1b2c6" }),
        item({ id: 5, runId: 103, title: "Lên kế hoạch tuyển dụng Q3", status: "succeeded", taskHumanId: "TASK-2026-1446", goclawRunId: "gcr_8f25", goclawTraceId: "tr_a1b2c7" }),
      ],
      events: [
        ev(1, 103, "info", "Nhận 5 action item từ AgentBrain", 150),
        ev(2, 103, "info", "task-de tạo 5 task, master data khớp toàn bộ", 148),
        ev(3, 103, "info", "Read-back khớp 5/5 — đánh dấu run thành công", 146),
      ],
    }),
    makeRun({
      id: 102,
      workflowId: 1,
      status: "needs_review",
      source: "manual",
      triggeredBy: "owner",
      startedAt: ago(360),
      finishedAt: ago(356),
      error: null,
      items: [
        item({ id: 1, runId: 102, title: "Hoàn thiện tài liệu onboarding nhân sự mới", status: "succeeded", taskHumanId: "TASK-2026-1438", goclawRunId: "gcr_71a0", goclawTraceId: "tr_77be01" }),
        item({ id: 2, runId: 102, title: "Triển khai chiến dịch #Alpha cho mảng bán lẻ", status: "needs_review", reviewReason: "Không tìm thấy dự án khớp '#Alpha' trong master data — cần chọn/ tạo dự án." }),
        item({ id: 3, runId: 102, title: "Giao cho +Minh phụ trách khâu kiểm thử", status: "needs_review", reviewReason: "'+Minh' khớp 2 người (Minh QA, Minh Dev) — cần xác nhận người nhận." }),
      ],
      events: [
        ev(1, 102, "info", "Nhận 3 action item (dán thủ công)", 360),
        ev(2, 102, "info", "Dòng #1 → TASK-2026-1438 (read-back khớp)", 358),
        ev(3, 102, "warn", "2 dòng cần duyệt: master data mơ hồ (dự án / người nhận)", 356),
      ],
    }),
    makeRun({
      id: 101,
      workflowId: 1,
      status: "failed",
      source: "agentbrain",
      triggeredBy: "agentbrain",
      startedAt: ago(1200),
      finishedAt: ago(1196),
      error: "2/4 dòng thất bại khi gọi task-de hoặc read-back.",
      items: [
        item({ id: 1, runId: 101, title: "Đặt mua thiết bị cho phòng họp tầng 3", status: "succeeded", taskHumanId: "TASK-2026-1420", goclawRunId: "gcr_6c10", goclawTraceId: "tr_55aa10" }),
        item({ id: 2, runId: 101, title: "Cập nhật trạng thái dự án Delta sang done", action: "complete", status: "succeeded", taskHumanId: "TASK-2026-1421", goclawRunId: "gcr_6c11", goclawTraceId: "tr_55aa11" }),
        item({ id: 3, runId: 101, title: "Soạn email thông báo bảo trì hệ thống", status: "failed", goclawRunId: "gcr_6c12", goclawTraceId: "tr_55aa12", error: "GoClaw task-de timeout sau 30s — chưa rõ task có được tạo hay không, cần retry an toàn." }),
        item({ id: 4, runId: 101, title: "Phân công trực hỗ trợ cuối tuần", status: "failed", goclawRunId: "gcr_6c13", goclawTraceId: "tr_55aa13", error: "task-de báo tạo thành công nhưng read-back không tìm thấy task — không đánh dấu success." }),
      ],
      events: [
        ev(1, 101, "info", "Nhận 4 action item từ AgentBrain", 1200),
        ev(2, 101, "info", "2 dòng đầu tạo task OK (read-back khớp)", 1198),
        ev(3, 101, "error", "Dòng #3: GoClaw task-de timeout sau 30s", 1197),
        ev(4, 101, "error", "Dòng #4: read-back thất bại — task không xác nhận được", 1196),
      ],
    }),
    makeRun({
      id: 100,
      workflowId: 1,
      status: "cancelled",
      source: "manual",
      triggeredBy: "owner",
      startedAt: ago(1560),
      finishedAt: ago(1558),
      error: "Người dùng huỷ run trước khi gọi task-de.",
      items: [
        item({ id: 1, runId: 100, title: "Dọn backlog các task nháp tháng 5", status: "cancelled" }),
        item({ id: 2, runId: 100, title: "Gộp các nhãn trùng trong master data", status: "cancelled" }),
      ],
      events: [
        ev(1, 100, "info", "Nhận 2 action item (dán thủ công)", 1560),
        ev(2, 100, "warn", "Run bị huỷ thủ công trước khi ghi task", 1558),
      ],
    }),
  ];

  return { workflows, runs };
}
