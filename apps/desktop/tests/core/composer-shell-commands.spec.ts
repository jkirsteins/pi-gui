import { access, appendFile, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  fireDueScheduledTasks,
  pasteTinyPng,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  selectSession,
  startThreadFromSurface,
  type DesktopHarness,
} from "../helpers/electron-app";
import { startHangingOpenAiServer } from "../helpers/hanging-openai-server";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import { sessionFilePathFromCatalog } from "../helpers/session-file";

interface ModelServer {
  readonly baseUrl: string;
  readonly close: () => Promise<void>;
}

/** An agent dir whose only model is served by `server`, so a test can see what the model gets. */
async function seedScriptedModel(userDataDir: string, server: ModelServer): Promise<string> {
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["shell-test/scripted"],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "shell-test",
      defaultModel: "scripted",
      enabledModels: ["shell-test/scripted"],
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "shell-test": {
          baseUrl: server.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted", input: ["text", "image"] }],
        },
      },
    }),
  );
  return agentDir;
}

async function launchWithScriptedModel(workspaceName: string) {
  const server = await startScriptedOpenAiServer(() => ({ text: "model-reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = await seedScriptedModel(userDataDir, server);
  const workspacePath = await makeWorkspace(workspaceName);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  return { server, userDataDir, agentDir, workspacePath, harness };
}

function shellCards(window: Page): Locator {
  return window.getByTestId("shell-card");
}

async function sendFromComposer(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

async function selectedSessionRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  if (!state.selectedWorkspaceId || !state.selectedSessionId) {
    throw new Error("Expected a selected session");
  }
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function selectedSessionStatus(window: Page): Promise<string | undefined> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  return workspace?.sessions.find((entry) => entry.id === state.selectedSessionId)?.status;
}

/** One read of a card, so what it says about its state and its output cannot disagree. */
async function readCard(card: Locator): Promise<{ state: string | null; output: string }> {
  return card.evaluate((element) => ({
    state: element.getAttribute("data-state"),
    output: element.querySelector('[data-testid="shell-card-output"]')?.textContent ?? "",
  }));
}

test("bang command runs in the workspace and shows its output", async () => {
  test.setTimeout(60_000);
  const { server, workspacePath, harness } = await launchWithScriptedModel("shell-pwd");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell pwd");

    await sendFromComposer(window, "!pwd");

    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId("shell-card-command")).toHaveText("pwd");
    await expect(card).toHaveAttribute("data-state", "success");
    await expect(card).toHaveAttribute("data-exit-code", "0");
    const printed = (await card.getByTestId("shell-card-output").textContent())?.trim() ?? "";
    expect(await realpath(printed)).toBe(await realpath(workspacePath));
    expect(server.requests).toHaveLength(0);
    // The command is not a chat message either.
    await expect(window.getByTestId("transcript")).not.toContainText("!pwd");
    await expect(window.getByTestId("composer")).toHaveValue("");
  } finally {
    await harness.close();
    await server.close();
  }
});

test("failing command shows its exit code", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-fail");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell fail");

    await sendFromComposer(window, "!echo broken; exit 3");

    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-state", "failed");
    await expect(card).toHaveAttribute("data-exit-code", "3");
    await expect(card.getByTestId("shell-card-output")).toHaveText("broken");
    await expect(card.getByTestId("shell-card-status")).toContainText("3");
    expect(server.requests).toHaveLength(0);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("output streams while the command runs", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-stream");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell stream");

    await sendFromComposer(window, "!echo first-line; sleep 5; echo second-line");

    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect
      .poll(async () => (await readCard(card)).output, { timeout: 4_000 })
      .toContain("first-line");
    // The command sleeps for 5 seconds after printing first-line.
    const whileRunning = await readCard(card);
    expect(whileRunning.state).toBe("running");
    expect(whileRunning.output).not.toContain("second-line");

    await expect(card).toHaveAttribute("data-state", "success", { timeout: 15_000 });
    await expect(card.getByTestId("shell-card-output")).toContainText("second-line");
  } finally {
    await harness.close();
    await server.close();
  }
});

