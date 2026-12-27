import { DISCOVERY_GLOBALS } from "@earendil-works/pi-codemode/discovery";
import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionFactory,
} from "@earendil-works/pi-coding-agent";
import type { SessionRef, WorkspaceRef } from "@pi-gui/session-driver";

export const REQUEST_MCP_SERVER_TOOL = "request_mcp_server";

export interface McpUseRequest {
  readonly sessionRef: SessionRef;
  readonly toolName: string;
  readonly input: unknown;
}

/** `block` is the tool result the agent gets instead of running the call. */
export interface McpUseAnswer {
  readonly block?: string;
}

/** `text` is the request tool's result; `more` says whether open rows are left in the thread. */
export interface McpServerRequestAnswer {
  readonly text: string;
  readonly more: boolean;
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

/**
 * Holds a tool call that names an MCP server needing the user until the thread's card settles it,
 * adds a hint about such servers to search results, and offers `request_mcp_server`.
 */
export function createMcpAttentionExtension(options: {
  readonly workspace: WorkspaceRef;
  readonly host: McpAttentionHost;
}): ExtensionFactory {
  const { workspace, host } = options;
  return (pi: ExtensionAPI) => {
    const setRequestTool = (on: boolean) => {
      const active = pi.getActiveTools();
      const has = active.includes(REQUEST_MCP_SERVER_TOOL);
      if (on && !has) pi.setActiveTools([...active, REQUEST_MCP_SERVER_TOOL]);
      if (!on && has) {
        pi.setActiveTools(active.filter((name) => name !== REQUEST_MCP_SERVER_TOOL));
      }
    };
    const refOf = (context: { sessionManager: { getSessionId(): string } }): SessionRef => ({
      workspaceId: workspace.workspaceId,
      sessionId: context.sessionManager.getSessionId(),
    });

    pi.registerTool({
      name: REQUEST_MCP_SERVER_TOOL,
      label: "Request MCP server",
      description:
        "Ask the user to sign in to or reconnect an MCP server that needs attention, so its tools become available. Use it only for a server a search result listed as needing attention.",
      parameters: {
        type: "object",
        properties: {
          server: { type: "string", description: "The MCP server's name, as the list gave it." },
        },
        required: ["server"],
        additionalProperties: false,
      } as never,
      defaultActive: false,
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
          const answer = await host.request({ sessionRef: refOf(context), server }, abort);
          if (!answer.more) setRequestTool(false);
          text = answer.text;
        } catch {
          text = abort.aborted
            ? STOPPED_TEXT
            : "The app could not ask the user about this MCP server.";
        }
        return { content: [{ type: "text" as const, text }], details: {} };
      },
    } as never);

    pi.on("before_agent_start", () => {
      setRequestTool(false);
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

    pi.on("tool_result", async (event, context) => {
      const tool = pi.getAllTools().find((candidate) => candidate.name === event.toolName);
      if (!searchesTools(tool, event.toolName, event.input as Record<string, unknown>)) {
        if (
          event.toolName !== REQUEST_MCP_SERVER_TOOL &&
          pi.getActiveTools().includes(REQUEST_MCP_SERVER_TOOL)
        ) {
          let stillOpen: string | undefined = "open";
          try {
            stillOpen = await host.hint(refOf(context));
          } catch {
            stillOpen = "open";
          }
          if (!stillOpen) setRequestTool(false);
        }
        return undefined;
      }
      let hint: string | undefined;
      try {
        hint = await host.hint(refOf(context));
      } catch {
        hint = undefined;
      }
      if (!hint) {
        setRequestTool(false);
        return undefined;
      }
      setRequestTool(true);
      return { content: [...event.content, { type: "text" as const, text: `\n\n${hint}` }] };
    });
  };
}

const DISCOVERY_CALL = new RegExp(`\\b(?:${DISCOVERY_GLOBALS.join("|")})\\b`);

// pi's codemode tool reports no reach since 1.12, so a searching script is found by its source.
function searchesTools(
  tool:
    { reachesTools?: (input: Record<string, unknown>) => "all" | readonly string[] } | undefined,
  toolName: string,
  input: Record<string, unknown>,
): boolean {
  if (tool?.reachesTools?.(input) === "all") return true;
  return (
    toolName === "codemode" && typeof input.code === "string" && DISCOVERY_CALL.test(input.code)
  );
}
