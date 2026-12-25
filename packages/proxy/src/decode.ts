import { promisify } from "node:util";
import { brotliDecompress, gunzip, inflate, zstdDecompress } from "node:zlib";
import { type HeaderPairs, headerOf } from "./headers.js";

export const mostRecordedBytes = 2 * 1024 * 1024;

export type DecodeProblem = "binary" | "too-large";

const decoders: Readonly<
  Record<
    string,
    (bytes: Uint8Array, options: { maxOutputLength: number }) => Promise<Buffer>
  >
> = {
  gzip: promisify(gunzip),
  "x-gzip": promisify(gunzip),
  deflate: promisify(inflate),
  br: promisify(brotliDecompress),
  zstd: promisify(zstdDecompress),
};

export function charsetOf(type: string): string | undefined {
  return /;\s*charset="?([^";\s]+)/i.exec(type)?.[1];
}

async function decompress(
  bytes: Uint8Array,
  encodings: string,
): Promise<Uint8Array> {
  let plain = bytes;
  for (const name of encodings.toLowerCase().split(",").reverse()) {
    const encoding = name.trim();
    if (encoding === "" || encoding === "identity") continue;
    const decode = decoders[encoding];
    if (!decode) throw new Error(`unknown encoding ${encoding}`);
    plain = await decode(plain, { maxOutputLength: mostRecordedBytes });
  }
  return plain;
}

export async function decodeBody(
  bytes: Uint8Array,
  headers: Readonly<HeaderPairs>,
): Promise<{ text: string } | { problem: DecodeProblem }> {
  if (bytes.byteLength === 0) return { text: "" };
  if (bytes.byteLength > mostRecordedBytes) return { problem: "too-large" };
  try {
    const plain = await decompress(
      bytes,
      headerOf(headers, "content-encoding") ?? "",
    );
    const charset = charsetOf(headerOf(headers, "content-type") ?? "");
    const text = new TextDecoder(charset, { fatal: true }).decode(plain);
    return text.includes("\0") ? { problem: "binary" } : { text };
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return {
      problem: code === "ERR_BUFFER_TOO_LARGE" ? "too-large" : "binary",
    };
  }
}
