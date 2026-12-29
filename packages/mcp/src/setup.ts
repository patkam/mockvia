export const mcpClients = ["claude-desktop", "claude-code"] as const;

export type McpClient = (typeof mcpClients)[number];

export interface SetupOptions {
  client: McpClient;
  command: readonly string[];
  folder: string;
  isReadOnly: boolean;
  isWindows: boolean;
}

const serverName = "mockvia";

function quote(argument: string, isWindows: boolean): string {
  if (/^[\w./:@=-]+$/.test(argument)) return argument;
  if (isWindows) return `"${argument}"`;
  return `'${argument.replaceAll("'", "'\\''")}'`;
}

export function setupText({
  client,
  command,
  folder,
  isReadOnly,
  isWindows,
}: SetupOptions): string {
  const words = [
    ...command,
    "mcp",
    folder,
    ...(isReadOnly ? ["--read-only"] : []),
  ];
  if (client === "claude-code") {
    const line = words.map((word) => quote(word, isWindows)).join(" ");
    return `claude mcp add ${serverName} -- ${line}`;
  }
  const [program, ...args] = words;
  return JSON.stringify(
    { mcpServers: { [serverName]: { command: program, args } } },
    undefined,
    2,
  );
}
