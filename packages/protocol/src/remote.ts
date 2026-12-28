export function isRemote(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

export function readServerUrl(text: string): string | undefined {
  const given = text.trim();
  if (!isRemote(given) || !URL.canParse(given)) return undefined;
  const { origin, pathname, search, hash, username, password } = new URL(given);
  if (`${search}${hash}${username}${password}` !== "") return undefined;
  return `${origin}${pathname}`.replace(/\/+$/, "");
}

export function sendsTokenInClear(url: string): boolean {
  const { protocol, hostname } = new URL(url);
  return (
    protocol === "http:" &&
    !/^(localhost|127(\.\d+){3}|\[::1\])$/.test(hostname)
  );
}
