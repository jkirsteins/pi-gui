import type { AgentSession } from "@earendil-works/pi-coding-agent";

/** Codex reports response headers only over SSE; pi's default transport tries WebSocket first. */
export function useSseTransport(session: AgentSession): void {
  session.agent.transport = "sse";
}
