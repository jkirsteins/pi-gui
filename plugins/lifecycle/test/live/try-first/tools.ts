// The host side of the live check: the desktop's thread tools, which only record what was sent,
// and the user on a question card.
import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, sep } from "node:path";

const str = { type: "string" };
const DECISIONS = [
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
const log = (record: unknown) =>
  appendFileSync(process.env.LIVE_LOG!, `${JSON.stringify(record)}\n`);

export default (pi: any) => {
  const tool = (name: string, description: string, properties: any, reply: string) =>
    pi.registerTool({
      name,
      label: name,
      description,
      parameters: { type: "object", properties, required: Object.keys(properties) },
      execute: async (_id: string, params: any) => {
        log({ tool: name, params });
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
    "Start a separate pi-gui child thread for a delegated investigation or implementation task. A child whose prompt has no Role: header is archived once its report reaches you. For more work, start a new child thread.",
    { prompt: str },
    "Created child thread.\nchildThreadId: child-9\nchildSessionId: child-9-session\ninitialPrompt: running",
  );
  tool(
    "stop_child_thread",
    "Stop a direct child thread whose work must end now: its run ends and its queued messages are dropped. A stopped worker can be sent a message later.",
    { thread_id: str, reason: str },
    "Stopped.",
  );
  // Merge can be the lead's to decide, as in the desktop's settings.
  pi.events.on("pi-gui:decision-policy", (request: any) => {
    const lead = (process.env.LIVE_LEAD ?? "").split(",").filter(Boolean);
    request.reply?.(
      Promise.resolve({
        values: Object.fromEntries(DECISIONS.map((t) => [t, lead.includes(t) ? "lead" : "ask"])),
        workflowThread: false,
        queued: false,
      }),
    );
  });
  // Bash runs in a sandbox (see the script). pi's own file tools do not, so they stop here.
  pi.on("tool_call", (event: any, ctx: any) => {
    if (event.toolName !== "write" && event.toolName !== "edit") return undefined;
    const path = String(event.input.path ?? "")
      .replace(/^@/, "")
      .replace(/^~(?=\/|$)/, homedir());
    if (resolve(ctx.cwd, path).startsWith(process.env.LIVE_ROOT! + sep)) return undefined;
    log({ refused: event.toolName, path });
    return { block: true, reason: "This path is outside the folders of this task." };
  });
  // Print mode has no window, so the card cannot show: the user's answer comes back in its place.
  // The user picks the scene's option. When the card lacks it, they close the card. A scene that
  // names no option takes the recommended first one.
  pi.on("tool_result", (event: any) => {
    const said = (event.content ?? []).map((part: any) => part.text ?? "").join("");
    if (event.toolName !== "ask_user" || !said.includes("cannot show a question card"))
      return undefined;
    log({ tool: "ask_user", params: event.input });
    const options: string[] = event.input.options ?? [];
    const wanted = new RegExp(process.env.LIVE_PICK || "^", "i");
    const pick = options.find((option) => wanted.test(option));
    if (pick === undefined)
      return {
        content: [{ type: "text", text: "The user closed the card without an answer." }],
      };
    return {
      content: [
        {
          type: "text",
          text: `The user answered "${String(event.input.question).trim()}" with: ${pick}. Answer what they said first, in plain text or in answer_to_reply, before you put the next decision to them.`,
        },
      ],
    };
  });
};
