import { isRemote } from "@mockvia/protocol";
import { Component, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/button.js";
import { EmptyCard } from "../components/ui/card.js";
import { DriftPage } from "../features/drift/drift-page.js";
import { ImportPage } from "../features/import/import-page.js";
import { LogPage } from "../features/log/log-page.js";
import { MockPage } from "../features/mocks/mock-page.js";
import { MocksPage } from "../features/mocks/mocks-page.js";
import { PresetsPage } from "../features/presets/presets-page.js";
import { CreateProjectProvider } from "../features/projects/create-project-dialog.js";
import { OpenProjectProvider } from "../features/projects/open-project.js";
import { ProjectPage } from "../features/projects/project-page.js";
import { ProjectStatePage } from "../features/projects/project-state.js";
import { WelcomePage } from "../features/projects/welcome-page.js";
import { RecordPage } from "../features/record/record-page.js";
import { ResourcesPage } from "../features/resources/resources-page.js";
import { ConnectServerProvider } from "../features/servers/connect-server.js";
import { ServerMocksPage } from "../features/servers/server-mocks-page.js";
import { ServerPage } from "../features/servers/server-page.js";
import { SessionsPage } from "../features/sessions/sessions-page.js";
import { SettingsPage } from "../features/settings/settings-page.js";
import { StatePage } from "../features/state/state-page.js";
import { useAppState } from "./app-state.js";
import { useEngine } from "./engine.js";
import { FailureProvider } from "./failures.js";
import { type Screen, useNavigation } from "./navigation.js";
import { Sidebar } from "./sidebar.js";
import { StatusBar } from "./status-bar.js";

function ProjectScreen({ screen }: { screen: Screen }) {
  switch (screen.name) {
    case "project":
      return <ProjectPage />;
    case "mocks":
      return <MocksPage />;
    case "resources":
      return <ResourcesPage />;
    case "mock":
      return <MockPage key={screen.draft} id={screen.draft} />;
    case "import":
      return <ImportPage />;
    case "drift":
      return <DriftPage key={screen.mock} mock={screen.mock} />;
    case "presets":
      return <PresetsPage />;
    case "record":
      return <RecordPage />;
    case "log":
      return <LogPage session={screen.session} />;
    case "state":
      return <StatePage />;
    case "sessions":
      return <SessionsPage />;
    case "settings":
      return <SettingsPage inProject />;
  }
}

function ServerScreen({ screen }: { screen: Screen }) {
  switch (screen.name) {
    case "mocks":
      return <ServerMocksPage />;
    case "presets":
      return <PresetsPage />;
    case "log":
      return <LogPage session={screen.session} />;
    case "sessions":
      return <SessionsPage />;
    default:
      return <ServerPage />;
  }
}

function EngineFailed() {
  const { t } = useTranslation(["layout", "common"]);
  const { retry } = useEngine();
  return (
    <EmptyCard
      title={t("engineFailed")}
      actions={
        <Button look="primary" onClick={retry}>
          {t("common:tryAgain")}
        </Button>
      }
    >
      {t("engineFailedHelp")}
    </EmptyCard>
  );
}

function CurrentScreen() {
  const { status } = useEngine();
  const { screen } = useNavigation();
  const { current } = useAppState();
  if (status.phase === "failed") return <EngineFailed />;
  const isLocal = current !== undefined && !isRemote(current.path);
  if (screen.name === "settings" && !isLocal) return <SettingsPage />;
  if (!current) return <WelcomePage />;
  return (
    <ProjectStatePage key={current.path} path={current.path}>
      {isRemote(current.path) ? (
        <ServerScreen screen={screen} />
      ) : (
        <ProjectScreen screen={screen} />
      )}
    </ProjectStatePage>
  );
}

function BrokenPage({ error }: { error: Error }) {
  const { t } = useTranslation("errors");
  return (
    <EmptyCard title={t("page")}>
      {t("internal", { detail: error.message })}
    </EmptyCard>
  );
}

class PageBoundary extends Component<
  { children: ReactNode },
  { error?: Error }
> {
  override state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    const { error } = this.state;
    return error ? <BrokenPage error={error} /> : this.props.children;
  }
}

export function Layout() {
  const { screen } = useNavigation();
  return (
    <FailureProvider>
      <CreateProjectProvider>
        <OpenProjectProvider>
          <ConnectServerProvider>
            <div className="flex h-full flex-col">
              <div className="flex min-h-0 flex-1">
                <Sidebar />
                <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-4.5 pt-3.5 pb-5">
                  <PageBoundary key={screen.name}>
                    <CurrentScreen />
                  </PageBoundary>
                </main>
              </div>
              <StatusBar />
            </div>
          </ConnectServerProvider>
        </OpenProjectProvider>
      </CreateProjectProvider>
    </FailureProvider>
  );
}
