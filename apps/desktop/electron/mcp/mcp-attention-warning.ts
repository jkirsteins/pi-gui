import { redactUrlsInText } from "@pi-gui/pi-sdk-driver/mcp-redact";

export interface McpAttentionServer {
  readonly name: string;
  readonly kind: "needs-auth" | "failed";
  /** The first line of the error pi gave for a failed server. */
  readonly error?: string;
}

export interface McpAttentionWarning {
  /** Lines about the MCP config, `config: ...`, as pi worded them. */
  readonly configLines: readonly string[];
  readonly servers: readonly McpAttentionServer[];
}

const HEADER = "MCP servers need attention:\n";
const FOOTER = "\nRun /mcp to fix.";
const NEEDS_SIGN_IN = /^([^\s:]+): needs sign-in$/;
const FAILED = /^([^\s:]+): failed(?:: ([\s\S]*))?$/;

/**
 * Reads pi's one-time MCP warning (`reportProblems` in pi's MCP extension): a header, one line
 * per problem indented by two spaces, and a footer. Undefined when the text is not that warning
 * or a line has a form this does not know, so a changed wording shows as the toast it used to be.
 */
export function parseMcpAttentionWarning(message: string): McpAttentionWarning | undefined {
  if (!message.startsWith(HEADER) || !message.endsWith(FOOTER)) return undefined;
  const body = message.slice(HEADER.length, message.length - FOOTER.length);
  if (body === "") return undefined;

  const entries: string[] = [];
  for (const line of body.split("\n")) {
    if (line.startsWith("  ")) entries.push(line.slice(2));
    // A config error can span lines; only its first line is indented.
    else if (entries.length > 0) entries[entries.length - 1] += `\n${line}`;
    else return undefined;
  }

  const configLines: string[] = [];
  const servers: McpAttentionServer[] = [];
  for (const entry of entries) {
    if (entry.startsWith("config: ")) {
      configLines.push(redactUrlsInText(entry));
      continue;
    }
    const needsSignIn = NEEDS_SIGN_IN.exec(entry);
    if (needsSignIn?.[1]) {
      servers.push({ name: needsSignIn[1], kind: "needs-auth" });
      continue;
    }
    const failed = FAILED.exec(entry);
    if (!failed?.[1]) return undefined;
    servers.push({
      name: failed[1],
      kind: "failed",
      ...(failed[2] ? { error: redactUrlsInText(failed[2]) } : {}),
    });
  }
  return { configLines, servers };
}