test("empty bang command is not sent", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-empty");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell empty");
    const composer = window.getByTestId("composer");

    for (const draft of ["!", "!!", "!  ", "!!   "]) {
      await sendFromComposer(window, draft);
      await expect(composer).toHaveValue(draft);
    }

    // A command sent after them is the barrier: anything the empty drafts started would
    // have reached the app before it.
    await sendFromComposer(window, "!echo barrier");
    await expect(shellCards(window)).toHaveCount(1);
    await expect(shellCards(window).getByTestId("shell-card-output")).toHaveText("barrier");
    const transcript = await getSelectedTranscript(window);
    expect(transcript?.transcript.map((item) => item.kind)).toEqual(["shell"]);
    expect(server.requests).toHaveLength(0);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("new thread can start with a shell command", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-new-thread");
  try {
    const window = await harness.firstWindow();

    await startThreadFromSurface(window, { prompt: "!echo new-thread-shell" });

    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId("shell-card-output")).toHaveText("new-thread-shell");
    await expect(card).toHaveAttribute("data-state", "success");
    await expect(window.getByTestId("transcript")).not.toContainText("!echo new-thread-shell");

    // A request made for the command, or to title the thread from it, would be in the log by
    // the time a later prompt has been answered.
    await sendFromComposer(window, "ping");
    await expect(window.getByTestId("transcript")).toContainText("model-reply");
    expect(
      server.requests.filter((request) => !JSON.stringify(request.messages).includes("ping")),
    ).toEqual([]);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("composer shows shell mode for bang drafts", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-mode");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell mode");
    const composer = window.getByTestId("composer");
    const indicator = window.getByTestId("composer-shell-mode");

    await expect(indicator).toHaveCount(0);
    await composer.fill("!ls");
    await expect(indicator).toHaveCount(1);
    await expect(indicator).toHaveAttribute("data-mode", "shared");

    await composer.fill("!!ls");
    await expect(indicator).toHaveCount(1);
    await expect(indicator).toHaveAttribute("data-mode", "not-shared");

    await composer.fill("ls");
    await expect(indicator).toHaveCount(0);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("attachments stay after a shell command", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-attachments");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell attachments");
    const attachments = window.locator(".composer-attachment--image");

    await pasteTinyPng(window, "kept.png");
    await expect(attachments).toHaveCount(1);
    await sendFromComposer(window, "!echo kept");

    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId("shell-card-output")).toHaveText("kept");
    await expect(card).toHaveAttribute("data-state", "success");
    await expect(attachments).toHaveCount(1);
    expect((await getDesktopState(window)).composerAttachments.map((a) => a.name)).toEqual([
      "kept.png",
    ]);
    expect(server.requests).toHaveLength(0);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("bang output reaches the next model request", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-shared");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell shared");

    await sendFromComposer(window, "!echo shared-marker");
    await expect(shellCards(window)).toHaveCount(1);
    await expect(shellCards(window)).toHaveAttribute("data-state", "success");
    await expect(window.getByTestId("shell-card-not-shared")).toHaveCount(0);
    expect(server.requests).toHaveLength(0);

    await sendFromComposer(window, "next");
    await expect(window.getByTestId("transcript")).toContainText("model-reply");
    expect(server.requests).toHaveLength(1);
    const request = JSON.stringify(server.requests[0]?.messages);
    expect(request).toContain("next");
    expect(request).toContain("shared-marker");
  } finally {
    await harness.close();
    await server.close();
  }
});

test("double bang output stays out of the model request", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-private");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell private");

    await sendFromComposer(window, "!!echo private-marker");
    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-state", "success");
    await expect(card.getByTestId("shell-card-output")).toHaveText("private-marker");
    await expect(card.getByTestId("shell-card-not-shared")).toBeVisible();
    expect(server.requests).toHaveLength(0);

    await sendFromComposer(window, "next");
    await expect(window.getByTestId("transcript")).toContainText("model-reply");
    expect(server.requests).toHaveLength(1);
    const request = JSON.stringify(server.requests[0]?.messages);
    expect(request).toContain("next");
    expect(request).not.toContain("private-marker");
  } finally {
    await harness.close();
    await server.close();
  }
});

test("stop cancels a running shell command", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-stop");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell stop");

    await sendFromComposer(window, "!sleep 30");
    const card = shellCards(window);
    await expect(card).toHaveAttribute("data-state", "running");
    const stop = window.getByRole("button", { name: "Stop run" });
    await expect(stop).toBeVisible();
    await expect.poll(() => selectedSessionStatus(window)).toBe("running");

    await stop.click();

    await expect(card).toHaveAttribute("data-state", "cancelled", { timeout: 5_000 });
    await expect(card.getByTestId("shell-card-status")).toContainText("Cancelled");
    await expect.poll(() => selectedSessionStatus(window), { timeout: 5_000 }).toBe("idle");
    await expect(window.getByRole("button", { name: "Stop run" })).toHaveCount(0);
    expect(server.requests).toHaveLength(0);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("shell command sent mid-turn is queued without steer", async () => {
  test.setTimeout(60_000);
  const server = await startHangingOpenAiServer();
  const userDataDir = await makeUserDataDir();
  const agentDir = await seedScriptedModel(userDataDir, server);
  const workspacePath = await makeWorkspace("shell-queued");
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Shell queued");

    await sendFromComposer(window, "first");
    await expect.poll(() => server.pendingRequestCount()).toBeGreaterThan(0);
    await expect.poll(() => selectedSessionStatus(window)).toBe("running");

    await sendFromComposer(window, "!echo queued-shell");

    const queued = window.getByTestId("queued-composer-message");
    await expect(queued).toHaveCount(1);
    await expect(queued).toContainText("!echo queued-shell");
    await expect(queued.getByRole("button", { name: "Steer" })).toHaveCount(0);
    await expect(queued.getByRole("button", { name: "Edit" })).toBeVisible();
    // The command waits for the turn: no card yet, and the turn is still the one running.
    await expect(shellCards(window)).toHaveCount(0);
    expect((await getDesktopState(window)).queuedComposerMessages.map((m) => m.text)).toEqual([
      "!echo queued-shell",
    ]);
    expect(await selectedSessionStatus(window)).toBe("running");
  } finally {
    await harness.close();
    await server.close();
  }
});

