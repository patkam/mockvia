import { Moon, Sun } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSite } from "./language";
import { chooseTheme, chosenTheme, type Theme } from "./theme";

const systemDark = () => matchMedia("(prefers-color-scheme: dark)");

function watchSystem(changed: () => void) {
  const system = systemDark();
  system.addEventListener("change", changed);
  return () => system.removeEventListener("change", changed);
}

export function ThemeSwitch() {
  const { text } = useSite();
  const [chosen, setChosen] = useState<Theme>();
  const system: Theme = useSyncExternalStore(
    watchSystem,
    () => (systemDark().matches ? "dark" : "light"),
    () => "light",
  );
  useEffect(() => setChosen(chosenTheme()), []);
  const opposite: Theme = (chosen ?? system) === "dark" ? "light" : "dark";
  const Icon = opposite === "light" ? Sun : Moon;
  const label = text.theme[opposite];
  const toggle = () => {
    const next = opposite === system ? undefined : opposite;
    chooseTheme(next);
    setChosen(next);
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggle}
      className="flex size-9 shrink-0 items-center justify-center rounded border border-line text-muted hover:bg-soft hover:text-ink"
    >
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}
