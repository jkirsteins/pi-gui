import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { desktopIpc } from "../../contracts/ipc";
import { createBacklogFixture, launchBacklogFixture } from "../helpers/backlog-fixtures";
import {
  openNewThread,
  startThreadFromSurface,
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  getSelectedTranscript,
  readMainIpcReplies,
  releaseMainIpc,
  slowMainIpc,
  waitForMainIpcCalls,
  runOrchestrationRuntimeTool,
  runSilenceChecks,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { createChild } from "../helpers/stop-work-rig";
import { answerCard } from "../helpers/question-cards";
import { existsSync, readFileSync } from "node:fs";
import { readOptionalLog } from "../helpers/notification-events";
import { setSessionVisibilityOverride } from "../helpers/session-event-test-helpers";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
} from "../helpers/scripted-openai-server";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  allowAwaitingPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
} from "../helpers/remote-bridge";

const execFileAsync = promisify(execFile);
const git = async (cwd: string, ...args: string[]) =>
  (await execFileAsync("git", args, { cwd })).stdout.trim();

function backlogTask(id: string, title: string, status: string, parent: string | null, n: number) {
  return {
    id,
    title,
    status,
    archived: false,
    type: null,
    priority: null,
    project: null,
    assignees: [],
    reporter: null,
    labels: [],
    milestone: null,
    parentTaskId: parent,
    acceptanceCriteriaCompleted: 0,
    acceptanceCriteriaCount: 0,
    dependencies: [],
    references: [],
    modifiedFiles: [],
    ordinal: n * 1000,
    createdAt: "2026-12-07T16:40:05Z",
    updatedAt: null,
    dueDate: null,
    isReady: true,
  };
}

// Opens a real confirm card in each lead, chosen by the subtask in its first message, and logs the answer.
const askCardsSource = (logPath: string, onlyFirst = false) => `
import { appendFileSync } from "node:fs";
const cards = [
  ["TASK-1.2", "Approve design: A", "Design A is ready."],
  ${
    onlyFirst
      ? ""
      : `["TASK-1.3", "Approve design: B", "Design B is ready."],
  ["TASK-1.4", "Merge it?", "Merge the pull request."],`
  }
];
export default function askCards(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    const text = event.prompt ?? event.message?.content ?? "";
    const card = cards.find(([id]) => text.includes("Work on backlog task " + id));
    if (!card) return;
    void ctx.ui.confirm(card[1], card[2]).then((confirmed) =>
      appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ title: card[1], confirmed }) + "\\n"),
    );
  });
}
`;

// A confirm card in TASK-1.2's lead and a pick card in TASK-1.3's lead; each answer is logged.
const mixedCardsSource = (logPath: string) => `
import { appendFileSync } from "node:fs";
const log = (entry) => appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(entry) + "\\n");
export default function mixedCards(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    const prompt = event.prompt ?? event.message?.content ?? "";
    if (prompt.includes("Work on backlog task TASK-1.2"))
      void ctx.ui.confirm("Approve design: A", "Design A is ready.", { tabs: [{ label: "Proposal", markdown: "Proposal text" }, { label: "Design", markdown: "Design text" }] }).then((answer) => log({ title: "Approve design: A", answer }));
    if (prompt.includes("Work on backlog task TASK-1.3"))
      void ctx.ui.select("Which store?", ["Disk", "Memory"]).then((answer) => log({ title: "Which store?", answer }));
    if (prompt.includes("Work on backlog task TASK-1.4"))
      void ctx.ui.input("Which region?").then((answer) => log({ title: "Which region?", answer }));
  });
}
`;

/**
 * A git project with OpenSpec, a bare `origin` and a backlog with the epic TASK-1, and a model
 * that calls `propose_epic_plan` when asked to run the epic as a workflow.
 */
/**
 * The lifecycle registers the project's `backlog mcp start` server in every thread. The stand-in
 * CLI cannot run it, so under load the "MCP servers need attention" card can appear before the
 * first send and block it. `mcp start` here answers like an MCP server with no tools; every other
 * call goes to the stand-in unchanged.
 */
async function makeBacklogMcpHealthy(fakeBinDir: string): Promise<void> {
  const cli = join(fakeBinDir, "backlog");
  const real = join(fakeBinDir, "backlog-cli");
  await rename(cli, real);
  const server = `
const readline = require("node:readline");
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\\n");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const request = JSON.parse(line);
  if (request.id === undefined) return;
  if (request.method === "initialize") {
    send({
      id: request.id,
      result: {
        protocolVersion: request.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "fake-backlog", version: "0" },
      },
    });
  } else if (request.method === "tools/list") send({ id: request.id, result: { tools: [] } });
  else send({ id: request.id, result: {} });
});
`;
  await writeFile(`${cli}.mcp.js`, server);
  await writeFile(
    cli,
    `#!/bin/sh\nif [ "$1 $2" = "mcp start" ]; then exec node "$0.mcp.js"; fi\nexec "${real}" "$@"\n`,
    { mode: 0o755 },
  );
}

