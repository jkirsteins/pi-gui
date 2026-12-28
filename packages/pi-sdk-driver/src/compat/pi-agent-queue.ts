import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { messageIdOf } from "./pi-message-id.js";

/**
 * The ids of the messages pi's agent still holds. pi's session list keeps a message until its
 * start event, after the agent has already taken it. The queues are private in pi.
 */
export function queuedMessageIds(session: AgentSession): ReadonlySet<string> {
  const agent = session.agent as unknown as Record<string, { messages?: unknown } | undefined>;
  const ids = new Set<string>();
  for (const name of ["steeringQueue", "followUpQueue"]) {
    const messages = agent[name]?.messages;
    if (!Array.isArray(messages)) throw new Error(`pi's agent has no ${name}.messages.`);
    for (const message of messages) {
      const id = messageIdOf(message);
      if (id !== undefined) ids.add(id);
    }
  }
  return ids;
}
