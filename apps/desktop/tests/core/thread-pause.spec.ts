import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { DEFAULT_TURN_SLOT_SETTINGS } from "../../contracts/desktop-state";
import { parseThreadMessage } from "../../contracts/thread-message";
import {
  createNamedThread,
  fireDueScheduledTasks,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  pasteTinyPng,
  runOrchestrationRuntimeTool,
  runScheduledTaskRuntimeTool,
  type DesktopHarness,
} from "../helpers/electron-app";
import { installRuntimeFixtureExtension } from "../helpers/runtime-process-fixture";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";

process.env.PI_APP_TEST_LANE ??= "core";
process.env.PI_APP_REAL_AUTH ??= "0";
process.env.PI_APP_TEST_MODE ??= "background";

const RESUMED = "Resumed after a pause.";
const CUT = "Paused: the current step was stopped before it finished.";
const PAUSING = "Pausing - finishing current step";

type Reply = ScriptedReply | Promise<ScriptedReply>;
type Script = (request: ScriptedChatRequest) => Reply | undefined;

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const body = (content: string) => parseThreadMessage(content)?.body ?? content;
const userMessages = (request: ScriptedChatRequest) =>
  request.messages.filter((message) => message.role === "user").map((m) => body(m.content));
const firstUser = (request: ScriptedChatRequest) => userMessages(request)[0] ?? "";
const lastUser = (request: ScriptedChatRequest) => userMessages(request).at(-1) ?? "";
const toolResults = (request: ScriptedChatRequest) =>
  request.messages.filter((message) => message.role === "tool").length;
const countOf = (request: ScriptedChatRequest, text: string) =>
  request.messages.filter((message) => body(message.content) === text).length;

/** A model reply with one tool call that stays open until `release` settles. */
function heldTool(release: Promise<void>): ScriptedReply {
  return { tool: "list_threads", args: {}, hold: release };
}

/** A text reply that streams its first part and stays open until `release` resolves. */
function heldText(release: Promise<void>, text: string): ScriptedReply {
  return { chunks: [`${text} (part 1) `, `${text} (part 2)`], pause: release };
}

interface Rig {
  harness: DesktopHarness;
  window: Page;
  server: ScriptedOpenAiServer;
  userDataDir: string;
  workspacePath: string;
  agentDir: string;
  fixtureDir: string;
  relaunch(): Promise<void>;
  close(): Promise<void>;
}

interface RigOptions {
  readonly reply: Script;
  readonly userDataDir?: string;
  readonly workspacePath?: string;
  readonly agentDir?: string;
  readonly fixtureDir?: string;
  readonly fixture?: boolean;
}

async function startRig(options: RigOptions): Promise<Rig> {
  const server = await startScriptedOpenAiServer((request) => {
    if (!request.toolNames.includes("send_message_to_thread")) return { text: "Thread title" };
    return options.reply(request) ?? { text: "ok" };
  });
  const userDataDir = options.userDataDir ?? (await makeUserDataDir());
  const workspacePath = options.workspacePath ?? (await makeWorkspace("thread-pause"));
  const fixtureDir = options.fixtureDir ?? (await makeUserDataDir("pi-gui-pause-fixture-"));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  if (options.fixture && !options.workspacePath) {
    await installRuntimeFixtureExtension(
      workspacePath,
      require.resolve("@pi-gui/extension-ui"),
      server.baseUrl,
    );
  }
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
      envOverrides: { RT_FIXTURE_DIR: fixtureDir },
    });
  const rig: Rig = {
    harness: await launch(),
    window: undefined as unknown as Page,
    server,
    userDataDir,
    workspacePath,
    agentDir,
    fixtureDir,
    async relaunch() {
      await rig.harness.close();
      rig.harness = await launch();
      rig.window = await rig.harness.firstWindow();
    },
    close: async () => {
      await rig.harness.close().catch(() => undefined);
      await server.close();
    },
  };
  rig.window = await rig.harness.firstWindow();
  return rig;
}

