import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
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
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

test("a start held while pi starts shows its progress, then the thread opens", async () => {
  test.setTimeout(120_000);
  const server = await startScriptedOpenAiServer(() => ({ text: "Start test reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("new-thread-start-workspace");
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
  const gate = join(userDataDir, "start-gate");
  await writeFile(gate, "");
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspace],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: gate },
  });
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await window.getByRole("button", { name: "Local", exact: true }).click();
    await window.getByLabel("New thread prompt").fill("Say something");
    const start = window.getByRole("button", { name: "Start thread", exact: true });
    await expect(start).toBeEnabled();
    await start.click();

    const pending = window.getByRole("button", { name: "Starting thread...", exact: true });
    await expect(pending).toBeDisabled();
    await expect(pending).toHaveAttribute("aria-busy", "true");
    await expect(window.getByLabel("New thread prompt")).toHaveValue("Say something");

    await rm(gate);
    await expect(window.getByTestId("composer")).toBeVisible({ timeout: 30_000 });
    await expect(pending).toHaveCount(0);
  } finally {
    await rm(gate, { force: true });
    await harness.close();
    await server.close();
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

test("a start that main reports as failed keeps the prompt and shows the error", async () => {
  test.setTimeout(120_000);
  const workspace = await makeGitWorkspace("new-thread-start-failure");
  const { server, harness } = await launchWithScriptedModel(workspace);
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);
    await waitForWorkspaceByPath(window, workspace);
    const worktree = window.getByRole("button", { name: "Worktree", exact: true });
    await expect(worktree).toBeEnabled();
    await worktree.click();
    // A file where git worktree add needs a folder makes main's real start fail and return a state.
    await writeFile(join(workspace, ".git", "worktrees"), "blocks worktree creation", {
      flag: "wx",
    });
    await window.getByLabel("New thread prompt").fill("Say something");
    // Counts main's start calls without changing them, so a failure below says where the start was lost.
    await slowMainIpc(harness, { channels: [desktopIpc.startThread] });
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    // The banner comes from the same handling of main's answer that, before the fix, cleared the prompt.
    await expect(window.getByTestId("composer-error-banner"))
      .toContainText("worktree add")
      .catch(async (error: unknown) => {
        const calls = await readMainIpcCalls(harness, desktopIpc.startThread);
        throw new Error(`No start error was shown; main received ${calls} start call(s)`, {
          cause: error,
        });
      });
    expect(await readMainIpcCalls(harness, desktopIpc.startThread)).toBe(1);
    await expect(window.getByLabel("New thread prompt")).toHaveValue("Say something");
    await expect(window.getByTestId("composer")).toHaveCount(0);
    await expect(window.getByRole("button", { name: "Start thread", exact: true })).toBeEnabled();
  } finally {
    await harness.close();
    await server.close();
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
