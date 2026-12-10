import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { createBacklogFixture, launchBacklogFixture } from "../helpers/backlog-fixtures";
import {
  startThreadFromSurface,
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  getSelectedTranscript,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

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
const askCardsSource = (logPath: string) => `
import { appendFileSync } from "node:fs";
const cards = [
  ["TASK-1.2", "Approve design: A", "Design A is ready."],
  ["TASK-1.3", "Approve design: B", "Design B is ready."],
  ["TASK-1.4", "Merge it?", "Merge the pull request."],
];
export default function askCards(pi) {
  pi.on("before_agent_start", async (event, ctx) => {
    const card = cards.find(([id]) => (event.prompt ?? "").includes("Work on backlog task " + id));
    if (!card) return;
    void ctx.ui.confirm(card[1], card[2]).then((confirmed) =>
      appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ title: card[1], confirmed }) + "\\n"),
    );
  });
}
`;

/**
 * A git project with OpenSpec, a bare `origin` and a backlog with the epic TASK-1, and a model
 * that calls `propose_epic_plan` when asked to run the epic as a workflow.
 */
async function setup(
  options: {
    readonly noEdges?: boolean;
    readonly askCards?: boolean;
    readonly twice?: boolean;
    readonly steps?: boolean;
  } = {},
) {
  const fixture = await createBacklogFixture();
  const project = fixture.alpha;
  const tasks = [
    backlogTask("TASK-1", "The epic", "To Do", null, 1),
    backlogTask("TASK-1.1", "First", "Done", "TASK-1", 2),
    backlogTask("TASK-1.2", "Second", "To Do", "TASK-1", 3),
    backlogTask("TASK-1.3", "Third", "To Do", "TASK-1", 4),
    ...(options.noEdges ? [backlogTask("TASK-1.4", "Fourth", "To Do", "TASK-1", 5)] : []),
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
  if (options.askCards)
    await writeProjectExtension(project, "ask-cards.ts", askCardsSource(cardLog));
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
      : [{ task: "TASK-1.3", waits_on: "TASK-1.2" }];
  const server = await startScriptedOpenAiServer((request) => {
    const last = [...request.messages]
      .reverse()
      // A worktree thread under the lifecycle gets a "Lifecycle: ..." note after the user's message.
      .find((m) => m.role === "tool" || (m.role === "user" && !m.content.startsWith("Lifecycle:")));
    if (!request.toolNames.includes("propose_epic_plan")) return { text: "Thread title" };
    if (last?.role === "user" && last.content.includes("as a workflow") && options.twice) {
      const call = {
        tool: "propose_epic_plan",
        args: { parent_task: "TASK-1", concurrency: 2, edges },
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
        },
      };
    return { text: "Noted." };
  });
  await seedScriptedModelAgentDir(fixture.userDataDir, server.baseUrl);
  const launched = await launchBacklogFixture(fixture, { repositories: [project] });
  return { fixture, project, server, originHead, cardLog, ...launched };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function approveWorkflow(window: Page): Promise<SessionRef> {
  await createNamedThread(window, "Epic workflow");
  const composer = window.getByTestId("composer");
  await composer.fill("Run TASK-1 as a workflow");
  await composer.press("Enter");
  const card = window.locator("[data-question-card]");
  await expect(card).toContainText("Run TASK-1 as a workflow?");
  await card.getByTestId("extension-dialog-confirm").click();
  await expect(window.getByTestId("workflow-board")).toBeVisible();
  const workflow = (await getDesktopState(window)).workflows[0]!;
  return { workspaceId: workflow.workspaceId, sessionId: workflow.sessionId };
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

async function finishLead(setupState: Setup, taskId: string, outcome?: "closed") {
  const state = await getDesktopState(setupState.window);
  await mkdir(join(leadPath(state, taskId), ".pi", "task"), { recursive: true });
  await writeFile(
    join(leadPath(state, taskId), ".pi", "task", "state.json"),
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
    await expect(card).toContainText("Concurrency: 2");
    await expect(card.locator("tbody tr")).toHaveCount(2);
    await expect(card.locator("tbody tr").nth(0).locator("td")).toHaveText(["TASK-1.2", "-"]);
    await expect(card.locator("tbody tr").nth(1).locator("td")).toHaveText([
      "TASK-1.3",
      "TASK-1.2",
    ]);
    await expect(card.getByRole("listitem")).toHaveText(["TASK-1.2: Second", "TASK-1.3: Third"]);
    await expect(card).toContainText("Done already: TASK-1.1.");
    await card.getByTestId("extension-dialog-confirm").click();

    const badges = s.window.locator(".session-row__workflow");
    await expect(badges).toHaveCount(1);
    await expect(badges).toHaveText("Workflow");
    await expect(
      s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).locator(badges),
    ).toHaveCount(1);
    await expect(s.window.getByRole("heading", { name: "Workflow: TASK-1" })).toBeVisible();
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
      .poll(async () => readFile(join(path, ".pi", "task", "state.json"), "utf8").catch(() => ""))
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
        const first = transcript.find((m) => (m as { role?: string }).role === "user");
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
    await expect(window.locator(`[data-parent-thread="${key}"]`)).toHaveCount(2);
    for (const taskId of ["TASK-1.2", "TASK-1.3"]) {
      await expect(
        window.locator(`[data-session-id="${leadOf(state, taskId)!.sessionId}"]`),
      ).toHaveAttribute("data-parent-thread", key);
    }
    expect(state.workflows[0]!.nodes.filter((node) => node.lead)).toHaveLength(2);
    expect(leadOf(state, "TASK-1.2")).toEqual(firstLead);
    const worktrees = (await git(s.project, "worktree", "list", "--porcelain"))
      .split("\n")
      .filter((line) => line.startsWith("worktree "));
    expect(worktrees).toHaveLength(3);
  } finally {
    await harness.close();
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
    await expandWorkflow(s.window);
    await s.window.locator(`[data-session-id="${lead.sessionId}"]`).click();
    const dialog = s.window.getByRole("dialog", { name: "Which one?" });
    await dialog.getByRole("textbox").fill("The first");
    await dialog.getByTestId("extension-dialog-submit").click();
    await s.window.locator(".session-row").filter({ hasText: "Epic workflow" }).first().click();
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
    await expect(card).toContainText("Run TASK-1 as a workflow?");
    await expect(card.locator("tbody tr")).toHaveCount(2);
    await expect(card.getByRole("listitem")).toHaveText([
      `TASK-1.2: ${primaryTitle}`,
      "TASK-1.3: Third",
    ]);
    await card.getByTestId("extension-dialog-confirm").click();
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

async function startWorkflowFromSurface(window: Page): Promise<SessionRef> {
  await startThreadFromSurface(window, {
    environment: "local",
    prompt: "Run TASK-1 as a workflow",
  });
  const card = window.locator("[data-question-card]").filter({
    hasText: "Run TASK-1 as a workflow?",
  });
  await card.getByTestId("extension-dialog-confirm").click();
  await expect(window.getByTestId("workflow-board")).toBeVisible();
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
      request: { kind: "input", requestId: "q1", title: "Which one?" },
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
    const dialog = w.getByRole("dialog", { name: "Which one?" });
    await dialog.getByRole("textbox").fill("The first");
    await dialog.getByTestId("extension-dialog-submit").click();
    await w.locator(`[data-session-id="${s.workflowRef.sessionId}"]`).click();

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
