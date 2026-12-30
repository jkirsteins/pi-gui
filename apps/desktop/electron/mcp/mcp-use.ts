import { mcpNamespace } from "./bundled-mcp-servers";

/** Whether a tool call names the server: one of its tools, or a word of the input holding its namespace. */
export function callNamesServer(server: string, toolName: string, input: unknown): boolean {
  const namespace = mcpNamespace(server).toLowerCase();
  if (toolName.toLowerCase().startsWith(`mcp__${namespace}__`)) return true;
  const text = (JSON.stringify(input) ?? "").toLowerCase().replace(/-/g, "_");
  return text.split(/[^a-z0-9_]+/).some((word) => word.includes(namespace));
}

const HINT_DESCRIPTION_LIMIT = 250;

function firstLine(description: string | undefined): string | undefined {
  const line = description
    ?.split("\n")
    .map((part) => part.trim())
    .find((part) => part !== "");
  if (!line) return undefined;
  return line.length > HINT_DESCRIPTION_LIMIT
    ? `${line.slice(0, HINT_DESCRIPTION_LIMIT)}...`
    : line;
}

/** Matches the driver's note for an empty list, so the agent reads one wording. */
export const NO_MCP_ATTENTION_TEXT = "No MCP server in this thread needs the user now.";

/** What the agent's note says about the servers that need the user. */
export function mcpAttentionHint(
  servers: readonly {
    readonly name: string;
    readonly kind: "needs-auth" | "failed";
    readonly description?: string;
  }[],
): string | undefined {
  if (servers.length === 0) return undefined;
  return [
    "MCP servers in this thread need the user before their tools can be found or called:",
    ...servers.map((server) => {
      const state = server.kind === "needs-auth" ? "needs sign-in" : "failed to connect";
      const description = firstLine(server.description);
      return `- ${server.name} (${state})${description ? `: ${description}` : ""}`;
    }),
    "If you need one of them, call request_mcp_server with its name. The user is asked to sign in or reconnect it, and the call returns once it is ready or skipped.",
  ].join("\n");
}
