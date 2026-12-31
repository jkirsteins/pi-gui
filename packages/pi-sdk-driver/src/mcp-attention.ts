import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionFactory,
} from "@earendil-works/pi-coding-agent";
import type { SessionRef, WorkspaceRef } from "@pi-gui/session-driver";

export const REQUEST_MCP_SERVER_TOOL = "request_mcp_server";
/** The custom message type of the note that tells the agent which MCP servers need the user. */
export const MCP_ATTENTION_MESSAGE = "pi-gui.mcp-attention";
export const NO_MCP_ATTENTION_TEXT = "No MCP server in this thread needs the user now.";

export interface McpUseRequest {
  readonly sessionRef: SessionRef;
  readonly toolName: string;
  readonly input: unknown;
}

/** `block` is the tool result the agent gets instead of running the call. */
export interface McpUseAnswer {
  readonly block?: string;
}

/** `text` is the request tool's result. */
export interface McpServerRequestAnswer {
  readonly text: string;
}

/** What the extension asks the app about the thread's MCP card. */
export interface McpAttentionHost {
  wait(request: McpUseRequest, signal: AbortSignal): Promise<McpUseAnswer>;
  hint(sessionRef: SessionRef): Promise<string | undefined>;
  request(
    request: { readonly sessionRef: SessionRef; readonly server: string },
    signal: AbortSignal,
  ): Promise<McpServerRequestAnswer>;
}

const STOPPED_TEXT = "The run was stopped.";

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((part: { type?: unknown; text?: unknown }) =>
      part.type === "text" && typeof part.text === "string" ? [part.text] : [],
    )
    .join("");
}

/**
 * Holds a tool call that names an MCP server needing the user until the thread's card settles it,
 * tells the agent in a note which servers need the user, and offers `request_mcp_server`.
 */
export function createMcpAttentionExtension(options: {
  readonly workspace: WorkspaceRef;
  readonly host: McpAttentionHost;
}): ExtensionFactory {
  const { workspace, host } = options;
  return (pi: ExtensionAPI) => {
    const refOf = (context: { sessionManager: { getSessionId(): string } }): SessionRef => ({
      workspaceId: workspace.workspaceId,
      sessionId: context.sessionManager.getSessionId(),
    });

    pi.registerTool({
      name: REQUEST_MCP_SERVER_TOOL,
      label: "Request MCP server",
      exposure: "model-only",
      description:
        "Ask the user to sign in to or reconnect an MCP server of this thread, so its tools become available. " +
        `A note of type ${MCP_ATTENTION_MESSAGE} in the conversation lists the servers that need the user, with their state and what they are for; ` +
        "the latest note is current. Call this tool when you need a tool of a listed server. " +
        "The call waits until the user signs in, reconnects or skips the server, then says which. " +
        "For a server that is not listed it returns at once with the current list.",
      parameters: {
        type: "object",
        properties: {
          server: { type: "string", description: "The MCP server's name, as the note gives it." },
        },
        required: ["server"],
        additionalProperties: false,
      } as never,
      async execute(
        _toolCallId: string,
        params: unknown,
        signal: AbortSignal | undefined,
        _onUpdate: unknown,
        context: ExtensionContext,
      ) {
        const server = String((params as { server?: unknown }).server ?? "");
        const abort = signal ?? new AbortController().signal;
        let text: string;
        try {
          text = (await host.request({ sessionRef: refOf(context), server }, abort)).text;
        } catch {
          text = abort.aborted
            ? STOPPED_TEXT
            : "The app could not ask the user about this MCP server.";
        }
        return { content: [{ type: "text" as const, text }], details: {} };
      },
    } as never);

    // A note at the start of a run, only when the list changed since the last note on this branch:
    // it joins the conversation, so the cached system prompt and tool list stay the same.
    pi.on("before_agent_start", async (_event, context) => {
      let current: string | undefined;
      try {
        current = await host.hint(refOf(context));
      } catch {
        return undefined;
      }
      let lastText: string | undefined;
      for (const entry of context.sessionManager.getBranch()) {
        if (entry.type === "custom_message" && entry.customType === MCP_ATTENTION_MESSAGE) {
          lastText = textOf(entry.content);
        }
      }
      if (current === undefined && (lastText === undefined || lastText === NO_MCP_ATTENTION_TEXT)) {
        return undefined;
      }
      const text = current ?? NO_MCP_ATTENTION_TEXT;
      if (text === lastText) return undefined;
      return { message: { customType: MCP_ATTENTION_MESSAGE, content: text, display: false } };
    });

    pi.on("tool_call", async (event, context) => {
      const tool = pi.getAllTools().find((candidate) => candidate.name === event.toolName);
      if (!event.toolName.startsWith("mcp__") && !tool?.reachesTools) return undefined;
      const signal = context.signal ?? new AbortController().signal;
      let answer: McpUseAnswer;
      try {
        answer = await host.wait(
          { sessionRef: refOf(context), toolName: event.toolName, input: event.input },
          signal,
        );
      } catch {
        return signal.aborted ? { block: true, reason: STOPPED_TEXT } : undefined;
      }
      return answer.block ? { block: true, reason: answer.block } : undefined;
    });
  };
}