test("recorded shell commands show when a session is opened", async () => {
  test.setTimeout(90_000);
  const server = await startScriptedOpenAiServer(() => ({ text: "model-reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = await seedScriptedModel(userDataDir, server);
  const workspacePath = await makeWorkspace("shell-recorded");
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });

  let sessionFile: string;
  const first: DesktopHarness = await launch();
  try {
    const window = await first.firstWindow();
    await createNamedThread(window, "Recorded elsewhere");
    sessionFile = await sessionFilePathFromCatalog(userDataDir, await selectedSessionRef(window));
  } finally {
    await first.close();
  }

  // What terminal pi writes for `!echo shared-out`, `!!echo private-out` and a failing command,
  // chained off the entry the app wrote last.
  const recorded = [
    { command: "echo shared-out", output: "shared-out\n", exitCode: 0, exclude: false },
    { command: "echo private-out", output: "private-out\n", exitCode: 0, exclude: true },
    { command: "cat missing-file", output: "cat: missing-file\n", exitCode: 1, exclude: false },
  ];
  const written = (await readFile(sessionFile, "utf8")).split("\n").filter(Boolean);
  let parentId = (JSON.parse(written.at(-1) ?? "{}") as { id?: string }).id ?? null;
  const base = Date.now();
  const lines = recorded.map((entry, index) => {
    const id = `recorded-shell-${index}`;
    const timestamp = base + index * 1_000;
    const line = JSON.stringify({
      type: "message",
      id,
      parentId,
      timestamp: new Date(timestamp).toISOString(),
      message: {
        role: "bashExecution",
        command: entry.command,
        output: entry.output,
        exitCode: entry.exitCode,
        cancelled: false,
        truncated: false,
        timestamp,
        ...(entry.exclude ? { excludeFromContext: true } : {}),
      },
    });
    parentId = id;
    return line;
  });
  await appendFile(sessionFile, `${lines.join("\n")}\n`, "utf8");

  const second = await launch();
  try {
    const window = await second.firstWindow();
    await selectSession(window, "Recorded elsewhere");

    const cards = shellCards(window);
    await expect(cards).toHaveCount(3);
    await expect(cards.getByTestId("shell-card-command")).toHaveText([
      "echo shared-out",
      "echo private-out",
      "cat missing-file",
    ]);
    await expect(cards.getByTestId("shell-card-output")).toHaveText([
      "shared-out",
      "private-out",
      "cat: missing-file",
    ]);
    expect(
      await cards.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-exit-code")),
      ),
    ).toEqual(["0", "0", "1"]);
    expect(
      await cards.evaluateAll((elements) =>
        elements.map(
          (element) => element.querySelector('[data-testid="shell-card-not-shared"]') !== null,
        ),
      ),
    ).toEqual([false, true, false]);
    expect(
      await cards.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-state")),
      ),
    ).toEqual(["success", "success", "failed"]);
    expect(server.requests).toHaveLength(0);
  } finally {
    await second.close();
    await server.close();
  }
});

test("shell card survives a restart", async () => {
  test.setTimeout(90_000);
  const server = await startScriptedOpenAiServer(() => ({ text: "model-reply" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = await seedScriptedModel(userDataDir, server);
  const workspacePath = await makeWorkspace("shell-restart");
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });

  const first = await launch();
  try {
    const window = await first.firstWindow();
    await createNamedThread(window, "Shell restart");
    await sendFromComposer(window, "!echo persisted-shell");
    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-state", "success");
    await expect(card.getByTestId("shell-card-output")).toHaveText("persisted-shell");
    // The session file has it before the app quits.
    const file = await sessionFilePathFromCatalog(userDataDir, await selectedSessionRef(window));
    await expect.poll(async () => readFile(file, "utf8")).toContain("persisted-shell");
  } finally {
    await first.close();
  }

  const second = await launch();
  try {
    const window = await second.firstWindow();
    await selectSession(window, "Shell restart");
    const card = shellCards(window);
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId("shell-card-output")).toHaveText("persisted-shell");
    await expect(card).toHaveAttribute("data-state", "success");
  } finally {
    await second.close();
    await server.close();
  }
});

