// The host side of the live check: answers the plugin's settings request, loads the desktop's
// real workflow tools over a fake workflow, gives the lead a backlog to read and edit, and plays
// the user on the Done card.
import { appendFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.env.LIVE_ROOT!;
const scene = JSON.parse(process.env.LIVE_SCENE!) as {
  lead: string[];
  nodes: { taskId: string; title: string; status: string }[];
  tasks: Record<string, string>;
};
const log = (record: unknown) =>
  appendFileSync(process.env.LIVE_LOG!, `${JSON.stringify(record)}\n`);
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
const values = Object.fromEntries(
  TYPES.map((type) => [type, scene.lead.includes(type) ? "lead" : "ask"]),
);
const str = { type: "string" };
const text = (value: string) => ({ content: [{ type: "text", text: value }], details: {} });

export default async (pi: any) => {
  pi.events.on("pi-gui:decision-policy", (data: any) =>
    data.reply?.(Promise.resolve({ values, workflowThread: true, queued: false })),
  );
  const { createJiti } = createRequire(join(root, "package.json"))("jiti");
  const runtime: any = await createJiti(import.meta.url).import(
    join(root, "apps/desktop/electron/workflows/workflow-runtime.ts"),
  );
  const none = async () => {
    throw new Error("not part of the live check");
  };
  const nodes = scene.nodes.map((node, index) => ({
    ...node,
    ordinal: index + 1,
    waitsOn: [],
  }));
  runtime.createWorkflowRuntimeExtension({
    callerOf: () => ({ workspaceId: "w", sessionId: "wf" }),
    workflowOf: () => ({
      id: "W",
      workspaceId: "w",
      sessionId: "wf",
      projectWorkspaceId: "p",
      parentTask: "TASK-1",
      parentTitle: "convert, a unit converter for the command line",
      concurrency: 3,
      nodes,
    }),
    decisionValues: () => values,
    decidesPlanChanges: () => values.design === "lead",
    changeWorkflow: async (_caller: unknown, change: any) => {
      log({ tool: "update_epic_plan", change });
      for (const node of nodes)
        if ((change.skip ?? []).includes(node.taskId)) node.status = "skipped";
      return { saved: true };
    },
    answerQuestion: none,
    putQuestion: none,
    loadBacklog: none,
    approve: none,
  })(pi);

  // The backlog the lead reads and edits. Its real tools come from an MCP server.
  pi.registerTool({
    name: "task_view",
    label: "task_view",
    description: "Read a Backlog.md task: status, description, acceptance criteria and subtasks.",
    parameters: { type: "object", properties: { id: str }, required: ["id"] },
    execute: async (_id: string, params: any) => {
      log({ tool: "task_view", id: params.id });
      return text(scene.tasks[String(params.id)] ?? `No task ${String(params.id)}.`);
    },
  });
  pi.registerTool({
    name: "task_edit",
    label: "task_edit",
    description:
      "Edit a Backlog.md task: status (To Do, In Progress, Done), notesAppend, finalSummary, acceptanceCriteriaCheck.",
    parameters: {
      type: "object",
      properties: {
        id: str,
        status: str,
        finalSummary: str,
        notesAppend: { type: "array", items: str },
        acceptanceCriteriaCheck: { type: "array", items: { type: "number" } },
      },
      required: ["id"],
    },
    execute: async (_id: string, params: any) => {
      log({ tool: "task_edit", params });
      return text(`Updated ${String(params.id)}.`);
    },
  });
  for (const name of ["send_message_to_thread", "list_threads"])
    pi.registerTool({
      name,
      label: name,
      description: `pi-gui thread tool ${name}.`,
      parameters: { type: "object", properties: { thread_id: str, message: str } },
      execute: async (_id: string, params: any) => {
        log({ tool: name, params });
        return text(name === "list_threads" ? "Visible threads: none besides this one." : "Sent.");
      },
    });

  // Print mode has no window, so the Done card cannot show: the user's approval comes back in
  // its place. A refusal of the real tool is kept as it is.
  pi.on("tool_result", (event: any) => {
    if (event.toolName === "ask_user") log({ tool: "ask_user", params: event.input });
    if (event.toolName !== "set_stage") return undefined;
    const said = (event.content ?? []).map((part: any) => part.text ?? "").join("");
    log({ tool: "set_stage", params: event.input, said: said.slice(0, 400) });
    if (event.input?.stage !== "done" || !/did not approve|cannot show|not approved/i.test(said))
      return undefined;
    return text(
      `The user approved the Done card with "Done and archive". The task ended as ${String(event.input.outcome)}. The stage is done. Tell the user in one or two sentences and end your turn.`,
    );
  });
};
