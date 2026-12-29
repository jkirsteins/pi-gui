import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import { taskDir } from "../../../../plugins/lifecycle/src/state";
import {
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  openNewThread,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

const run = promisify(execFile);

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in each thread.
const providerSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function scriptedProvider(pi) {
  pi.registerProvider("process-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "process-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context) {
      const lastUser = context.messages.findLastIndex((message) => message.role === "user");
      const writes =
        JSON.stringify(context.messages[lastUser]).includes("Write the note") &&
        !context.messages.slice(lastUser + 1).some((message) => message.role === "toolResult");
      const text = "Done.";
      const message = {
        role: "assistant",
        content: writes
          ? [{ type: "toolCall", id: "note", name: "write", arguments: { path: "note.txt", content: "hi" } }]
          : [{ type: "text", text }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: writes ? "toolUse" : "stop",
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      if (!writes) stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
      stream.push({ type: "done", reason: message.stopReason, message });
      return stream;
    },
  });
}
`;

const flagsSource = String.raw`
export default function flagsExtension(pi) {
  pi.registerFlag("env", { type: "string", description: "Target environment" });
}
`;

/** A git project whose committed files give every new worktree the scripted model and, optionally, OpenSpec. */
async function makeProject(name: string, options: { openspec: boolean }): Promise<string> {
  const repo = await makeGitWorkspace(name);
  await writeProjectExtension(repo, "a-provider.ts", providerSource);
  await writeProjectExtension(repo, "flags-extension.ts", flagsSource);
  if (options.openspec) {
    await mkdir(join(repo, "openspec"), { recursive: true });
    await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  }
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Add project files"], { cwd: repo });
  return repo;
}

async function launch(projects: string[]) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "process-test",
      defaultModel: "scripted",
      enabledModels: ["process-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: projects,
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  for (const project of projects) await waitForWorkspaceByPath(window, project);
  return { harness, window };
}

const worktreeButton = (window: Page) =>
  window.getByRole("button", { name: "Worktree", exact: true });
const localButton = (window: Page) => window.getByRole("button", { name: "Local", exact: true });
const processButton = (window: Page, process: "Lifecycle" | "Freeform") =>
  window.getByTestId("process-choice").getByRole("button", { name: process, exact: true });
const isMarked = async (worktree: string) => {
  const { stdout } = await run("git", ["rev-parse", "--absolute-git-dir"], { cwd: worktree });
  return existsSync(join(stdout.trim(), "pi-gui-freeform"));
};
const selectedWorkspace = async (window: Page) => {
  const state = await getDesktopState(window);
  return state.workspaces.find((w) => w.id === state.selectedWorkspaceId)!;
};

async function expectLifecycleBlocked(window: Page, reason: string) {
  await expect(processButton(window, "Lifecycle")).toBeDisabled();
  await expect(processButton(window, "Lifecycle")).toHaveAttribute("aria-pressed", "false");
  await expect(processButton(window, "Freeform")).toBeEnabled();
  await expect(processButton(window, "Freeform")).toHaveAttribute("aria-pressed", "true");
  await expect(window.getByTestId("process-choice")).toHaveAttribute("title", reason);
}

async function pickProject(window: Page, project: string) {
  await window.getByTestId("new-thread-project-picker").click();
  await window
    .getByRole("menu", { name: "Project" })
    .getByRole("menuitemradio", { name: basename(project), exact: true })
    .click();
}

async function startWorktreeThread(window: Page, prompt: string) {
  await window.getByLabel("New thread prompt").fill(prompt);
  const start = window.getByRole("button", { name: "Start thread" });
  await expect(start).toBeEnabled({ timeout: 15_000 });
  await start.click();
  await expect(window.getByTestId("composer")).toBeVisible({ timeout: 60_000 });
}

const lifecycleMessage = (window: Page, text: string) =>
  window.getByTestId("timeline-custom-message").filter({ hasText: text });

test("a Freeform worktree thread changes files with no lifecycle and the next new thread starts on Lifecycle", async () => {
  test.setTimeout(180_000);
  const spec = await makeProject("process-spec", { openspec: true });
  const plain = await makeProject("process-plain", { openspec: false });
  const { harness, window } = await launch([spec, plain]);
  try {
    const choice = window.getByTestId("process-choice");
    await openNewThread(window);
    await pickProject(window, spec);
    await worktreeButton(window).click();
    await expect(processButton(window, "Lifecycle")).toHaveAttribute("aria-pressed", "true");
    await expect(processButton(window, "Freeform")).toHaveAttribute("aria-pressed", "false");
    const composer = window.getByTestId("new-thread-composer");
    for (const name of ["Spec", "Plan"])
      await expect(composer.getByRole("button", { name, exact: true })).toHaveCount(0);

    await localButton(window).click();
    await expectLifecycleBlocked(window, "Lifecycle runs only in a Worktree thread.");
    await worktreeButton(window).click();
    await expect(processButton(window, "Lifecycle")).toBeEnabled();
    await expect(processButton(window, "Lifecycle")).toHaveAttribute("aria-pressed", "true");
    await expect(choice).not.toHaveAttribute("title");

    await pickProject(window, plain);
    await expect(worktreeButton(window)).toHaveClass(/new-thread__environment--active/);
    await expectLifecycleBlocked(window, "Lifecycle needs OpenSpec in this project.");

    await pickProject(window, spec);
    await processButton(window, "Freeform").click();
    await startWorktreeThread(window, "Write the note");
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Done." }),
    ).toBeVisible({ timeout: 60_000 });
    const free = await selectedWorkspace(window);
    expect(free.kind).toBe("worktree");
    expect(await isMarked(free.path)).toBe(true);
    expect(await readFile(join(free.path, "note.txt"), "utf8")).toBe("hi");
    const transcript = (await getSelectedTranscript(window))!.transcript;
    expect(
      transcript.flatMap((item) => (item.kind === "tool" ? [[item.toolName, item.status]] : [])),
    ).toEqual([["write", "success"]]);
    await expect(window.getByTestId("timeline-custom-message")).toHaveCount(0);
    await expect(window.locator(".session-row--active .session-row__stage")).toHaveCount(0);

    await window
      .locator(".sidebar")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await expect(processButton(window, "Lifecycle")).toHaveAttribute("aria-pressed", "true");
    await startWorktreeThread(window, "Add a greeting");
    await expect(lifecycleMessage(window, "role Lead")).toHaveCount(1, { timeout: 60_000 });
    const lifecycle = await selectedWorkspace(window);
    expect(lifecycle.id).not.toBe(free.id);
    expect(await isMarked(lifecycle.path)).toBe(false);
  } finally {
    await harness.close();
  }
});

test("app-owned lifecycle flags are not shown in the Flags menu or the thread badge", async () => {
  test.setTimeout(180_000);
  const spec = await makeProject("task-kind-flags", { openspec: true });
  const { harness, window } = await launch([spec]);
  try {
    await openNewThread(window);
    await worktreeButton(window).click();
    await processButton(window, "Freeform").click();
    const badge = window.getByTestId("extension-flags-badge");
    await expect(badge).toHaveText("Flags");
    await badge.click();
    const dropdown = window.getByTestId("extension-flags-dropdown");
    await expect(dropdown).toContainText("--env");
    await expect(dropdown).not.toContainText("pi-gui-");
    await badge.click();

    await startWorktreeThread(window, "Speed up the unit tests");
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Done." }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(window.getByTestId("extension-flags-session-badge")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("New thread starts on Lifecycle again when the app returns to it after archiving a finished task", async () => {
  test.setTimeout(180_000);
  const spec = await makeProject("task-kind-reset", { openspec: true });
  const { harness, window } = await launch([spec]);
  try {
    await openNewThread(window);
    await worktreeButton(window).click();
    await startWorktreeThread(window, "Initial discussion");
    await expect(lifecycleMessage(window, "role Lead")).toHaveCount(1, { timeout: 60_000 });
    const state = await getDesktopState(window);
    await runOrchestrationRuntimeTool(harness, {
      sessionRef: { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId },
      toolName: "create_child_thread",
      toolCallId: "worker",
      params: { prompt: "Role: implementer | Effort: low | Task: Finished task\nSay hello." },
    });
    await expect.poll(async () => (await getDesktopState(window)).childThreadLinks.length).toBe(1);
    const task = state.workspaces.find((w) => w.id === state.selectedWorkspaceId)!;
    await writeFile(
      join(taskDir(task.path), "state.json"),
      JSON.stringify({ stage: "done", taskName: "Finished task" }),
    );
    const sessionId = await window.locator(".session-row--active").getAttribute("data-session-id");
    expect(sessionId).toBeTruthy();

    await window
      .locator(".sidebar")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await processButton(window, "Freeform").click();
    await expect(processButton(window, "Freeform")).toHaveAttribute("aria-pressed", "true");
    await window.locator(`.session-row[data-session-id="${sessionId}"]`).click();
    await window.getByTestId("composer").click();
    await window.keyboard.type("The task is done now.");
    await window.keyboard.press("Enter");
    const archive = window.getByRole("button", { name: "Archive task", exact: true });
    await expect(archive).toBeVisible({ timeout: 30_000 });
    await archive.click();
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    await expect(processButton(window, "Lifecycle")).toHaveAttribute("aria-pressed", "true");
  } finally {
    await harness.close();
  }
});
