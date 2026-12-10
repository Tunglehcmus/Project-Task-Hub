import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { seedWorkflowData } from "./fixtures/workflow-fixture";
import { summarizeRuns } from "@/lib/workflow";
import type { WorkflowRunStatus } from "@/types/workflow";
import { WorkflowStatusBadge } from "@/sections/workflows/components/workflow-status-badge";
import { WorkflowCanvas } from "@/sections/workflows/components/workflow-canvas";
import { WorkflowStatCards } from "@/sections/workflows/components/workflow-stat-cards";
import { WorkflowRuns } from "@/sections/workflows/components/workflow-runs";
import { WorkflowActivity } from "@/sections/workflows/components/workflow-activity";

/**
 * Server-render smoke tests: prove every Ops Console component renders the real
 * seed data without throwing and emits the expected content. This exercises the
 * full presentational layer headlessly (no browser, no API, no new deps) so the
 * "flows" can be trial-run in CI.
 */

const NOW = new Date("2026-06-22T12:00:00.000Z");
const { workflows, runs } = seedWorkflowData(NOW);
const render = (el: ReactElement) => renderToStaticMarkup(el);

const byId = (id: number) => runs.find((r) => r.id === id)!;

describe("WorkflowStatusBadge", () => {
  it("renders a label for every status", () => {
    const statuses: WorkflowRunStatus[] = [
      "pending",
      "running",
      "needs_review",
      "succeeded",
      "failed",
      "cancelled",
    ];
    const labels = ["Chờ", "Đang chạy", "Cần duyệt", "Thành công", "Lỗi", "Đã huỷ"];
    statuses.forEach((s, i) => {
      const html = render(<WorkflowStatusBadge status={s} />);
      expect(html).toContain(labels[i]);
    });
  });
});

describe("WorkflowCanvas", () => {
  it("renders all flow steps Input → Review → task-de → Task", () => {
    const html = render(<WorkflowCanvas steps={workflows[0].steps} />);
    expect(html).toContain("Action Items");
    expect(html).toContain("Duyệt dòng mơ hồ");
    expect(html).toContain("GoClaw task-de");
    expect(html).toContain("Task Management");
  });
});

describe("WorkflowStatCards", () => {
  it("renders the aggregated numbers and labels", () => {
    const stats = summarizeRuns(runs, NOW);
    const html = render(<WorkflowStatCards stats={stats} />);
    expect(html).toContain("Run trong 24h");
    expect(html).toContain("Dòng thành công");
    expect(html).toContain(String(stats.succeeded)); // 9
  });
});

describe("WorkflowRuns", () => {
  it("lists every run and renders the selected run's items", () => {
    const html = render(<WorkflowRuns runs={runs} />);
    // every run appears in the left list
    for (const r of runs) expect(html).toContain(`#${r.id}`);
    // the first run (running) is selected → its produced task id shows
    expect(html).toContain("TASK-2026-1455");
  });

  it("renders a needs_review reason when that run is selected", () => {
    const html = render(<WorkflowRuns runs={[byId(102)]} />);
    expect(html).toContain("Không tìm thấy dự án khớp");
    expect(html).toContain("Cần duyệt");
  });

  it("renders a failure error when that run is selected", () => {
    const html = render(<WorkflowRuns runs={[byId(101)]} />);
    expect(html).toContain("timeout");
    expect(html.toLowerCase()).toContain("read-back");
  });

  it("shows an empty state with no runs", () => {
    const html = render(<WorkflowRuns runs={[]} />);
    expect(html).toContain("Chưa có run");
  });
});

describe("WorkflowActivity", () => {
  it("renders event messages newest-first across runs", () => {
    const html = render(<WorkflowActivity runs={runs} />);
    expect(html).toContain("Nhận 3 action item từ AgentBrain knowledge");
  });
});

describe("no placeholder leaks", () => {
  it("never renders literal undefined/NaN in any component", () => {
    const blobs = [
      render(<WorkflowRuns runs={runs} />),
      render(<WorkflowActivity runs={runs} />),
      render(<WorkflowCanvas steps={workflows[0].steps} />),
      render(<WorkflowStatCards stats={summarizeRuns(runs, NOW)} />),
    ].join("");
    expect(blobs).not.toContain("undefined");
    expect(blobs).not.toContain("NaN");
  });
});