// Puts TASK-1.2's lead in monitor, and a fake `gh` shows it an open, mergeable PR #21.
async function readyPullRequest(project: string, fakeBinDir: string): Promise<void> {
  await writeProjectExtension(
    project,
    "ready-pr.ts",
    `import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export default function readyPr(pi) {
  pi.on("before_agent_start", (event, ctx) => {
    const prompt = event.prompt ?? event.message?.content ?? "";
    if (!prompt.includes("Work on backlog task TASK-1.2")) return;
    const folder = join(ctx.cwd, ".pi-gui", "bundled-plugins", "lifecycle");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "state.json"), JSON.stringify({ stage: "monitor", taskName: "Second", change: "second" }));
  });
}
`,
  );
  const pr = {
    number: 21,
    state: "OPEN",
    isDraft: false,
    mergeable: "MERGEABLE",
    url: "https://github.com/acme/widgets/pull/21",
    baseRefName: "main",
    statusCheckRollup: [],
  };
  const list = [{ number: 21, url: pr.url, state: "OPEN", isDraft: false }];
  await writeFile(
    join(fakeBinDir, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "api repos/"*) exit 1 ;;`,
      `  "pr list"*) echo '${JSON.stringify(list)}' ;;`,
      `  "api graphql"*) echo '${graphqlAnswer(JSON.stringify(pr))}' ;;`,
      `  *) echo '${JSON.stringify(pr)}' ;;`,
      "esac",
      "",
    ].join("\n"),
    { mode: 0o755 },
  );
}

const isLifecycleNote = (content: string) =>
  content.startsWith("Lifecycle:") ||
  content.startsWith("# Task state") ||
  /^The \w+( role)? runs on /.test(content);

async function setup(
  options: {
    readonly noEdges?: boolean;
    readonly askCards?: boolean | "mixed";
    /** TASK-1.1 Done, TASK-1.2 to 1.4, "TASK-1.4 waits on TASK-1.3", one card in TASK-1.2's lead. */
    readonly progress?: boolean;
    readonly twice?: boolean;
    /** TASK-1.2's lead opens a "Which store?" question before its first step and waits for it. */
    readonly storeTool?: boolean;
    /** TASK-1.3's lead opens a "Which store?" question with a context before its first step. */
    readonly laterStoreTool?: boolean;
    /** TASK-1.2's lead asks a question; the workflow agent answers it once this resolves. */
    readonly questionGate?: Promise<void>;
    readonly notificationLogPath?: string;
    readonly steps?: boolean;
    readonly milestones?: readonly string[];
    /** A thread whose brief holds "HELPER_GIT" runs a forced git add, then ends. */
    readonly helperGit?: boolean;
    /** The scripted model has thinking levels, with this default effort. */
    readonly defaultThinkingLevel?: string;
    /** The workflow agent leaves the cards it is sent unanswered: it puts none to the user. */
    readonly agentIgnoresCards?: boolean;
    /** TASK-1.2's lead is at monitor with a ready PR #21; the agent may answer its merge card. */
    readonly readyPr?: boolean;
    /** `gh` answers that a branch has no pull request, as GitHub does for an epic's own branch. */
    readonly noPullRequests?: boolean;
  } = {},
) {
  const fixture = await createBacklogFixture();
  const project = fixture.alpha;
  const tasks = [
    backlogTask("TASK-1", "The epic", "To Do", null, 1),
    backlogTask("TASK-1.1", "First", "Done", "TASK-1", 2),
    backlogTask("TASK-1.2", "Second", "To Do", "TASK-1", 3),
    backlogTask("TASK-1.3", "Third", "To Do", "TASK-1", 4),
    ...(options.noEdges || options.progress
      ? [backlogTask("TASK-1.4", "Fourth", "To Do", "TASK-1", 5)]
      : []),
    ...(options.steps
      ? [
          backlogTask("TASK-1.4", "Fourth", "To Do", "TASK-1", 5),
          backlogTask("TASK-1.5", "Fifth", "To Do", "TASK-1", 6),
          backlogTask("TASK-1.6", "Sixth", "To Do", "TASK-1", 7),
        ]
      : []),
  ];
  await writeFile(
    join(project, "backlog", "fixture", "list.json"),
    JSON.stringify({ schemaVersion: 1, kind: "task-list", tasks }),
  );
  await mkdir(join(project, "openspec"), { recursive: true });
  await writeFile(join(project, "openspec", "config.yaml"), "schema: spec-driven\n");
  const origin = join(fixture.emptyBinDir, "..", "origin.git");
  await git(project, "init", "-q", "--bare", "-b", "main", origin);
  await git(project, "remote", "add", "origin", origin);
  await git(project, "config", "lifecycle.setup", "declined");
  const cardLog = join(fixture.emptyBinDir, "..", "card-answers.log");
  if (options.askCards || options.progress)
    await writeProjectExtension(
      project,
      "ask-cards.ts",
      options.askCards === "mixed"
        ? mixedCardsSource(cardLog)
        : askCardsSource(cardLog, options.progress === true),
    );
  if (options.storeTool)
    await writeProjectExtension(
      project,
      "pick-store.ts",
      `export default function pickStore(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    const prompt = event.prompt ?? event.message?.content ?? "";
    if (prompt.includes("Work on backlog task TASK-1.2")) await ctx.ui.select("Which store?", ["Disk", "Memory"]);
  });
}
`,
    );
  if (options.laterStoreTool)
    await writeProjectExtension(
      project,
      "pick-store-later.ts",
      `export default function pickStoreLater(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    const prompt = event.prompt ?? event.message?.content ?? "";
    if (prompt.includes("Work on backlog task TASK-1.3")) await ctx.ui.select("Which store?\\n\\nPick where the data lives.", ["Disk", "Memory"]);
  });
}
`,
    );
  if (options.readyPr) await readyPullRequest(project, fixture.fakeBinDir);
  await git(project, "add", "-A");
  await git(project, "commit", "-q", "-m", "epic project");
  await git(project, "push", "-q", "origin", "main");
  // origin gets a commit the project's own HEAD and origin/main ref do not have.
  const ahead = join(fixture.emptyBinDir, "..", "ahead");
  await git(fixture.emptyBinDir, "clone", "-q", origin, ahead);
  await git(ahead, "config", "user.name", "t");
  await git(ahead, "config", "user.email", "t@example.invalid");
  await writeFile(join(ahead, "ahead.txt"), "ahead\n");
  await git(ahead, "add", "-A");
  await git(ahead, "commit", "-q", "-m", "ahead");
  await git(ahead, "push", "-q", "origin", "main");
  const originHead = await git(ahead, "rev-parse", "HEAD");

  const edges = options.steps
    ? [
        { task: "TASK-1.2", waits_on: "TASK-1.1" },
        { task: "TASK-1.4", waits_on: "TASK-1.1" },
        { task: "TASK-1.3", waits_on: "TASK-1.2" },
        { task: "TASK-1.6", waits_on: "TASK-1.2" },
        { task: "TASK-1.5", waits_on: "TASK-1.2" },
        { task: "TASK-1.5", waits_on: "TASK-1.3" },
      ]
    : options.noEdges
      ? []
      : options.progress
        ? [{ task: "TASK-1.4", waits_on: "TASK-1.3" }]
        : [{ task: "TASK-1.3", waits_on: "TASK-1.2" }];
  const milestones =
    options.milestones ??
    (options.steps
      ? ["Groundwork", "Core", "Extras", "Finish"]
      : options.noEdges
        ? ["Everything"]
        : ["Shared base", "Second layer"]);
  let regionAsked = false;
  // A lead may propose a plan only after the user confirmed its understanding of the epic.
  let confirmingUnderstanding = false;
  /** The question ids of the cards the workflow agent has put to the user. */
  const putToUser = new Set<string>();
  /**
   * The workflow agent's own card for a card it must not decide: "About: <the card's heading>",
   * with "Pick <option>" for each option of a choice, or "Approve" and "Send back" for a
   * confirmation. Messages can come several to a turn, so every one not yet handled counts.
   */
  const putNext = (request: ScriptedChatRequest) => {
    if (options.agentIgnoresCards) return undefined;
    for (const message of request.messages) {
      if (
        message.role !== "user" ||
        !message.content.includes("so the user decides and you do not")
      )
        continue;
      const id = /Question id: (\S+)/.exec(message.content)![1]!;
      if (putToUser.has(id)) continue;
      putToUser.add(id);
      const choices = /^Options: (.*)$/m.exec(message.content)?.[1]?.split(" | ");
      return {
        tool: "put_subtask_question_to_user",
        args: {
          question_id: id,
          question: `About: ${/^(?:Question|Card): (.*)$/m.exec(message.content)![1]}`,
          context: "The lead needs this from you.",
          options: choices
            ? choices.map((choice) => ({ label: `Pick ${choice}`, answer: choice }))
            : [
                { label: "Approve", answer: "Confirm" },
                { label: "Send back", answer: "Decline" },
              ],
        },
      };
    }
    return undefined;
  };
  const server = await startScriptedOpenAiServer(async (request) => {
    const last = [...request.messages]
      .reverse()
      // A lead gets lifecycle notes around the user's message: "Lifecycle: ...", "# Task state",
      // and, as the role table's lead model is not available here, "The lead runs on ...".
      .find((m) => m.role === "tool" || (m.role === "user" && !isLifecycleNote(m.content)));
    if (!request.toolNames.includes("propose_epic_plan")) return { text: "Thread title" };
    if (
      options.helperGit &&
      request.messages.find((m) => m.role === "user")?.content.includes("HELPER_GIT")
    )
      return last?.role === "tool"
        ? { text: "Helper done." }
        : { tool: "bash", args: { command: "git add -f notes.md && echo staged-notes" } };
    if (last?.role === "user" && last.content.includes("HANG_WORKER")) return { hang: true };
    const put = putNext(request);
    if (put) return put;
    if (last?.role === "tool" && last.content.includes("The card is open for the user"))
      return { text: "I put it to you." };
    if (
      options.readyPr &&
      last?.role === "user" &&
      last.content.includes("Merge is set to Lead decides")
    )
      return {
        tool: "answer_subtask_question",
        args: {
          question_id: /Question id: (\S+)/.exec(last.content)![1],
          answer: "Merge, keep open",
          decided_by: "workflow",
          reason: "The pull request is ready.",
          cost: "None.",
          impact: "PR #21 joins the merge queue.",
        },
      };
    if (options.questionGate) {
      if (
        last?.role === "user" &&
        last.content.includes("Work on backlog task TASK-1.2") &&
        request.messages.every((m) => m.role !== "tool")
      )
        return {
          tool: "ask_user",
          args: {
            question: "Which database?",
            context: "Both work.",
            options: ["Postgres", "SQLite"],
          },
        };
      if (
        last?.role === "tool" &&
        last.content.includes('The workflow thread answered "Which database?"') &&
        !regionAsked
      ) {
        regionAsked = true;
        return {
          tool: "ask_user",
          args: { question: "Which region?", context: "Two regions.", options: ["eu", "us"] },
        };
      }
      if (last?.role === "user" && last.content.includes("Question id:")) {
        await options.questionGate;
        const questionId = /Question id: (\S+)/.exec(last.content)![1];
        if (last.content.includes("Which region?"))
          return {
            tool: "answer_subtask_question",
            args: {
              question_id: questionId,
              answer: "eu",
              decided_by: "user",
              reason: "The user picked eu.",
            },
          };
        return {
          tool: "answer_subtask_question",
          args: {
            question_id: questionId,
            answer: "Postgres",
            decided_by: "workflow",
            reason: "The epic names Postgres.",
            cost: "None.",
            impact: "TASK-1.2 uses Postgres.",
          },
        };
      }
    }
    if (last?.role === "tool" && last.content.includes("Confirm the epic's understanding first")) {
      confirmingUnderstanding = true;
      return {
        tool: "set_stage",
        args: { stage: "discuss", task_name: "The epic", understanding: "Run the epic." },
      };
    }
    if (last?.role === "tool" && confirmingUnderstanding) {
      confirmingUnderstanding = false;
      return {
        tool: "propose_epic_plan",
        args: { parent_task: "TASK-1", concurrency: 2, edges, milestones },
      };
    }
    // Told that no subtask is left to run, the workflow agent ends the epic's own thread.
    if (
      last?.role === "user" &&
      last.content.includes("No subtask of the epic workflow for TASK-1 is left to run")
    )
      return {
        tool: "set_stage",
        args: {
          stage: "done",
          outcome: "completed",
          reason: "Every subtask is merged and the goal is met.",
          summary: "The epic is finished: TASK-1.2 and TASK-1.3 are merged.",
        },
      };
    if (last?.role === "user" && last.content.includes("Skip TASK-1.2"))
      return { tool: "update_epic_plan", args: { skip: ["TASK-1.2"] } };
    if (last?.role === "user" && last.content.includes("Add TASK-1.4"))
      return {
        tool: "update_epic_plan",
        args: {
          add: ["TASK-1.4"],
          edges: [
            { task: "TASK-1.3", waits_on: "TASK-1.2" },
            { task: "TASK-1.4", waits_on: "TASK-1.2" },
          ],
          milestones,
          lead_decisions: {
            design: {
              why: "TASK-1.4 is in the epic.",
              cost: "One more lead.",
              impact: "TASK-1.4 joins the epic.",
            },
          },
        },
      };
    if (last?.role === "user" && last.content.includes("as a workflow") && options.twice) {
      const call = {
        tool: "propose_epic_plan",
        args: { parent_task: "TASK-1", concurrency: 2, edges, milestones },
      };
      return { tools: [call, call] };
    }
    if (last?.role === "user" && last.content.includes("as a workflow"))
      return {
        tool: "propose_epic_plan",
        args: {
          parent_task: "TASK-1",
          concurrency: options.steps ? 1 : options.noEdges ? 3 : 2,
          edges,
          milestones,
        },
      };
    return { text: "Noted." };
  });
  await seedScriptedModelAgentDir(
    fixture.userDataDir,
    server.baseUrl,
    options.defaultThinkingLevel,
  );
  await makeBacklogMcpHealthy(fixture.fakeBinDir);
  if (options.noPullRequests)
    await writeFile(
      join(fixture.fakeBinDir, "gh"),
      "#!/bin/sh\necho 'no pull requests found for branch' >&2\nexit 1\n",
      { mode: 0o755 },
    );
  const launched = await launchBacklogFixture(fixture, {
    repositories: [project],
    notificationLogPath: options.notificationLogPath,
  });
  return { fixture, project, server, originHead, cardLog, ...launched };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function showBoard(window: Page): Promise<void> {
  if (!(await window.getByTestId("workbench").isVisible()))
    await window.getByTestId("toggle-side-panel").click();
  await window.getByTestId("workbench-tab-workflow").click();
  await expect(window.getByTestId("workflow-board")).toBeVisible();
}

async function confirmWorkflow(window: Page): Promise<SessionRef> {
  await createNamedThread(window, "Epic workflow");
  const composer = window.getByTestId("composer");
  await composer.fill("Run TASK-1 as a workflow");
  await composer.press("Enter");
  const card = window.locator("[data-question-card]");
  await expect(card).toContainText("Run TASK-1 as a workflow?");
  await answerCard(window, "Confirm", undefined, card);
  await expect.poll(async () => (await getDesktopState(window)).workflows.length).toBe(1);
  const workflow = (await getDesktopState(window)).workflows[0]!;
  return { workspaceId: workflow.workspaceId, sessionId: workflow.sessionId };
}

async function approveWorkflow(window: Page): Promise<SessionRef> {
  const ref = await confirmWorkflow(window);
  await showBoard(window);
  return ref;
}

const tickWorkflows = (harness: DesktopHarness) =>
  harness.electronApp.evaluate(async () => {
    const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: { tickWorkflows?: () => Promise<void> } })
      .__PI_APP_TEST_HOOKS;
    if (!hooks?.tickWorkflows) throw new Error("tickWorkflows hook is unavailable");
    await hooks.tickWorkflows();
  });

const expandWorkflow = (window: Page) =>
  window.getByRole("button", { name: "Expand children of Epic workflow", exact: true }).click();

const row = (window: Page, taskId: string) =>
  window.locator(`[data-testid="workflow-row"][data-task-id="${taskId}"]`);

function leadOf(state: DesktopAppState, taskId: string) {
  return state.workflows[0]?.nodes.find((node) => node.taskId === taskId)?.lead;
}

function leadPath(state: DesktopAppState, taskId: string): string {
  const lead = leadOf(state, taskId)!;
  return state.workspaces.find((workspace) => workspace.id === lead.workspaceId)!.path;
}

async function finishLead(setupState: Setup, taskId: string, outcome?: "closed" | "completed") {
  const state = await getDesktopState(setupState.window);
  await mkdir(join(leadPath(state, taskId), ".pi-gui", "bundled-plugins", "lifecycle"), {
    recursive: true,
  });
  await writeFile(
    join(leadPath(state, taskId), ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "done", ...(outcome ? { outcome } : {}) }),
  );
}

test("the plan card makes the thread a workflow thread", async () => {
  test.setTimeout(120_000);
  const s = await setup();
  try {
    await createNamedThread(s.window, "Epic workflow");
    const composer = s.window.getByTestId("composer");
    await composer.fill("Run TASK-1 as a workflow");
    await composer.press("Enter");
    const card = s.window.locator("[data-question-card]");
    await expect(card).toContainText("Run TASK-1 as a workflow?");
    const plan = s.window.locator('[data-testid="question-record"][data-open="true"]');
    await expect(plan).toContainText("Concurrency: 2");
    await expect(plan.locator("tbody tr")).toHaveCount(2);
    await expect(plan.locator("tbody tr").nth(0).locator("td")).toHaveText(["TASK-1.2", "-"]);
    await expect(plan.locator("tbody tr").nth(1).locator("td")).toHaveText([
      "TASK-1.3",
      "TASK-1.2",
    ]);
    await expect(plan.getByRole("listitem")).toHaveText([
      "Shared base: TASK-1.1, TASK-1.2",
      "Second layer: TASK-1.3",
      "TASK-1.2: Second",
      "TASK-1.3: Third",
    ]);
    await expect(plan).toContainText("Done already: TASK-1.1.");
    await answerCard(s.window, "Confirm", undefined, card);

    const badges = s.window.locator(".session-row__workflow");
    await expect(badges).toHaveCount(1);
    await expect(badges).toHaveText("Workflow");
    await expect(
      s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).locator(badges),
    ).toHaveCount(1);
    await showBoard(s.window);
    await expect(s.window.getByRole("heading", { name: "Workflow: TASK-1" })).toBeVisible();
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("the add card is shown and approved in the app", async () => {
  test.setTimeout(120_000);
  const s = await setup();
  try {
    await approveWorkflow(s.window);
    const listPath = join(s.project, "backlog", "fixture", "list.json");
    const list = JSON.parse(await readFile(listPath, "utf8")) as { tasks: unknown[] };
    list.tasks.push(backlogTask("TASK-1.4", "Late", "To Do", "TASK-1", 5));
    await writeFile(listPath, JSON.stringify(list));
    const composer = s.window.getByTestId("composer");
    await composer.fill("Add TASK-1.4");
    await composer.press("Enter");
    const card = s.window.locator("[data-question-card]");
    await expect(card).toContainText("Change the TASK-1 workflow?");
    const plan = s.window.locator('[data-testid="question-record"][data-open="true"]');
    await expect(plan).toContainText("Add: TASK-1.4.");
    await expect(plan.locator("tbody tr").filter({ hasText: "TASK-1.4" }).locator("td")).toHaveText(
      ["TASK-1.4", "TASK-1.2"],
    );
    await answerCard(s.window, "Confirm", undefined, card);
    await expect(row(s.window, "TASK-1.4")).toBeVisible();
    await expect
      .poll(async () =>
        (await getDesktopState(s.window)).workflows[0]?.nodes.find(
          (node) => node.taskId === "TASK-1.4",
        ),
      )
      .toMatchObject({ title: "Late", status: "waiting", waitsOn: ["TASK-1.2"] });
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a skipped subtask shows on the board", async () => {
  test.setTimeout(180_000);
  const s = await setup();
  const w = s.window;
  try {
    await approveWorkflow(w);
    await expect.poll(async () => leadOf(await getDesktopState(w), "TASK-1.2")).toBeTruthy();
    await finishLead(s, "TASK-1.2", "closed");
    await tickWorkflows(s.harness);
    await expect(row(w, "TASK-1.2")).toContainText("Failed");
    const composer = w.getByTestId("composer");
    await composer.fill("Skip TASK-1.2");
    await composer.press("Enter");
    const card = w.locator("[data-question-card]");
    await expect(card).toContainText("Change the TASK-1 workflow?");
    await answerCard(w, "Confirm", undefined, card);

    const summary = w.getByTestId("workflow-summary");
    await expect(summary).toContainText("1 skipped");
    await expect(summary).toContainText("1 of 3 done");
    await expect(summary).not.toContainText("failed");
    await expect(w.getByTestId("workflow-attention-item")).toHaveCount(0);
    const step = w.locator('[data-testid="workflow-step"][data-step="1"]');
    await expect(
      step.getByTestId("workflow-step-marker").locator('[data-icon="check"]'),
    ).toBeVisible();
    await step.getByTestId("workflow-step-toggle").click();
    await expect(row(w, "TASK-1.2").getByTestId("workflow-status")).toHaveText("Skipped");
    await expect(row(w, "TASK-1.2")).toHaveAttribute("data-status", "skipped");
    await expect(rowIcon(w, "TASK-1.2")).toBeVisible();
    await expect(rowIcon(w, "TASK-1.2")).toHaveAttribute("data-icon", "skipped");

    await tickWorkflows(s.harness);
    await expect.poll(async () => leadOf(await getDesktopState(w), "TASK-1.3")).toBeTruthy();
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("on Lead decides a plan change shows a decision entry and no card in the app", async () => {
  test.setTimeout(120_000);
  const s = await setup();
  try {
    await approveWorkflow(s.window);
    await s.window.getByTestId("thread-decisions").click();
    const decisionRow = s.window.getByTestId("decision-row-design");
    await decisionRow.getByRole("button", { name: "Lead decides" }).click();
    await expect(decisionRow).toHaveAttribute("data-value", "lead");
    await s.window.getByTestId("thread-decisions").click();
    const listPath = join(s.project, "backlog", "fixture", "list.json");
    const list = JSON.parse(await readFile(listPath, "utf8")) as { tasks: unknown[] };
    list.tasks.push(backlogTask("TASK-1.4", "Late", "To Do", "TASK-1", 5));
    await writeFile(listPath, JSON.stringify(list));
    const composer = s.window.getByTestId("composer");
    await composer.fill("Add TASK-1.4");
    await composer.press("Enter");
    const entry = s.window.getByTestId("timeline-decision");
    await expect(entry).toHaveCount(1, { timeout: 30_000 });
    await expect(entry).toHaveAttribute("data-decided-by", "workflow-lead");
    await entry.getByTestId("event-box-toggle").click();
    for (const text of [
      "Decided by the workflow lead",
      "Design and plan approval",
      "Add: TASK-1.4.",
      "TASK-1.4 is in the epic.",
      "One more lead.",
      "TASK-1.4 joins the epic.",
    ])
      await expect(entry).toContainText(text);
    await expect(s.window.locator("[data-question-card]")).toHaveCount(0);
    await expect(row(s.window, "TASK-1.4")).toBeVisible();
    await expect
      .poll(async () =>
        (await getDesktopState(s.window)).workflows[0]?.nodes.find(
          (node) => node.taskId === "TASK-1.4",
        ),
      )
      .toMatchObject({ waitsOn: ["TASK-1.2"] });
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("leads start in their own worktrees and nest under the workflow", async () => {
  test.setTimeout(120_000);
  const s = await setup();
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const state = await getDesktopState(s.window);
    const path = leadPath(state, "TASK-1.2");
    expect(path).not.toBe(s.project);
    expect(await git(path, "rev-parse", "HEAD")).toBe(s.originHead);
    expect(await git(s.project, "rev-parse", "HEAD")).not.toBe(s.originHead);
    await expect
      .poll(async () =>
        readFile(join(path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"), "utf8").catch(
          () => "",
        ),
      )
      .toContain('"stage": "discuss"');
    const lead = leadOf(state, "TASK-1.2")!;
    await expandWorkflow(s.window);
    await expect(s.window.locator(`[data-session-id="${lead.sessionId}"]`)).toHaveAttribute(
      "data-parent-thread",
      `${workflowRef.workspaceId}:${workflowRef.sessionId}`,
    );
    await s.window.locator(`[data-session-id="${lead.sessionId}"]`).click();
    await expect
      .poll(async () => {
        const transcript = (await getSelectedTranscript(s.window))?.transcript ?? [];
        const first = transcript.find((m) => (m as { threadMessage?: unknown }).threadMessage);
        return (first as { text?: string } | undefined)?.text ?? "";
      })
      .toContain("Work on backlog task TASK-1.2");
    expect(leadOf(state, "TASK-1.1")).toBeUndefined();
    expect(leadOf(state, "TASK-1.3")).toBeUndefined();
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("dependents start after the merge, also after a restart", async () => {
  test.setTimeout(180_000);
  const s = await setup();
  let harness = s.harness;
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const firstLead = leadOf(await getDesktopState(s.window), "TASK-1.2");
    await finishLead(s, "TASK-1.2");
    await harness.close();

    const relaunched = await launchBacklogFixture(s.fixture, { repositories: [s.project] });
    harness = relaunched.harness;
    const window = relaunched.window;
    await tickWorkflows(harness);
    await expect.poll(async () => leadOf(await getDesktopState(window), "TASK-1.3")).toBeTruthy();
    const state = await getDesktopState(window);
    const key = `${workflowRef.workspaceId}:${workflowRef.sessionId}`;
    await expandWorkflow(window);
    // TASK-1.2 merged, so its idle lead is archived; only TASK-1.3's lead stays nested.
    await expect
      .poll(async () => {
        await tickWorkflows(harness);
        const now = await getDesktopState(window);
        return now.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((entry) => entry.id === leadOf(now, "TASK-1.2")!.sessionId)?.archivedAt;
      })
      .toBeTruthy();
    await expect(window.locator(`[data-parent-thread="${key}"]`)).toHaveCount(1);
    await expect(
      window.locator(`[data-session-id="${leadOf(state, "TASK-1.3")!.sessionId}"]`),
    ).toHaveAttribute("data-parent-thread", key);
    expect(state.workflows[0]!.nodes.filter((node) => node.lead)).toHaveLength(2);
    expect(leadOf(state, "TASK-1.2")).toEqual(firstLead);
    // The archived lead lost its worktree: the project's and TASK-1.3's lead's remain.
    await expect
      .poll(async () =>
        (await git(s.project, "worktree", "list", "--porcelain"))
          .split("\n")
          .filter((line) => line.startsWith("worktree ")),
      )
      .toHaveLength(2);
  } finally {
    await harness.close();
    await s.server.close();
  }
});

test("milestone names show on the plan card and the board, also after a restart", async () => {
  test.setTimeout(180_000);
  const s = await setup();
  let harness = s.harness;
  try {
    await createNamedThread(s.window, "Epic workflow");
    const composer = s.window.getByTestId("composer");
    await composer.fill("Run TASK-1 as a workflow");
    await composer.press("Enter");
    const card = s.window.locator("[data-question-card]");
    await expect(card).toContainText("Run TASK-1 as a workflow?");
    const plan = s.window.locator('[data-testid="question-record"][data-open="true"]');
    await expect(plan).toContainText("Shared base: TASK-1.1, TASK-1.2");
    await expect(plan).toContainText("Second layer: TASK-1.3");
    await answerCard(s.window, "Confirm", undefined, card);
    await showBoard(s.window);
    const workflow = (await getDesktopState(s.window)).workflows[0]!;
    expect(workflow.milestones).toEqual(["Shared base", "Second layer"]);
    const check = async (window: Page) => {
      await expect(stepToggle(window, 1)).toContainText("Shared base");
      await expect(stepToggle(window, 1)).not.toContainText("Step 1");
      await expect(stepToggle(window, 2)).toContainText("Second layer");
      await expect(stepToggle(window, 2)).not.toContainText("Step 2");
    };
    await check(s.window);
    await expect(stepEl(s.window, 1).getByTestId("workflow-step-marker")).toHaveText("1");
    await expect(stepEl(s.window, 2).getByTestId("workflow-step-marker")).toHaveText("2");
    await harness.close();

    const relaunched = await launchBacklogFixture(s.fixture, { repositories: [s.project] });
    harness = relaunched.harness;
    await relaunched.window.locator(`[data-session-id="${workflow.sessionId}"]`).click();
    await showBoard(relaunched.window);
    await check(relaunched.window);
  } finally {
    await harness.close();
    await s.server.close();
  }
});

test("a lead's picks and its Default survive a restart", async () => {
  test.setTimeout(180_000);
  const s = await setup({ defaultThinkingLevel: "high" });
  let harness = s.harness;
  let window = s.window;
  const badges = () =>
    window.locator(".model-selector > .model-selector__anchor > .model-selector__badge");
  const lines = () => window.locator(".model-selector__dropdown .model-selector__item");
  const effortDefaultLine = async (value: string) => {
    await badges().nth(1).click();
    await expect(lines().first().locator("span")).toHaveText(["Default", value]);
  };
  let sessionId = "";
  // The buttons show a pick before main has it, so wait for the saved record.
  const savedEffort = async () => {
    const state = await getDesktopState(window);
    const key = `${state.selectedWorkspaceId}:${sessionId}`;
    return state.extensionFlagsBySession[key]?.["pi-gui-effort-picked"];
  };
  const runEnded = async () => {
    await expect
      .poll(async () =>
        (await getDesktopState(window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === sessionId),
      )
      .toMatchObject({ status: "idle" });
  };
  const restart = async () => {
    await harness.close();
    const relaunched = await launchBacklogFixture(s.fixture, { repositories: [s.project] });
    harness = relaunched.harness;
    window = relaunched.window;
    await window.locator(`.session-row[data-session-id="${sessionId}"]`).click();
  };
  try {
    await startThreadFromSurface(window, { environment: "worktree", prompt: "Fix the sidebar" });
    sessionId = (await getDesktopState(window)).selectedSessionId;
    await expect(window.getByTestId("transcript")).toContainText("Noted.");
    await runEnded();
    await expect(badges()).toHaveText(["Default", "Default"]);
    await effortDefaultLine("medium");
    await window.keyboard.press("Escape");

    await badges().nth(0).click();
    await lines().filter({ hasText: "scripted-test · scripted" }).click();
    await expect(badges().nth(0)).toHaveText("scripted-test:scripted");
    await badges().nth(1).click();
    await lines().filter({ hasText: "Low" }).click();
    await expect(badges()).toHaveText(["scripted-test:scripted", "low"]);
    await expect.poll(savedEffort).toBe("low");
    await restart();
    await expect(badges()).toHaveText(["scripted-test:scripted", "low"]);

    const composer = window.getByTestId("composer");
    await composer.fill("Run TASK-1 as a workflow");
    await composer.press("Enter");
    const card = window.locator("[data-question-card]");
    await expect(card).toContainText("Does this capture what you want?");
    await answerCard(window, "Yes, that's right", undefined, card);
    await expect(card).toContainText("Run TASK-1 as a workflow?");
    await answerCard(window, "Confirm", undefined, card);
    await expect.poll(async () => (await getDesktopState(window)).workflows.length).toBe(1);
    await runEnded();
    await expect(badges()).toHaveText(["scripted-test:scripted", "low"]);

    await badges().nth(1).click();
    await lines().first().click();
    await expect(badges()).toHaveText(["scripted-test:scripted", "Default"]);
    await expect.poll(savedEffort).toBeUndefined();
    await effortDefaultLine("high");
    await window.keyboard.press("Escape");
    await restart();
    await expect(badges()).toHaveText(["scripted-test:scripted", "Default"]);
    await effortDefaultLine("high");
  } finally {
    await harness.close();
    await s.server.close();
  }
});

test("a lifecycle lead keeps an effort picked in New thread", async () => {
  test.setTimeout(120_000);
  const s = await setup({ defaultThinkingLevel: "high" });
  const { window } = s;
  const badges = window.locator(
    ".model-selector > .model-selector__anchor > .model-selector__badge",
  );
  try {
    await openNewThread(window);
    await badges.nth(1).click();
    await window
      .locator(".model-selector__dropdown .model-selector__item")
      .filter({ hasText: "Low" })
      .click();
    await expect(badges).toHaveText(["Default", "low"]);
    // The plugin asks for the picks at the first message, so the pick must be saved by then.
    await startThreadFromSurface(window, { environment: "worktree", prompt: "Fix the sidebar" });
    await expect(window.getByTestId("transcript")).toContainText("Noted.");
    await expect(window.getByTestId("transcript")).toContainText("effort low");
    await expect(badges).toHaveText(["Default", "low"]);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("board statuses", async () => {
  test.setTimeout(180_000);
  const s = await setup();
  try {
    await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    await expect(row(s.window, "TASK-1.2")).toContainText("Running");
    await expect(row(s.window, "TASK-1.3")).toContainText("Waiting on TASK-1.2");

    const lead = leadOf(await getDesktopState(s.window), "TASK-1.2")!;
    await emitTestSessionEvent(s.harness, {
      type: "hostUiRequest",
      sessionRef: lead,
      timestamp: new Date().toISOString(),
      request: { kind: "input", requestId: "q1", title: "Which one?" },
    });
    await expect(row(s.window, "TASK-1.2")).toContainText("Needs you");
    const dialog = s.window.getByRole("dialog", { name: "Which one?" });
    await expect(dialog.getByTestId("question-card-subtask")).toHaveText("TASK-1.2 Second");
    await dialog.getByRole("textbox").fill("The first");
    await dialog.getByTestId("extension-dialog-submit").click();
    await expect(row(s.window, "TASK-1.2")).toContainText("Running");

    await finishLead(s, "TASK-1.2", "closed");
    await tickWorkflows(s.harness);
    await expect(row(s.window, "TASK-1.2")).toContainText("Failed");
    await expect(row(s.window, "TASK-1.3")).toContainText(
      "Blocked: TASK-1.2 ended without a merge",
    );
    expect(leadOf(await getDesktopState(s.window), "TASK-1.3")).toBeUndefined();

    await row(s.window, "TASK-1.2").click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(lead.sessionId);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("workflow messages show as rows from the epic workflow", async () => {
  test.setTimeout(180_000);
  const s = await setup();
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const lead = leadOf(await getDesktopState(s.window), "TASK-1.2")!;
    await row(s.window, "TASK-1.2").click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(lead.sessionId);
    const transcript = s.window.getByTestId("transcript");
    const brief = transcript.getByTestId("thread-message-row");
    await expect(brief).toHaveCount(1, { timeout: 60_000 });
    await expect(brief.getByTestId("message-project-origin")).toHaveText(
      "From epic workflow TASK-1",
    );
    await expect(brief.getByTestId("thread-message-preview")).toHaveText(
      /^Work on backlog task TASK-1\.2/,
    );
    await expect(
      transcript.locator(".timeline-item__bubble", { hasText: "Work on backlog task" }),
    ).toHaveCount(0);
    await brief.getByTestId("thread-message-toggle").click();
    await brief.getByTestId("thread-message-open").click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(workflowRef.sessionId);

    await finishLead(s, "TASK-1.2", "closed");
    await tickWorkflows(s.harness);
    const ended = s.window
      .getByTestId("transcript")
      .getByTestId("thread-message-row")
      .filter({ hasText: "ended without a merge" });
    await expect(ended).toHaveCount(1, { timeout: 60_000 });
    await expect(ended.getByTestId("message-project-origin")).toHaveText(
      "From epic workflow TASK-1, subtask TASK-1.2",
    );
    await expect(
      s.window.locator(".timeline-item__bubble", { hasText: "ended without a merge" }),
    ).toHaveCount(0);
    await expect(s.window.getByTestId("queued-composer-message")).toHaveCount(0);
    // The closed lead is archived at once, so its notice has no thread to open.
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("one click approves every listed design and nothing else", async () => {
  test.setTimeout(180_000);
  const s = await setup({ noEdges: true, askCards: true });
  try {
    await approveWorkflow(s.window);
    for (const taskId of ["TASK-1.2", "TASK-1.3", "TASK-1.4"])
      await expect.poll(async () => leadOf(await getDesktopState(s.window), taskId)).toBeTruthy();
    const dialogs = async (taskId: string) => {
      const state = await getDesktopState(s.window);
      const lead = leadOf(state, taskId)!;
      return state.sessionExtensionUiBySession[`${lead.workspaceId}:${lead.sessionId}`]
        ?.pendingDialogs as readonly { title?: string }[] | undefined;
    };
    for (const taskId of ["TASK-1.2", "TASK-1.3", "TASK-1.4"])
      await expect.poll(async () => (await dialogs(taskId))?.length ?? 0).toBe(1);

    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    const designs = s.window.getByTestId("workflow-designs");
    await expect(designs.locator(".workflow-board__design strong")).toHaveText(["A", "B"]);
    await expect(designs).toContainText("Design A is ready.");
    await expect(designs).toContainText("Design B is ready.");
    await expect(designs).not.toContainText("Merge the pull request.");
    await designs.getByRole("button", { name: "Approve 2 designs" }).click();

    const answers = async () =>
      (await readFile(s.cardLog, "utf8").catch(() => ""))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { title: string; confirmed: boolean })
        .sort((a, b) => a.title.localeCompare(b.title));
    await expect.poll(answers).toEqual([
      { title: "Approve design: A", confirmed: true },
      { title: "Approve design: B", confirmed: true },
    ]);
    await expect.poll(async () => (await dialogs("TASK-1.2"))?.length ?? 0).toBe(0);
    await expect.poll(async () => (await dialogs("TASK-1.3"))?.length ?? 0).toBe(0);
    await expect(s.window.getByTestId("workflow-designs")).toHaveCount(0);
    expect((await dialogs("TASK-1.4"))?.map((dialog) => dialog.title)).toEqual(["Merge it?"]);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("held design approvals show progress at once and a failure shows under the button", async () => {
  test.setTimeout(180_000);
  const s = await setup({ noEdges: true, askCards: true });
  try {
    await approveWorkflow(s.window);
    const dialogCount = async (taskId: string) => {
      const state = await getDesktopState(s.window);
      const lead = leadOf(state, taskId);
      if (!lead) return 0;
      return (
        state.sessionExtensionUiBySession[`${lead.workspaceId}:${lead.sessionId}`]?.pendingDialogs
          ?.length ?? 0
      );
    };
    for (const taskId of ["TASK-1.2", "TASK-1.3", "TASK-1.4"])
      await expect.poll(() => dialogCount(taskId)).toBe(1);

    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    const designs = s.window.getByTestId("workflow-designs");
    await expect(designs.locator(".workflow-board__design strong")).toHaveText(["A", "B"]);

    await slowMainIpc(s.harness, {
      channels: [desktopIpc.respondToHostUiRequest],
      hold: true,
      failWith: "forced approval failure",
    });
    const approve = designs.getByRole("button", { name: "Approve 2 designs" });
    await approve.click();

    await waitForMainIpcCalls(s.harness, desktopIpc.respondToHostUiRequest, 1);
    await expect(approve).toBeDisabled();
    await expect(approve).toHaveAttribute("aria-busy", "true");
    await expect(designs.getByRole("status", { name: "Approving..." }).first()).toBeVisible();
    expect(await readMainIpcReplies(s.harness, desktopIpc.respondToHostUiRequest)).toBe(0);

    await releaseMainIpc(s.harness, desktopIpc.respondToHostUiRequest);
    await expect(designs.getByRole("alert").first()).toContainText("forced approval failure");
    await expect(designs.locator(".workflow-board__design strong")).toHaveText(["A", "B"]);

    // A held success: main removes the cards at once, and the status stays until main answers.
    await slowMainIpc(s.harness, {
      channels: [desktopIpc.respondToHostUiRequest],
      holdReply: true,
    });
    await approve.click();
    await waitForMainIpcCalls(s.harness, desktopIpc.respondToHostUiRequest, 4);
    for (const taskId of ["TASK-1.2", "TASK-1.3"])
      await expect.poll(() => dialogCount(taskId)).toBe(0);
    expect(await readMainIpcReplies(s.harness, desktopIpc.respondToHostUiRequest)).toBe(2);
    await expect(designs.getByRole("status", { name: "Approving..." }).first()).toBeVisible();

    // Leaving the thread unmounts the board; coming back must show the answers still held.
    await row(s.window, "TASK-1.4").click();
    await expect(s.window.getByTestId("workflow-board")).toHaveCount(0);
    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    await showBoard(s.window);
    expect(await readMainIpcReplies(s.harness, desktopIpc.respondToHostUiRequest)).toBe(2);
    await expect(
      s.window
        .getByTestId("workflow-designs")
        .getByRole("status", { name: "Approving..." })
        .first(),
    ).toBeVisible();
    await releaseMainIpc(s.harness, desktopIpc.respondToHostUiRequest);
    await expect(s.window.getByTestId("workflow-designs")).toHaveCount(0);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("two parallel plan calls in one thread save one workflow", async () => {
  test.setTimeout(120_000);
  const s = await setup({ twice: true });
  try {
    await startThreadFromSurface(s.window, {
      environment: "local",
      prompt: "Run TASK-1 as a workflow",
    });
    const openCards = async () => {
      const state = await getDesktopState(s.window);
      const dialogs =
        state.sessionExtensionUiBySession[`${state.selectedWorkspaceId}:${state.selectedSessionId}`]
          ?.pendingDialogs ?? [];
      return {
        workspaceId: state.selectedWorkspaceId,
        sessionId: state.selectedSessionId,
        requestIds: dialogs
          .filter((dialog) => dialog.title === "Run TASK-1 as a workflow?")
          .map((dialog) => dialog.requestId),
      };
    };
    await expect.poll(async () => (await openCards()).requestIds.length).toBe(2);
    // One card shows at a time, so both are answered through the Confirm button's own API at once.
    await s.window.evaluate(
      async ({ workspaceId, sessionId, requestIds }) => {
        await Promise.all(
          requestIds.map((requestId) =>
            globalThis.window.piApp!.respondToHostUiRequest(workspaceId, sessionId, {
              requestId,
              confirmed: true,
            }),
          ),
        );
      },
      await openCards(),
    );
    const toolResults = () =>
      s.server.requests
        .flatMap((request) => request.messages)
        .filter((message) => message.role === "tool")
        .map((message) => message.content);
    await expect.poll(() => toolResults().length).toBe(2);
    expect(
      toolResults().filter((text) => text.includes("The user approved the plan")),
    ).toHaveLength(1);
    expect(toolResults().filter((text) => text.includes("already runs a workflow"))).toHaveLength(
      1,
    );
    expect((await getDesktopState(s.window)).workflows).toHaveLength(1);
    await expect(s.window.locator(".session-row__workflow")).toHaveCount(1);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a task worktree thread runs its project's epic as a workflow", async () => {
  test.setTimeout(120_000);
  const s = await setup();
  try {
    // Only the primary checkout's working copy gets this title; the new worktree starts from the commit.
    const primaryTitle = "Second in the primary checkout";
    const listPath = join(s.project, "backlog", "fixture", "list.json");
    const list = JSON.parse(await readFile(listPath, "utf8")) as {
      tasks: { id: string; title: string }[];
    };
    await writeFile(
      listPath,
      JSON.stringify({
        ...list,
        tasks: list.tasks.map((task) =>
          task.id === "TASK-1.2" ? { ...task, title: primaryTitle } : task,
        ),
      }),
    );
    await startThreadFromSurface(s.window, {
      environment: "worktree",
      prompt: "Run TASK-1 as a workflow",
    });
    const before = await getDesktopState(s.window);
    const caller = before.workspaces.find((entry) => entry.id === before.selectedWorkspaceId)!;
    const project = before.workspaces.find((entry) => entry.path === s.project)!;
    expect(caller.kind).toBe("worktree");
    expect(caller.rootWorkspaceId).toBe(project.id);
    const worktreeList = JSON.parse(
      await readFile(join(caller.path, "backlog", "fixture", "list.json"), "utf8"),
    ) as { tasks: { id: string; title: string }[] };
    expect(worktreeList.tasks.find((task) => task.id === "TASK-1.2")?.title).toBe("Second");
    const card = s.window.locator("[data-question-card]");
    // A lead in a task worktree confirms its understanding of the epic before the plan card.
    await expect(card).toContainText("Does this capture what you want?");
    await answerCard(s.window, "Yes, that's right", undefined, card);
    await expect(card).toContainText("Run TASK-1 as a workflow?");
    const plan = s.window.locator('[data-testid="question-record"][data-open="true"]');
    await expect(plan.locator("tbody tr")).toHaveCount(2);
    await expect(plan.getByRole("listitem")).toHaveText([
      "Shared base: TASK-1.1, TASK-1.2",
      "Second layer: TASK-1.3",
      `TASK-1.2: ${primaryTitle}`,
      "TASK-1.3: Third",
    ]);
    await answerCard(s.window, "Confirm", undefined, card);
    await showBoard(s.window);
    await expect(s.window.getByRole("heading", { name: "Workflow: TASK-1" })).toBeVisible();
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const state = await getDesktopState(s.window);
    expect(state.workflows).toHaveLength(1);
    expect(state.workflows[0]).toMatchObject({
      workspaceId: caller.id,
      sessionId: before.selectedSessionId,
    });
    const lead = state.workspaces.find(
      (entry) => entry.id === leadOf(state, "TASK-1.2")!.workspaceId,
    )!;
    expect(lead.rootWorkspaceId).toBe(project.id);
    expect(dirname(lead.path)).toBe(dirname(caller.path));
    expect(await git(lead.path, "rev-parse", "HEAD")).toBe(s.originHead);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a finished epic ends its own thread on the Done card", async () => {
  test.setTimeout(240_000);
  const s = await setup({ noPullRequests: true });
  try {
    await startThreadFromSurface(s.window, {
      environment: "worktree",
      prompt: "Run TASK-1 as a workflow",
    });
    const epic = await getDesktopState(s.window);
    const epicRef = {
      workspaceId: epic.selectedWorkspaceId!,
      sessionId: epic.selectedSessionId!,
    };
    const card = s.window.locator("[data-question-card]");
    await expect(card).toContainText("Does this capture what you want?", { timeout: 60_000 });
    await answerCard(s.window, "Yes, that's right", undefined, card);
    await expect(card).toContainText("Run TASK-1 as a workflow?", { timeout: 60_000 });
    await answerCard(s.window, "Confirm", undefined, card);
    const finished = () =>
      s.server.requests
        .flatMap((request) => request.messages)
        .filter(
          (message) =>
            message.role === "user" &&
            message.content.includes("No subtask of the epic workflow for TASK-1 is left to run"),
        );

    // The first subtask merges: one is still to run, so the thread is told nothing.
    await expect
      .poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2"), { timeout: 60_000 })
      .toBeTruthy();
    await finishLead(s, "TASK-1.2");
    await expect
      .poll(
        async () => {
          await tickWorkflows(s.harness);
          return leadOf(await getDesktopState(s.window), "TASK-1.3");
        },
        { timeout: 60_000 },
      )
      .toBeTruthy();
    expect(finished()).toEqual([]);
    await expect(card).toHaveCount(0);

    // The last subtask merges: the thread is told once, and its agent shows the Done card.
    await finishLead(s, "TASK-1.3");
    await tickWorkflows(s.harness);
    await expect(card).toContainText("End The epic as completed?", { timeout: 60_000 });
    await tickWorkflows(s.harness);
    expect(new Set(finished().map((message) => message.content))).toEqual(
      new Set([
        [
          "No subtask of the epic workflow for TASK-1 is left to run: 3 merged, 0 skipped.",
          "This says nothing about the epic's goal. Read the epic's backlog task and check its goal and its acceptance criteria against what was merged.",
          "When the goal is met, finish the epic as your instructions say. When it is not, tell the user what is missing and which subtasks would close the gap, and leave this thread open.",
        ].join("\n"),
      ]),
    );
    const row = s.window.locator(`.session-row[data-session-id="${epicRef.sessionId}"]`);
    await expect(row).toContainText("The epic");

    await answerCard(s.window, "Done and archive", undefined, card);
    await expect
      .poll(
        async () => {
          const state = await getDesktopState(s.window);
          return (
            state.workspaces
              .flatMap((workspace) => workspace.sessions)
              .find((session) => session.id === epicRef.sessionId)?.archivedAt !== undefined
          );
        },
        { timeout: 90_000 },
      )
      .toBe(true);
    const stage = JSON.parse(
      await readFile(
        join(
          epic.workspaces.find((workspace) => workspace.id === epicRef.workspaceId)!.path,
          ".pi-gui",
          "bundled-plugins",
          "lifecycle",
          "state.json",
        ),
        "utf8",
      ).catch(() => '{"stage":"removed with the worktree"}'),
    ) as { stage: string };
    expect(["done", "removed with the worktree"]).toContain(stage.stage);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

/** Sets the project's "Intent and scope" to Lead decides, so the workflow lead answers the questions its leads ask in discuss. */
async function leadsDecide(window: Page, type: "understanding" | "merge"): Promise<void> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
  const rootId = workspace.rootWorkspaceId ?? workspace.id;
  await window.evaluate(
    ([id, decisionType]) =>
      globalThis.window.piApp.setLeadDecisionDefault(id, decisionType, "lead"),
    [rootId, type] as const,
  );
  await expect
    .poll(
      async () => (await getDesktopState(window)).leadDecisions.defaultsByWorkspace[rootId]?.[type],
    )
    .toBe("lead");
}

test("a lead's question reaches the user as the workflow lead's own card by default", async () => {
  test.setTimeout(180_000);
  const s = await setup({ questionGate: Promise.resolve() });
  try {
    await approveWorkflow(s.window);
    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    const card = s.window.locator("[data-question-card]");
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card.getByTestId("question-card-subtask")).toHaveText("TASK-1.2 Second");
    await expect(card).toContainText("About: Which database?");
    // The card holds the heading and the options. Its context shows in the open record.
    const own = s.window
      .getByTestId("question-record")
      .filter({ hasText: "About: Which database?" });
    await expect(own).toHaveAttribute("data-open", "true");
    await expect(own).toContainText("The lead needs this from you.");
    await expect(own).toContainText(
      'Asked for subtask TASK-1.2 (Second) of the epic workflow for TASK-1. Its own question: "Which database?"',
    );
    await expect(own).toContainText('Pick Postgres: "Postgres"');
    const relayed = () =>
      s.server.requests
        .flatMap((request) => request.messages)
        .filter((message) => message.role === "user" && message.content.includes("Question id:"))
        .map((message) => message.content);
    expect(new Set(relayed()).size).toBe(1);
    for (const text of [
      "Question: Which database?",
      "Both work.",
      "Options: Postgres | SQLite",
      "Intent and scope is set to Ask me for this thread, so the user decides and you do not. Put it to the user with put_subtask_question_to_user and this question id.",
    ])
      expect(relayed()[0]).toContain(text);
    // The workflow lead's turn ended while its card is open.
    await expect(s.window.locator(".timeline-item--assistant").last()).toContainText(
      "I put it to you.",
    );
    await expect(card).toHaveCount(1);

    await answerCard(s.window, "Pick Postgres", undefined, card);
    await expect
      .poll(
        () =>
          s.server.requests
            .flatMap((request) => request.messages)
            .filter((message) => message.role === "tool")
            .map((message) => message.content)
            .find((text) =>
              text.includes('The workflow thread answered "Which database?" with: Postgres'),
            ),
        { timeout: 60_000 },
      )
      .toBeTruthy();
    await expect(card).toHaveCount(0);
    await expect(s.window.getByTestId("timeline-decision")).toHaveCount(0);
    const answer = s.window.locator('[data-event-kind="decision"]');
    await expect(answer).toHaveCount(1);
    await answer.getByTestId("event-box-toggle").click();
    for (const text of ["TASK-1.2", "Which database?", "Postgres", "the user"])
      await expect(answer).toContainText(text);
    await expect(own.getByTestId("question-record-outcome")).toHaveText("Pick Postgres");
    await expect(own.getByTestId("question-record-subtask")).toHaveText("TASK-1.2 Second");
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a lead's question is answered through the workflow thread", async () => {
  test.setTimeout(180_000);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const s = await setup({ questionGate: gate });
  try {
    await leadsDecide(s.window, "understanding");
    const workflowRef = await approveWorkflow(s.window);
    const workflowRow = s.window
      .locator(".session-row")
      .filter({ hasText: "Epic workflow" })
      .first();
    const transcriptOf = async () =>
      ((await getSelectedTranscript(s.window))?.transcript ?? []) as {
        role?: string;
        customType?: string;
        text?: string;
        threadMessage?: unknown;
      }[];
    await expect
      .poll(async () =>
        (await transcriptOf()).some((m) => m.threadMessage && m.text?.includes("Question id:")),
      )
      .toBe(true);

    // The question is open: the lead shows nothing to answer, and the board says Running.
    const lead = leadOf(await getDesktopState(s.window), "TASK-1.2")!;
    await expect(row(s.window, "TASK-1.2")).toContainText("Running");
    await expandWorkflow(s.window);
    const leadRow = s.window.locator(`.session-row[data-session-id="${lead.sessionId}"]`);
    await expect(leadRow).not.toHaveAttribute("data-sidebar-indicator", "waiting");
    await leadRow.click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(lead.sessionId);
    await expect(s.window.locator("[data-question-card]")).toHaveCount(0);
    await expect(s.window.getByRole("dialog")).toHaveCount(0);
    await expect(leadRow).not.toHaveAttribute("data-sidebar-indicator", "waiting");

    await workflowRow.click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(workflowRef.sessionId);
    const asked = (await transcriptOf()).find(
      (m) => m.threadMessage && m.text?.includes("Question id:"),
    )!;
    for (const text of [
      "TASK-1.2",
      "Second",
      "Which database?",
      "Both work.",
      "Postgres",
      "SQLite",
      "Question id:",
      "answer_subtask_question",
    ])
      expect(asked.text).toContain(text);
    const transcript = s.window.getByTestId("transcript");
    const rows = transcript.getByTestId("thread-message-row");
    await expect(rows).toHaveCount(1);
    await expect(rows.getByTestId("message-project-origin")).toHaveText(
      "From epic workflow TASK-1, subtask TASK-1.2",
    );
    await expect(rows.getByTestId("thread-message-preview")).toHaveText(
      "Question: Which database?",
    );
    await expect(
      transcript.locator(".timeline-item__bubble", { hasText: "Which database?" }),
    ).toHaveCount(0);
    await expect(s.window.getByTestId("queued-composer-message")).toHaveCount(0);

    await rows.getByTestId("thread-message-toggle").click();
    await rows.getByTestId("thread-message-open").click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(lead.sessionId);
    await workflowRow.click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(workflowRef.sessionId);

    release();
    const decisionEntry = s.window.getByTestId("timeline-decision");
    await expect(decisionEntry).toHaveCount(1, { timeout: 60_000 });
    await expect(decisionEntry).toHaveAttribute("data-decided-by", "workflow-lead");
    await decisionEntry.getByTestId("event-box-toggle").click();
    for (const text of [
      "Decided by the workflow lead",
      "TASK-1.2",
      "Which database?",
      "Postgres",
      "The epic names Postgres.",
      "None.",
      "TASK-1.2 uses Postgres.",
    ])
      await expect(decisionEntry).toContainText(text);
    await expect
      .poll(
        async () =>
          (await transcriptOf()).find((m) => m.customType === "workflow-answer")?.text ?? "",
        { timeout: 60_000 },
      )
      .toContain("The user picked eu.");
    const record = (await transcriptOf()).find((m) => m.customType === "workflow-answer")!;
    for (const text of ["TASK-1.2", "Which region?", "eu", "the user"])
      expect(record.text).toContain(text);
    await expect(decisionEntry).toHaveCount(1);
    const answers = s.window
      .getByTestId("timeline-custom-message")
      .filter({ has: s.window.locator(".event-box__label", { hasText: "Workflow answer" }) });
    await expect(answers).toHaveCount(1);
    await answers.getByTestId("event-box-toggle").click();
    for (const text of ["TASK-1.2", "Which region?", "eu", "the user", "The user picked eu."])
      await expect(answers).toContainText(text);
    await expect(answers.locator("xpath=self::*[@data-testid='timeline-decision']")).toHaveCount(0);
    await expect(transcript.locator('[data-event-kind="decision"]')).toHaveCount(2);
    await expect(
      transcript.locator(".timeline-tool", { hasText: "answer_subtask_question" }),
    ).toHaveCount(0);

    // The lead's own thread says who decided each answer.
    await leadRow.click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(lead.sessionId);
    const leadDecision = s.window.getByTestId("timeline-decision");
    await expect(leadDecision).toHaveCount(1, { timeout: 60_000 });
    await expect(leadDecision).toHaveAttribute("data-decided-by", "workflow-lead");
    await expect(leadDecision).toContainText("Decided by the workflow lead");
    await expect(leadDecision).toContainText("Postgres");
    const leadAnswer = s.window.getByTestId("timeline-custom-message").filter({
      has: s.window.locator(".event-box__label", { hasText: "Workflow answer" }),
    });
    await leadAnswer.getByTestId("event-box-toggle").click();
    await expect(leadAnswer).toContainText("Decided by the user");
    await expect(leadAnswer).toContainText("eu");

    await expect
      .poll(() =>
        s.server.requests
          .flatMap((request) => request.messages)
          .filter((message) => message.role === "tool")
          .map((message) => message.content)
          .find((text) => text.includes("The workflow thread answered")),
      )
      .toContain('The workflow thread answered "Which database?" with: Postgres');
    const result = s.server.requests
      .flatMap((request) => request.messages)
      .find(
        (message) =>
          message.role === "tool" && message.content.includes("The workflow thread answered"),
      )!;
    expect(result.content).toContain("counts as the user's answer");
  } finally {
    release();
    await s.harness.close();
    await s.server.close();
  }
});

test("a subtask lead's merge card goes through the workflow thread, to the user or the workflow lead", async () => {
  test.setTimeout(300_000);
  for (const decider of ["user", "lead"] as const) {
    const s = await setup({ readyPr: true });
    try {
      if (decider === "lead") await leadsDecide(s.window, "merge");
      await approveWorkflow(s.window);
      await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
      const approval = async () => {
        const state = await getDesktopState(s.window);
        if (!leadOf(state, "TASK-1.2")) return undefined;
        const path = join(
          leadPath(state, "TASK-1.2"),
          ".pi-gui",
          "bundled-plugins",
          "lifecycle",
          "state.json",
        );
        const saved = await readFile(path, "utf8").catch(() => "{}");
        return (JSON.parse(saved) as { mergeApproval?: unknown }).mergeApproval;
      };
      const queued = async () => {
        const state = await getDesktopState(s.window);
        const lead = leadOf(state, "TASK-1.2");
        return state.mergeQueue
          .flatMap((lane) => lane.entries)
          .filter((entry) => entry.sessionId === lead?.sessionId)
          .map((entry) => entry.pr);
      };
      const card = s.window.locator("[data-question-card]");
      const decision = s.window.getByTestId("timeline-decision");
      if (decider === "user") {
        await expect(card).toContainText("About: PR #21 is ready. Merge it?", { timeout: 60_000 });
        await expect(card.getByTestId("question-card-subtask")).toHaveText("TASK-1.2 Second");
        expect(await approval()).toBeUndefined();
        expect(await queued()).toEqual([]);
        await answerCard(s.window, "Pick Merge, keep open", undefined, card);
      }
      await expect.poll(queued, { timeout: 60_000 }).toEqual([21]);
      expect(await approval()).toEqual({
        pr: 21,
        archive: false,
        ...(decider === "lead" ? { by: "agent" } : {}),
      });
      await expect(card).toHaveCount(0);
      if (decider === "lead") {
        await expect(decision).toHaveCount(1);
        await expect(decision).toHaveAttribute("data-decided-by", "workflow-lead");
        expect(
          s.server.requests
            .flatMap((request) => request.messages)
            .some((message) => message.content.includes("put_subtask_question_to_user and this")),
        ).toBe(false);
      } else await expect(decision).toHaveCount(0);
    } finally {
      await s.harness.close();
      await s.server.close();
    }
  }
});

test("stop on a workflow thread ends a lead that waits on a question", async () => {
  test.setTimeout(180_000);
  const s = await setup({ storeTool: true });
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect
      .poll(async () => {
        const lead = leadOf(await getDesktopState(s.window), "TASK-1.2");
        return lead
          ? (await getDesktopState(s.window)).workspaces
              .flatMap((workspace) => workspace.sessions)
              .find((session) => session.id === lead.sessionId)?.status
          : undefined;
      })
      .toBe("running");
    await s.window.evaluate(async (target) => {
      await globalThis.window.piApp?.selectSession(target);
    }, workflowRef);
    await expect(s.window.locator("[data-question-card]")).toContainText("About: Which store?", {
      timeout: 60_000,
    });
    await s.window.evaluate(() => {
      globalThis.window.piApp?.cancelCurrentRun().catch(() => undefined);
    });
    await expect
      .poll(
        async () => {
          const state = await getDesktopState(s.window);
          const lead = leadOf(state, "TASK-1.2");
          return state.workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((session) => session.id === lead?.sessionId)?.status;
        },
        { timeout: 15_000 },
      )
      .toBe("idle");
    await expect(
      s.window.locator("[data-question-card]").filter({ hasText: "Which store?" }),
    ).toHaveCount(0);
  } finally {
    await s.harness.close().catch(() => undefined);
    await s.server.close();
  }
});

test("a lead's cards reach the user through the workflow lead, and its text prompt shows as it is", async () => {
  test.setTimeout(180_000);
  const s = await setup({ noEdges: true, askCards: "mixed" });
  try {
    await approveWorkflow(s.window);
    const openCards = async (taskId: string) => {
      const state = await getDesktopState(s.window);
      const lead = leadOf(state, taskId);
      return lead
        ? (state.sessionExtensionUiBySession[`${lead.workspaceId}:${lead.sessionId}`]
            ?.pendingDialogs.length ?? 0)
        : 0;
    };
    for (const taskId of ["TASK-1.2", "TASK-1.3", "TASK-1.4"])
      await expect.poll(() => openCards(taskId)).toBe(1);

    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    const card = s.window.locator("[data-question-card]");
    const records = s.window.getByTestId("question-record");
    const approval = records.filter({ hasText: "About: Approve design: A" });
    const store = records.filter({ hasText: "About: Which store?" });
    // Both of the workflow lead's own cards are open at once: one does not block the other.
    await expect(approval).toHaveAttribute("data-open", "true", { timeout: 60_000 });
    await expect(store).toHaveAttribute("data-open", "true", { timeout: 60_000 });
    await expect(approval.getByTestId("question-record-subtask")).toHaveText("TASK-1.2 Second");
    await expect(store.getByTestId("question-record-subtask")).toHaveText("TASK-1.3 Third");
    await expect(records.filter({ hasText: "Which region?" })).toHaveCount(0);
    // A workflow thread shows one card at a time, the oldest first.
    await expect(card).toHaveCount(1);
    await expect(s.window.getByRole("dialog")).toHaveCount(0);
    const first = (await card.textContent())!.includes("Approve design: A") ? "design" : "store";
    const answerDesign = async () => {
      await expect(card.getByTestId("question-card-subtask")).toHaveText("TASK-1.2 Second");
      await expect(card).toContainText("About: Approve design: A");
      await answerCard(s.window, "Approve", undefined, card);
    };
    const answerStore = async () => {
      await expect(card.getByTestId("question-card-subtask")).toHaveText("TASK-1.3 Third");
      await expect(card).toContainText("About: Which store?");
      await answerCard(s.window, "Pick Disk", undefined, card);
    };
    await (first === "design" ? answerDesign() : answerStore());
    await expect(card).toHaveCount(1);
    await expect(s.window.getByRole("dialog")).toHaveCount(0);
    await (first === "design" ? answerStore() : answerDesign());

    await expect(card).toHaveCount(0);
    const dialog = s.window.getByRole("dialog", { name: "Which region?" });
    await expect(dialog).toHaveCount(1);
    await expect(dialog.getByTestId("question-card-subtask")).toHaveText("TASK-1.4 Fourth");
    await dialog.getByRole("textbox").fill("eu");
    await dialog.getByTestId("extension-dialog-submit").click();

    const answers = async () =>
      (await readFile(s.cardLog, "utf8").catch(() => ""))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { title: string; answer: unknown })
        .sort((a, b) => a.title.localeCompare(b.title));
    await expect.poll(answers).toEqual([
      { title: "Approve design: A", answer: true },
      { title: "Which region?", answer: "eu" },
      { title: "Which store?", answer: "Disk" },
    ]);
    await expect(card).toHaveCount(0);
    await expect(s.window.getByRole("dialog")).toHaveCount(0);

    await expect(approval.getByTestId("question-record-outcome")).toHaveText("Approve");
    await expect(store.getByTestId("question-record-outcome")).toHaveText("Pick Disk");
    const labelled = records.filter({ has: s.window.getByTestId("question-record-subtask") });
    await expect(labelled).toHaveCount(2);
    // The lead's own card, with its tabs, is not copied: it stays in the lead's thread.
    await expect(records.getByRole("tab")).toHaveCount(0);

    await s.window.locator('[data-testid="workflow-row"][data-task-id="TASK-1.2"]').click();
    await expect(s.window.locator(".chat-header__title")).toContainText("TASK-1.2 Second");
    await expect(records).toHaveCount(1);
    await expect(records.getByTestId("question-record-outcome")).toHaveText("Confirm");
    await expect(records.getByTestId("question-record-subtask")).toHaveCount(0);
    await records.getByTestId("question-record-toggle").click();
    await expect(records.getByRole("tab")).toHaveText(["Proposal", "Design"]);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a lead thread shows no card and no waiting mark", async () => {
  test.setTimeout(180_000);
  const notificationLogPath = join(
    tmpdir(),
    `epic-notifications-${process.pid}-${Date.now()}.jsonl`,
  );
  const s = await setup({ notificationLogPath });
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const lead = leadOf(await getDesktopState(s.window), "TASK-1.2")!;
    await createNamedThread(s.window, "Other thread");
    await setSessionVisibilityOverride(s.harness, "active");
    const ask = (request: object) =>
      emitTestSessionEvent(s.harness, {
        type: "hostUiRequest",
        sessionRef: lead,
        timestamp: new Date().toISOString(),
        request,
      } as never);
    await ask({
      kind: "confirm",
      requestId: "d1",
      title: "Approve design: A",
      message: "Design A is ready.",
    });
    await ask({ kind: "input", requestId: "r1", title: "Which region?" });

    const entries = async () =>
      (await readOptionalLog(notificationLogPath))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { sessionRef: SessionRef; title: string; body: string });
    // The confirmation notifies as the workflow lead's own card, the text prompt as it is.
    for (const text of ["About: Approve design: A", "Which region?"])
      await expect
        .poll(async () => (await entries()).filter((entry) => entry.body.includes(text)), {
          timeout: 60_000,
        })
        .toHaveLength(1);
    expect(
      (await entries()).filter((entry) => entry.body.includes("Approve design: A")),
    ).toHaveLength(1);
    for (const entry of (await entries()).filter(
      (item) => item.body.includes("Approve design: A") || item.body.includes("Which region?"),
    )) {
      expect(entry.sessionRef).toEqual(workflowRef);
      expect(entry.title).toBe("Epic workflow");
    }
    expect((await entries()).some((entry) => entry.sessionRef.sessionId === lead.sessionId)).toBe(
      false,
    );

    const workflowRow = s.window.locator(`[data-session-id="${workflowRef.sessionId}"]`);
    await expandWorkflow(s.window);
    const leadRow = s.window.locator(`.session-row[data-session-id="${lead.sessionId}"]`);
    await leadRow.click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(lead.sessionId);
    await expect(s.window.locator("[data-question-card]")).toHaveCount(0);
    await expect(s.window.getByRole("dialog")).toHaveCount(0);
    await expect(leadRow).not.toHaveAttribute("data-sidebar-indicator", "waiting");
    await expect(workflowRow).toHaveAttribute("data-sidebar-indicator", "waiting");

    const leadDialogIds = async () => {
      const state = await getDesktopState(s.window);
      return (
        state.sessionExtensionUiBySession[`${lead.workspaceId}:${lead.sessionId}`]
          ?.pendingDialogs ?? []
      ).map((dialog) => dialog.requestId);
    };
    await workflowRow.click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(workflowRef.sessionId);
    expect(await leadDialogIds()).toEqual(["d1", "r1"]);

    const card = s.window.locator("[data-question-card]");
    await expect(card.getByTestId("question-card-subtask")).toHaveText("TASK-1.2 Second");
    await expect(card).toContainText("About: Approve design: A");
    await answerCard(s.window, "Approve", undefined, card);
    const dialog = s.window.getByRole("dialog", { name: "Which region?" });
    await dialog.getByRole("textbox").fill("eu");
    await dialog.getByTestId("extension-dialog-submit").click();
    await expect.poll(leadDialogIds).toEqual([]);
    await expect(workflowRow).not.toHaveAttribute("data-sidebar-indicator", "waiting");
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a subtask lead and its worker are read-only, and chat with workflow returns", async () => {
  test.setTimeout(180_000);
  const s = await setup();
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const lead = leadOf(await getDesktopState(s.window), "TASK-1.2")!;
    const created = await createChild(
      s.harness,
      lead,
      "Role: implementer | Effort: low | Task: Second",
    );
    const childSessionId = String(created.details?.childSessionId);
    await expect
      .poll(async () =>
        (await getDesktopState(s.window)).childThreadLinks.some(
          (entry) =>
            entry.parentSessionId === lead.sessionId && entry.childSessionId === childSessionId,
        ),
      )
      .toBe(true);

    const window = s.window;
    const tablist = window.getByRole("tablist", { name: "Task threads" });
    const readOnly = window.getByTestId("composer-read-only");
    const expectReadOnly = async () => {
      await expect(readOnly).toBeVisible();
      await expect(readOnly.locator(".composer__read-only-notice")).toHaveCount(1);
      await expect(readOnly.locator(".composer__read-only-notice")).toHaveText(
        "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.",
      );
      const badges = readOnly.locator(".model-selector__badge");
      expect(await badges.count()).toBeGreaterThan(0);
      for (const badge of await badges.all()) await expect(badge).toBeDisabled();
      await expect(readOnly.locator(".context-meter")).toHaveCount(1);
      await expect(readOnly.getByRole("button", { name: "Chat with Workflow" })).toBeVisible();
      await expect(tablist.getByRole("tab")).toHaveText(["Lead", "Implementer"]);
      await expect(window.getByRole("button", { name: "Chat with Lead" })).toHaveCount(0);
      await expect(window.getByTestId("composer")).toHaveCount(0);
      await expect(window.getByTestId("send")).toHaveCount(0);
      await expect(window.locator("footer.composer textarea")).toHaveCount(0);
      await expect(window.locator("footer.composer input")).toHaveCount(0);
      await expect(
        window.locator('footer.composer [contenteditable]:not([contenteditable="false"])'),
      ).toHaveCount(0);
      for (const name of ["Attach files", "Send message", "Stop run"]) {
        await expect(window.getByRole("button", { name, exact: true })).toHaveCount(0);
      }
      const enabled = await readOnly.locator("button:not([disabled])").evaluateAll((nodes) =>
        nodes.map((node) => ({
          chat: node.textContent?.trim() === "Chat with Workflow",
          ring: node.classList.contains("context-meter__ring"),
        })),
      );
      expect(enabled.every((item) => item.chat || item.ring)).toBe(true);
    };

    await expandWorkflow(window);
    const leadRow = window.locator(`.session-row[data-session-id="${lead.sessionId}"]`);
    await leadRow.click();
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId)
      .toBe(lead.sessionId);
    await expectReadOnly();
    await readOnly.getByRole("button", { name: "Chat with Workflow" }).click();
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId)
      .toBe(workflowRef.sessionId);
    await expect(readOnly).toHaveCount(0);
    await expect(window.getByTestId("composer")).toBeVisible();
    await expect(window.getByTestId("composer")).toBeEditable();
    await leadRow.click();
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId)
      .toBe(lead.sessionId);
    await tablist.getByRole("tab", { name: "Implementer", exact: true }).click();
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId)
      .toBe(childSessionId);
    await expectReadOnly();

    await window.getByRole("button", { name: "Chat with Workflow" }).click();
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId)
      .toBe(workflowRef.sessionId);
    await expect(readOnly).toHaveCount(0);
    await expect(window.getByTestId("composer")).toBeVisible();
    await expect(window.getByTestId("composer")).toBeEditable();
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

async function startWorkflowFromSurface(window: Page): Promise<SessionRef> {
  await startThreadFromSurface(window, {
    environment: "local",
    prompt: "Run TASK-1 as a workflow",
  });
  const card = window.locator("[data-question-card]").filter({
    hasText: "Run TASK-1 as a workflow?",
  });
  await answerCard(window, "Confirm", undefined, card);
  await showBoard(window);
  const state = await getDesktopState(window);
  const workflow = state.workflows.find((entry) => entry.sessionId === state.selectedSessionId)!;
  return { workspaceId: workflow.workspaceId, sessionId: workflow.sessionId };
}

async function setupSteps() {
  const s = await setup({ steps: true });
  const workflowRef = await startWorkflowFromSurface(s.window);
  await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
  return { ...s, workflowRef };
}

const stepEl = (window: Page, n: number) => window.getByTestId("workflow-step").nth(n - 1);
const stepToggle = (window: Page, n: number) =>
  stepEl(window, n).getByTestId("workflow-step-toggle");
const rowStatus = (window: Page, taskId: string) =>
  row(window, taskId).getByTestId("workflow-status");
const rowIcon = (window: Page, taskId: string) =>
  row(window, taskId).getByTestId("workflow-status-icon");

test("board steps", async () => {
  test.setTimeout(180_000);
  const s = await setupSteps();
  const w = s.window;
  try {
    await expect(w.getByTestId("workflow-step")).toHaveCount(4);
    const step1 = stepEl(w, 1);
    await expect(step1).toHaveAttribute("data-complete", "true");
    await expect(step1.getByTestId("workflow-step-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(step1.getByTestId("workflow-step-toggle")).toContainText("1 of 1 done");
    await expect(row(w, "TASK-1.1")).toHaveCount(0);

    const marker = (n: number) => stepEl(w, n).getByTestId("workflow-step-marker");
    await expect(marker(1).locator('[data-icon="check"]')).toBeVisible();
    await expect(marker(1)).not.toContainText(/\d/);
    for (const n of [2, 3, 4]) {
      await expect(marker(n)).toHaveText(String(n));
      await expect(marker(n).locator('[data-icon="check"]')).toHaveCount(0);
    }
    for (const n of [1, 2, 3]) {
      await expect(stepEl(w, n).getByTestId("workflow-step-line")).toBeVisible();
      await expect(stepEl(w, n).getByTestId("workflow-step-line")).toHaveCount(1);
    }
    await expect(stepEl(w, 4).getByTestId("workflow-step-line")).toHaveCount(0);
    await expect(stepEl(w, 1).getByTestId("workflow-step-line")).toHaveAttribute(
      "data-complete",
      "true",
    );
    await expect(stepEl(w, 2).getByTestId("workflow-step-line")).toHaveAttribute(
      "data-complete",
      "false",
    );

    const toggle = (n: number) => stepToggle(w, n);
    const counts = [
      [1, 1],
      [0, 2],
      [0, 2],
      [0, 1],
    ];
    for (const [i, [now, max]] of counts.entries()) {
      const bar = toggle(i + 1).getByRole("progressbar");
      await expect(bar).toHaveCount(1);
      await expect(bar).toHaveAttribute("aria-valuenow", String(now));
      await expect(bar).toHaveAttribute("aria-valuemax", String(max));
    }
    await expect(toggle(3)).toContainText("after TASK-1.2");
    await expect(toggle(3)).toContainText("0 of 2 done");
    for (const n of [1, 2, 4]) await expect(toggle(n)).not.toContainText("after");

    const expected = [
      ["TASK-1.2", "Running", "running"],
      ["TASK-1.4", "Ready - queued", "queued"],
      ["TASK-1.3", "Waiting", "waiting"],
      ["TASK-1.6", "Waiting", "waiting"],
      ["TASK-1.5", "Waiting on TASK-1.3", "waiting"],
    ] as const;
    for (const [id, text, status] of expected) {
      await expect(rowStatus(w, id)).toBeVisible();
      await expect(rowStatus(w, id)).toHaveText(text);
      await expect(row(w, id)).toHaveAttribute("data-status", status);
      await expect(rowIcon(w, id)).toHaveCount(1);
      await expect(rowIcon(w, id)).toBeVisible();
      await expect(rowIcon(w, id)).toHaveAttribute("data-icon", status);
      const order = await row(w, id).evaluate((el) => {
        const icon = el.querySelector('[data-testid="workflow-status-icon"]')!;
        const text = el.querySelector('[data-testid="workflow-status"]')!;
        return icon.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING;
      });
      expect(order).toBeTruthy();
    }

    await toggle(1).click();
    await expect(toggle(1)).toHaveAttribute("aria-expanded", "true");
    await expect(rowStatus(w, "TASK-1.1")).toHaveText("Done");
    await expect(rowIcon(w, "TASK-1.1")).toBeVisible();
    await expect(rowIcon(w, "TASK-1.1")).toHaveAttribute("data-icon", "done");
    const rowIds = [["TASK-1.1"], ["TASK-1.2", "TASK-1.4"], ["TASK-1.3", "TASK-1.6"], ["TASK-1.5"]];
    for (const [i, ids] of rowIds.entries()) {
      expect(
        await stepEl(w, i + 1)
          .getByTestId("workflow-row")
          .evaluateAll((els) => els.map((el) => el.getAttribute("data-task-id"))),
      ).toEqual(ids);
    }

    await w.getByTestId("workflow-board").evaluate((el) => {
      el.style.width = "260px";
    });
    const hint = toggle(3).locator(".workflow-board__hint");
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText("after TASK-1.2");
    const hintBox = (await hint.boundingBox())!;
    const toggleBox = (await toggle(3).boundingBox())!;
    const rowBox = (await row(w, "TASK-1.3").boundingBox())!;
    const boardBox = (await w.getByTestId("workflow-board").boundingBox())!;
    expect(hintBox.y + hintBox.height).toBeLessThanOrEqual(toggleBox.y + toggleBox.height);
    expect(hintBox.y).toBeGreaterThanOrEqual(toggleBox.y);
    expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(rowBox.y);
    expect(hintBox.x).toBeGreaterThanOrEqual(toggleBox.x);
    expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(toggleBox.x + toggleBox.width);
    expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(boardBox.x + boardBox.width);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("finished leads of any outcome are archived with their workers", async () => {
  test.setTimeout(240_000);
  const s = await setup({ noEdges: true });
  try {
    const workflowRef = await approveWorkflow(s.window);
    const taskIds = ["TASK-1.2", "TASK-1.3", "TASK-1.4"];
    for (const taskId of taskIds)
      await expect.poll(async () => leadOf(await getDesktopState(s.window), taskId)).toBeTruthy();
    const sessionOf = (state: DesktopAppState, id: string) =>
      state.workspaces.flatMap((workspace) => workspace.sessions).find((entry) => entry.id === id);
    for (const taskId of taskIds)
      await expect
        .poll(async () => {
          const state = await getDesktopState(s.window);
          return sessionOf(state, leadOf(state, taskId)!.sessionId)?.status;
        })
        .toBe("idle");

    const stateNow = await getDesktopState(s.window);
    const leads = Object.fromEntries(taskIds.map((id) => [id, leadOf(stateNow, id)!]));
    const workers: Record<string, string> = {};
    for (const taskId of ["TASK-1.2", "TASK-1.4"]) {
      await runOrchestrationRuntimeTool(s.harness, {
        sessionRef: leads[taskId]!,
        toolName: "create_child_thread",
        toolCallId: `worker-${taskId}`,
        params: { prompt: `Role: implementer | Effort: low | Task: ${taskId}\nSay hello.` },
      });
      await expect
        .poll(async () => {
          const state = await getDesktopState(s.window);
          const link = state.childThreadLinks.find(
            (entry) => entry.parentSessionId === leads[taskId]!.sessionId,
          );
          workers[taskId] = link?.childSessionId ?? "";
          return link ? sessionOf(state, link.childSessionId)?.status : undefined;
        })
        .toBe("idle");
    }

    await finishLead(s, "TASK-1.2");
    await finishLead(s, "TASK-1.3", "completed");
    await finishLead(s, "TASK-1.4", "closed");
    const paths = await getDesktopState(s.window).then((state) =>
      taskIds.map((id) => leadPath(state, id)),
    );
    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    await closeLeads(
      s,
      taskIds.map((id) => leads[id]!.sessionId),
    );
    await tickWorkflows(s.harness);

    const archived = async () =>
      (await getDesktopState(s.window)).workspaces
        .flatMap((workspace) => workspace.sessions)
        .filter((session) => session.archivedAt)
        .map((session) => session.id)
        .sort();
    await expect
      .poll(archived)
      .toEqual(
        [
          leads["TASK-1.2"]!.sessionId,
          workers["TASK-1.2"]!,
          leads["TASK-1.3"]!.sessionId,
          leads["TASK-1.4"]!.sessionId,
          workers["TASK-1.4"]!,
        ].sort(),
      );
    expect((await getDesktopState(s.window)).selectedSessionId).toBe(workflowRef.sessionId);
    // An archived lead loses its worktree.
    for (const path of paths) await expect.poll(() => existsSync(path)).toBe(false);
    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    const closedNotice = s.window
      .getByTestId("transcript")
      .getByTestId("thread-message-row")
      .filter({ hasText: /Subtask TASK-1\.4 \(.*ended without a merge: its lead closed it\./s });
    await expect(closedNotice).toHaveCount(1, { timeout: 60_000 });

    // A lead whose worktree was removed cannot be restored; the workflow keeps counting it as done.
    await tickWorkflows(s.harness);
    for (const fold of await s.window.getByTestId("workflow-done-fold").all()) await fold.click();
    await expect(row(s.window, "TASK-1.2")).toContainText("Done");
    await expect(row(s.window, "TASK-1.3")).toContainText("Done");
    await expect(row(s.window, "TASK-1.4")).toContainText("Failed");
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

/**
 * A pass of the loop that finds a finished lead starts the lead's closing turn and archives
 * nothing. This runs that pass and waits until the turn is over, so the next pass archives.
 */
async function closeLeads(s: Setup, sessionIds: readonly string[]) {
  const closing = () =>
    s.server.requests.filter((request) =>
      request.messages.some((message) => message.content.includes("pi-gui is archiving this task")),
    ).length;
  const before = closing();
  await tickWorkflows(s.harness);
  await expect.poll(() => closing() - before, { timeout: 60_000 }).toBe(sessionIds.length);
  for (const sessionId of sessionIds)
    await expect
      .poll(
        async () =>
          (await getDesktopState(s.window)).workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((entry) => entry.id === sessionId)?.status,
        { timeout: 60_000 },
      )
      .toBe("idle");
}

async function leadWorktree(state: DesktopAppState, taskId: string) {
  const lead = leadOf(state, taskId)!;
  const workspace = state.workspaces.find((entry) => entry.id === lead.workspaceId)!;
  return { lead, path: workspace.path, branch: workspace.branchName! };
}

async function branchExists(repo: string, branch: string): Promise<boolean> {
  return git(repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(
    () => true,
    () => false,
  );
}

test("archiving the workflow thread removes each lead's worktree", async () => {
  test.setTimeout(240_000);
  const s = await setup({ noEdges: true });
  try {
    const workflowRef = await approveWorkflow(s.window);
    const taskIds = ["TASK-1.2", "TASK-1.3", "TASK-1.4"];
    for (const taskId of taskIds)
      await expect.poll(async () => leadOf(await getDesktopState(s.window), taskId)).toBeTruthy();
    const sessionOf = (state: DesktopAppState, id: string) =>
      state.workspaces.flatMap((workspace) => workspace.sessions).find((entry) => entry.id === id);
    for (const taskId of taskIds)
      await expect
        .poll(async () => {
          const state = await getDesktopState(s.window);
          return sessionOf(state, leadOf(state, taskId)!.sessionId)?.status;
        })
        .toBe("idle");
    const state = await getDesktopState(s.window);
    const worktrees = await Promise.all(taskIds.map((id) => leadWorktree(state, id)));
    for (const worktree of worktrees) {
      expect(existsSync(worktree.path)).toBe(true);
      expect(await branchExists(s.project, worktree.branch)).toBe(true);
    }

    await runOrchestrationRuntimeTool(s.harness, {
      sessionRef: worktrees[0]!.lead,
      toolName: "create_child_thread",
      toolCallId: "worker-running",
      params: { prompt: "Role: implementer | Effort: low | Task: TASK-1.2\nHANG_WORKER" },
    });
    let workerId = "";
    await expect
      .poll(async () => {
        const now = await getDesktopState(s.window);
        const link = now.childThreadLinks.find(
          (entry) => entry.parentSessionId === worktrees[0]!.lead.sessionId,
        );
        workerId = link?.childSessionId ?? "";
        return link ? sessionOf(now, link.childSessionId)?.status : undefined;
      })
      .toBe("running");

    await s.window.evaluate(
      (target) => globalThis.window.piApp.archiveSession(target),
      workflowRef,
    );

    await expect
      .poll(async () => {
        const now = await getDesktopState(s.window);
        return [...worktrees.map((entry) => entry.lead.sessionId), workerId].map(
          (id) => sessionOf(now, id)?.archivedAt !== undefined,
        );
      })
      .toEqual([true, true, true, true]);
    const after = await getDesktopState(s.window);
    expect(sessionOf(after, workerId)?.status).not.toBe("running");
    for (const worktree of worktrees) {
      await expect.poll(() => existsSync(worktree.path)).toBe(false);
      await expect.poll(() => branchExists(s.project, worktree.branch)).toBe(false);
    }
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a finished lead archived by the workflow loses its worktree", async () => {
  test.setTimeout(240_000);
  const s = await setup({ noEdges: true });
  try {
    await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    await expect
      .poll(async () => {
        const state = await getDesktopState(s.window);
        const id = leadOf(state, "TASK-1.2")!.sessionId;
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((entry) => entry.id === id)?.status;
      })
      .toBe("idle");
    const { lead, path, branch } = await leadWorktree(await getDesktopState(s.window), "TASK-1.2");
    expect(existsSync(path)).toBe(true);
    await finishLead(s, "TASK-1.2");
    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
    await tickWorkflows(s.harness);
    // The first pass starts the lead's closing turn, which runs while the worktree still exists.
    expect(existsSync(path)).toBe(true);
    await closeLeads(s, [lead.sessionId]);
    await tickWorkflows(s.harness);
    await expect
      .poll(async () =>
        (await getDesktopState(s.window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((entry) => entry.id === lead.sessionId)
          ?.archivedAt?.toString(),
      )
      .toBeTruthy();
    await expect.poll(() => existsSync(path)).toBe(false);
    await expect.poll(() => branchExists(s.project, branch)).toBe(false);
    // The lead's task report has the stage the app saw, from its start to its close.
    const { reports } = JSON.parse(
      readFileSync(join(s.fixture.userDataDir, "task-reports.json"), "utf8"),
    ) as { reports: { sessionId: string; stages: { stage: string; ms: number }[] }[] };
    const report = reports.find((entry) => entry.sessionId === lead.sessionId)!;
    expect(report.stages.map((entry) => entry.stage)).toEqual(["discuss", "done"]);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

const testHook = <T>(harness: DesktopHarness, name: string) =>
  harness.electronApp.evaluate(
    (_electron, hook) =>
      (globalThis as unknown as { __PI_APP_TEST_HOOKS: Record<string, () => unknown> })
        .__PI_APP_TEST_HOOKS[hook]!() as T,
    name,
  );

test("the next lead starts while the user views the archived lead before it", async () => {
  test.setTimeout(240_000);
  const s = await setup();
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const sessionOf = (state: DesktopAppState, id: string) =>
      state.workspaces.flatMap((workspace) => workspace.sessions).find((entry) => entry.id === id);
    await expect
      .poll(async () => {
        const state = await getDesktopState(s.window);
        return sessionOf(state, leadOf(state, "TASK-1.2")!.sessionId)?.status;
      })
      .toBe("idle");
    const { lead, path } = await leadWorktree(await getDesktopState(s.window), "TASK-1.2");
    await expandWorkflow(s.window);
    await s.window.locator(`.session-row[data-session-id="${lead.sessionId}"]`).click();
    await expect
      .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
      .toBe(lead.sessionId);
    await finishLead(s, "TASK-1.2");
    await closeLeads(s, [lead.sessionId]);

    // A refresh is under way when the workflow archives the lead, so the refresh after the
    // archive reaches the viewed lead only once its pi has stopped and its folder is gone.
    await testHook(s.harness, "holdStateRefreshes");
    await s.window.evaluate((target) => {
      globalThis.window.piApp.renameSession(target, "Epic workflow").catch(() => undefined);
    }, workflowRef);
    await expect.poll(() => testHook<boolean>(s.harness, "stateRefreshHeld")).toBe(true);
    const tick = tickWorkflows(s.harness);
    await expect.poll(() => existsSync(path), { timeout: 60_000 }).toBe(false);
    await expect
      .poll(
        async () =>
          (await testHook<{ sessionKeys: string[] }[]>(s.harness, "runtimeProcesses")).some(
            (entry) => entry.sessionKeys.some((key) => key.endsWith(lead.sessionId)),
          ),
        { timeout: 60_000 },
      )
      .toBe(false);
    await testHook(s.harness, "releaseStateRefreshes");
    await tick;

    await expect
      .poll(
        async () => {
          await tickWorkflows(s.harness);
          const node = (await getDesktopState(s.window)).workflows[0]!.nodes.find(
            (entry) => entry.taskId === "TASK-1.3",
          )!;
          return node.status === "waiting" ? "waiting" : { status: node.status, error: node.error };
        },
        { timeout: 60_000 },
      )
      .toEqual({ status: "running", error: undefined });
    const state = await getDesktopState(s.window);
    const next = leadOf(state, "TASK-1.3")!;
    // The stage tag is added once the lead's task state exists.
    expect(sessionOf(state, next.sessionId)?.title).toMatch(/^(\[Discuss\] )?TASK-1\.3 Third$/);
    expect(state.workflows[0]!.nodes.find((node) => node.taskId === "TASK-1.2")).toMatchObject({
      status: "merged",
      leadArchived: true,
    });
    // The viewed lead stays selected, read-only, with no error.
    expect(state.selectedSessionId).toBe(lead.sessionId);
    expect(state.lastError).toBeUndefined();
    expect(sessionOf(state, lead.sessionId)?.archivedAt).toBeTruthy();
    await expect(
      s.window.locator(`.session-row[data-session-id="${next.sessionId}"]`),
    ).toHaveAttribute("data-parent-thread", `${workflowRef.workspaceId}:${workflowRef.sessionId}`);
  } finally {
    await testHook(s.harness, "releaseStateRefreshes").catch(() => undefined);
    await s.harness.close();
    await s.server.close();
  }
});

test("board summary and attention banner", async () => {
  test.setTimeout(180_000);
  const s = await setupSteps();
  const w = s.window;
  try {
    const summary = w.getByTestId("workflow-summary");
    const banner = w.getByTestId("workflow-attention-item");
    await expect(summary).toContainText("1 of 6 done");
    await expect(summary).toContainText("1 running");
    await expect(summary).toContainText("1 of 1 slots in use");
    await expect(summary).not.toContainText("needs you");
    await expect(summary).not.toContainText("failed");
    await expect(banner).toHaveCount(0);
    await expect(summary.getByRole("progressbar")).toHaveCount(1);
    await expect(summary.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    await expect(summary.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "6");

    const lead = leadOf(await getDesktopState(w), "TASK-1.2")!;
    await emitTestSessionEvent(s.harness, {
      type: "hostUiRequest",
      sessionRef: lead,
      timestamp: new Date().toISOString(),
      request: {
        kind: "select",
        requestId: "q1",
        title: "Which one?",
        options: ["The first", "The second"],
      },
    });
    await expect(summary).toContainText("1 needs you");
    await expect(summary).not.toContainText("running");
    await expect(banner).toHaveCount(1);
    await expect(banner).toHaveText("TASK-1.2 needs you - Second");
    await expect(row(w, "TASK-1.2")).toHaveAttribute("data-status", "needs-you");
    await expect(rowIcon(w, "TASK-1.2")).toBeVisible();
    await expect(rowIcon(w, "TASK-1.2")).toHaveAttribute("data-icon", "needs-you");

    await banner.click();
    await expect
      .poll(async () => (await getDesktopState(w)).selectedSessionId)
      .toBe(lead.sessionId);
    await w.locator(`[data-session-id="${s.workflowRef.sessionId}"]`).click();
    const card = w.locator("[data-question-card]");
    await expect(card.getByTestId("question-card-subtask")).toHaveText("TASK-1.2 Second", {
      timeout: 60_000,
    });
    await expect(card).toContainText("About: Which one?");
    await answerCard(w, "Pick The first", undefined, card);

    await finishLead(s, "TASK-1.2", "closed");
    await tickWorkflows(s.harness);
    await expect(summary).toContainText("1 failed");
    await expect(banner).toHaveCount(1);
    await expect(banner).toHaveText("TASK-1.2 failed - Second");
    await expect(row(w, "TASK-1.2")).toHaveAttribute("data-status", "failed");
    await expect(rowIcon(w, "TASK-1.2")).toBeVisible();
    await expect(rowIcon(w, "TASK-1.2")).toHaveAttribute("data-icon", "failed");
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("board highlights related rows", async () => {
  test.setTimeout(180_000);
  const s = await setupSteps();
  const w = s.window;
  try {
    const rel = (id: string) => row(w, id).getAttribute("data-relation");
    const opacity = (id: string) => row(w, id).evaluate((el) => getComputedStyle(el).opacity);
    const dimmed = ["TASK-1.4", "TASK-1.6"];
    const bright = (ids: string[]) => async () => {
      for (const id of ids) expect(await opacity(id)).toBe("1");
    };
    const expectDimmed = async () => {
      for (const id of dimmed)
        await expect.poll(async () => Number(await opacity(id))).toBeLessThan(0.6);
    };
    // Step 1 starts collapsed and the other rows are visible.
    await row(w, "TASK-1.3").hover();
    await expect(row(w, "TASK-1.3")).toHaveAttribute("data-relation", "self");
    await expect(row(w, "TASK-1.2")).toHaveAttribute("data-relation", "upstream");
    await expect(row(w, "TASK-1.5")).toHaveAttribute("data-relation", "downstream");
    for (const id of dimmed) await expect(row(w, id)).toHaveAttribute("data-relation", "other");
    await expectDimmed();
    await bright(["TASK-1.3", "TASK-1.2", "TASK-1.5"])();

    await w.getByRole("heading", { name: "Workflow: TASK-1" }).hover();
    for (const id of ["TASK-1.2", "TASK-1.3", "TASK-1.4", "TASK-1.5", "TASK-1.6"])
      expect(await rel(id)).toBeNull();
    for (const id of dimmed) await expect.poll(async () => await opacity(id)).toBe("1");

    await stepToggle(w, 4).focus();
    await w.keyboard.press("Tab");
    await expect(row(w, "TASK-1.5")).toBeFocused();
    await expect(row(w, "TASK-1.5")).toHaveAttribute("data-relation", "self");
    for (const id of ["TASK-1.2", "TASK-1.3"])
      await expect(row(w, id)).toHaveAttribute("data-relation", "upstream");
    for (const id of dimmed) await expect(row(w, id)).toHaveAttribute("data-relation", "other");
    await expectDimmed();
    await bright(["TASK-1.5", "TASK-1.2", "TASK-1.3"])();

    await row(w, "TASK-1.3").hover();
    await expect(row(w, "TASK-1.3")).toHaveAttribute("data-relation", "self");
    await w.getByRole("heading", { name: "Workflow: TASK-1" }).hover();
    await expect(row(w, "TASK-1.5")).toBeFocused();
    await expect(row(w, "TASK-1.5")).toHaveAttribute("data-relation", "self");
    for (const id of dimmed) await expect(row(w, id)).toHaveAttribute("data-relation", "other");
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("step toggles belong to one workflow", async () => {
  test.setTimeout(240_000);
  const s = await setup({ steps: true });
  const w = s.window;
  try {
    const first = await startWorkflowFromSurface(w);
    await expect.poll(async () => leadOf(await getDesktopState(w), "TASK-1.2")).toBeTruthy();
    const second = await startWorkflowFromSurface(w);
    expect(second.sessionId).not.toBe(first.sessionId);

    await w.locator(`[data-session-id="${first.sessionId}"]`).click();
    await expect
      .poll(async () => (await getDesktopState(w)).selectedSessionId)
      .toBe(first.sessionId);
    await stepToggle(w, 2).click();
    await expect(stepToggle(w, 2)).toHaveAttribute("aria-expanded", "false");

    await w.locator(`[data-session-id="${second.sessionId}"]`).click();
    await expect
      .poll(async () => (await getDesktopState(w)).selectedSessionId)
      .toBe(second.sessionId);
    await expect(stepToggle(w, 2)).toHaveAttribute("aria-expanded", "true");
    await expect(stepToggle(w, 1)).toHaveAttribute("aria-expanded", "false");
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("merged rows fold inside an open step", async () => {
  test.setTimeout(240_000);
  const s = await setupSteps();
  const w = s.window;
  try {
    const fold = stepEl(w, 2).getByTestId("workflow-done-fold");
    const rowIds = () =>
      stepEl(w, 2)
        .getByTestId("workflow-row")
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-task-id")));
    await stepToggle(w, 1).click();
    await expect(stepToggle(w, 1)).toHaveAttribute("aria-expanded", "true");
    await expect(stepEl(w, 1).getByTestId("workflow-row")).toHaveCount(1);
    await expect(row(w, "TASK-1.1")).toBeVisible();
    await expect(w.getByTestId("workflow-done-fold")).toHaveCount(0);
    await stepToggle(w, 2).focus();
    await w.keyboard.press("Tab");
    await expect(row(w, "TASK-1.2")).toBeFocused();
    await row(w, "TASK-1.2").hover();
    await expect(row(w, "TASK-1.2")).toHaveAttribute("data-relation", "self");

    await finishLead(s, "TASK-1.2");
    await tickWorkflows(s.harness);
    await expect.poll(async () => leadOf(await getDesktopState(w), "TASK-1.3")).toBeTruthy();
    await w.getByRole("heading", { name: "Workflow: TASK-1" }).hover();

    await expect(stepToggle(w, 2)).toHaveAttribute("aria-expanded", "true");
    await expect(stepToggle(w, 2)).toContainText("1 of 2 done");
    await expect(fold).toHaveCount(1);
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(fold).toHaveText("1 done");
    await expect.poll(rowIds).toEqual(["TASK-1.4"]);
    const foldBox = await fold.boundingBox();
    const rowBox = await row(w, "TASK-1.4").boundingBox();
    expect(foldBox!.y + foldBox!.height).toBeLessThanOrEqual(rowBox!.y);
    await expect(w.locator('[data-testid="workflow-row"][data-relation]')).toHaveCount(0);
    await expect(w.getByTestId("workflow-board")).not.toHaveAttribute("data-highlighting");

    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await expect.poll(rowIds).toEqual(["TASK-1.2", "TASK-1.4"]);
    await expect(row(w, "TASK-1.2")).toContainText("Done");

    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect.poll(rowIds).toEqual(["TASK-1.4"]);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("highlight clears when its row's step collapses", async () => {
  test.setTimeout(240_000);
  const s = await setupSteps();
  const w = s.window;
  try {
    await stepToggle(w, 2).focus();
    await w.keyboard.press("Tab");
    await expect(row(w, "TASK-1.2")).toBeFocused();
    await row(w, "TASK-1.2").hover();
    await expect(row(w, "TASK-1.2")).toHaveAttribute("data-relation", "self");

    await finishLead(s, "TASK-1.2");
    await tickWorkflows(s.harness);
    await expect.poll(async () => leadOf(await getDesktopState(w), "TASK-1.3")).toBeTruthy();
    await finishLead(s, "TASK-1.3");
    await tickWorkflows(s.harness);
    await expect.poll(async () => leadOf(await getDesktopState(w), "TASK-1.4")).toBeTruthy();
    await finishLead(s, "TASK-1.4");
    await tickWorkflows(s.harness);

    const related = w.locator('[data-testid="workflow-row"][data-relation]');
    await expect(stepToggle(w, 2)).toHaveAttribute("aria-expanded", "false");
    await expect(row(w, "TASK-1.2")).toHaveCount(0);
    await w.getByRole("heading", { name: "Workflow: TASK-1" }).hover();
    await expect(related).toHaveCount(0);
    await expect(w.getByTestId("workflow-board")).not.toHaveAttribute("data-highlighting");

    await stepToggle(w, 2).click();
    await expect(stepToggle(w, 2)).toHaveAttribute("aria-expanded", "true");
    await expect(row(w, "TASK-1.2")).toHaveCount(1);
    await expect(related).toHaveCount(0);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

async function setupProgress() {
  const s = await setup({ progress: true });
  const workflowRef = await confirmWorkflow(s.window);
  for (const taskId of ["TASK-1.2", "TASK-1.3"])
    await expect.poll(async () => leadOf(await getDesktopState(s.window), taskId)).toBeTruthy();
  await expect
    .poll(async () => {
      const state = await getDesktopState(s.window);
      const lead = leadOf(state, "TASK-1.2")!;
      return state.sessionExtensionUiBySession[`${lead.workspaceId}:${lead.sessionId}`]
        ?.pendingDialogs?.length;
    })
    .toBe(1);
  return { ...s, workflowRef };
}

const savedSelection = (w: Page, ref: SessionRef) =>
  w
    .evaluate((target) => window.piApp!.getTaskWorkbenchTemplate(target), ref)
    .then((template) => template?.selection);

const epicRow = (window: Page) =>
  window.locator(".session-row").filter({ hasText: "Epic workflow" }).first();

test("the board shows in the workflow tab, not above the transcript", async () => {
  test.setTimeout(180_000);
  const s = await setupProgress();
  const w = s.window;
  try {
    await epicRow(w).click();
    await expect(w.getByTestId("workbench")).toHaveCount(0);
    await expect(w.locator(".canvas--thread").getByTestId("workflow-board")).toHaveCount(0);
    const canvas = (await w.locator(".canvas--thread").boundingBox())!;
    const timeline = (await w.locator(".timeline-pane--thread").boundingBox())!;
    expect(timeline.height).toBeGreaterThanOrEqual(canvas.height * 0.9);

    await w.getByTestId("toggle-side-panel").click();
    const tabs = w.getByRole("tablist", { name: "Workspace tools" }).getByRole("tab");
    await expect(tabs).toHaveText(["Intent", "Workflow", "Review"]);
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(w.getByRole("button", { name: "Close Workflow tab" })).toHaveCount(0);
    await expect
      .poll(() => savedSelection(w, s.workflowRef))
      .toEqual({ kind: "tool", toolId: "workflow" });

    await w.getByTestId("workbench-tab-changes").click();
    await w.getByTestId("toggle-side-panel").click();
    await expect(w.getByTestId("workbench")).toHaveCount(0);
    await w.getByTestId("toggle-side-panel").click();
    await expect(w.getByTestId("workbench")).toBeVisible();
    await expect(w.getByTestId("workbench-tab-changes")).toHaveAttribute("aria-selected", "true");
    await expect
      .poll(() => savedSelection(w, s.workflowRef))
      .toEqual({ kind: "tool", toolId: "changes" });

    await w.getByTestId("workbench-tab-workflow").click();
    await expect
      .poll(() => savedSelection(w, s.workflowRef))
      .toEqual({ kind: "tool", toolId: "workflow" });
    const board = w.getByTestId("workbench").getByTestId("workflow-board");
    await expect(board.getByRole("heading", { name: "Workflow: TASK-1" })).toBeVisible();
    await expect(row(w, "TASK-1.2").getByTestId("workflow-status")).toHaveText("Needs you");
    await expect(row(w, "TASK-1.3").getByTestId("workflow-status")).toHaveText("Running");
    await expect(row(w, "TASK-1.4").getByTestId("workflow-status")).toHaveText(
      "Waiting on TASK-1.3",
    );
    const designs = w.getByTestId("workflow-designs");
    await expect(designs).toContainText("A");
    await expect(designs).toContainText("Design A is ready.");
    await expect(designs.getByRole("button", { name: "Approve 1 design" })).toBeVisible();
    const tooTall = await w
      .getByTestId("workflow-summary")
      .locator("> span")
      .evaluateAll(
        (spans) =>
          spans.filter(
            (span) =>
              span.getBoundingClientRect().height >=
              2 * parseFloat(getComputedStyle(span).fontSize),
          ).length,
      );
    expect(tooTall).toBe(0);

    await createNamedThread(w, "Plain thread");
    await w.getByTestId("toggle-side-panel").click();
    await expect(w.getByRole("tablist", { name: "Workspace tools" }).getByRole("tab")).toHaveText([
      "Intent",
      "Review",
    ]);
    await expect(w.getByTestId("workbench-tab-workflow")).toHaveCount(0);
    await w.getByTestId("workbench-add-tab").click();
    await expect(
      w.getByTestId("workbench-chooser").getByRole("button", { name: "Workflow" }),
    ).toHaveCount(0);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("the sidebar row shows workflow progress and updates live", async () => {
  test.setTimeout(180_000);
  const s = await setupProgress();
  const w = s.window;
  try {
    await epicRow(w).click();
    await w.getByTestId("toggle-side-panel").click();
    const summary = w.getByTestId("workflow-summary");
    await expect(summary.locator(":scope > span")).toHaveText([
      "1 of 4 done",
      "1 needs you",
      "1 running",
      "2 of 2 slots in use",
    ]);

    const progress = w.getByTestId("workflow-progress");
    const text = "1 of 4 merged - 1 needs you - 1 running";
    await expect(progress).toHaveCount(1);
    await expect(epicRow(w).getByTestId("workflow-progress")).toHaveText(text);
    await expect(progress).toHaveAttribute("title", text);
    await expect(epicRow(w).locator(".session-row__select")).toHaveAccessibleDescription(text);
    const metrics = await progress.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflow: getComputedStyle(el).textOverflow,
      height: el.getBoundingClientRect().height,
      fontSize: parseFloat(getComputedStyle(el).fontSize),
    }));
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    expect(metrics.overflow).toBe("ellipsis");
    expect(metrics.height).toBeLessThan(2 * metrics.fontSize);

    await createNamedThread(w, "Plain thread");
    await finishLead(s, "TASK-1.3");
    await tickWorkflows(s.harness);
    await expect(progress).toHaveText("2 of 4 merged - 1 needs you - 1 running");

    await epicRow(w).click();
    await expect(w.getByTestId("workbench-tab-workflow")).toHaveAttribute("aria-selected", "true");
    await expect(summary.locator(":scope > span")).toHaveText([
      "2 of 4 done",
      "1 needs you",
      "1 running",
      "2 of 2 slots in use",
    ]);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("first open keeps the Workflow tab after a thread switch during restore", async () => {
  test.setTimeout(180_000);
  const s = await setupProgress();
  const w = s.window;
  try {
    expect(await savedSelection(w, s.workflowRef)).toBeUndefined();
    await slowMainIpc(s.harness, { channels: [desktopIpc.getTaskWorkbenchTemplate], hold: true });
    await slowMainIpc(s.harness, { channels: [desktopIpc.saveTaskWorkbenchTemplate] });
    await w.reload();
    await expect(w.locator(".chat-header__title")).toHaveText("Epic workflow");
    await waitForMainIpcCalls(s.harness, desktopIpc.getTaskWorkbenchTemplate, 1);
    await w.getByTestId("toggle-side-panel").click();
    await expect(w.getByTestId("workbench-tab-workflow")).toHaveAttribute("aria-selected", "true");
    await createNamedThread(w, "Plain thread");
    await expect(w.locator(".chat-header__title")).toHaveText("Plain thread");
    await releaseMainIpc(s.harness, desktopIpc.getTaskWorkbenchTemplate);
    await waitForMainIpcCalls(s.harness, desktopIpc.saveTaskWorkbenchTemplate, 1);
    await epicRow(w).click();
    await expect(w.getByTestId("workbench-tab-workflow")).toHaveAttribute("aria-selected", "true");
    await expect
      .poll(() => savedSelection(w, s.workflowRef))
      .toEqual({ kind: "tool", toolId: "workflow" });
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a helper's forced git card in an epic reaches the user as the workflow lead's own card", async () => {
  test.setTimeout(240_000);
  const s = await setup({ helperGit: true });
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const state = await getDesktopState(s.window);
    const lead = leadOf(state, "TASK-1.2")!;
    const worktree = leadPath(state, "TASK-1.2");
    await writeFile(join(worktree, "notes.md"), "notes\n");
    const childOf = async (parent: SessionRef, prompt: string): Promise<SessionRef> => {
      const created = await createChild(s.harness, parent, prompt);
      const childSessionId = String(created.details?.childSessionId);
      let found: SessionRef | undefined;
      await expect
        .poll(async () => {
          const link = (await getDesktopState(s.window)).childThreadLinks.find(
            (entry) => entry.childSessionId === childSessionId,
          );
          found = link && { workspaceId: link.childWorkspaceId, sessionId: link.childSessionId };
          return Boolean(found);
        })
        .toBe(true);
      return found!;
    };
    const implementer = await childOf(lead, "Role: implementer | Effort: low | Task: Second");
    const helper = await childOf(implementer, "HELPER_GIT Read the docs");
    const helperTitle = async () => {
      const latest = await getDesktopState(s.window);
      return latest.workspaces
        .find((workspace) => workspace.id === helper.workspaceId)!
        .sessions.find((session) => session.id === helper.sessionId)!.title;
    };

    const workflowRow = s.window.locator(
      `.session-row[data-session-id="${workflowRef.sessionId}"]`,
    );
    await workflowRow.click();
    const card = s.window.locator("[data-question-card]");
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    await expect(card).toContainText("About: Allow a forced git command?");
    await expect(
      s.window
        .getByTestId("question-record")
        .filter({ hasText: "About: Allow a forced git command?" }),
    ).toContainText(
      `Asked for the ${await helperTitle()} thread of subtask TASK-1.2 (Second) of the epic workflow for TASK-1.`,
    );
    await expect(card.getByTestId("question-card-subtask")).toHaveText("TASK-1.2 Second");
    await expect(card.getByTestId("question-card-from")).toHaveText(await helperTitle());
    await expect(workflowRow).toHaveAttribute("data-sidebar-indicator", "waiting");

    await row(s.window, "TASK-1.2").click();
    await expect(s.window.locator(".chat-header__title")).toContainText("TASK-1.2 Second");
    await expect(card).toHaveCount(0);

    await workflowRow.click();
    await expect(card).toHaveCount(1);
    await answerCard(s.window, "Pick Allow once");
    await expect(card).toHaveCount(0);
    await expect
      .poll(async () => {
        const latest = await getDesktopState(s.window);
        return (
          latest.sessionExtensionUiBySession[`${helper.workspaceId}:${helper.sessionId}`]
            ?.pendingDialogs.length ?? 0
        );
      })
      .toBe(0);
    await expect
      .poll(() => git(worktree, "diff", "--cached", "--name-only"), { timeout: 60_000 })
      .toContain("notes.md");
    await expect
      .poll(() =>
        s.server.requests.some((request) =>
          request.messages.some((m) => m.role === "tool" && m.content.includes("staged-notes")),
        ),
      )
      .toBe(true);
    const record = s.window
      .getByTestId("question-record")
      .filter({ hasText: "About: Allow a forced git command?" });
    await expect(record).toHaveCount(1);
    await expect(record.getByTestId("question-record-outcome")).toHaveText("Pick Allow once");
    await expect(record.getByTestId("question-record-subtask")).toHaveText("TASK-1.2 Second");
    await expect(record.getByTestId("question-record-from")).toHaveText(await helperTitle());
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test.afterEach(stopStartedRelays);

test("the phone gets the workflow lead's card about a subtask card raised after a restart", async () => {
  test.skip(process.platform !== "darwin", "Phone access runs on macOS only");
  test.setTimeout(300_000);
  const s = await setup({ laterStoreTool: true });
  const relay = await startLocalRelay();
  let harness: DesktopHarness = s.harness;
  let phone: Awaited<ReturnType<typeof startInteractivePhone>> | undefined;
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    await finishLead(s, "TASK-1.2");
    await createNamedThread(s.window, "Other");
    await s.harness.close();

    const statePath = join(s.fixture.userDataDir, "ui-state.json");
    const saved = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown>;
    await writeFile(statePath, JSON.stringify({ ...saved, remoteRelayUrl: relay.url }));
    const relaunched = await launchBacklogFixture(s.fixture, { repositories: [s.project] });
    harness = relaunched.harness;
    const window = relaunched.window;

    await turnOnPhoneAccess(window);
    const payload = await createRemotePairing(harness);
    phone = await startInteractivePhone({
      payload,
      identity: newTestPhoneIdentity(),
      pair: true,
    });
    await allowAwaitingPhone(window);
    phone.send({
      type: "subscribe",
      content: { thread: `${workflowRef.workspaceId}:${workflowRef.sessionId}` },
    });
    await phone.next((message) => message.type === "state_snapshot");

    await expect
      .poll(async () => {
        await tickWorkflows(harness);
        return leadOf(await getDesktopState(window), "TASK-1.3");
      })
      .toBeTruthy();

    const carriesState = (message: Message) =>
      message.type === "state_snapshot" || message.type === "state_change";
    const hasCard = (message: Message) =>
      carriesState(message) &&
      JSON.stringify((message.content as { cards?: unknown }).cards ?? []).includes(
        '"heading":"About: Which store?"',
      );
    const hasRecord = (message: Message) => {
      if (!carriesState(message)) return false;
      const transcript = (message.content as { transcript?: { entries?: unknown[] } }).transcript;
      return (transcript?.entries ?? []).some((entry) => {
        const item = entry as {
          kind?: string;
          text?: string;
          question?: { outcome?: unknown; sections?: unknown[] };
        };
        return (
          item.kind === "question" &&
          item.text === "About: Which store?" &&
          item.question &&
          !item.question.outcome &&
          item.question.sections?.length === 1
        );
      });
    };
    const received = phone.received;
    await expect.poll(() => received.some(hasCard), { timeout: 60_000 }).toBe(true);
    await expect.poll(() => received.some(hasRecord), { timeout: 60_000 }).toBe(true);
  } finally {
    await phone?.close();
    await harness.close().catch(() => undefined);
    await s.server.close();
  }
});

const tickTaskProgress = (harness: DesktopHarness) =>
  harness.electronApp.evaluate(async () => {
    const hooks = (
      globalThis as { __PI_APP_TEST_HOOKS?: { tickTaskProgress?: () => Promise<void> } }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.tickTaskProgress) throw new Error("tickTaskProgress hook is unavailable");
    await hooks.tickTaskProgress();
  });

test("a running subtask shows its lead's progress and loop mark", async () => {
  test.setTimeout(180_000);
  const s = await setup();
  const w = s.window;
  try {
    await approveWorkflow(w);
    await expect.poll(async () => leadOf(await getDesktopState(w), "TASK-1.2")).toBeTruthy();
    await expect(row(w, "TASK-1.2")).toContainText("Running");
    const state = await getDesktopState(w);
    const root = leadPath(state, "TASK-1.2");
    const taskDir = join(root, ".pi-gui", "bundled-plugins", "lifecycle");
    const now = Date.now();
    await mkdir(join(root, "openspec", "changes", "roll-up", "specs", "x"), { recursive: true });
    await writeFile(
      join(root, "openspec", "changes", "roll-up", "specs", "x", "spec.md"),
      "## ADDED Requirements\n\n### Requirement: R\n\n#### Scenario: Third scenario\n\n- **WHEN** a\n- **THEN** b\n",
    );
    await writeFile(
      join(root, "openspec", "changes", "roll-up", "tasks.md"),
      "## Scenario checks\n\n### x\n\n#### R\n\n- Third scenario: `check-C`\n",
    );
    await mkdir(taskDir, { recursive: true });
    await writeFile(
      join(taskDir, "state.json"),
      JSON.stringify({ stage: "build", change: "roll-up", stageEnteredAt: now - 125 * 60_000 }),
    );
    await writeFile(
      join(taskDir, "checks.json"),
      JSON.stringify({
        runs: [1, 2, 3].map((n) => ({
          command: "check-C",
          exitCode: 1,
          tree: `tree-${n}`,
          at: now - (40 - n * 10) * 60_000,
        })),
      }),
    );
    await tickTaskProgress(s.harness);

    const loop = "Failed on 3 code versions, no pass since: Third scenario";
    const status = rowStatus(w, "TASK-1.2");
    await expect(row(w, "TASK-1.2")).toHaveAttribute("data-status", "running");
    await expect(status).toHaveText(
      /^Build 2h 0\dm - not checked yet - commit \d+m ago - quiet \d+m$/,
    );
    const title = await status.getAttribute("title");
    expect(title).toMatch(/^Stage: Build 2h 0/);
    expect(title!.endsWith(loop)).toBe(true);
    const metrics = await status.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      fontSize: parseFloat(getComputedStyle(el).fontSize),
    }));
    expect(metrics.height).toBeLessThan(2 * metrics.fontSize);

    const mark = row(w, "TASK-1.2").getByTestId("workflow-loop");
    await expect(mark).toHaveCount(1);
    await expect(mark).toHaveAttribute("title", loop);
    const warning = await w.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--warning)";
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    expect(await mark.evaluate((el) => getComputedStyle(el).color)).toBe(warning);
    await expect(row(w, "TASK-1.3")).toContainText("Waiting on TASK-1.2");
    await expect(row(w, "TASK-1.3").getByTestId("workflow-loop")).toHaveCount(0);

    const lead = leadOf(state, "TASK-1.2")!;
    await emitTestSessionEvent(s.harness, {
      type: "hostUiRequest",
      sessionRef: lead,
      timestamp: new Date().toISOString(),
      request: { kind: "input", requestId: "q1", title: "Which one?" },
    });
    await expect(status).toHaveText("Needs you");
    await expect(row(w, "TASK-1.2").getByTestId("workflow-loop")).toHaveCount(1);
    await expect(epicRow(w).getByTestId("workflow-progress")).toHaveText(
      "1 of 3 merged - 1 needs you",
    );
    const dialog = w.getByRole("dialog", { name: "Which one?" });
    await dialog.getByRole("textbox").fill("The first");
    await dialog.getByTestId("extension-dialog-submit").click();
    await expect(status).not.toHaveText("Needs you");
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});

test("a silent workflow subtask is reported in the running app", async () => {
  test.setTimeout(180_000);
  const notificationLogPath = join(tmpdir(), `epic-silence-${process.pid}-${Date.now()}.jsonl`);
  const s = await setup({ storeTool: true, notificationLogPath });
  try {
    const workflowRef = await approveWorkflow(s.window);
    await expandWorkflow(s.window);
    await expect.poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2")).toBeTruthy();
    const lead = leadOf(await getDesktopState(s.window), "TASK-1.2")!;
    const card = s.window.locator("[data-question-card]");
    await expect(card).toContainText("About: Which store?", { timeout: 60_000 });
    await createNamedThread(s.window, "Other thread");

    const silenceMessages = async (ref: SessionRef) => {
      await s.window.locator(`.session-row[data-session-id="${ref.sessionId}"]`).first().click();
      await expect
        .poll(async () => (await getDesktopState(s.window)).selectedSessionId)
        .toBe(ref.sessionId);
      const transcript = await getSelectedTranscript(s.window);
      return (transcript?.transcript ?? [])
        .map((item) => JSON.stringify(item))
        .filter((item) => item.includes("[Silence check]"));
    };
    const first = await runSilenceChecks(s.harness, Date.now(), 200);
    expect(await silenceMessages(workflowRef)).toEqual([]);

    await answerCard(s.window, "Pick Disk", undefined, card);
    await expect
      .poll(async () => {
        const state = await getDesktopState(s.window);
        return state.workspaces
          .find((workspace) => workspace.id === lead.workspaceId)
          ?.sessions.find((session) => session.id === lead.sessionId)?.status;
      })
      .toBe("idle");
    await createNamedThread(s.window, "Third thread");
    await runSilenceChecks(s.harness, first + 60_000, 150);

    await expect(
      s.window.locator(`.session-row[data-session-id="${lead.sessionId}"]`).first(),
    ).toHaveAttribute("data-sidebar-indicator", "stalled");
    const stalled = (await readOptionalLog(notificationLogPath))
      .split("\n")
      .filter((line) => line.includes("Task stalled"))
      .map((line) => JSON.parse(line) as { sessionRef: SessionRef });
    expect(stalled).toHaveLength(1);
    expect(stalled[0]!.sessionRef.sessionId).toBe(workflowRef.sessionId);

    await expect.poll(async () => (await silenceMessages(workflowRef)).length).toBe(2);
    const reported = await silenceMessages(workflowRef);
    for (const message of reported) {
      expect(message).toContain("TASK-1.2");
      expect(message).toContain(lead.sessionId);
      expect(message).toContain("last wrote");
    }
    expect(await silenceMessages(lead)).toEqual([]);
  } finally {
    await s.harness.close();
    await s.server.close();
  }
});