async function newThread(rig: Rig, title: string): Promise<SessionRef> {
  await createNamedThread(rig.window, title);
  const state = await getDesktopState(rig.window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function sessionOf(rig: Rig, ref: SessionRef) {
  const state = await getDesktopState(rig.window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === ref.sessionId);
}

async function select(rig: Rig, ref: SessionRef): Promise<void> {
  await rig.window.evaluate(async (target) => {
    await globalThis.window.piApp?.selectSession(target);
  }, ref);
  const title = (await sessionOf(rig, ref))?.title ?? "";
  await expect(rig.window.locator(".chat-header__title")).toHaveText(title);
}

/** The user's own message from the composer of `ref`. */
async function userSend(rig: Rig, ref: SessionRef, text: string): Promise<void> {
  await select(rig, ref);
  await rig.window.getByTestId("composer").fill(text);
  await rig.window.getByTestId("composer").press("Enter");
}

async function transcriptOf(rig: Rig, ref: SessionRef) {
  await select(rig, ref);
  return (await getSelectedTranscript(rig.window))?.transcript ?? [];
}

async function noticesIn(rig: Rig, ref: SessionRef): Promise<string[]> {
  return (await transcriptOf(rig, ref)).flatMap((item) =>
    item.kind === "custom" && item.threadMessage?.kind === "run-ended" ? [item.text] : [],
  );
}

const row = (rig: Rig, ref: SessionRef) =>
  rig.window.locator(`[data-sidebar-indicator][data-session-id="${ref.sessionId}"]`);

const threadId = (ref: SessionRef) => `${ref.workspaceId}:${ref.sessionId}`;

const requestsOf = (rig: Rig, first: string) =>
  rig.server.requests.filter((request) => firstUser(request) === first);

const header = (rig: Rig) => rig.window.locator(".chat-header, header").first();

async function expandAll(rig: Rig): Promise<void> {
  for (let guard = 0; guard < 6; guard += 1) {
    const toggles = rig.window.getByRole("button", { name: /^Expand children of / });
    if ((await toggles.count()) === 0) return;
    await toggles.first().click();
  }
}

/** The thread-pause chip and buttons in the header of the selected thread. */
const chip = (rig: Rig) => rig.window.getByTestId("thread-pause");

async function expectPaused(rig: Rig, ref: SessionRef): Promise<void> {
  await expandAll(rig);
  await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "user-paused");
}

let toolCalls = 0;
function tool(rig: Rig, toolName: string, sessionRef: SessionRef, params: unknown) {
  toolCalls += 1;
  return runOrchestrationRuntimeTool(rig.harness, {
    toolName,
    toolCallId: `thread-pause-call-${toolCalls}`,
    sessionRef,
    params,
  });
}

async function setSettings(rig: Rig, settings: Partial<typeof DEFAULT_TURN_SLOT_SETTINGS>) {
  await rig.window.evaluate(
    async (next) => {
      await globalThis.window.piApp?.setTurnSlotSettings(next);
    },
    { ...DEFAULT_TURN_SLOT_SETTINGS, ...settings },
  );
}

const queuedRows = (rig: Rig) => rig.window.getByTestId("queued-composer-message");

async function expectQueued(rig: Rig, ref: SessionRef, text: string): Promise<void> {
  await select(rig, ref);
  await expect(queuedRows(rig).filter({ hasText: text })).toHaveCount(1);
}

async function stillFor(rig: Rig, ms: number, count: () => number): Promise<void> {
  const before = count();
  await rig.window.waitForTimeout(ms);
  expect(count()).toBe(before);
}

void [fireDueScheduledTasks, runScheduledTaskRuntimeTool, pasteTinyPng, writeFile, join];
void ({} as Locator);

test("stop now pauses at once and Resume says the step was cut off", async () => {
  test.setTimeout(120_000);
  const hold = deferred();
  const rig = await startRig({
    reply: (request) => {
      if (firstUser(request) !== "Ask A") return undefined;
      if (lastUser(request) === CUT) return { text: "A resumed" };
      if (lastUser(request) === "after stop 6") return { text: "A after stop" };
      return heldTool(hold.promise);
    },
  });
  try {
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => requestsOf(rig, "Ask A").length).toBe(1);
    await expect(rig.window.getByTestId("thread-pause-button")).toBeVisible();
    await rig.window.getByTestId("thread-pause-button").click();
    await expect(chip(rig)).toContainText(PAUSING);
    await expect(rig.window.getByTestId("thread-stop-now")).toBeVisible();

    await rig.window.getByTestId("composer").fill("after stop 6");
    await rig.window.getByTestId("composer").press("Enter");
    await expectQueued(rig, a, "after stop 6");
    await rig.window.getByTestId("thread-stop-now").click();

    await expect(row(rig, a)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await expect(chip(rig)).toContainText("Paused");
    await expect(rig.window.getByTestId("thread-resume")).toBeVisible();
    await expectQueued(rig, a, "after stop 6");

    await rig.window.getByTestId("thread-resume").click();
    await expect
      .poll(() => requestsOf(rig, "Ask A").some((request) => lastUser(request) === CUT))
      .toBe(true);
    const resumed = requestsOf(rig, "Ask A").filter((request) => lastUser(request) === CUT);
    expect(resumed).toHaveLength(1);
    expect(countOf(resumed[0]!, CUT)).toBe(1);
    expect(countOf(resumed[0]!, RESUMED)).toBe(0);
    await expect
      .poll(
        () =>
          requestsOf(rig, "Ask A").filter((request) => countOf(request, "after stop 6") > 0).length,
      )
      .toBeGreaterThan(0);
    const withQueued = requestsOf(rig, "Ask A").filter(
      (request) => lastUser(request) === "after stop 6",
    );
    expect(withQueued).toHaveLength(1);
    expect(countOf(withQueued[0]!, "after stop 6")).toBe(1);
  } finally {
    hold.resolve();
    await rig.close();
  }
});

test("pause all pauses running trees only and resume all resumes them", async () => {
  test.setTimeout(120_000);
  const holdA = deferred();
  const holdB = deferred();
  const rig = await startRig({
    reply: (request) => {
      const first = firstUser(request);
      if (first !== "Ask A" && first !== "Ask B") return undefined;
      if (lastUser(request) === RESUMED) return { text: `${first} resumed` };
      return heldTool(first === "Ask A" ? holdA.promise : holdB.promise);
    },
  });
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    const d = await newThread(rig, "Thread D");
    await userSend(rig, a, "Ask A");
    await userSend(rig, b, "Ask B");
    await expect.poll(() => requestsOf(rig, "Ask A").length).toBe(1);
    await expect.poll(() => requestsOf(rig, "Ask B").length).toBe(1);

    await select(rig, a);
    await expect(rig.window.getByTestId("thread-pause-button")).toBeVisible();
    await select(rig, d);
    await expect(rig.window.getByTestId("thread-pause-button")).toHaveCount(0);
    await expect(rig.window.getByTestId("pause-all")).toBeVisible();

    await rig.window.getByTestId("pause-all").click();
    for (const ref of [a, b]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "pausing");
    }
    await select(rig, a);
    await expect(chip(rig)).toContainText(PAUSING);
    await expect(row(rig, d)).not.toHaveAttribute("data-sidebar-indicator", /paused|pausing/);
    await select(rig, d);
    await expect(chip(rig)).toHaveCount(0);

    holdA.resolve();
    holdB.resolve();
    await expect(rig.window.getByTestId("paused-threads")).toContainText("2 paused threads");
    await expect(rig.window.getByTestId("resume-all")).toBeVisible();
    await expect(rig.window.getByTestId("pause-all")).toHaveCount(0);
    for (const ref of [a, b]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    }

    await rig.window.getByTestId("resume-all").click();
    for (const first of ["Ask A", "Ask B"]) {
      await expect
        .poll(() => requestsOf(rig, first).filter((r) => lastUser(r) === RESUMED).length)
        .toBe(1);
    }
    await expect(rig.window.getByTestId("paused-threads")).toHaveCount(0);
  } finally {
    holdA.resolve();
    holdB.resolve();
    await rig.close();
  }
});
