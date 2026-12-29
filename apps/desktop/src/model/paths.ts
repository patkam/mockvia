export const pathsIn = (text: string) =>
  text
    .split(",")
    .map((path) => path.trim())
    .filter(Boolean);
