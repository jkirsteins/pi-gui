import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";

export interface ScriptedChatMessage {
  readonly role: string;
  readonly content: string;
}

export interface ScriptedChatRequest {
  readonly messages: readonly ScriptedChatMessage[];
  readonly toolNames: readonly string[];
  /** Each tool's parameter schema, by tool name. */
  readonly toolParameters: Readonly<Record<string, unknown>>;
  /** The session the request belongs to, as pi sends it (header or prompt cache key). */
  readonly sessionId?: string;
  readonly model?: string;
  readonly reasoningEffort?: string;
}

/**
 * One model reply: plain text (optionally cut off at the token limit), one or several tool calls
 * that pi runs before asking again, an HTTP error, or `hang`, which never answers (the
 * request stays pending until the server closes).
 */
export type ScriptedReply =
  | { readonly hang: true }
  | { readonly text: string; readonly finishReason?: "stop" | "length" }
  /** Text streamed in parts; the reply stops after the first part until `pause` resolves. */
  | { readonly chunks: readonly string[]; readonly pause: Promise<void> }
  /** A text answer sent as separate chunks, `intervalMs` apart, like a streaming model. */
  | {
      readonly stream: readonly string[];
      readonly intervalMs: number;
      readonly reasoning?: readonly string[];
      /** When set, the reply stays open after its last chunk until this settles. */
      readonly finish?: Promise<void>;
    }
  | {
      readonly tool: string;
      readonly args: Readonly<Record<string, unknown>>;
      readonly argumentChunkSize?: number;
      /** The reply stays open after its tool call until this settles. */
      readonly hold?: Promise<void>;
    }
  | {
      readonly tools: readonly {
        readonly tool: string;
        readonly args: Readonly<Record<string, unknown>>;
      }[];
      /** The reply stays open after its tool calls until this settles. */
      readonly hold?: Promise<void>;
    }
  | { readonly status: number; readonly error: string };

export interface ScriptedOpenAiServer {
  readonly baseUrl: string;
  readonly requests: readonly ScriptedChatRequest[];
  readonly pendingRequestCount: () => number;
  /** Chunks sent so far by `stream` replies. */
  readonly streamedChunkCount: () => number;
  readonly streamedReasoningChunkCount: () => number;
  readonly streamedToolArgumentChunkCount: () => number;
  /** Client connections to the server that are open now, including idle keep-alive ones. */
  readonly openConnectionCount: () => number;
  readonly close: () => Promise<void>;
}

/**
 * An OpenAI-compatible chat endpoint whose replies a test scripts from the request, so a
 * real pi agent loop runs real tools without a provider login.
 */
