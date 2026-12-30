import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { taskDir } from "../../../../plugins/lifecycle/src/state";
import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  openNewThread,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  seedNamedTextSessionFixture,
  selectSession,
  waitForWorkspaceByPath,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";

const run = promisify(execFile);

const UNDERSTANDING =
  "## Understanding\n\nShow the **goal** in the side panel.\n\n```mermaid\nflowchart TD\n  A[Thread] --> B[Intent tab]\n```";

// The only model. Every request is logged to a file. A user message that asks to show what the
// thread wants is answered with a set_stage call that leaves discuss; everything else with "Done.".
const providerSource = (logPath: string) => String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { appendFileSync } from "node:fs";

function lastText(message) {
  if (typeof message?.content === "string") return message.content;
  return (message?.content ?? []).map((part) => part.text ?? "").join("");
}

export default function scriptedProvider(pi) {
  pi.registerProvider("thread-intent-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "thread-intent-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context, options) {
      const last = context.messages.at(-1);
      appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ role: last?.role, text: lastText(last) }) + "\n");
      const base = {
        role: "assistant",
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      const asked = context.messages.some((m) => m.role === "user" && lastText(m).includes("Show what the thread wants."));
      const staged = context.messages.some((m) => m.role === "toolResult" && m.toolName === "set_stage");
      const held = context.messages.some((m) => m.role === "user" && lastText(m).includes("Hold the reply."));
      if (held) {
        // The reply never comes; an abort ends the stream like a real provider's would.
        options?.signal?.addEventListener("abort", () => {
          const error = { ...base, content: [], stopReason: "aborted", errorMessage: "Aborted" };
          stream.push({ type: "error", reason: "aborted", error });
        });
        return stream;
      }
      if (asked && !staged) {
        const message = {
          ...base,
          content: [{ type: "toolCall", id: "stage-1", name: "set_stage", arguments: {
            stage: "design",
            task_name: "Intent demo",
            understanding: ${JSON.stringify(UNDERSTANDING)},
          } }],
          stopReason: "toolUse",
        };
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "done", reason: "toolUse", message });
      } else {
        const text = "Done.";
        const message = { ...base, content: [{ type: "text", text }], stopReason: "stop" };
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
        stream.push({ type: "done", reason: "stop", message });
      }
      return stream;
    },
  });
}
`;

async function makeProject(name: string, openspec: boolean) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace(name);
  const modelLog = join(userDataDir, "model.log");
  await writeProjectExtension(repo, "a-provider.ts", providerSource(modelLog));
  if (openspec) {
    await mkdir(join(repo, "openspec"), { recursive: true });
    await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  }
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Add project files"], { cwd: repo });
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "thread-intent-test",
      defaultModel: "scripted",
      enabledModels: ["thread-intent-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  return { userDataDir, agentDir, repo, modelLog };
}

type IntentProject = Awaited<ReturnType<typeof makeProject>>;

async function launch(project: IntentProject): Promise<{ harness: DesktopHarness; window: Page }> {
  const harness = await launchDesktop(project.userDataDir, {
    agentDir: project.agentDir,
    initialWorkspaces: [project.repo],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, project.repo);
  return { harness, window };
}

async function plainProject(name: string): Promise<IntentProject> {
  const project = await makeProject(name, false);
  await seedNamedTextSessionFixture(project.agentDir, project.repo, {
    title: "Intent plain",
    userText: "Add a **dark mode** switch to Settings.",
    assistantText: "On it.",
  });
  await seedNamedTextSessionFixture(project.agentDir, project.repo, {
    title: "Intent empty",
    assistantText: "Hello.",
  });
  return project;
}

const tabs = (window: Page) => window.getByRole("tablist", { name: "Workspace tools" });
const tabTexts = async (window: Page) =>
  (await tabs(window).getByRole("tab").allTextContents()).map((text) => text.trim());
const toggle = (window: Page) => window.getByTestId("toggle-side-panel");
const intentPanel = (window: Page) => window.getByTestId("intent-panel");

async function modelRequests(path: string): Promise<string[]> {
  return (await readFile(path, "utf8").catch(() => "")).split("\n").filter(Boolean);
}

test("a thread with no saved layout opens on the intent tab", async () => {
  test.setTimeout(120_000);
  const project = await plainProject("thread-intent-plain");
  const { harness, window } = await launch(project);
  try {
    await selectSession(window, "Intent plain");
    await expect(window.getByTestId("workbench")).toHaveCount(0);
    await toggle(window).click();
    await expect(window.getByTestId("workbench")).toBeVisible();
    await expect.poll(() => tabTexts(window)).toEqual(["Intent", "Review"]);
    await expect(window.getByTestId("workbench-tab-intent")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(window.getByRole("button", { name: "Close Intent tab" })).toHaveCount(0);
    const panel = intentPanel(window);
    await expect(panel.locator("strong")).toHaveText("dark mode");
    await expect(panel).toHaveAttribute("data-intent-kind", "message");
    await expect(window.getByTestId("intent-note")).toHaveCount(0);
    await window.getByTestId("workbench-add-tab").click();
    const chooser = window.getByTestId("workbench-chooser");
    await expect(chooser).toBeVisible();
    await expect(chooser.getByRole("button", { name: "Intent" })).toHaveCount(0);
    expect(await modelRequests(project.modelLog)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("a saved layout keeps its selection and gains the intent tab", async () => {
  test.setTimeout(180_000);
  const project = await plainProject("thread-intent-saved");
  let { harness, window } = await launch(project);
  try {
    await selectSession(window, "Intent plain");
    await toggle(window).click();
    await window.getByTestId("workbench-add-tab").click();
    await window
      .getByTestId("workbench-chooser")
      .getByRole("button", { name: "Files", exact: true })
      .click();
    await window.getByRole("button", { name: "Close Review tab", exact: true }).click();
    await expect.poll(() => tabTexts(window)).toEqual(["Intent", "Files"]);
    await toggle(window).click();
    await expect(window.getByTestId("workbench")).toHaveCount(0);
    await harness.close();

    ({ harness, window } = await launch(project));
    await selectSession(window, "Intent plain");
    await toggle(window).click();
    await expect.poll(() => tabTexts(window)).toEqual(["Intent", "Files"]);
    await expect(window.getByTestId("workbench-tab-files")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await window.getByTestId("workbench-tab-intent").focus();
    await window.keyboard.press("Delete");
    await expect.poll(() => tabTexts(window)).toEqual(["Intent", "Files"]);
    await window.getByRole("button", { name: "Close Files tab", exact: true }).click();
    await expect.poll(() => tabTexts(window)).toEqual(["Intent"]);
    await expect(window.getByTestId("workbench-tab-intent")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(intentPanel(window)).toBeVisible();
    await expect(window.getByTestId("workbench-chooser")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a thread with no user message shows the empty line", async () => {
  test.setTimeout(120_000);
  const project = await plainProject("thread-intent-empty");
  const { harness, window } = await launch(project);
  try {
    await selectSession(window, "Intent empty");
    await toggle(window).click();
    const panel = intentPanel(window);
    await expect(panel).toHaveAttribute("data-intent-kind", "empty");
    await expect(window.getByTestId("intent-empty")).toHaveText(
      "No intent yet. It shows the first message once there is one.",
    );
    await expect(panel.locator('[role="alert"]')).toHaveCount(0);
    await expect(window.locator(".workbench__error")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a lifecycle task shows its first message, then the confirmed understanding live, in the lead and its worker", async () => {
  test.setTimeout(240_000);
  const project = await makeProject("thread-intent-task", true);
  const { harness, window } = await launch(project);
  try {
    await openNewThread(window);
    await window.getByRole("button", { name: "Worktree", exact: true }).click();
    await window.getByLabel("New thread prompt").fill("Show what the thread wants.");
    const start = window.getByRole("button", { name: "Start thread" });
    await expect(start).toBeEnabled({ timeout: 15_000 });
    await start.click();
    const card = window.getByRole("region", { name: /Does this capture what you want\?/ });
    await expect(card).toBeVisible({ timeout: 60_000 });

    await toggle(window).click();
    const panel = intentPanel(window);
    await expect(panel).toHaveAttribute("data-intent-kind", "unconfirmed");
    await expect(window.getByTestId("intent-note")).toHaveText("Not confirmed yet.");
    await expect(panel).toContainText("Show what the thread wants.");

    await window.getByRole("checkbox", { name: "Yes, that's right" }).click();
    await window.getByTestId("send").click();
    await expect(panel).toHaveAttribute("data-intent-kind", "understanding", { timeout: 30_000 });
    await expect(window.getByTestId("intent-note")).toHaveCount(0);
    await expect(panel.getByRole("heading", { name: "Understanding" })).toBeVisible();
    await expect(panel.locator("strong")).toHaveText("goal");
    await expect(panel.getByTestId("mermaid-block")).toHaveAttribute("data-state", "diagram", {
      timeout: 30_000,
    });
    const leadText = await panel.innerText();

    const state = await getDesktopState(window);
    const lead = { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
    await runOrchestrationRuntimeTool(harness, {
      sessionRef: lead,
      toolName: "create_child_thread",
      toolCallId: "worker",
      params: { prompt: "Role: designer | Effort: low | Task: Intent demo\nSay hello." },
    });
    await expect.poll(async () => (await getDesktopState(window)).childThreadLinks.length).toBe(1);
    const taskThreads = window.getByRole("tablist", { name: "Task threads" });
    const designerTab = taskThreads.getByRole("tab", { name: "Designer", exact: true });
    await designerTab.click();
    await expect(designerTab).toHaveAttribute("aria-selected", "true");
    await toggle(window).click();
    await expect(window.getByTestId("workbench-tab-intent")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const workerPanel = intentPanel(window);
    await expect(workerPanel).toHaveAttribute("data-intent-kind", "understanding");
    await expect(workerPanel.getByTestId("mermaid-block")).toHaveAttribute(
      "data-state",
      "diagram",
      { timeout: 30_000 },
    );
    expect(await workerPanel.innerText()).toBe(leadText);
  } finally {
    await harness.close();
  }
});

test("an open intent tab follows task state writes that change no title", async () => {
  test.setTimeout(240_000);
  const project = await makeProject("thread-intent-watch", true);
  const { harness, window } = await launch(project);
  try {
    await openNewThread(window);
    await window.getByRole("button", { name: "Worktree", exact: true }).click();
    await window.getByLabel("New thread prompt").fill("Watch the state file.");
    const start = window.getByRole("button", { name: "Start thread" });
    await expect(start).toBeEnabled({ timeout: 15_000 });
    await start.click();
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(1, { timeout: 60_000 });

    await toggle(window).click();
    const panel = intentPanel(window);
    await expect(panel).toHaveAttribute("data-intent-kind", "unconfirmed");
    const title = await window.locator(".chat-header__title").innerText();

    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
    const stateFile = join(taskDir(workspace.path), "state.json");
    const current = JSON.parse(await readFile(stateFile, "utf8")) as Record<string, unknown>;
    await writeFile(
      stateFile,
      JSON.stringify({ ...current, understanding: "## Written\n\nBy the test." }),
    );
    await expect(panel).toHaveAttribute("data-intent-kind", "understanding");
    await expect(panel.getByRole("heading", { name: "Written" })).toBeVisible();
    await expect(window.locator(".chat-header__title")).toHaveText(title);

    const { understanding: _removed, ...without } = JSON.parse(
      await readFile(stateFile, "utf8"),
    ) as Record<string, unknown>;
    await writeFile(stateFile, JSON.stringify(without));
    await expect(panel).toHaveAttribute("data-intent-kind", "unconfirmed");
  } finally {
    await harness.close();
  }
});

test("a cancelled quit keeps the intent following the task state file", async () => {
  test.setTimeout(240_000);
  const project = await makeProject("thread-intent-cancel-quit", true);
  const { harness, window } = await launch(project);
  try {
    await openNewThread(window);
    await window.getByRole("button", { name: "Worktree", exact: true }).click();
    await window.getByLabel("New thread prompt").fill("Hold the reply.");
    const start = window.getByRole("button", { name: "Start thread" });
    await expect(start).toBeEnabled({ timeout: 15_000 });
    await start.click();
    await expect(window.getByTestId("composer")).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(
        async () => {
          const state = await getDesktopState(window);
          return state.workspaces
            .find((entry) => entry.id === state.selectedWorkspaceId)
            ?.sessions.find((entry) => entry.id === state.selectedSessionId)?.status;
        },
        { timeout: 60_000 },
      )
      .toBe("running");

    await toggle(window).click();
    const panel = intentPanel(window);
    await expect(panel).toHaveAttribute("data-intent-kind", "unconfirmed");

    await harness.electronApp.evaluate(({ app, dialog }) => {
      const state = globalThis as { __quitAnswer?: string; __quitAsked?: number };
      state.__quitAnswer = "Cancel";
      state.__quitAsked = 0;
      dialog.showMessageBox = (async (...args: unknown[]) => {
        const options = (args.length > 1 ? args[1] : args[0]) as { buttons?: string[] };
        state.__quitAsked = (state.__quitAsked ?? 0) + 1;
        return {
          response: options.buttons?.indexOf(state.__quitAnswer ?? "Cancel") ?? 2,
          checkboxChecked: false,
        };
      }) as never;
      app.quit();
    });
    await expect
      .poll(() =>
        harness.electronApp.evaluate(
          () => (globalThis as { __quitAsked?: number }).__quitAsked ?? 0,
        ),
      )
      .toBeGreaterThan(0);

    const before = await getDesktopState(window);
    const workspace = before.workspaces.find((entry) => entry.id === before.selectedWorkspaceId)!;
    expect(workspace.sessions.map((entry) => entry.status)).toEqual(["running"]);
    const revision = workspace.taskStateRevision ?? 0;
    const stateFile = join(taskDir(workspace.path), "state.json");
    const current = JSON.parse(await readFile(stateFile, "utf8")) as Record<string, unknown>;
    await writeFile(stateFile, JSON.stringify({ ...current, understanding: "## After cancel" }));
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces.find((entry) => entry.id === workspace.id)?.taskStateRevision ?? 0;
      })
      .toBeGreaterThan(revision);
    await expect(panel).toHaveAttribute("data-intent-kind", "understanding");
    await expect(panel.getByRole("heading", { name: "After cancel" })).toBeVisible();
    const after = await getDesktopState(window);
    expect(
      after.workspaces.find((entry) => entry.id === workspace.id)?.sessions.map((e) => e.status),
    ).toEqual(["running"]);

    await harness.electronApp.evaluate(() => {
      (globalThis as { __quitAnswer?: string }).__quitAnswer = "Quit now";
    });
  } finally {
    await harness.close();
  }
});
