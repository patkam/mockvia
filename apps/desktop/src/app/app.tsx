import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { DraftsProvider } from "../features/mocks/drafts.js";
import { AppStateProvider } from "./app-state.js";
import { DriftWatch } from "./drift-watch.js";
import { EngineProvider } from "./engine.js";
import { Layout } from "./layout.js";
import { NavigationProvider } from "./navigation.js";
import { type Platform, PlatformContext } from "./platform.js";
import { ProjectWatch } from "./project-watch.js";
import type { SavedState } from "./saved-state.js";

export function App({
  platform,
  saved,
}: {
  platform: Platform;
  saved: SavedState;
}) {
  const [queries] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            networkMode: "always",
            refetchOnReconnect: false,
          },
          mutations: { networkMode: "always" },
        },
      }),
  );
  return (
    <PlatformContext value={platform}>
      <QueryClientProvider client={queries}>
        <AppStateProvider initial={saved}>
          <EngineProvider>
            <DraftsProvider>
              <NavigationProvider>
                <ProjectWatch />
                <DriftWatch />
                <Layout />
              </NavigationProvider>
            </DraftsProvider>
          </EngineProvider>
        </AppStateProvider>
      </QueryClientProvider>
    </PlatformContext>
  );
}
