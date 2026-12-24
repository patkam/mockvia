export interface Diagnostic {
  message: string;
  file: string;
  line?: number;
  column?: number;
}

export class MockviaError extends Error {
  readonly diagnostics: readonly Diagnostic[];

  constructor(diagnostics: readonly Diagnostic[]) {
    super(diagnostics.map(formatDiagnostic).join("\n"));
    this.name = "MockviaError";
    this.diagnostics = diagnostics;
  }
}

export function formatDiagnostic({
  file,
  line,
  column = 1,
  message,
}: Diagnostic): string {
  const place = line === undefined ? file : `${file}:${line}:${column}`;
  return `${place} ${message}`;
}
