import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { desktopIpc } from "../../contracts/ipc";
import { parseThreadMessage } from "../../contracts/thread-message";
import {
  clickSession,
  createNamedThread,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  readMainIpcCalls,
  slowMainIpc,
  makeWorkspace,
  runOrchestrationRuntimeTool,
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

type Reply = ScriptedReply | Promise<ScriptedReply>;
type ChatScript = (request: ScriptedChatRequest) => Reply | undefined;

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
  close(): Promise<void>;
}

interface RigOptions {
  readonly reply: ChatScript;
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
  const workspacePath = options.workspacePath ?? (await makeWorkspace("thread-stop"));
  const fixtureDir = options.fixtureDir ?? (await makeUserDataDir("pi-gui-stop-fixture-"));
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

/** Clicks the thread's row in the sidebar, opening the collapsed rows above it first. */
async function select(rig: Rig, ref: SessionRef): Promise<void> {
  const state = await getDesktopState(rig.window);
  const sessions = state.workspaces.flatMap((workspace) => workspace.sessions);
  const titleOf = (sessionId: string) =>
    sessions.find((session) => session.id === sessionId)?.title;
  const parentOf = (sessionId: string): string | undefined =>
    state.childThreadLinks.find((link) => link.childSessionId === sessionId)?.parentSessionId ??
    state.workflows.find((workflow) =>
      workflow.nodes.some((node) => node.lead?.sessionId === sessionId),
    )?.sessionId;
  const ancestors: string[] = [];
  for (let up = parentOf(ref.sessionId); up && !ancestors.includes(up); up = parentOf(up)) {
    ancestors.unshift(up);
  }
  for (const ancestor of ancestors) {
    const expand = rig.window.getByRole("button", {
      name: `Expand children of ${titleOf(ancestor)}`,
      exact: true,
    });
    if (await expand.count()) await expand.click();
  }
  const title = titleOf(ref.sessionId) ?? "";
  await clickSession(rig.window, title);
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

async function childOf(rig: Rig, parent: SessionRef, brief: string): Promise<SessionRef> {
  const state = await getDesktopState(rig.window);
  // The window's state carries the links (with titles), not the children's goals.
  const child = state.childThreadLinks.find(
    (entry) =>
      entry.parentSessionId === parent.sessionId &&
      entry.title.startsWith(brief.replace("\n", " ")),
  );
  if (!child) throw new Error(`No child with the brief ${brief}`);
  return { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };
}

const queuedRows = (rig: Rig) => rig.window.getByTestId("queued-composer-message");

/** The texts queued for `ref`, as the composer's queue holds them. */
async function queuedTexts(rig: Rig, ref: SessionRef): Promise<string[]> {
  await select(rig, ref);
  const state = await getDesktopState(rig.window);
  return state.queuedComposerMessages.map((message) => message.text);
}

async function expectQueued(rig: Rig, ref: SessionRef, text: string): Promise<void> {
  await expect
    .poll(async () => (await queuedTexts(rig, ref)).filter((entry) => entry.includes(text)).length)
    .toBe(1);
  await expect(queuedRows(rig)).not.toHaveCount(0);
}

/** The thread's view lists no queued message: thread messages are never shown there. */
async function expectNoQueuedRows(rig: Rig, ref: SessionRef): Promise<void> {
  await select(rig, ref);
  await expect(queuedRows(rig)).toHaveCount(0);
}

const A_ASK = "Ask A";
const C_BRIEF = "Role: implementer | Task: t\nCHILD: C stop work";
const G_BRIEF = "Role: implementer | Task: t\nCHILD: G stop work";

/** A, its child C and C's child G, all running with a held reply. `cStep` is C's step after G exists. */
async function startTree(cStep: (hold: Promise<void>) => ScriptedReply, hold: Promise<void>) {
  const rig = await startRig({
    fixture: true,
    reply: (request) => {
      const first = firstUser(request);
      if (first === A_ASK) {
        return toolResults(request) === 0
          ? { tool: "create_child_thread", args: { prompt: C_BRIEF } }
          : heldText(hold, "A held");
      }
      if (first === C_BRIEF) {
        if (toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: G_BRIEF } };
        }
        return toolResults(request) === 1 ? cStep(hold) : heldText(hold, "C held");
      }
      if (first === G_BRIEF) return heldText(hold, "G held");
      return undefined;
    },
  });
  const a = await newThread(rig, "Thread A");
  await userSend(rig, a, A_ASK);
  await expect.poll(() => requestsOf(rig, G_BRIEF).length, { timeout: 60_000 }).toBeGreaterThan(0);
  const c = await childOf(rig, a, C_BRIEF);
  const g = await childOf(rig, c, G_BRIEF);
  return { rig, a, c, g };
}

