import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePlatform } from "./platform.js";
import type { SavedProject, SavedState } from "./saved-state.js";
import { withName, withoutProject, withProject } from "./saved-state.js";

interface AppState {
  saved: SavedState;
  current: SavedProject | undefined;
  update(change: (state: SavedState) => SavedState): void;
  openProject(project: SavedProject): void;
  renameProject(path: string, name: string): void;
  removeProject(path: string): void;
}

const AppStateContext = createContext<AppState | undefined>(undefined);

export function AppStateProvider({
  initial,
  children,
}: {
  initial: SavedState;
  children: ReactNode;
}) {
  const platform = usePlatform();
  const [saved, setSaved] = useState(initial);
  const latest = useRef(initial);
  const update = useCallback(
    (change: (state: SavedState) => SavedState) => {
      const next = change(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      setSaved(next);
      void platform.saveState(next);
    },
    [platform],
  );
  const value = useMemo(
    (): AppState => ({
      saved,
      current: saved.projects.find(({ path }) => path === saved.current),
      update,
      openProject: (project) => update((state) => withProject(state, project)),
      renameProject: (path, name) =>
        update((state) => withName(state, { path, name })),
      removeProject: (path) => update((state) => withoutProject(state, path)),
    }),
    [saved, update],
  );
  return <AppStateContext value={value}>{children}</AppStateContext>;
}

export function useAppState(): AppState {
  const state = useContext(AppStateContext);
  if (!state) throw new Error("no app state");
  return state;
}
