import { createContext, type ReactNode, useContext, useState } from "react";

export type Screen =
  | { name: "project" }
  | { name: "mocks" }
  | { name: "resources" }
  | { name: "mock"; draft: string }
  | { name: "import" }
  | { name: "drift"; mock?: string }
  | { name: "presets" }
  | { name: "record" }
  | { name: "log"; session?: string }
  | { name: "state" }
  | { name: "sessions" }
  | { name: "settings" };

export const localScreens: readonly Screen["name"][] = [
  "mock",
  "resources",
  "import",
  "drift",
  "record",
  "state",
];

interface Navigation {
  screen: Screen;
  go(screen: Screen): void;
}

const NavigationContext = createContext<Navigation | undefined>(undefined);

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [screen, go] = useState<Screen>({ name: "project" });
  return (
    <NavigationContext value={{ screen, go }}>{children}</NavigationContext>
  );
}

export function useNavigation(): Navigation {
  const navigation = useContext(NavigationContext);
  if (!navigation) throw new Error("no navigation");
  return navigation;
}
