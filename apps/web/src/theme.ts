export const themeKey = "mockvia-theme";
const themes = ["light", "dark"] as const;
export type Theme = (typeof themes)[number];

export const themeScript = `try {
  const theme = localStorage.getItem(${JSON.stringify(themeKey)});
  if (${JSON.stringify(themes)}.includes(theme)) document.documentElement.dataset.theme = theme;
} catch {}`;

export const chosenTheme = (): Theme | undefined =>
  themes.find((theme) => theme === document.documentElement.dataset.theme);

export function chooseTheme(theme: Theme | undefined): void {
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  try {
    if (theme) localStorage.setItem(themeKey, theme);
    else localStorage.removeItem(themeKey);
  } catch {}
}
