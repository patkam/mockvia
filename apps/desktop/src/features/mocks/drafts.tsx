import type { MockFile } from "@mockvia/schema";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { useNavigation } from "../../app/navigation.js";
import { useProject } from "../../app/project.js";
import type { TestRequest } from "../../model/changes.js";
import { isUnsaved, type MockDraft } from "../../model/draft.js";
import { newKey } from "../../model/rows.js";

export interface Selection {
  type: "matcher" | "response";
  key: number;
}

export interface OpenMock {
  draft: MockDraft;
  selection?: Selection | undefined;
  request?: TestRequest | undefined;
}

type OpenMocks = Readonly<Record<string, OpenMock>>;

interface Drafts {
  all: Readonly<Record<string, OpenMocks>>;
  change(path: string, change: (mocks: OpenMocks) => OpenMocks): void;
}

const none: OpenMocks = {};
const DraftsContext = createContext<Drafts | undefined>(undefined);

export function DraftsProvider({ children }: { children: ReactNode }) {
  const [all, setAll] = useState<Drafts["all"]>({});
  const change = useCallback<Drafts["change"]>(
    (path, changeMocks) =>
      setAll((before) => ({
        ...before,
        [path]: changeMocks(before[path] ?? none),
      })),
    [],
  );
  const drafts = useMemo(() => ({ all, change }), [all, change]);
  return <DraftsContext value={drafts}>{children}</DraftsContext>;
}

function useAllDrafts(): Drafts {
  const drafts = useContext(DraftsContext);
  if (!drafts) throw new Error("no drafts provider");
  return drafts;
}

export function useUnsavedCount(path: string): number {
  const mocks = useAllDrafts().all[path];
  return useMemo(
    () =>
      Object.values(mocks ?? none).filter(({ draft }) => isUnsaved(draft))
        .length,
    [mocks],
  );
}

export function useDrafts() {
  const { path, mocks } = useProject();
  const { all, change } = useAllDrafts();
  const { go } = useNavigation();
  const open = all[path] ?? none;
  const set = (id: string, mock: OpenMock) =>
    change(path, (before) => ({ ...before, [id]: mock }));
  return {
    open,
    set,
    drop: (id: string) => change(path, ({ [id]: _dropped, ...rest }) => rest),
    rename: (from: string, to: string, base: MockFile) =>
      change(path, (before) => {
        const { [from]: moved, ...rest } = before;
        if (!moved) return before;
        const draft = { ...moved.draft, id: to, autoId: false, base };
        return { ...rest, [to]: { ...moved, draft } };
      }),
    openNew: (draft: MockDraft, extra: Omit<OpenMock, "draft"> = {}) => {
      const id = `*${newKey()}`;
      set(id, { draft, ...extra });
      go({ name: "mock", draft: id });
    },
    takenIds: [
      ...mocks.map(({ id }) => id),
      ...Object.values(open)
        .filter(({ draft }) => !draft.base)
        .map(({ draft }) => draft.id),
    ],
  };
}