const statusOf = async (rig: Rig, ref: SessionRef) => (await sessionOf(rig, ref))?.status;

test("a running sub-thread shows no Stop, ignores a stop request and still takes messages", async () => {
  test.setTimeout(180_000);
  const hold = deferred();
  const { rig, a, c, g } = await startTree((release) => heldText(release, "C held"), hold.promise);
  try {
    await expect.poll(async () => [a, c, g].map((ref) => ref).length).toBe(3);
    for (const ref of [a, c, g]) await expect.poll(() => statusOf(rig, ref)).toBe("running");
    expect((await sessionOf(rig, a))?.subThread).toBeUndefined();
    expect((await sessionOf(rig, c))?.subThread).toBe(true);
    expect((await sessionOf(rig, g))?.subThread).toBe(true);

    await slowMainIpc(rig.harness, { channels: [desktopIpc.cancelCurrentRun], delayMs: 0 });
    const ping = () => rig.window.evaluate(() => globalThis.window.piApp?.ping());
    await select(rig, a);
    await expect(rig.window.getByTestId("send")).toHaveAttribute("aria-label", "Stop run");
    for (const ref of [c, g]) {
      await select(rig, ref);
      await expect(rig.window.getByRole("button", { name: "Stop run" })).toHaveCount(0);
      const send = rig.window.getByRole("button", { name: "Send message", exact: true });
      await expect(send).toBeDisabled();
      await rig.window.getByTestId("composer").press("Enter");
      await ping();
      expect(await readMainIpcCalls(rig.harness, desktopIpc.cancelCurrentRun)).toBe(0);
    }

    await userSend(rig, c, "queued C 6");
    await expectQueued(rig, c, "queued C 6");
    await rig.window.evaluate(() => globalThis.window.piApp?.cancelCurrentRun());
    await rig.window.waitForTimeout(2_000);
    expect(await statusOf(rig, c)).toBe("running");
    expect(await statusOf(rig, g)).toBe("running");
    await select(rig, c);
    await expect(queuedRows(rig).filter({ hasText: "queued C 6" })).toHaveCount(1);

    hold.resolve();
    await expect
      .poll(() => requestsOf(rig, C_BRIEF).filter((r) => lastUser(r) === "queued C 6").length)
      .toBe(1);
    await expect.poll(() => statusOf(rig, c)).toBe("idle");
    await userSend(rig, c, "after C 8");
    await expect
      .poll(() => requestsOf(rig, C_BRIEF).filter((r) => lastUser(r) === "after C 8").length)
      .toBeGreaterThan(0);
  } finally {
    hold.resolve();
    await rig.close();
  }
});

test("stop on a top-level thread ends every run below it and sends no notice", async () => {
  test.setTimeout(180_000);
  const hold = deferred();
  const { rig, a, c, g } = await startTree(() => ({ tool: "pick_color", args: {} }), hold.promise);
  try {
    await userSend(rig, g, "queued G 7");
    await expectQueued(rig, g, "queued G 7");
    await select(rig, c);
    await expect(rig.window.locator("[data-question-card]")).toBeVisible();
    for (const ref of [a, c, g]) await expect.poll(() => statusOf(rig, ref)).toBe("running");

    const ours = () =>
      rig.server.requests.filter((request) =>
        [A_ASK, C_BRIEF, G_BRIEF].includes(firstUser(request)),
      );
    await select(rig, a);
    const before = ours().length;
    await rig.window.getByRole("button", { name: "Stop run", exact: true }).click();
    for (const ref of [a, c, g]) await expect.poll(() => statusOf(rig, ref)).toBe("idle");
    await select(rig, c);
    await expect(rig.window.locator("[data-question-card]")).toHaveCount(0);
    await expectNoQueuedRows(rig, g);

    await rig.window.waitForTimeout(3_000);
    expect(ours().length).toBe(before);
    const texts = rig.server.requests.flatMap((request) => request.messages.map((m) => m.content));
    expect(
      texts.some((text) => text.includes("queued G 7") || text.includes("[Worker run ended]")),
    ).toBe(false);
    for (const ref of [a, c]) {
      await select(rig, ref);
      await expect(
        rig.window.getByTestId("thread-message-row").filter({
          has: rig.window.getByTestId("thread-message-preview").filter({ hasText: /^Run ended/ }),
        }),
      ).toHaveCount(0);
    }
  } finally {
    hold.resolve();
    await rig.close();
  }
});
