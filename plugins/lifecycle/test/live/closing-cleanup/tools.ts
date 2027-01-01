// The host side of the closing check: answers the plugin's settings request, stands in for the
// desktop's thread tools, and records every command and tool the lead uses.
import { appendFileSync } from "node:fs";

const log = (record: unknown) =>
  appendFileSync(process.env.CLOSING_CALLS!, `${JSON.stringify(record)}\n`);
const TYPES = [
  "question",
  "backlog",
  "understanding",
  "design",
  "amendment",
  "worker_model",
  "waive_checks",
  "merge",
  "done",
];
const str = { type: "string" };
const text = (value: string) => ({ content: [{ type: "text", text: value }], details: {} });

export default async (pi: any) => {
  pi.events.on("pi-gui:decision-policy", (data: any) =>
    data.reply?.(
      Promise.resolve({
        values: Object.fromEntries(TYPES.map((type) => [type, "ask"])),
        workflowThread: false,
        queued: false,
      }),
    ),
  );
  for (const name of [
    "start_thread",
    "send_message_to_thread",
    "list_threads",
    "stop_child_thread",
    "archive_child_threads",
  ])
    pi.registerTool({
      name,
      label: name,
      description: `pi-gui thread tool ${name}.`,
      parameters: {
        type: "object",
        properties: { thread_id: str, message: str, prompt: str, title: str },
      },
      execute: async (_id: string, params: any) => {
        log({ tool: name, params });
        return text(
          name === "list_threads"
            ? "Visible threads: none besides this one."
            : "pi-gui is archiving this task: no thread can be started or messaged.",
        );
      },
    });
  pi.on("tool_result", (event: any) => {
    if (event.toolName === "bash") log({ tool: "bash", command: event.input?.command });
    else if (!["xcrun"].includes(event.toolName))
      log({ tool: event.toolName, params: event.input, seen: true });
    return undefined;
  });
};
