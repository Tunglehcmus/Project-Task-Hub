const { chromium } = require("playwright");

const baseUrl = process.env.QC_BASE_URL || "http://127.0.0.1:4173";
const outputDir = process.env.QC_OUTPUT_DIR || "/tmp/talent-task-cowork-qc";

const envelope = (data) => JSON.stringify({ data, error: null });
const list = (rows) => ({ rows, total: rows.length, limit: 100, offset: 0 });

function safeTask(id, overrides = {}) {
  return {
    id,
    humanId: `TASK-2026-${String(id).padStart(4, "0")}`,
    title: id === 51 ? "PC AI GVN" : "Research cấu hình PC AI",
    description: "Research listing PC AI GVN. Nội dung đủ dài để kiểm tra responsive và action visibility.",
    statusCategory: "not_started",
    statusLabel: null,
    priority: "medium",
    projectName: "Web-V2",
    projectShortName: "Web-V2",
    projectColor: null,
    assigneeName: null,
    assigneeId: null,
    departmentName: "Digital",
    parentTaskId: id === 51 ? null : 51,
    startAt: null,
    dueAt: "2026-07-17",
    updatedAt: "2026-07-13T08:00:00Z",
    completedAt: null,
    labels: [],
    checklist: { total: id === 52 ? 1 : 0, done: 0 },
    subtasks: { total: id === 51 ? 1 : 0, done: 0 },
    children: [],
    ...overrides,
  };
}

function detailFor(state, id) {
  const task = id === 51
    ? safeTask(51, { children: [safeTask(52)] })
    : safeTask(52, {
        assigneeId: state.claimed ? 7 : null,
        assigneeName: state.claimed ? "Tuấn" : null,
        statusCategory: state.status,
        checklist: { total: 1, done: state.checkDone ? 1 : 0 },
      });
  const assignedToMe = id === 52 && state.claimed;
  return {
    access: {
      permission: "commenter",
      participationState: state.participation,
      scope: "subtree",
      rootTaskId: 51,
      direct: id === 51,
      acknowledgedAt: state.acknowledged ? "2026-07-13T08:00:00Z" : null,
      personId: 7,
      assignedToMe,
      capabilities: {
        canComment: true,
        canRespond: state.participation === "pending",
        canClaimSubtask: state.participation === "accepted",
        canUpdateOwnWork: state.participation === "accepted",
        canToggleOwnChecklist: state.participation === "accepted",
        canPropose: state.participation === "accepted",
      },
    },
    task,
    ancestors: id === 52 ? [safeTask(51)] : [],
    checklist: id === 52
      ? [{ id: 901, taskId: 52, text: "QC output", done: state.checkDone, sortOrder: 10 }]
      : [],
    comments: state.comments,
    events: [{ id: 1, eventType: "created", oldStatus: null, newStatus: "not_started", createdAt: "2026-07-13T08:00:00Z" }],
    proposals: state.proposals,
  };
}

async function installMemberMocks(page, state) {
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: "application/json", body: envelope(data) });
    if (path === "/api/auth/me") return ok({ user: { id: "member-user", username: "member-user", name: "Tuấn" }, source: "gauth" });
    if (path === "/api/shared/session") return ok({ principalId: "member-user", role: "member", user: { username: "member-user", name: "Tuấn" } });
    if (path === "/api/shared") return ok(list([]));
    if (path === "/api/shared/notifications") return ok(list([]));
    const detailMatch = path.match(/^\/api\/shared\/tasks\/(\d+)$/);
    if (detailMatch && method === "GET") return ok(detailFor(state, Number(detailMatch[1])));
    if (path.endsWith("/respond") && method === "POST") {
      state.participation = JSON.parse(request.postData() || "{}").response;
      return ok({ participationState: state.participation, respondedAt: new Date().toISOString() });
    }
    if (path.endsWith("/ack") && method === "POST") {
      state.acknowledged = true;
      return ok({ acknowledgedAt: new Date().toISOString(), created: true });
    }
    if (path.endsWith("/claim") && method === "POST") {
      state.claimed = true;
      return ok({ taskId: 52, claimed: true });
    }
    if (path.endsWith("/status") && method === "PATCH") {
      state.status = JSON.parse(request.postData() || "{}").status;
      return ok(safeTask(52, { statusCategory: state.status, assigneeId: 7, assigneeName: "Tuấn" }));
    }
    if (path.includes("/checklist/901") && method === "PATCH") {
      state.checkDone = JSON.parse(request.postData() || "{}").done;
      return ok({ id: 901, taskId: 52, text: "QC output", done: state.checkDone, sortOrder: 10 });
    }
    if (path.endsWith("/comments") && method === "POST") {
      const input = JSON.parse(request.postData() || "{}");
      const comment = { id: 100 + state.comments.length, taskId: 52, body: input.body, authorId: "member-user", authorName: "Tuấn", kind: input.kind || "comment", resolvedAt: null, resolvedBy: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      state.comments.push(comment);
      return ok(comment, 201);
    }
    if (path.endsWith("/proposals") && method === "POST") {
      const input = JSON.parse(request.postData() || "{}");
      const proposal = { id: 301, taskId: 52, shareRecipientId: 1, field: input.field, baseValue: null, proposedValue: input.proposedValue, reason: input.reason, state: "pending", idempotencyKey: input.idempotencyKey, decidedBy: null, decisionReason: null, decidedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      state.proposals.push(proposal);
      return ok(proposal, 201);
    }
    return ok({});
  });
}

