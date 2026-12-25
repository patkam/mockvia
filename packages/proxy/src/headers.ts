export type HeaderPairs = [name: string, value: string][];

const ownedByConnection = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

export function headerOf(
  headers: Readonly<HeaderPairs>,
  wanted: string,
): string | undefined {
  return headers.find(([name]) => name.toLowerCase() === wanted)?.[1];
}

export function withoutHeaders(
  headers: Readonly<HeaderPairs>,
  dropped: Iterable<string>,
): HeaderPairs {
  const names = new Set(dropped);
  return headers.filter(([name]) => !names.has(name.toLowerCase()));
}

export function endToEnd(headers: Readonly<HeaderPairs>): HeaderPairs {
  const listed = headers
    .filter(([name]) => name.toLowerCase() === "connection")
    .flatMap(([, value]) => value.toLowerCase().split(","))
    .map((name) => name.trim());
  return withoutHeaders(headers, [...ownedByConnection, ...listed]);
}
