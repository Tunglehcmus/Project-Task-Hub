import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

let role: "owner" | "member" = "owner";

vi.mock("../src/hooks/queries/use-sharing", () => ({
  useSharingSession: () => ({
    data: { role, principalId: role, user: { username: role } },
    isLoading: false,
    error: null,
  }),
}));

vi.mock("../src/sections/sharing/owner-sharing-page", () => ({
  OwnerSharingPage: () => <div data-testid="owner-sharing">Owner sharing hub</div>,
}));

vi.mock("../src/sections/sharing/shared-inbox-page", () => ({
  SharedInboxPage: () => <div data-testid="shared-inbox">Shared inbox</div>,
}));

vi.mock("../src/sections/sharing/shared-task-page", () => ({
  SharedTaskPage: () => <div>Shared task</div>,
}));

vi.mock("../src/sections/sharing/shared-layout", () => ({
  SharedLayout: () => <div data-testid="member-shell">Member shell</div>,
}));

import { AccessRoutes } from "../src/App";

const renderRoute = (path: string) => {
  const client = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AccessRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("sharing route shells", () => {
  beforeEach(() => {
    role = "owner";
  });

  it("keeps the owner workspace sidebar on /shared", () => {
    const html = renderRoute("/shared");
    expect(html).toContain("Task <span class=\"text-primary\">Board");
    expect(html).toContain("Owner sharing hub");
    expect(html).not.toContain("Member shell");
  });

  it("keeps members inside the isolated shared shell", () => {
    role = "member";
    const html = renderRoute("/shared");
    expect(html).toContain("Member shell");
    expect(html).not.toContain("Task <span class=\"text-primary\">Board");
  });
});
