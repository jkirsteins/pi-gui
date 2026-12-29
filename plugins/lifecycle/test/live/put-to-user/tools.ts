// The host side of the live check: answers the plugin's settings request and loads the desktop's
// real workflow tools over the real workflow owner, with one open card of a thread under the lead.
import { appendFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.env.LIVE_ROOT!;
const scene = JSON.parse(process.env.LIVE_SCENE!) as {
  lead: string[];
  card: Record<string, unknown> & { requestId: string };
  /** Absent for a plain task lead. */
  subtask?: { taskId: string; title: string };
  from?: string;
  /** The lead runs an epic workflow. */
  workflow: boolean;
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
const wf = { workspaceId: "w", sessionId: "wf" };
const asker = { workspaceId: "w", sessionId: "asker" };
const workflow = {
  id: "W",
  ...wf,
  projectWorkspaceId: "p",
  parentTask: "TASK-1",
  parentTitle: "Songster MVP",
  concurrency: 3,
  nodes: [],
};

export default async (pi: any) => {
  pi.events.on("pi-gui:decision-policy", (data: any) =>
    data.reply?.(Promise.resolve({ values, workflowThread: scene.workflow, queued: false })),
  );
  const { createJiti } = createRequire(join(root, "package.json"))("jiti");
  const jiti = createJiti(import.meta.url);
  const owners: any = await jiti.import(
    join(root, "apps/desktop/electron/workflows/app-store-workflows.ts"),
  );
  const runtime: any = await jiti.import(
    join(root, "apps/desktop/electron/workflows/workflow-runtime.ts"),
  );
  let open = true;
  const none = async () => {
    throw new Error("not part of the live check");
  };
  const owner = owners.createWorkflowOwner({
    workflows: () => (scene.workflow ? [workflow] : []),
    saveWorkflows: none,
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isPaused: () => false,
    isRunning: () => false,
    archiveLead: none,
    publishWorkflows: () => undefined,
    threadTitle: () => "Songster MVP epic",
    startLead: none,
    deliver: async (_to: unknown, text: string) => log({ told: text }),
    pendingDialogs: (of: { sessionId: string }) =>
      of.sessionId === "asker" && open ? [scene.card] : [],
    openDialogThreads: () => [asker],
    decidesPlanChanges: () => false,
    // The real route comes from the shared core; here it is the same rule in one line.
    cardRoute: (_owner: unknown, dialog: { decisionType?: string }) => ({
      entry: wf,
      toAgent: true,
      agentDecides: values[dialog.decisionType ?? "question"] === "lead",
      ...(scene.subtask ? { subtask: scene.subtask } : {}),
      ...(scene.from ? { from: scene.from } : {}),
    }),
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
    respond: async (_of: unknown, response: unknown) => {
      open = false;
      log({ answered: response });
    },
  });
  runtime.createWorkflowRuntimeExtension({
    callerOf: () => wf,
    workflowOf: () =>
      scene.workflow ? { parentTask: "TASK-1", parentTitle: "Songster MVP", nodes: [] } : null,
    decisionValues: () => values,
    decidesPlanChanges: () => false,
    answerQuestion: async (_caller: unknown, input: any) => {
      const result = await owner.answerQuestion(wf, input.questionId, input.answer, input.decision);
      log({ tool: "answer_subtask_question", params: input, answered: result.answered });
      return result;
    },
    putQuestion: none,
    settleUserCard: none,
    loadBacklog: none,
    changeWorkflow: none,
    approve: none,
  })(pi);
  // Print mode has no window, so the card cannot show. The real owner checks the call here, and
  // the reply is the one the tool gives once the card is open.
  pi.on("tool_result", (event: any) => {
    if (event.toolName !== "put_subtask_question_to_user") return undefined;
    const said = (event.content ?? []).map((part: any) => part.text ?? "").join("");
    if (!said.includes("This thread cannot show a card")) return undefined;
    const input = event.input ?? {};
    const put = owner.putQuestion(wf, {
      questionId: String(input.question_id ?? ""),
      question: String(input.question ?? ""),
      context: String(input.context ?? ""),
      options: (Array.isArray(input.options) ? input.options : []).map((option: any) => ({
        label: String(option?.label ?? ""),
        answer: String(option?.answer ?? ""),
      })),
      ...(typeof input.ask_reason === "string" && input.ask_reason.trim()
        ? { askReason: input.ask_reason }
        : {}),
    });
    log({ tool: "put_subtask_question_to_user", params: input, put: put.put });
    return {
      content: [
        {
          type: "text",
          text: put.put
            ? `The card is open for the user. It is about ${put.where}. Do not wait for the answer: pi-gui sends the user's pick to that thread by itself and records it here. Go on with other work or end your turn.`
            : put.reason,
        },
      ],
    };
  });
};