async function fileExists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

function sessionKeyOf(ref: SessionRef): string {
  return `${ref.workspaceId}:${ref.sessionId}`;
}

test("agent message starting with bang is refused", async () => {
  test.setTimeout(60_000);
  const { server, workspacePath, harness } = await launchWithScriptedModel("shell-agent-bang");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Bang target");
    const target = await selectedSessionRef(window);
    await createNamedThread(window, "Bang sender");
    const sender = await selectedSessionRef(window);

    const result = await runOrchestrationRuntimeTool(harness, {
      toolName: "send_message_to_thread",
      sessionRef: sender,
      params: { thread_id: sessionKeyOf(target), message: "!touch agent-ran" },
    });

    const error = String(result.details?.error ?? "");
    expect(error).toMatch(/shell command/i);
    expect(error).toMatch(/composer/i);
    expect(result.content[0]?.text).toBe(error);

    // The send is done by the time the tool returns, so nothing more is on its way.
    await selectSession(window, "Bang target");
    await expect(shellCards(window)).toHaveCount(0);
    expect((await getSelectedTranscript(window))?.transcript).toEqual([]);
    expect(await fileExists(join(workspacePath, "agent-ran"))).toBe(false);
    expect(server.requests).toHaveLength(0);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("scheduled instruction starting with bang is refused", async () => {
  test.setTimeout(60_000);
  const { server, workspacePath, harness } = await launchWithScriptedModel("shell-scheduled-bang");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Scheduled bang target");
    const target = await selectedSessionRef(window);
    await window.evaluate(async (ref) => {
      const app = globalThis.window.piApp;
      if (!app) throw new Error("piApp IPC bridge is unavailable");
      await app.createScheduledTask({
        title: "Bang task",
        instruction: "!touch scheduled-ran",
        schedule: { kind: "interval", everyMs: 60_000 },
        target: { kind: "existing-thread", workspaceId: ref.workspaceId, sessionId: ref.sessionId },
      });
    }, target);
    await expect.poll(async () => (await getDesktopState(window)).scheduledTasks).toHaveLength(1);

    await fireDueScheduledTasks(harness, new Date(Date.now() + 10 * 60_000).toISOString());

    // The run's recorded outcome is what the task list shows once delivery has ended.
    await expect
      .poll(async () => (await getDesktopState(window)).scheduledTasks[0]?.runs[0]?.outcome)
      .toBe("failed");
    const run = (await getDesktopState(window)).scheduledTasks[0]?.runs[0];
    expect(run?.error).toMatch(/shell command/i);
    expect(run?.error).toMatch(/composer/i);
    await expect(shellCards(window)).toHaveCount(0);
    expect((await getSelectedTranscript(window))?.transcript).toEqual([]);
    expect(await fileExists(join(workspacePath, "scheduled-ran"))).toBe(false);
    expect(server.requests).toHaveLength(0);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("read thread shows shell commands and hides double bang output", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchWithScriptedModel("shell-read-thread");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Read target");
    const target = await selectedSessionRef(window);
    await sendFromComposer(window, "!echo shared-out");
    await expect(shellCards(window)).toHaveCount(1);
    await expect(shellCards(window).nth(0)).toHaveAttribute("data-state", "success");
    await sendFromComposer(window, "!!echo private-out");
    await expect(shellCards(window)).toHaveCount(2);
    await expect(shellCards(window).nth(1)).toHaveAttribute("data-state", "success");
    await createNamedThread(window, "Read sender");
    const sender = await selectedSessionRef(window);

    const result = await runOrchestrationRuntimeTool(harness, {
      toolName: "read_thread",
      sessionRef: sender,
      params: { thread_id: sessionKeyOf(target) },
    });

    expect(result.details?.error).toBeUndefined();
    const lines = result.content.flatMap((part) => (part.text ?? "").split("\n"));
    const sharedCommand = lines.findIndex((line) => line.endsWith("$ echo shared-out"));
    const privateCommand = lines.findIndex((line) => line.endsWith("$ echo private-out"));
    expect(sharedCommand, "the shared command line").toBeGreaterThanOrEqual(0);
    expect(privateCommand, "the private command line").toBeGreaterThan(sharedCommand);
    // The output is a line of its own right after its command; the private output is nowhere.
    expect(lines[sharedCommand + 1]).toBe("shared-out");
    expect(lines.filter((line) => line === "private-out")).toEqual([]);
    expect(lines.filter((line) => line.includes("private-out"))).toEqual([lines[privateCommand]]);
    expect(server.requests).toHaveLength(0);
  } finally {
    await harness.close();
    await server.close();
  }
});