async function viewportMatrix(browser) {
  const viewports = [
    [320, 720], [375, 812], [390, 844], [768, 1024],
    [1024, 768], [1366, 768], [1440, 900], [1920, 1080],
  ];
  const results = [];
  for (const [width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: width === 375 ? "dark" : "light" });
    const page = await context.newPage();
    const messages = [];
    page.on("console", (msg) => { if (["warning", "error"].includes(msg.type())) messages.push(`${msg.type()}: ${msg.text()}`); });
    page.on("pageerror", (error) => messages.push(`pageerror: ${error.message}`));
    const state = { participation: "pending", acknowledged: false, claimed: false, status: "not_started", checkDone: false, comments: [], proposals: [] };
    await installMemberMocks(page, state);
    await page.goto(`${baseUrl}/shared/tasks/51`, { waitUntil: "networkidle" });
    await page.getByText("Trung tâm hành động").waitFor();
    const metrics = await page.evaluate(() => {
      const action = [...document.querySelectorAll("section")].find((el) => el.textContent?.includes("Trung tâm hành động"));
      const child = [...document.querySelectorAll("section")].find((el) => el.textContent?.includes("Việc con"));
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        actionTop: action?.getBoundingClientRect().top ?? -1,
        childTop: child?.getBoundingClientRect().top ?? -1,
        actionPosition: action ? getComputedStyle(action.parentElement).position : "missing",
      };
    });
    if (metrics.overflow > 0) throw new Error(`horizontal overflow ${metrics.overflow}px at ${width}`);
    if (width < 1024 && !(metrics.actionTop < metrics.childTop)) throw new Error(`mobile action below task tree at ${width}`);
    await page.keyboard.press("Tab");
    const focusVisible = await page.evaluate(() => document.activeElement?.tagName !== "BODY");
    if (!focusVisible) throw new Error(`keyboard focus missing at ${width}`);
    if (messages.length) throw new Error(`console issue at ${width}: ${messages.join(" | ")}`);
    results.push({ width, height, ...metrics, focusVisible, theme: width === 375 ? "dark" : "light" });
    await context.close();
  }
  return results;
}

