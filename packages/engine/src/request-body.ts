import type { IncomingMessage } from "node:http";

export class RequestBody {
  readonly #chunks: Uint8Array[] = [];
  readonly #rest: AsyncIterator<Uint8Array>;
  readonly #mostKept: number;
  #size = 0;
  #ended = false;

  private constructor(stream: IncomingMessage, mostKept: number) {
    this.#rest = (stream as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
    this.#mostKept = mostKept;
  }

  static async start(
    stream: IncomingMessage,
    mostKept: number,
  ): Promise<RequestBody> {
    const body = new RequestBody(stream, mostKept);
    while (!body.#ended && body.#size < mostKept) {
      const chunk = await body.#next();
      if (chunk) body.#chunks.push(chunk);
    }
    return body;
  }

  get bytes(): Uint8Array {
    return Buffer.concat(this.#chunks).subarray(0, this.#mostKept);
  }

  get size(): number {
    return this.#size;
  }

  get toSend(): Uint8Array | AsyncIterable<Uint8Array> {
    return this.#ended ? Buffer.concat(this.#chunks) : this.#all();
  }

  async drain(): Promise<void> {
    while (!this.#ended) await this.#next();
  }

  async #next(): Promise<Uint8Array | undefined> {
    const { done, value } = await this.#rest.next();
    if (done) {
      this.#ended = true;
      return undefined;
    }
    this.#size += value.byteLength;
    return value;
  }

  async *#all(): AsyncGenerator<Uint8Array> {
    yield* this.#chunks;
    while (!this.#ended) {
      const chunk = await this.#next();
      if (chunk) yield chunk;
    }
  }
}
