export const isWhole = (text: string, least: number, most: number) =>
  text.trim() === "" ||
  (/^-?\d+$/.test(text.trim()) &&
    Number(text) >= least &&
    Number(text) <= most);

export const numberOf = (text: string): number | undefined =>
  text.trim() === "" ? undefined : Number(text);

export const isStatus = (text: string) => isWhole(text, 200, 599);
export const isDelay = (text: string) => isWhole(text, 0, 2 ** 31 - 1);
export const isOrder = (text: string) =>
  isWhole(text, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
