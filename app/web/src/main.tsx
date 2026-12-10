import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AppProviders } from "@/providers/app-providers";
import { ErrorBoundary } from "@/components/error-boundary";
import { applyTheme, getInitialTheme } from "@/lib/theme";
import App from "@/App";
import "./index.css";

applyTheme(getInitialTheme()); // before render → no theme flash

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AppProviders>
          <App />
        </AppProviders>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