async function memberFlow(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" });
  const page = await context.newPage();
  const issues = [];
  page.on("console", (msg) => { if (["warning", "error"].includes(msg.type())) issues.push(`${msg.type()}: ${msg.text()}`); });
  page.on("pageerror", (error) => issues.push(`pageerror: ${error.message}`));
  const state = { participation: "pending", acknowledged: false, claimed: false, status: "not_started", checkDone: false, comments: [], proposals: [] };
  await installMemberMocks(page, state);
  await page.goto(`${baseUrl}/shared/tasks/51`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nhận phối hợp" }).click();
  await page.getByRole("link", { name: /Research cấu hình PC AI/ }).click();
  await page.getByRole("button", { name: "Nhận việc này" }).click();
  await page.getByRole("button", { name: "Bắt đầu làm" }).click();
  await page.getByRole("checkbox", { name: "QC output" }).click();
  await page.waitForFunction(() => document.querySelector('input[type="checkbox"]')?.checked === true);
  await page.getByRole("button", { name: "Hoàn tất việc" }).click();
  await page.getByRole("button", { name: "Báo blocker" }).click();
  await page.getByPlaceholder("Mô tả vướng mắc và hỗ trợ cần thiết…").fill("Cần owner xác nhận output");
  await page.getByRole("button", { name: "Gửi phản hồi" }).click();
  await page.getByRole("tab", { name: "Đề xuất" }).click();
  await page.getByLabel("Lý do").fill("Đề nghị dời hạn để hoàn tất QC");
  await page.getByRole("button", { name: "Gửi đề xuất" }).click();
  await page.getByText("Đề nghị dời hạn để hoàn tất QC").waitFor();
  await page.getByText("Bạn đã hoàn tất việc này").waitFor();
  await page.waitForTimeout(3000);
  const result = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, text: document.body.innerText }));
  if (result.overflow > 0) throw new Error(`member flow horizontal overflow ${result.overflow}`);
  if (!result.text.includes("Hoàn tất")) throw new Error("member flow did not reach done state");
  if (issues.length) throw new Error(`member flow console issues: ${issues.join(" | ")}`);
  await page.screenshot({ path: `${outputDir}/member-mobile.png`, fullPage: true });
  await context.close();
  return { participation: state.participation, claimed: state.claimed, status: state.status, checkDone: state.checkDone, comments: state.comments.length, proposals: state.proposals.length, overflow: result.overflow };
}

async function ownerFlow(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  const page = await context.newPage();
  const issues = [];
  page.on("console", (msg) => { if (["warning", "error"].includes(msg.type())) issues.push(`${msg.type()}: ${msg.text()}`); });
  page.on("pageerror", (error) => issues.push(`pageerror: ${error.message}`));
  let requests = [{ id: 301, taskId: 52, taskHumanId: "TASK-2026-0052", taskTitle: "Research cấu hình PC AI", personName: "Tuấn", field: "due_at", baseValue: "2026-07-17", proposedValue: "2026-07-20", reason: "Cần thêm thời gian QC", state: "pending", createdAt: "2026-07-13T08:00:00Z" }];
  const task = { ...safeTask(51), projectId: null, departmentId: null, ownerRaw: null, dueText: null, sortOrder: 1000, source: "manual", createdAt: "2026-07-01T00:00:00Z", projectHumanId: null };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const ok = (data) => route.fulfill({ status: 200, contentType: "application/json", body: envelope(data) });
    if (path === "/api/auth/me") return ok({ user: { id: "owner", username: "owner", name: "Owner" }, source: "gauth" });
    if (path === "/api/shared/session") return ok({ principalId: "owner", role: "owner", user: { username: "owner", name: "Owner" } });
    if (path.startsWith("/api/tasks/collaboration/requests")) return ok(list(requests));
    if (path.includes("/collaboration/proposals/") && path.endsWith("/decision")) { requests = []; return ok({ id: 301, state: "approved" }); }
    if (path.startsWith("/api/tasks?") || path === "/api/tasks") return ok(list([task]));
    if (path === "/api/people") return ok(list([{ id: 7, name: "Tuấn", kind: "internal", departmentId: null, telegramChatId: null, principalId: "member-user", isActive: 1, createdAt: "2026-07-01" }]));
    return ok(list([]));
  });
  await page.goto(`${baseUrl}/shared`, { waitUntil: "networkidle" });
  await page.getByText("Trung tâm chia sẻ").waitFor();
  if (!(await page.getByText("Task Board").isVisible())) throw new Error("owner sidebar missing");
  await page.getByRole("button", { name: "Duyệt" }).click();
  await page.getByText("Chưa có đề xuất nào cần xử lý.").waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (overflow > 0) throw new Error(`owner flow horizontal overflow ${overflow}`);
  if (issues.length) throw new Error(`owner flow console issues: ${issues.join(" | ")}`);
  await page.screenshot({ path: `${outputDir}/owner-desktop.png`, fullPage: true });
  await context.close();
  return { sidebar: true, decisionApplied: requests.length === 0, overflow };
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const matrix = await viewportMatrix(browser);
    const member = await memberFlow(browser);
    const owner = await ownerFlow(browser);
    console.log(JSON.stringify({ ok: true, matrix, member, owner }, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
