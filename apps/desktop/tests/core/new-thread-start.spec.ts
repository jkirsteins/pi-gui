import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  readMainIpcCalls,
  releaseMainIpc,
  seedAgentDir,
  slowMainIpc,
  startThreadFromSurface,
  waitForMainIpcCalls,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
} from "../helpers/scripted-openai-server";
import { answerCard } from "../helpers/question-cards";
import { startStopWorkRig } from "../helpers/stop-work-rig";

function isTitleRequest(request: ScriptedChatRequest): boolean {
  return !request.toolNames.includes("send_message_to_thread");
}

/** Waits for the reply, answering the lifecycle's setup question first when a project without OpenSpec asks it. */
async function expectReply(window: Page, reply: string): Promise<void> {
  const question = window.locator("[data-question-card]");
  const text = window.getByText(reply);
  await expect(text.or(question).first()).toBeVisible({ timeout: 30_000 });
  if (await question.isVisible()) {
    await answerCard(window, "Continue without the lifecycle");
  }
  await expect(text).toBeVisible({ timeout: 30_000 });
}

async function chooseWorktree(window: Page, workspace: string): Promise<void> {
  await openNewThread(window);
  await waitForWorkspaceByPath(window, workspace);
  const worktree = window.getByRole("button", { name: "Worktree", exact: true });
  await expect(worktree).toBeEnabled();
  await worktree.click();
}

test("a held worktree start opens at once with its steps, then the thread opens and gets its reply", async () => {
  test.setTimeout(120_000);
  const workspace = await makeGitWorkspace("new-thread-start-held");
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Start reply" }),
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: join(workspace, "..", "held-start-gate") },
  });
  const gate = join(workspace, "..", "held-start-gate");
  try {
    const { window } = rig;
    // A finished thread makes sure pi's runtime for the project is running before the gate holds new ones.
    await startThreadFromSurface(window, { prompt: "Warm up" });
    await expectReply(window, "Start reply");
    await chooseWorktree(window, workspace);
    await window.getByLabel("New thread prompt").fill("Say hello");
    await expect(window.getByText("scripted-test:scripted")).toBeVisible();
    const start = window.getByRole("button", { name: "Start thread", exact: true });
    await expect(start).toBeEnabled();
    await writeFile(gate, "");
    await start.click();

    const startView = window.getByTestId("thread-start");
    await expect(startView).toContainText("Say hello", { timeout: 30_000 });
    await expect(window.getByLabel("New thread prompt")).toHaveCount(0);
    const row = window.locator(".sidebar").getByTestId("thread-start-row");
    await expect(row).toContainText("New thread");
    await expect(row).toHaveClass(/session-row--active/);
    const steps = startView.getByTestId("thread-start-step");
    await expect(steps).toHaveText(
      [/Checking extension flags/, /Creating worktree/, /Loading worktree/, /Starting pi/],
      { timeout: 30_000 },
    );
    await expect(steps.nth(3)).toHaveAttribute("data-state", "running");
    for (const index of [0, 1, 2]) {
      await expect(steps.nth(index)).toHaveAttribute("data-state", "done");
      await expect(steps.nth(index).getByTestId("thread-start-step-time")).toHaveText(
        /^\d+ ms$|^\d+\.\d s$/,
      );
    }
    await expect(startView.getByRole("button", { name: "Dismiss" })).toHaveCount(0);

    await window
      .locator(".sidebar")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    await row.click();
    await expect(startView).toBeVisible();

    await rm(gate);
    await expect(window.getByTestId("composer")).toBeVisible({ timeout: 30_000 });
    await expect(window.locator(".timeline-item--user")).toHaveCount(1);
    await expect(window.locator(".timeline-item--user")).toContainText("Say hello");
    await expectReply(window, "Start reply");
    await expect(window.locator(".sidebar").getByTestId("thread-start-row")).toHaveCount(0);
    await expect(window.locator(".sidebar .session-row--active .session-row__title")).toHaveText(
      "Thread title",
      { timeout: 30_000 },
    );
    expect(
      rig.server.requests.filter((request) => !isTitleRequest(request)).length,
    ).toBeGreaterThan(0);
  } finally {
    await rm(gate, { force: true });
    await rig.close();
  }
});

async function launchWithScriptedModel(workspace: string) {
  const server = await startScriptedOpenAiServer(() => ({ text: "Start test reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["scripted-test/scripted"],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      enabledModels: ["scripted-test/scripted"],
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl: server.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspace],
    scrubProviderEnv: true,
    testMode: "background",
  });
  return { server, harness };
}

test("a worktree start that cannot create its worktree shows the error in the thread until dismissed", async () => {
  test.setTimeout(120_000);
  const workspace = await makeGitWorkspace("new-thread-start-failure");
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Start reply" }),
  });
  try {
    const { window } = rig;
    await chooseWorktree(window, workspace);
    // A file where git worktree add needs a folder makes main's real start fail.
    await writeFile(join(workspace, ".git", "worktrees"), "blocks worktree creation", {
      flag: "wx",
    });
    await window.getByLabel("New thread prompt").fill("Say hello");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    const startView = window.getByTestId("thread-start");
    await expect(startView).toContainText("Say hello", { timeout: 30_000 });
    await expect(
      startView.locator('[data-testid="thread-start-step"][data-step="worktree"]'),
    ).toHaveAttribute("data-state", "failed");
    await expect(startView.getByRole("alert")).toContainText("worktree add");
    await expect(window.locator(".sidebar").getByTestId("thread-start-row")).toHaveAttribute(
      "data-state",
      "failed",
    );
    await expect(window.getByTestId("composer-error-banner")).toHaveCount(0);
    expect(
      rig.server.requests.filter((request) =>
        request.messages.some((message) => message.content.includes("Say hello")),
      ),
    ).toEqual([]);

    await startView.getByRole("button", { name: "Dismiss" }).click();
    await expect(window.locator(".sidebar").getByTestId("thread-start-row")).toHaveCount(0);
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
  } finally {
    await rig.close();
  }
});

