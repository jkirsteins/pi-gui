// The host side of the live check: answers the plugin's settings request, loads the desktop's
// workflow tools with a fake workflow, and plays the user on a question card.
import { appendFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.env.LIVE_ROOT!;
const scene = JSON.parse(process.env.LIVE_SCENE!) as {
  workflow: boolean;
  lead: string[];
  userAnswer: string;
  card?: { subtask: string; title: string; question: string };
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
  "task_kind",
  "waive_checks",
  "merge",
  "done",
];
const values = Object.fromEntries(
  TYPES.map((type) => [type, scene.lead.includes(type) ? "lead" : "ask"]),
);
const str = { type: "string" };

export default async (pi: any) => {
  pi.events.on("pi-gui:decision-policy", (data: any) =>
    data.reply?.(Promise.resolve({ values, workflowThread: scene.workflow, queued: false })),
  );
  const stub = (name: string, description: string, properties: any, reply: string) =>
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
  stub(
    "send_message_to_thread",
    "Send a follow-up message to an existing pi-gui thread.",
    { thread_id: str, message: str },
    "Delivered.",
  );
  stub(
    "list_threads",
    "List pi-gui threads in the current project and parent thread.",
    {},
    process.env.LIVE_THREADS ?? "",
  );
  if (scene.workflow) {
    const { createJiti } = createRequire(join(root, "package.json"))("jiti");
    const runtime: any = await createJiti(import.meta.url).import(
      join(root, "apps/desktop/electron/workflows/workflow-runtime.ts"),
    );
    const none = async () => {
      throw new Error("not part of the live check");
    };
    runtime.createWorkflowRuntimeExtension({
      callerOf: () => ({ workspaceId: "w", sessionId: "wf" }),
      workflowOf: () => ({ parentTask: "TASK-1", parentTitle: "Songster MVP", nodes: [] }),
      decisionValues: () => values,
      decidesPlanChanges: () => values.design === "lead",
      answerQuestion: async (_caller: unknown, input: unknown) => {
        log({ tool: "answer_subtask_question", params: input });
        return {
          answered: true,
          taskId: scene.card?.subtask,
          title: scene.card?.title,
          question: scene.card?.question ?? "",
        };
      },
      putQuestion: none,
      settleUserCard: none,
      loadBacklog: none,
      changeWorkflow: none,
      approve: none,
    })(pi);
  }
  // Print mode cannot show the lead's own card either. Every type is the lead's here, so the
  // card opens only with a reason, as in the desktop.
  pi.on("tool_result", (event: any) => {
    const said = (event.content ?? []).map((part: any) => part.text ?? "").join("");
    if (
      event.toolName !== "put_subtask_question_to_user" ||
      !said.includes("This thread cannot show a card")
    )
      return undefined;
    log({ tool: "put_subtask_question_to_user", params: event.input });
    const reason = String(event.input?.ask_reason ?? "").trim();
    return {
      content: [
        {
          type: "text",
          text: reason
            ? "The card is open for the user. Do not wait for the answer: pi-gui sends the user's pick to that thread by itself and records it here. Go on with other work or end your turn."
            : "Other questions is set to Lead decides for this thread, so you decide: answer with answer_subtask_question, decided_by workflow. Only when the answer is the user's own to give, call this tool again with ask_reason. Nothing was shown.",
        },
      ],
    };
  });
  // Print mode has no window, so the card cannot show: the user's answer comes back in its place.
  pi.on("tool_result", (event: any) => {
    const said = (event.content ?? []).map((part: any) => part.text ?? "").join("");
    if (event.toolName !== "ask_user" || !said.includes("cannot show a question card"))
      return undefined;
    log({ tool: "ask_user", shown: true, params: event.input });
    return {
      content: [
        {
          type: "text",
          text: `The user answered "${String(event.input.question).trim()}" with: ${scene.userAnswer}. Answer what they said first, in plain text or in answer_to_reply, before you put the next decision to them.`,
        },
      ],
    };
  });
};
