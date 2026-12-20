import "./instrument";
import * as Sentry from "@sentry/react";
import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "next-themes";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import App from "./App.tsx";
import { CrashNotice } from "./CrashNotice";
import "./index.css";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" forcedTheme="light">
      <ConvexProvider client={convex}>
        <Sentry.ErrorBoundary fallback={<CrashNotice />}>
          <App />
        </Sentry.ErrorBoundary>
      </ConvexProvider>
    </ThemeProvider>
  </React.StrictMode>,
);

