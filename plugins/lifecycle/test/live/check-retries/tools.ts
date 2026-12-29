import { appendFileSync } from "node:fs";
const log = (r: unknown) => appendFileSync(process.env.LIVE_LOG!, JSON.stringify(r) + "\n");
const str = { type: "string" };
const tool = (
  pi: any,
  name: string,
  description: string,
  properties: any,
  required: string[],
  reply: string,
) =>
  pi.registerTool({
    name,
    label: name,
    description,
    parameters: { type: "object", properties, required },
    execute: async (_id: string, params: any) => {
      log({ tool: name, params });
      return { content: [{ type: "text", text: reply }], details: {} };
    },
  });
export default (pi: any) => {
  tool(
    pi,
    "send_message_to_thread",
    "Send a follow-up message to an existing pi-gui thread.",
    { thread_id: str, message: str },
    ["thread_id", "message"],
    "Delivered.",
  );
  tool(
    pi,
    "list_threads",
    "List pi-gui threads in the current project and parent thread.",
    {},
    [],
    process.env.LIVE_THREADS!,
  );
  tool(
    pi,
    "create_scheduled_task",
    "Create a scheduled task.",
    {
      title: str,
      instruction: str,
      repeat: str,
      every_minutes: { type: "number" },
      session_id: str,
    },
    ["title", "instruction", "repeat"],
    "Created scheduled task st-1.",
  );
  tool(
    pi,
    "update_scheduled_task",
    "Update a scheduled task.",
    { task_id: str, status: str, every_minutes: { type: "number" } },
    ["task_id"],
    "Updated.",
  );
  tool(
    pi,
    "list_scheduled_tasks",
    "List scheduled tasks.",
    {},
    [],
    "st-1: Babysit the pull request, every 10 minutes, active, this thread",
  );
  tool(
    pi,
    "stop_child_thread",
    "Stop a direct child thread whose work must end now.",
    { thread_id: str, reason: str },
    ["thread_id", "reason"],
    "Stopped.",
  );
  tool(
    pi,
    "create_child_thread",
    "Start a separate pi-gui child thread.",
    { prompt: str },
    ["prompt"],
    "Started child thread bab-1.",
  );
};
