import type { EngineConnection } from "@mockvia/protocol";
import { createContext, useContext } from "react";
import type { Theme } from "./saved-state.js";

export interface ProjectNotification {
  title: string;
  body: string;
  path: string;
}

export interface Platform {
  connectEngine(): Promise<EngineConnection>;
  loadState(): Promise<unknown>;
  saveState(state: unknown): Promise<void>;
  pickFolder(title: string): Promise<string | undefined>;
  pickFile(title: string): Promise<string | undefined>;
  pickSaveFile(name: string): Promise<string | undefined>;
  showInFolder(path: string): Promise<void>;
  readToken(server: string): Promise<string | null>;
  saveToken(server: string, token: string): Promise<void>;
  deleteToken(server: string): Promise<void>;
  setTitle(title: string): Promise<void>;
  setTheme(theme: Theme): Promise<void>;
  notify(notification: ProjectNotification): void;
  onNotificationClick(open: (path: string) => void): () => void;
}

export const PlatformContext = createContext<Platform | undefined>(undefined);

export function usePlatform(): Platform {
  const platform = useContext(PlatformContext);
  if (!platform) throw new Error("no platform");
  return platform;
}
