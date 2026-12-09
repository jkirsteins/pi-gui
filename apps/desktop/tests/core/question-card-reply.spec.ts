import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
} from "../helpers/electron-app";
import { createSessionFileBeside, sessionFilePathFromCatalog } from "../helpers/session-file";
import { installRuntimeFixtureExtension } from "../helpers/runtime-process-fixture";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";

interface Rig {
  readonly harness: DesktopHarness;
  readonly window: Page;
  readonly model: ScriptedOpenAiServer;
  readonly dir: string;
  readonly userDataDir: string;
}

/** Replies by directive: `tool <name> <json args>` runs a tool and then reports its result. */
function directives(request: ScriptedChatRequest): ScriptedReply {
  let asked = -1;
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    if (request.messages[index]?.role === "user") {
      asked = index;
      break;
    }
  }
  const text = request.messages[asked]?.content ?? "";
  const result = request.messages
    .slice(asked + 1)
    .filter((message) => message.role === "tool")
    .at(-1);
  const tool = /^tool (\S+)(?: (.*))?$/s.exec(text);
  if (tool) {
    if (result) return { text: `result: ${result.content}` };
    return {
      tool: tool[1]!,
      args: tool[2] ? (JSON.parse(tool[2]) as Record<string, unknown>) : {},
    };
  }
  return { text: "Thread title" };
}

async function setUp(): Promise<Rig> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("question-card-reply");
  const dir = await makeUserDataDir("pi-gui-runtime-fixture-");
  const model = await startScriptedOpenAiServer(directives);
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  await installRuntimeFixtureExtension(
    workspacePath,
    require.resolve("@pi-gui/extension-ui"),
    model.baseUrl,
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { RT_FIXTURE_DIR: join(dir) },
  });
  return { harness, window: await harness.firstWindow(), model, dir, userDataDir };
}

async function tearDown(rig: Rig): Promise<void> {
  await rig.harness.close().catch(() => undefined);
  await rig.model.close();
}

async function openCard(rig: Rig): Promise<void> {
  const { window } = rig;
  await createNamedThread(window, "Asking thread");
  await window.getByTestId("composer").fill("tool pick_color");
  await window.getByTestId("send").click();
  await expect(window.getByRole("button", { name: "blue" })).toBeVisible({ timeout: 30_000 });
}

async function selectedThreadStatus(window: Page): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .find((workspace) => workspace.id === state.selectedWorkspaceId)
    ?.sessions.find((session) => session.id === state.selectedSessionId)?.status;
}

async function replyGreen(rig: Rig): Promise<void> {
  const { window, model } = rig;
  await window.getByTestId("composer").click();
  await window.keyboard.type("green please");
  await expect.poll(async () => (await getDesktopState(window)).composerDraft).toBe("green please");
  const hold = join(rig.dir, "hold-runtime");
  await writeFile(hold, "");
  await expect
    .poll(async () => (await readFile(join(rig.dir, "holds.log"), "utf8").catch(() => "")).length)
    .toBeGreaterThan(0);
  await window.keyboard.press("Enter");
  await expect(window.getByTestId("transcript")).toContainText("green please");
  await expect(window.locator("[data-question-card]")).toBeVisible();
  expect(model.requests.length).toBe(1);
  await rm(hold);

  await expect(window.locator("[data-question-card]")).toHaveCount(0);
  await expect(window.getByTestId("transcript")).toContainText("green please");
  await expect(window.getByTestId("queued-composer-message")).toHaveCount(0);
  expect((await getDesktopState(window)).lastError).toBeUndefined();
  await expect.poll(() => model.requests.length).toBeGreaterThanOrEqual(2);
  const messages = model.requests[1]!.messages;
  expect(messages.at(-2)?.role).toBe("tool");
  expect(messages.at(-1)).toMatchObject({ role: "user", content: "green please" });
}

test("a thread waiting on a question stays running when the window regains focus", async () => {
  test.setTimeout(120_000);
  const rig = await setUp();
  try {
    const { harness, window } = rig;
    await openCard(rig);
    const state = await getDesktopState(window);
    const askingFile = await sessionFilePathFromCatalog(rig.userDataDir, {
      workspaceId: state.selectedWorkspaceId,
      sessionId: state.selectedSessionId,
    });
    await createSessionFileBeside(askingFile, "cli-created-session.jsonl", [
      { role: "user", text: "hello from the pi CLI" },
    ]);
    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      for (const win of BrowserWindow.getAllWindows()) win.emit("focus");
    });
    // The focus sync is the only thing that lists the file written outside the app.
    await expect
      .poll(async () => {
        const next = await getDesktopState(window);
        return next.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)?.sessions
          .length;
      })
      .toBe(2);
    expect(await selectedThreadStatus(window)).toBe("running");
    await expect(window.locator("[data-question-card]")).toContainText("or type a reply below");
    await replyGreen(rig);
  } finally {
    await tearDown(rig);
  }
});

test("a reply answers the question when the app shows the thread idle", async () => {
  test.setTimeout(120_000);
  const rig = await setUp();
  try {
    const { harness, window } = rig;
    await openCard(rig);
    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
    const session = workspace.sessions.find((entry) => entry.id === state.selectedSessionId)!;
    const ref = { workspaceId: workspace.id, sessionId: session.id };
    const timestamp = new Date().toISOString();
    await emitTestSessionEvent(harness, {
      type: "sessionUpdated",
      sessionRef: ref,
      timestamp,
      snapshot: {
        ref,
        workspace: { workspaceId: workspace.id, path: workspace.path, displayName: workspace.name },
        title: session.title,
        status: "idle",
        updatedAt: timestamp,
        preview: "Waiting",
        queuedMessages: [],
      },
    });
    await expect.poll(() => selectedThreadStatus(window)).toBe("idle");
    await replyGreen(rig);
    await expect(window.getByTestId("composer")).toHaveValue("");
    expect((await getDesktopState(window)).composerDraft).toBe("");
  } finally {
    await tearDown(rig);
  }
});
