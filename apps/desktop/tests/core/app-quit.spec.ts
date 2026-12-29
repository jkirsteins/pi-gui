import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  WILL_QUIT_MARKER,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  startThreadFromSurface,
  type DesktopHarness,
} from "../helpers/electron-app";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

/** Records the app's output and exit, so a test can tell a normal quit from a kill. */
function watchQuit(harness: DesktopHarness): () => void {
  // The process handle is gone once the harness has closed, so keep it now.
  const appProcess = harness.electronApp.process();
  const output: string[] = [];
  appProcess.stderr?.on("data", (chunk: Buffer) => output.push(chunk.toString("utf8")));
  return () => {
    expect(output.join("")).toContain(WILL_QUIT_MARKER);
    expect({ exitCode: appProcess.exitCode, signal: appProcess.signalCode }).toEqual({
      exitCode: 0,
      signal: null,
    });
  };
}

test("quitting with an open provider connection exits within 5 s", async () => {
  test.setTimeout(120_000);
  const server = await startScriptedOpenAiServer(() => ({ text: "Quit test reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("app-quit-workspace");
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
  const expectNormalQuit = watchQuit(harness);
  let closed = false;
  try {
    const window = await harness.firstWindow();
    await startThreadFromSurface(window, { prompt: "Say something" });
    await expect(window.getByTestId("transcript")).toContainText("Quit test reply");
    await expect.poll(() => server.openConnectionCount()).toBeGreaterThan(0);
    const started = Date.now();
    closed = true;
    await harness.close();
    expect(Date.now() - started).toBeLessThan(5_000);
    expectNormalQuit();
  } finally {
    if (!closed) await harness.close();
    await server.close();
  }
});

test("quitting leaves no DIPS bounce-tracking database", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("app-quit-dips-workspace");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  const expectNormalQuit = watchQuit(harness);
  let closed = false;
  try {
    await harness.firstWindow();
    closed = true;
    await harness.close();
  } finally {
    if (!closed) await harness.close();
  }
  expectNormalQuit();
  expect((await readdir(userDataDir)).filter((name) => name.startsWith("DIPS"))).toEqual([]);
});

test("quit now in the quit prompt exits within 5 s and pauses nothing", async () => {
  test.setTimeout(120_000);
  // The first request is the thread's reply, which the server never answers.
  const server = await startScriptedOpenAiServer((request) =>
    request.toolNames.includes("send_message_to_thread")
      ? { hang: true }
      : { text: "Thread title" },
  );
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("app-quit-prompt-workspace");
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
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspace],
      scrubProviderEnv: true,
      testMode: "background",
    });
  let harness = await launch();
  try {
    const window = await harness.firstWindow();
    await startThreadFromSurface(window, { prompt: "Hold this reply" });
    await expect.poll(() => server.pendingRequestCount()).toBeGreaterThan(0);

    const expectNormalQuit = watchQuit(harness);
    await harness.electronApp.evaluate(({ app, dialog }, marker) => {
      const state = globalThis as { __piQuitPromptAnswered?: boolean };
      state.__piQuitPromptAnswered = true;
      app.once("will-quit", () => process.stderr.write(`${marker}\n`));
      dialog.showMessageBox = (async (...args: unknown[]) => {
        const options = (args.length > 1 ? args[1] : args[0]) as { buttons?: string[] };
        return { response: options.buttons?.indexOf("Quit now") ?? 1, checkboxChecked: false };
      }) as never;
    }, WILL_QUIT_MARKER);
    const appProcess = harness.electronApp.process();
    const exited = new Promise<void>((resolve) => appProcess.once("exit", () => resolve()));
    const asked = Date.now();
    await harness.electronApp.evaluate(({ app }) => app.quit()).catch(() => undefined);
    await exited;
    expect(Date.now() - asked).toBeLessThan(5_000);
    expectNormalQuit();

    harness = await launch();
    const reopened = await harness.firstWindow();
    await expect(reopened.locator("[data-sidebar-indicator]").first()).toBeVisible();
    await expect(reopened.locator('[data-sidebar-indicator="user-paused"]')).toHaveCount(0);
    await expect(reopened.locator('[data-sidebar-indicator="pausing"]')).toHaveCount(0);
    await expect(reopened.getByTestId("paused-threads")).toHaveCount(0);
    await expect(reopened.getByText("paused thread")).toHaveCount(0);
  } finally {
    await harness.close().catch(() => undefined);
    await server.close();
  }
});

test("a slow Electron teardown after will-quit does not use up the test's own time", async () => {
  // The app's own quit ends at will-quit; past it only Electron tears down. Under heavy load that
  // alone was measured at 40 s or more, longer than a short test has left. Here the teardown is
  // made slow on purpose, so it outlasts the test's own time.
  test.setTimeout(30_000);
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("app-quit-slow-teardown-workspace");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  const expectNormalQuit = watchQuit(harness);
  let closed = false;
  try {
    await harness.firstWindow();
    await harness.electronApp.evaluate(() => {
      process.on("exit", () => {
        const end = Date.now() + 35_000;
        while (Date.now() < end) {
          // Busy, as a starved teardown is: nothing else runs in the main process.
        }
      });
    });
    closed = true;
    await harness.close();
  } finally {
    if (!closed) await harness.close();
  }
  expectNormalQuit();
});
