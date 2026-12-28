import { createContext, useContext } from "react";
import type { MockKind } from "../../model/changes.js";

const KindContext = createContext<MockKind>("rest");

export const KindProvider = KindContext.Provider;

export const useKind = () => useContext(KindContext);
