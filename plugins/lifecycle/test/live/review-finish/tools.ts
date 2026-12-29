// The host side of the live check: the desktop's thread tools, which only record what was sent.
import { appendFileSync } from "node:fs";

const str = { type: "string" };

export default (pi: any) => {
  const tool = (name: string, description: string, properties: any, reply: string) =>
    pi.registerTool({
      name,
      label: name,
      description,
      parameters: { type: "object", properties, required: Object.keys(properties) },
      execute: async (_id: string, params: any) => {
        appendFileSync(process.env.LIVE_LOG!, `${JSON.stringify({ tool: name, params })}\n`);
        return { content: [{ type: "text", text: reply }], details: {} };
      },
    });
  tool(
    "send_message_to_thread",
    "Send a follow-up message to an existing pi-gui thread.",
    { thread_id: str, message: str },
    "Delivered.",
  );
  tool(
    "list_threads",
    "List pi-gui threads in the current project and parent thread.",
    {},
    process.env.LIVE_THREADS!,
  );
  tool(
    "create_child_thread",
    "Start a separate pi-gui child thread.",
    { prompt: str },
    "Created child thread: Implementer: Add widgets\nchildThreadId: implementer-1\nchildSessionId: implementer-session\ninitialPrompt: running",
  );
};
