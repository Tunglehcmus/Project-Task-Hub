import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkflowAgentBrainSync } from "@/sections/workflows/components/workflow-agentbrain";

vi.mock("@/hooks/queries/use-workflows", () => ({
  useSyncAgentBrain: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useAgentBrainStream: () => ({
    running: false,
    run: vi.fn(),
    tasks: [],
    summary: null,
    log: "",
  }),
  useClearStagedItems: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useStagedItems: () => ({
    data: [
      {
        id: 1,
        title: "Soạn proposal Media Hub",
        note: "Cần duyệt trước khi tạo task",
        owner: "NTA",
        deadline: null,
      },
    ],
    refetch: vi.fn(),
  }),
}));

describe("WorkflowAgentBrainSync", () => {
  it("renders a persistent-session clear action for staged review items", () => {
    const html = renderToStaticMarkup(<WorkflowAgentBrainSync />);
    expect(html).toContain("Duyệt việc — đã chọn 1/1");
    expect(html).toContain("Bỏ chọn hết");
    expect(html).toContain("Xóa phiên");
  });
});