test("a failed worktree start shows the real error line above the raw error", async () => {
  test.setTimeout(120_000);
  const workspace = await makeGitWorkspace("new-thread-start-summary");
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Start reply" }),
  });
  try {
    const { window } = rig;
    await chooseWorktree(window, workspace);
    await writeFile(join(workspace, ".git", "worktrees"), "blocks worktree creation", {
      flag: "wx",
    });
    await window.getByLabel("New thread prompt").fill("Say hello");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    const alert = window.getByTestId("thread-start").getByRole("alert");
    const summary = alert.getByTestId("thread-start-error-summary");
    const raw = alert.getByTestId("thread-start-error-raw");
    await expect(summary).toHaveText(/^fatal: could not create leading directories of/, {
      timeout: 30_000,
    });
    await expect(summary).not.toContainText("Command failed");
    await expect(raw).toContainText("Command failed: git");
    await expect(raw).toContainText("worktree add");
    const summaryBox = (await summary.boundingBox())!;
    const rawBox = (await raw.boundingBox())!;
    expect(rawBox.y).toBeGreaterThanOrEqual(summaryBox.y + summaryBox.height);
  } finally {
    await rig.close();
  }
});

test("a local and a worktree start record the time of each step", async () => {
  test.setTimeout(180_000);
  const workspace = await makeGitWorkspace("new-thread-start-times");
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Timed reply" }),
  });
  const lines: string[] = [];
  let pending = "";
  rig.harness.electronApp.process().stdout?.on("data", (chunk: Buffer) => {
    pending += chunk.toString("utf8");
    const parts = pending.split("\n");
    pending = parts.pop() ?? "";
    lines.push(...parts.filter((line) => line.includes("[thread-start] ")));
  });
  try {
    const { window } = rig;
    await startThreadFromSurface(window, { environment: "local", prompt: "Local start" });
    await expectReply(window, "Timed reply");
    await startThreadFromSurface(window, { environment: "worktree", prompt: "Worktree start" });
    await expectReply(window, "Timed reply");
    await expect.poll(() => lines.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
    expect(lines).toHaveLength(2);
    const records = lines.map(
      (line) =>
        JSON.parse(line.slice(line.indexOf("[thread-start] ") + "[thread-start] ".length)) as {
          environment: string;
          outcome: string;
          totalMs: number;
          steps: { id: string; ms: number }[];
        },
    );
    for (const record of records) {
      expect(record.outcome).toBe("done");
      for (const step of record.steps) {
        expect(Number.isInteger(step.ms) && step.ms >= 0).toBe(true);
      }
      expect(record.totalMs).toBeGreaterThanOrEqual(
        record.steps.reduce((sum, step) => sum + step.ms, 0),
      );
    }
    expect(records[0]!.environment).toBe("local");
    expect(records[0]!.steps.map((step) => step.id)).toEqual(["flags", "session", "publish"]);
    expect(records[1]!.environment).toBe("worktree");
    expect(records[1]!.steps.map((step) => step.id)).toEqual([
      "flags",
      "worktree",
      "load",
      "session",
      "publish",
    ]);
    const table = records.flatMap((record) => [
      `${record.environment} (total ${record.totalMs} ms)`,
      ...record.steps.map((step) => `  ${step.id.padEnd(10)} ${String(step.ms).padStart(6)} ms`),
    ]);
    console.log(table.join("\n"));
  } finally {
    await rig.close();
  }
});

test("startThreadFromSurface reports a rejected start as a failed start", async () => {
  test.setTimeout(120_000);
  const workspace = await makeWorkspace("new-thread-start-rejected");
  const { server, harness } = await launchWithScriptedModel(workspace);
  try {
    const window = await harness.firstWindow();
    await slowMainIpc(harness, {
      channels: [desktopIpc.startThread],
      failWith: "start fixture rejected",
    });
    const failure = await startThreadFromSurface(window, { prompt: "Say something" }).then(
      () => "the start succeeded",
      (error: unknown) => String(error),
    );
    expect(await readMainIpcCalls(harness, desktopIpc.startThread)).toBe(1);
    expect(failure).toContain("The thread start failed: start fixture rejected");
  } finally {
    await harness.close();
    await server.close();
  }
});

test("a start that fails after New thread was reopened shows no error on the new draft", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const workspace = await makeWorkspace("new-thread-late-failure");
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await waitForWorkspaceByPath(window, workspace);
    await window.getByRole("button", { name: "Local", exact: true }).click();
    await slowMainIpc(harness, {
      channels: [desktopIpc.startThread],
      hold: true,
      failWith: "late start failure",
    });
    const prompt = window.getByLabel("New thread prompt");
    await prompt.fill("old draft");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    await waitForMainIpcCalls(harness, desktopIpc.startThread, 1);

    await window
      .locator(".sidebar")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await expect(prompt).toHaveValue("");
    await prompt.fill("new draft");
    await releaseMainIpc(harness, desktopIpc.startThread);

    // Main's answer reaches the renderer before this ping's answer; two frames let React commit.
    await window.evaluate(() => globalThis.window.piApp?.ping());
    await window.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(window.getByTestId("composer-error-banner")).toHaveCount(0);
    await expect(prompt).toHaveValue("new draft");
  } finally {
    await harness.close();
  }
});
