import { lazy, Suspense } from "react";
import { Routes, Route, Outlet, Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Sidebar } from "@/sections/shell/sidebar";
import { Topbar } from "@/sections/shell/topbar";
import { BoardPage } from "@/sections/board/board-page";
import { ProjectsPage } from "@/sections/master/projects-page";
import { PeoplePage } from "@/sections/master/people-page";
import { DepartmentsPage } from "@/sections/master/departments-page";
import { LabelsPage } from "@/sections/master/labels-page";
import { SettingsPage } from "@/sections/master/settings";
import { WorkflowsPage } from "@/sections/workflows/workflows-page";
import { WorkflowDetailPage } from "@/sections/workflows/workflow-detail-page";
import { AuthGate } from "@/sections/auth/auth-gate";
import { useSharingSession } from "@/hooks/queries/use-sharing";
import { SharedLayout } from "@/sections/sharing/shared-layout";
import { SharedInboxPage } from "@/sections/sharing/shared-inbox-page";
import { SharedTaskPage } from "@/sections/sharing/shared-task-page";
import { OwnerSharingPage } from "@/sections/sharing/owner-sharing-page";

// Guide pulls in mermaid (~heavy) — load it only when the tab is opened.
const GuidePage = lazy(() => import("@/sections/guide/guide"));

function Layout() {
  return (
    <div className="fixed inset-0 flex overflow-hidden bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5">
          <div className="h-full min-h-0 w-full min-w-0">
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                  <Loader2 className="animate-spin" size={18} /> Đang tải…
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}

export function AccessRoutes() {
  const { data: session, isLoading, error } = useSharingSession();
  if (isLoading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-muted-foreground">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="animate-spin" size={18} /> Đang kiểm tra quyền truy cập…
        </div>
      </div>
    );
  }
  if (error || !session) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background p-4">
        <div className="max-w-md rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {(error as Error | undefined)?.message ?? "Không đọc được quyền truy cập"}
        </div>
      </div>
    );
  }

  if (session.role === "member") {
    return (
      <Routes>
        <Route path="shared" element={<SharedLayout />}>
          <Route index element={<SharedInboxPage />} />
          <Route path="tasks/:id" element={<SharedTaskPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/shared" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<BoardPage />} />
        <Route path="workflows" element={<WorkflowsPage />} />
        <Route path="workflows/:slug" element={<WorkflowDetailPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="people" element={<PeoplePage />} />
        <Route path="departments" element={<DepartmentsPage />} />
        <Route path="labels" element={<LabelsPage />} />
        <Route path="shared" element={<OwnerSharingPage />} />
        <Route path="shared/inbox" element={<SharedInboxPage ownerMode />} />
        <Route path="shared/tasks/:id" element={<SharedTaskPage />} />
        <Route path="guide" element={<GuidePage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthGate>
      <AccessRoutes />
    </AuthGate>
  );
}