export async function startScriptedOpenAiServer(
  reply: (request: ScriptedChatRequest) => ScriptedReply | Promise<ScriptedReply>,
): Promise<ScriptedOpenAiServer> {
  const requests: ScriptedChatRequest[] = [];
  let calls = 0;
  let streamedChunks = 0;
  let reasoningChunks = 0;
  let toolArgumentChunks = 0;
  const pending = new Set<ServerResponse>();
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on("end", () => void answer().catch(() => undefined));
    async function answer(): Promise<void> {
      const payload = JSON.parse(body) as {
        messages?: { role: string; content: unknown }[];
        tools?: { function?: { name?: string; parameters?: unknown } }[];
        prompt_cache_key?: string;
        model?: string;
        reasoning_effort?: string;
      };
      const header = (name: string) => {
        const value = request.headers[name];
        return Array.isArray(value) ? value[0] : value;
      };
      const sessionId =
        header("x-session-id") ??
        header("session_id") ??
        header("x-session-affinity") ??
        payload.prompt_cache_key;
      const scripted: ScriptedChatRequest = {
        messages: (payload.messages ?? []).map((message) => ({
          role: message.role,
          content: contentText(message.content),
        })),
        toolNames: (payload.tools ?? []).flatMap((tool) =>
          tool.function?.name ? [tool.function.name] : [],
        ),
        toolParameters: Object.fromEntries(
          (payload.tools ?? []).flatMap((tool) =>
            tool.function?.name ? [[tool.function.name, tool.function.parameters]] : [],
          ),
        ),
        ...(sessionId ? { sessionId } : {}),
        ...(payload.model ? { model: payload.model } : {}),
        ...(payload.reasoning_effort ? { reasoningEffort: payload.reasoning_effort } : {}),
      };
      requests.push(scripted);
      const next = await reply(scripted);
      if ("hang" in next) {
        pending.add(response);
        response.on("close", () => pending.delete(response));
        return;
      }
      if ("status" in next) {
        response.writeHead(next.status, { "Content-Type": "application/json" });
        response.end(
          JSON.stringify({ error: { message: next.error, type: "invalid_request_error" } }),
        );
        return;
      }
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      const chunk = (delta: unknown, finishReason: string | null) =>
        response.write(
          `data: ${JSON.stringify({
            id: "scripted",
            object: "chat.completion.chunk",
            model: "scripted",
            choices: [{ index: 0, delta, finish_reason: finishReason }],
          })}\n\n`,
        );
      if ("stream" in next) {
        chunk({ role: "assistant", content: "" }, null);
        for (const piece of next.reasoning ?? []) {
          if (response.destroyed) return;
          chunk({ reasoning_content: piece }, null);
          reasoningChunks += 1;
        }
        for (const piece of next.stream) {
          if (response.destroyed) return;
          chunk({ content: piece }, null);
          streamedChunks += 1;
          await new Promise((resolve) => setTimeout(resolve, next.intervalMs));
        }
        await next.finish;
        chunk({}, "stop");
      } else if ("tool" in next && next.argumentChunkSize) {
        calls += 1;
        chunk(
          {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: `scripted-call-${calls}`,
                type: "function",
                function: { name: next.tool, arguments: "" },
              },
            ],
          },
          null,
        );
        const json = JSON.stringify(next.args);
        for (let i = 0; i < json.length; i += next.argumentChunkSize) {
          chunk(
            {
              tool_calls: [
                { index: 0, function: { arguments: json.slice(i, i + next.argumentChunkSize) } },
              ],
            },
            null,
          );
          toolArgumentChunks += 1;
        }
        await next.hold;
        chunk({}, "tool_calls");
      } else if ("tool" in next) {
        calls += 1;
        chunk(
          {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: `scripted-call-${calls}`,
                type: "function",
                function: { name: next.tool, arguments: JSON.stringify(next.args) },
              },
            ],
          },
          null,
        );
        await next.hold;
        chunk({}, "tool_calls");
      } else if ("tools" in next) {
        chunk(
          {
            role: "assistant",
            tool_calls: next.tools.map((call, index) => {
              calls += 1;
              return {
                index,
                id: `scripted-call-${calls}`,
                type: "function",
                function: { name: call.tool, arguments: JSON.stringify(call.args) },
              };
            }),
          },
          null,
        );
        await next.hold;
        chunk({}, "tool_calls");
      } else if ("chunks" in next) {
        const [first, ...rest] = next.chunks;
        chunk({ role: "assistant", content: first ?? "" }, null);
        await next.pause;
        for (const part of rest) chunk({ content: part }, null);
        chunk({}, "stop");
      } else {
        chunk({ role: "assistant", content: next.text }, null);
        chunk({}, next.finishReason ?? "stop");
      }
      response.end("data: [DONE]\n\n");
    }
  });
  const sockets = new Set<Socket>();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    requests,
    pendingRequestCount: () => pending.size,
    streamedChunkCount: () => streamedChunks,
    streamedReasoningChunkCount: () => reasoningChunks,
    streamedToolArgumentChunkCount: () => toolArgumentChunks,
    openConnectionCount: () => sockets.size,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part: unknown) => {
        const text = typeof part === "object" && part ? (part as { text?: unknown }).text : "";
        return typeof text === "string" ? text : "";
      })
      .join("");
  }
  return "";
}
