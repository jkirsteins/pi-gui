import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { parseThreadMessage } from "../../contracts/thread-message";
import {
  clickSession,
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
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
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
const INTERRUPTED = "Interrupted: the pi runtime stopped unexpectedly";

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
  /** Starts the app again on the same data, after it has quit on its own. */
  reopen(): Promise<void>;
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
    async reopen() {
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

/** Turns the limit on and sets it in Settings > Agent turns. */
async function setTurnLimit(rig: Rig, cap: number): Promise<void> {
  const settings = rig.window.getByRole("button", { name: "Settings", exact: true });
  if (await settings.count()) await settings.click();
  await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
  const surface = rig.window.getByTestId("settings-surface");
  const limit = surface.getByLabel("Limit turns at once", { exact: true });
  if (!(await limit.isChecked())) await limit.click();
  const field = surface.getByLabel("Turns at once", { exact: true });
  await field.fill(String(cap));
  await field.press("Enter");
  await expect(field).toHaveValue(String(cap));
  await expect
    .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings)
    .toMatchObject({ capEnabled: true, cap });
  await rig.window.getByRole("button", { name: "Back to app" }).click();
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

/** The thread's transcript has exactly one thread message row with this preview. */
async function expectThreadMessageRow(
  rig: Rig,
  ref: SessionRef,
  preview: string,
  count = 1,
): Promise<void> {
  await select(rig, ref);
  await expect(
    rig.window.getByTestId("thread-message-row").filter({
      has: rig.window
        .getByTestId("thread-message-preview")
        .filter({ hasText: new RegExp(`^${preview.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }),
    }),
  ).toHaveCount(count);
}

/** The child's header shows Paused and a link to the top-level thread, and no button. */
async function expectChildHeaderPaused(rig: Rig, ref: SessionRef, rootTitle: string) {
  await select(rig, ref);
  await expect(chip(rig)).toContainText("Paused");
  await expect(rig.window.getByTestId("thread-pause-root")).toHaveText(rootTitle);
  for (const id of ["thread-pause-button", "thread-stop-now", "thread-resume"]) {
    await expect(rig.window.getByTestId(id)).toHaveCount(0);
  }
}

async function stillFor(rig: Rig, ms: number, count: () => number): Promise<void> {
  const before = count();
  await rig.window.waitForTimeout(ms);
  expect(count()).toBe(before);
}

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

const C_BRIEF = "CHILD: C work";
const G_BRIEF = "CHILD: G work";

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

/** The resolved colour of a CSS variable, as a computed `color` reads it. */
async function resolvedVariable(rig: Rig, name: string): Promise<string> {
  return rig.window.evaluate((variable) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${variable})`;
    document.documentElement.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, name);
}

test("a parent and its child pause together and resume together", async () => {
  test.setTimeout(180_000);
  const holds = { a: deferred(), c: deferred(), g: deferred(), d: deferred() };
  const rig = await startRig({
    reply: (request) => {
      const first = firstUser(request);
      const last = lastUser(request);
      if (first === "Ask A") {
        if (last === RESUMED) return { text: "A done" };
        if (last.startsWith("[Worker run ended]")) return { text: "Noted." };
        if (toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: C_BRIEF } };
        }
        return heldTool(holds.a.promise);
      }
      if (first === C_BRIEF) {
        if (last === RESUMED) return { text: "C done 5R" };
        if (toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: G_BRIEF } };
        }
        return heldTool(holds.c.promise);
      }
      if (first === G_BRIEF) {
        if (last === RESUMED) return { text: "G done" };
        return heldTool(holds.g.promise);
      }
      if (first === "Ask D") return heldText(holds.d.promise, "Reply D");
      return undefined;
    },
  });
  try {
    const a = await newThread(rig, "Thread A");
    const d = await newThread(rig, "Thread D");
    await userSend(rig, a, "Ask A");
    await expect
      .poll(() =>
        [
          requestsOf(rig, "Ask A").some((r) => toolResults(r) === 1),
          requestsOf(rig, C_BRIEF).some((r) => toolResults(r) === 1),
          requestsOf(rig, G_BRIEF).length > 0,
        ].every(Boolean),
      )
      .toBe(true);
    const c = await childOf(rig, a, C_BRIEF);
    const g = await childOf(rig, c, G_BRIEF);

    await select(rig, a);
    await rig.window.getByTestId("thread-pause-button").click();
    await expandAll(rig);
    for (const ref of [a, c, g]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "pausing");
      await expect(row(rig, ref).locator(`[title="${PAUSING}"]`)).toHaveCount(1);
    }
    await expect(chip(rig)).toContainText(PAUSING);
    await expect(rig.window.getByTestId("thread-stop-now")).toBeVisible();
    await select(rig, g);
    await expect(chip(rig)).toContainText(PAUSING);
    await expect(rig.window.getByTestId("thread-stop-now")).toHaveCount(0);

    // The children's runs end first: they are paused while the top-level thread still waits.
    holds.c.resolve();
    holds.g.resolve();
    for (const ref of [c, g]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    }
    await expect(row(rig, a)).toHaveAttribute("data-sidebar-indicator", "pausing");
    holds.a.resolve();
    for (const ref of [a, c, g]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "user-paused");
      await expect(row(rig, ref).locator('[title="Paused"]')).toHaveCount(1);
    }
    await select(rig, a);
    await expect(chip(rig)).toContainText("Paused");
    await expect(rig.window.getByTestId("thread-resume")).toBeVisible();
    const counts = () =>
      requestsOf(rig, "Ask A").length +
      requestsOf(rig, C_BRIEF).length +
      requestsOf(rig, G_BRIEF).length;
    await stillFor(rig, 3_000, counts);

    // The Paused mark and chip use the muted tone, never the error colour.
    const mark = row(rig, a).locator('[title="Paused"]');
    const muted = await resolvedVariable(rig, "--muted-strong");
    const error = await resolvedVariable(rig, "--status-error");
    const markStyle = await mark.evaluate((element) => {
      const style = getComputedStyle(element);
      return { border: style.borderTopColor, background: style.backgroundColor };
    });
    const chipColor = await chip(rig).evaluate((element) => getComputedStyle(element).color);
    expect(markStyle.border).toBe(muted);
    expect([markStyle.border, markStyle.background, chipColor]).not.toContain(error);

    // A child's header names the paused top-level thread and links to it.
    const aTitle = (await sessionOf(rig, a))!.title;
    for (const child of [c, g]) {
      await select(rig, child);
      await expect(chip(rig)).toContainText("Paused");
      await expect(rig.window.getByTestId("thread-pause-root")).toHaveText(aTitle);
      for (const id of ["thread-pause-button", "thread-stop-now", "thread-resume"]) {
        await expect(rig.window.getByTestId(id)).toHaveCount(0);
      }
    }
    await rig.window.getByTestId("thread-pause-root").click();
    await expect(rig.window.locator(".chat-header__title")).toHaveText(aTitle);
    expect(await noticesIn(rig, a)).toHaveLength(0);

    // Resume starts the continued runs at once, though the only slot is taken.
    await setTurnLimit(rig, 1);
    await userSend(rig, d, "Ask D");
    await expect.poll(() => requestsOf(rig, "Ask D").length).toBe(1);
    await select(rig, a);
    await rig.window.getByTestId("thread-resume").click();
    for (const [first, results] of [
      ["Ask A", 2],
      [C_BRIEF, 2],
      [G_BRIEF, 1],
    ] as const) {
      await expect
        .poll(() => requestsOf(rig, first).filter((r) => lastUser(r) === RESUMED).length)
        .toBe(1);
      const resumed = requestsOf(rig, first).find((r) => lastUser(r) === RESUMED)!;
      expect(toolResults(resumed)).toBe(results);
      expect(countOf(resumed, RESUMED)).toBe(1);
      expect(resumed.messages.at(-1)?.content).toBe(RESUMED);
    }
    expect(await sessionOf(rig, d)).toMatchObject({ status: "running" });

    // C's notice reaches A once its continued run ends.
    holds.d.resolve();
    await expect.poll(async () => (await noticesIn(rig, a)).length, { timeout: 30_000 }).toBe(1);
    expect((await noticesIn(rig, a))[0]).toContain("C done 5R");
    await rig.window.waitForTimeout(2_000);
    expect(await noticesIn(rig, a)).toHaveLength(1);
  } finally {
    for (const hold of Object.values(holds)) hold.resolve();
    await rig.close();
  }
});

const C2_BRIEF = "Role: implementer | Task: t\nCHILD: C2 work";
const G2_BRIEF = "Role: implementer | Task: t\nCHILD: G2 work";

test("messages to a paused tree wait out of sight or as queued, and arrive once on Resume", async () => {
  test.setTimeout(180_000);
  const holds = { c: deferred(), g: deferred() };
  const rig = await startRig({
    reply: (request) => {
      const first = firstUser(request);
      const last = lastUser(request);
      if (first === "Ask A") {
        if (toolResults(request) === 0 && last === "Ask A") {
          return { tool: "create_child_thread", args: { prompt: C2_BRIEF } };
        }
        return { text: "A ok" };
      }
      if (first === C2_BRIEF) {
        if (last === C2_BRIEF && toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: G2_BRIEF } };
        }
        if (last === C2_BRIEF) return heldTool(holds.c.promise);
        return { text: "C ok" };
      }
      if (first === G2_BRIEF) return { chunks: ["G done 2W"], pause: holds.g.promise };
      return undefined;
    },
  });
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    await userSend(rig, a, "Ask A");
    await expect
      .poll(
        () =>
          requestsOf(rig, C2_BRIEF).some((r) => toolResults(r) === 1) &&
          requestsOf(rig, G2_BRIEF).length > 0,
      )
      .toBe(true);
    await expect.poll(async () => (await sessionOf(rig, a))?.status).toBe("idle");
    const c = await childOf(rig, a, C2_BRIEF);
    const g = await childOf(rig, c, G2_BRIEF);
    const created = await runScheduledTaskRuntimeTool(rig.harness, {
      toolName: "create_scheduled_task",
      sessionRef: c,
      params: {
        title: "Sched ping",
        instruction: "Ping SCHED 3",
        repeat: "interval",
        every_minutes: 15,
        session_id: "current",
      },
    });
    expect(created.details?.error).toBeUndefined();

    await select(rig, a);
    await expect(rig.window.getByTestId("thread-pause-button")).toBeVisible();
    await rig.window.getByTestId("thread-pause-button").click();
    await expandAll(rig);
    await expect(row(rig, c)).toHaveAttribute("data-sidebar-indicator", "pausing");
    await expect(rig.window.getByTestId("thread-stop-now")).toBeVisible();

    // G's final reply ends its run; its notice waits out of sight.
    holds.g.resolve();
    await expect.poll(async () => (await sessionOf(rig, g))?.status).toBe("idle");
    // G is idle now but belongs to the paused tree: Paused, while A waits for C.
    await expandAll(rig);
    await expect(row(rig, g)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await expect(row(rig, a)).toHaveAttribute("data-sidebar-indicator", "pausing");
    await expectChildHeaderPaused(rig, g, "Thread A");
    await expectNoQueuedRows(rig, c);
    await expectThreadMessageRow(rig, c, "Run ended: completed", 0);

    holds.c.resolve();
    await expect(row(rig, a)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await expect(row(rig, c)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await select(rig, a);
    await expect(rig.window.getByTestId("thread-resume")).toBeVisible();

    fireDueScheduledTasks(rig.harness, new Date(Date.now() + 20 * 60_000).toISOString()).catch(
      () => undefined,
    );
    await expectQueued(rig, c, "Ping SCHED 3");
    await expect(queuedRows(rig)).toHaveCount(1);
    await expect(queuedRows(rig)).toContainText("Ping SCHED 3");

    await userSend(rig, a, "user note 1");
    const toA = await tool(rig, "send_message_to_thread", b, {
      thread_id: threadId(a),
      message: "agent note A1",
    });
    const toC = await tool(rig, "send_message_to_thread", b, {
      thread_id: threadId(c),
      message: "agent note 2",
    });
    expect(toA.details?.status).toBe("queued");
    expect(toC.details?.status).toBe("queued");
    await expectQueued(rig, a, "user note 1");
    await expect(queuedRows(rig)).toHaveCount(1);
    await expect(queuedRows(rig)).toContainText("user note 1");
    await expectQueued(rig, c, "Ping SCHED 3");
    await expect(queuedRows(rig)).toHaveCount(1);
    for (const ref of [a, c]) {
      await select(rig, ref);
      const draft = (await getDesktopState(rig.window)).composerDraft;
      for (const text of ["user note 1", "agent note A1", "agent note 2", "Ping SCHED 3"]) {
        expect(draft).not.toContain(text);
      }
    }
    await stillFor(
      rig,
      3_000,
      () => requestsOf(rig, "Ask A").length + requestsOf(rig, C2_BRIEF).length,
    );

    await select(rig, a);
    const mark = rig.server.requests.length;
    await rig.window.getByTestId("thread-resume").click();
    await expect
      .poll(() =>
        requestsOf(rig, "Ask A").some(
          (r) => countOf(r, "agent note A1") === 1 && countOf(r, "user note 1") === 1,
        ),
      )
      .toBe(true);
    const aLast = userMessages(requestsOf(rig, "Ask A").at(-1)!);
    expect(aLast.indexOf("agent note A1")).toBeLessThan(aLast.indexOf("user note 1"));
    for (const request of requestsOf(rig, "Ask A")) {
      expect(countOf(request, "user note 1")).toBeLessThan(2);
      expect(countOf(request, "agent note A1")).toBeLessThan(2);
    }

    await expect
      .poll(() => requestsOf(rig, C2_BRIEF).some((r) => countOf(r, "Ping SCHED 3") === 1))
      .toBe(true);
    const firstC = rig.server.requests
      .slice(mark)
      .find((request) => firstUser(request) === C2_BRIEF)!;
    const tail = userMessages(firstC).slice(-3);
    expect(tail[0]).toBe(RESUMED);
    expect(tail[1]).toContain("G done 2W");
    expect(tail[2]).toBe("agent note 2");
    const lastC = userMessages(requestsOf(rig, C2_BRIEF).at(-1)!);
    const at = (text: string) => lastC.findIndex((message) => message.includes(text));
    expect(at("Ping SCHED 3")).toBeGreaterThan(at("agent note 2"));
    for (const text of [RESUMED, "G done 2W", "agent note 2", "Ping SCHED 3"]) {
      expect(lastC.filter((message) => message.includes(text))).toHaveLength(1);
    }

    // After Resume no thread of the tree shows a pause state.
    for (const ref of [a, c, g]) {
      await expect(row(rig, ref)).not.toHaveAttribute(
        "data-sidebar-indicator",
        /^(pausing|user-paused)$/,
      );
    }
    await expectThreadMessageRow(rig, c, "Run ended: completed");
    await expectThreadMessageRow(rig, c, "agent note 2");
    await expect(
      rig.window.locator(".timeline-item__bubble", { hasText: "agent note 2" }),
    ).toHaveCount(0);
    await expectThreadMessageRow(rig, a, "agent note A1");
    await expect(
      rig.window.locator(".timeline-item__bubble", { hasText: "agent note A1" }),
    ).toHaveCount(0);
  } finally {
    for (const hold of Object.values(holds)) hold.resolve();
    await rig.close();
  }
});

const C3_BRIEF = "CHILD: C3 work";

test("a crash during a pause keeps the queue and Resume delivers it once", async () => {
  test.setTimeout(180_000);
  const hold = deferred();
  const files = { started: "", go: "" };
  const rig = await startRig({
    fixture: true,
    reply: (request) => {
      const first = firstUser(request);
      const last = lastUser(request);
      if (first === "Ask A") {
        // After the cut-off note A has only to answer; before it A follows its script.
        if (countOf(request, CUT) > 0) return { text: "A resumed" };
        if (last === "Ask A" && toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: C3_BRIEF } };
        }
        if (last === "Ask A") {
          return { tool: "crash_on_signal", args: { started: files.started, go: files.go } };
        }
        return { text: "A ok" };
      }
      if (first === C3_BRIEF) {
        if (countOf(request, RESUMED) > 0) return { text: "C resumed" };
        if (last === C3_BRIEF) return heldTool(hold.promise);
        return { text: "C ok" };
      }
      return undefined;
    },
  });
  files.started = join(rig.fixtureDir, "started");
  files.go = join(rig.fixtureDir, "go");
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    await userSend(rig, a, "Ask A");
    await expect
      .poll(() => existsSync(files.started) && requestsOf(rig, C3_BRIEF).length > 0)
      .toBe(true);
    const c = await childOf(rig, a, C3_BRIEF);

    // A message sent to C during its run is taken off by Stop: pi holds it for C's next run.
    const held = await tool(rig, "send_message_to_thread", b, {
      thread_id: threadId(c),
      message: "held C 4",
    });
    expect(held.details?.status).toBe("queued");
    await tool(rig, "stop_child_thread", a, { thread_id: threadId(c), reason: "test stop 4" });
    hold.resolve();
    await expect.poll(async () => (await sessionOf(rig, c))?.status).toBe("idle");

    await select(rig, a);
    await rig.window.getByTestId("thread-pause-button").click();
    await expandAll(rig);
    // C is idle, and every thread of a paused tree shows its pause state.
    await expect(row(rig, c)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await expectChildHeaderPaused(rig, c, "Thread A");
    await select(rig, a);
    await expect(row(rig, a)).toHaveAttribute("data-sidebar-indicator", "pausing");

    const sent = await tool(rig, "send_message_to_thread", b, {
      thread_id: threadId(c),
      message: "queued C 5",
    });
    expect(sent.details?.status).toBe("queued");
    await userSend(rig, a, "queued 9");
    await expectQueued(rig, a, "queued 9");

    await writeFile(files.go, "");
    await expect(row(rig, a)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await expect(row(rig, c)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    await expectQueued(rig, a, "queued 9");
    await expect(queuedRows(rig)).toHaveCount(1);
    await expect(queuedRows(rig)).toContainText("queued 9");
    await expectNoQueuedRows(rig, c);
    for (const ref of [a, c]) {
      await select(rig, ref);
      const draft = (await getDesktopState(rig.window)).composerDraft;
      for (const text of ["held C 4", "queued C 5", "queued 9"]) expect(draft).not.toContain(text);
    }

    await select(rig, a);
    const mark = rig.server.requests.length;
    await rig.window.getByTestId("thread-resume").click();
    await expect.poll(() => requestsOf(rig, "Ask A").some((r) => countOf(r, CUT) > 0)).toBe(true);
    const resumedA = requestsOf(rig, "Ask A").find((r) => countOf(r, CUT) > 0)!;
    expect(countOf(resumedA, INTERRUPTED)).toBe(1);
    expect(countOf(resumedA, CUT)).toBe(1);
    // stop_child_thread forgot the notice, so A hears nothing of C's stopped run.
    expect(userMessages(resumedA).some((message) => message.includes("Status: stopped"))).toBe(
      false,
    );
    await expect
      .poll(() => requestsOf(rig, "Ask A").some((r) => countOf(r, "queued 9") === 1))
      .toBe(true);
    for (const request of requestsOf(rig, "Ask A")) {
      expect(countOf(request, "queued 9")).toBeLessThan(2);
    }

    await expect
      .poll(() => requestsOf(rig, C3_BRIEF).some((r) => countOf(r, "queued C 5") === 1))
      .toBe(true);
    const afterResume = rig.server.requests
      .slice(mark)
      .filter((request) => firstUser(request) === C3_BRIEF);
    const users = userMessages(afterResume.at(-1)!);
    expect(users.filter((message) => message === "held C 4")).toHaveLength(1);
    expect(users.filter((message) => message === "queued C 5")).toHaveLength(1);
    expect(users.indexOf("held C 4")).toBeLessThan(users.indexOf("queued C 5"));
    for (const request of requestsOf(rig, C3_BRIEF)) {
      expect(countOf(request, INTERRUPTED)).toBe(0);
      expect(countOf(request, "held C 4")).toBeLessThan(2);
      expect(countOf(request, "queued C 5")).toBeLessThan(2);
      expect(countOf(request, RESUMED)).toBeLessThan(2);
    }
    await expectThreadMessageRow(rig, c, "held C 4");
    await expectThreadMessageRow(rig, c, "queued C 5");
  } finally {
    hold.resolve();
    await writeFile(files.go, "").catch(() => undefined);
    await rig.close();
  }
});

interface QuitPrompt {
  readonly message?: string;
  readonly detail?: string;
  readonly buttons?: readonly string[];
  readonly defaultId?: number;
}

/** Answers the quit prompt from `answers` (an index into its buttons) and records it. */
async function mockQuitPrompt(rig: Rig, answers: number[]): Promise<void> {
  await rig.harness.electronApp.evaluate(({ dialog }, queued) => {
    const state = globalThis as { __piQuitPromptAnswered?: boolean; __quitPrompts?: unknown[] };
    state.__piQuitPromptAnswered = true;
    state.__quitPrompts = [];
    dialog.showMessageBox = (async (...args: unknown[]) => {
      state.__quitPrompts?.push(args.length > 1 ? args[1] : args[0]);
      return { response: queued.shift() ?? 1, checkboxChecked: false };
    }) as never;
  }, answers);
}

const quitPrompts = (rig: Rig) =>
  rig.harness.electronApp.evaluate(
    () => ((globalThis as { __quitPrompts?: unknown[] }).__quitPrompts ?? []) as QuitPrompt[],
  );

const askToQuit = (rig: Rig) =>
  rig.harness.electronApp.evaluate(({ app }) => app.quit()).catch(() => undefined);

function exitCodeOf(rig: Rig): Promise<number | null> {
  const appProcess = rig.harness.electronApp.process();
  if (appProcess.exitCode !== null || appProcess.signalCode !== null) {
    return Promise.resolve(appProcess.exitCode);
  }
  return new Promise((resolve) => appProcess.once("exit", (code) => resolve(code)));
}

type PauseWrite = "tree" | "queue";

/**
 * Holds the first write of thread-pauses.json ("tree") and/or of a queue file ("queue") in main,
 * until releasePauseWrite. One wrapper does both: two stacked patches would undo each other.
 */
async function holdPauseWrites(rig: Rig, kinds: readonly PauseWrite[]): Promise<void> {
  await rig.harness.electronApp.evaluate((_, wanted) => {
    const fs = process.getBuiltinModule("node:fs/promises");
    const open = fs.open;
    const mark = globalThis as {
      pauseWriteHeld?: Record<string, boolean>;
      resumePauseWrite?: Record<string, () => void>;
    };
    mark.pauseWriteHeld = {};
    mark.resumePauseWrite = {};
    const patterns: Record<string, RegExp> = {
      tree: /thread-pauses\.json\..*\.tmp$/,
      queue: /thread-pause-queues[\\/].*\.json\..*\.tmp$/,
    };
    const waiting = new Set<string>(wanted);
    fs.open = (async (...args: Parameters<typeof open>) => {
      const path = args[0];
      const kind =
        typeof path === "string"
          ? [...waiting].find((candidate) => patterns[candidate]!.test(path))
          : undefined;
      if (kind) {
        waiting.delete(kind);
        if (waiting.size === 0) fs.open = open;
        mark.pauseWriteHeld![kind] = true;
        await new Promise<void>((resolve) => {
          mark.resumePauseWrite![kind] = resolve;
        });
      }
      return open.apply(fs, args);
    }) as typeof open;
  }, kinds);
}

const releasePauseWrite = (rig: Rig, kind: PauseWrite) =>
  rig.harness.electronApp.evaluate((_, which) => {
    (globalThis as { resumePauseWrite?: Record<string, () => void> }).resumePauseWrite?.[which]?.();
  }, kind);

const pauseWriteHeld = (rig: Rig, kind: PauseWrite) =>
  rig.harness.electronApp.evaluate(
    (_, which) =>
      (globalThis as { pauseWriteHeld?: Record<string, boolean> }).pauseWriteHeld?.[which] === true,
    kind,
  );

const C4_BRIEF = "Role: implementer | Task: t\nCHILD: C4 work";
const C5_BRIEF = "CHILD: C5 work";

test("pause and quit waits for the step, and the tree comes back paused with its queue", async () => {
  test.setTimeout(240_000);
  const holds = { a: deferred(), c: deferred(), e: deferred() };
  const rig = await startRig({
    reply: (request) => {
      const first = firstUser(request);
      const last = lastUser(request);
      if (first === "Ask A") {
        if (last === "Ask A" && toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: C4_BRIEF } };
        }
        if (last === "Ask A") return heldTool(holds.a.promise);
        return { text: "A ok" };
      }
      if (first === C4_BRIEF) {
        if (last === C4_BRIEF) return heldTool(holds.c.promise);
        return { text: "C ok" };
      }
      if (first === "unrelated 6") {
        // E is cut off by the quit and continues after launch, so its step ends after one tool.
        if (request.messages.at(-1)?.role === "tool") return { text: "E ok" };
        return heldTool(holds.e.promise);
      }
      return undefined;
    },
  });
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    const e = await newThread(rig, "Thread E");
    await userSend(rig, a, "Ask A");
    await expect
      .poll(
        () =>
          requestsOf(rig, "Ask A").some((r) => toolResults(r) === 1) &&
          requestsOf(rig, C4_BRIEF).length > 0,
      )
      .toBe(true);
    const c = await childOf(rig, a, C4_BRIEF);

    await mockQuitPrompt(rig, [2, 0]);
    await askToQuit(rig);
    await expect.poll(async () => (await quitPrompts(rig)).length).toBe(1);
    const [first] = await quitPrompts(rig);
    expect(first).toMatchObject({
      message: "2 threads are running",
      detail:
        "Running threads will finish their current step and be paused. You can resume them after restart.",
      buttons: ["Pause and quit", "Quit now", "Cancel"],
      defaultId: 0,
    });
    expect(await rig.harness.electronApp.evaluate(({ app }) => app.isReady())).toBe(true);
    expect(await sessionOf(rig, a)).toMatchObject({ status: "running" });
    expect(await sessionOf(rig, c)).toMatchObject({ status: "running" });

    // Hold the write of thread-pauses.json, so a tree can start while Pause and quit is saving.
    await holdPauseWrites(rig, ["tree"]);
    await askToQuit(rig);
    await expect.poll(() => pauseWriteHeld(rig, "tree")).toBe(true);
    // A tree that starts after the choice is not waited for.
    await userSend(rig, e, "unrelated 6");
    await expect.poll(() => requestsOf(rig, "unrelated 6").length).toBe(1);
    await expect.poll(async () => (await sessionOf(rig, e))?.status).toBe("running");
    await releasePauseWrite(rig, "tree");
    await expect(rig.window.getByTestId("quit-wait")).toContainText(
      "Waiting for 2 threads to finish their step...",
    );
    await expect(rig.window.getByTestId("quit-wait-now")).toHaveText("Quit now");

    await select(rig, a);
    await pasteTinyPng(rig.window, "queued.png");
    await expect(rig.window.locator(".composer-attachment--image")).toHaveCount(1);
    await rig.window.getByTestId("composer").fill("while waiting 4");
    await rig.window.getByTestId("composer").press("Enter");
    await expectQueued(rig, a, "while waiting 4");
    const sent = await tool(rig, "send_message_to_thread", b, {
      thread_id: threadId(c),
      message: "agent note 7",
    });
    expect(sent.details?.status).toBe("queued");

    const counts = () => requestsOf(rig, "Ask A").length + requestsOf(rig, C4_BRIEF).length;
    const before = counts();
    // The quit saves the selected thread's draft; E's sent text may still linger in it.
    await select(rig, b);
    const exited = exitCodeOf(rig);
    holds.a.resolve();
    holds.c.resolve();
    expect(await exited).toBe(0);
    expect(counts()).toBe(before);

    await rig.reopen();
    await expandAll(rig);
    for (const ref of [a, c]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    }
    await expect(row(rig, e)).not.toHaveAttribute("data-sidebar-indicator", /paused|pausing/);
    await expect(rig.window.getByTestId("paused-threads")).toContainText("1 paused thread");
    await select(rig, a);
    await expect(queuedRows(rig).filter({ hasText: "while waiting 4" })).toHaveCount(1);
    await expect(queuedRows(rig).locator(".queued-composer-attachment--image")).toHaveCount(1);
    // The draft shown is the selected thread's; it can lag the row click for a moment.
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe("");
    await expectNoQueuedRows(rig, c);
    expect((await getDesktopState(rig.window)).composerDraft).toBe("");
    await stillFor(rig, 3_000, counts);

    await select(rig, a);
    const mark = rig.server.requests.length;
    await rig.window.getByTestId("thread-resume").click();
    for (const [first, queuedText, tools] of [
      ["Ask A", "while waiting 4", 2],
      [C4_BRIEF, "agent note 7", 1],
    ] as const) {
      // An image the model cannot take is noted after the text, so the text is matched by prefix.
      const mentions = (request: ScriptedChatRequest) =>
        userMessages(request).filter((message) => message.startsWith(queuedText)).length;
      await expect.poll(() => requestsOf(rig, first).some((r) => mentions(r) === 1)).toBe(true);
      const last = requestsOf(rig, first).at(-1)!;
      const users = userMessages(last);
      expect(users.filter((message) => message === RESUMED)).toHaveLength(1);
      expect(users.indexOf(RESUMED)).toBeLessThan(
        users.findIndex((message) => message.startsWith(queuedText)),
      );
      expect(last.messages.filter((m) => m.role === "tool")).toHaveLength(tools);
      for (const request of requestsOf(rig, first)) expect(mentions(request)).toBeLessThan(2);
    }
    // C's first request after Resume ends with its tool result, the note and the thread message.
    const firstC = rig.server.requests
      .slice(mark)
      .find((request) => firstUser(request) === C4_BRIEF)!;
    expect(firstC.messages.at(-3)?.role).toBe("tool");
    expect(userMessages(firstC).slice(-2)).toEqual([RESUMED, "agent note 7"]);
    await expectThreadMessageRow(rig, c, "agent note 7");

    // E was cut off by the quit and continues after launch; let its step end too.
    holds.e.resolve();
    // Every run the queued messages and notices start has ended.
    await expect
      .poll(
        async () => {
          const before = rig.server.requests.length;
          await rig.window.waitForTimeout(1_500);
          const quiet =
            rig.server.requests.length === before && rig.server.pendingRequestCount() === 0;
          const idle = (await Promise.all([a, c, e].map((ref) => sessionOf(rig, ref)))).every(
            (session) => session?.status === "idle",
          );
          const queued = (await getDesktopState(rig.window)).queuedComposerMessages.length;
          return quiet && idle && queued === 0;
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    // With nothing running, a quit asks nothing and exits within 5 seconds.
    const promptLog = join(rig.fixtureDir, "quit-prompts.log");
    await rig.harness.electronApp.evaluate(({ dialog }, file) => {
      const fs = process.getBuiltinModule("node:fs");
      const state = globalThis as { __piQuitPromptAnswered?: boolean };
      state.__piQuitPromptAnswered = true;
      dialog.showMessageBox = (async () => {
        fs.appendFileSync(file, "prompt\n");
        return { response: 1, checkboxChecked: false };
      }) as never;
    }, promptLog);
    const quitStart = Date.now();
    const exitedAgain = exitCodeOf(rig);
    await askToQuit(rig);
    expect(await exitedAgain).toBe(0);
    expect(Date.now() - quitStart).toBeLessThan(5_000);
    expect(existsSync(promptLog)).toBe(false);
  } finally {
    holds.a.resolve();
    holds.c.resolve();
    holds.e.resolve();
    await releasePauseWrite(rig, "tree").catch(() => undefined);
    await rig.close();
  }
});

const CARD_TOOLS_EXTENSION = String.raw`
export default function cardTools(pi) {
  pi.registerTool({
    name: "pick_db",
    label: "Pick database",
    description: "Ask which database to use",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const choice = await ctx.ui.select("Which database?", ["Postgres", "SQLite"], { signal });
      return { content: [{ type: "text", text: choice ? "picked " + choice : "closed" }], details: {} };
    },
  });
  pi.registerTool({
    name: "approve_design",
    label: "Approve design",
    description: "Ask the user to approve the design",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const approved = await ctx.ui.confirm("Approve design: Kept", "Summary", { signal });
      return { content: [{ type: "text", text: approved ? "approved" : "not approved" }], details: {} };
    },
  });
}
`;

test("pause and quit does not wait for a thread waiting on a card", async () => {
  test.setTimeout(240_000);
  const PICK_BRIEF = "CHILD: C pick work";
  const hold = deferred();
  const workspacePath = await makeWorkspace("thread-pause-cards");
  await writeProjectExtension(workspacePath, "card-tools.ts", CARD_TOOLS_EXTENSION);
  const rig = await startRig({
    workspacePath,
    reply: (request) => {
      const first = firstUser(request);
      const last = lastUser(request);
      if (first === "Ask A") {
        if (last === RESUMED) return { text: "A back" };
        if (last.startsWith("[Worker run ended]")) return { text: "Noted." };
        if (last === "Ask A" && toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: PICK_BRIEF } };
        }
        if (last === "Ask A") return heldTool(hold.promise);
        return { text: "A ok" };
      }
      if (first === PICK_BRIEF) {
        if (toolResults(request) > 0) return { text: "C ok" };
        return { tool: "pick_db", args: {} };
      }
      if (first === "Ask B") {
        if (toolResults(request) > 0) return { text: "B ok" };
        return { tool: "approve_design", args: {} };
      }
      return undefined;
    },
  });
  const counts = () =>
    requestsOf(rig, "Ask A").length +
    requestsOf(rig, PICK_BRIEF).length +
    requestsOf(rig, "Ask B").length;
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    await userSend(rig, b, "Ask B");
    await expect(rig.window.getByRole("region", { name: "Approve design: Kept" })).toBeVisible();
    await userSend(rig, a, "Ask A");
    await expect
      .poll(
        () =>
          requestsOf(rig, "Ask A").some((r) => toolResults(r) === 1) &&
          requestsOf(rig, PICK_BRIEF).length > 0,
      )
      .toBe(true);
    const c = await childOf(rig, a, PICK_BRIEF);
    await select(rig, c);
    await expect(rig.window.getByRole("region", { name: "Which database?" })).toBeVisible();

    await mockQuitPrompt(rig, [0]);
    const exited = exitCodeOf(rig);
    await askToQuit(rig);
    await expect.poll(async () => (await quitPrompts(rig)).length).toBe(1);
    const [prompt] = await quitPrompts(rig);
    expect(prompt).toMatchObject({ message: "1 thread is running" });
    hold.resolve();
    expect(await exited).toBe(0);

    await rig.reopen();
    await expandAll(rig);
    for (const ref of [a, c]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    }
    await expect(row(rig, b)).not.toHaveAttribute("data-sidebar-indicator", /paused|pausing/);
    await expect(rig.window.getByTestId("paused-threads")).toContainText("1 paused thread");
    await select(rig, c);
    await expect(rig.window.getByRole("region", { name: "Which database?" })).toBeVisible();
    await select(rig, b);
    await expect(rig.window.getByRole("region", { name: "Approve design: Kept" })).toBeVisible();
    await stillFor(rig, 3_000, counts);

    await select(rig, c);
    await answerCard(rig.window, "Postgres");
    await stillFor(rig, 3_000, counts);

    await select(rig, a);
    await rig.window.getByTestId("thread-resume").click();
    await expect
      .poll(() => requestsOf(rig, "Ask A").some((r) => countOf(r, RESUMED) === 1))
      .toBe(true);
    await expect
      .poll(() =>
        requestsOf(rig, PICK_BRIEF).some(
          (r) =>
            userMessages(r).filter(
              (message) => message.includes("Which database?") && message.includes("Postgres"),
            ).length === 1,
        ),
      )
      .toBe(true);
    for (const request of requestsOf(rig, PICK_BRIEF)) {
      expect(countOf(request, CUT)).toBe(0);
    }
  } finally {
    hold.resolve();
    await rig.close();
  }
});

test("quit now during the wait leaves the tree paused and cut off", async () => {
  test.setTimeout(240_000);
  const holds = { a: deferred(), c: deferred(), cBack: deferred() };
  const rig = await startRig({
    reply: (request) => {
      const first = firstUser(request);
      const last = lastUser(request);
      if (first === "Ask A") {
        if (last === CUT) return { text: "A back" };
        if (last.startsWith("[Worker run ended]")) return { text: "Noted." };
        if (last === "Ask A" && toolResults(request) === 0) {
          return { tool: "create_child_thread", args: { prompt: C5_BRIEF } };
        }
        if (last === "Ask A") return heldTool(holds.a.promise);
        return { text: "A ok" };
      }
      if (first === C5_BRIEF) {
        if (last === CUT) return heldText(holds.cBack.promise, "C back 8T");
        if (last === C5_BRIEF) return heldTool(holds.c.promise);
        return { text: "C ok" };
      }
      return undefined;
    },
  });
  try {
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect
      .poll(
        () =>
          requestsOf(rig, "Ask A").some((r) => toolResults(r) === 1) &&
          requestsOf(rig, C5_BRIEF).length > 0,
      )
      .toBe(true);
    const c = await childOf(rig, a, C5_BRIEF);

    // A message queued in A before the quit must reach the disk with the pause.
    await select(rig, a);
    await rig.window.getByTestId("composer").fill("before quit 3");
    await rig.window.getByTestId("composer").press("Enter");
    await expectQueued(rig, a, "before quit 3");

    await mockQuitPrompt(rig, [0]);
    await holdPauseWrites(rig, ["tree", "queue"]);
    await askToQuit(rig);
    await expect.poll(() => pauseWriteHeld(rig, "tree")).toBe(true);
    await expect(rig.window.getByTestId("quit-wait-now")).toBeVisible();
    const exited = exitCodeOf(rig);
    const clicked = Date.now();
    await rig.window.getByTestId("quit-wait-now").click();
    // Give the quit flush time to look at the writes in the store before the tree write ends.
    await new Promise<void>((resolve) => setTimeout(resolve, 750));
    await releasePauseWrite(rig, "tree");
    await expect.poll(() => pauseWriteHeld(rig, "queue")).toBe(true);
    expect(await rig.harness.electronApp.evaluate(({ app }) => app.isReady())).toBe(true);
    await releasePauseWrite(rig, "queue");
    expect(
      await Promise.race([
        exited,
        new Promise((resolve) => setTimeout(() => resolve("still running"), 5_000)),
      ]),
    ).toBe(0);
    expect(Date.now() - clicked).toBeLessThan(5_000);

    await rig.reopen();
    await expandAll(rig);
    for (const ref of [a, c]) {
      await expect(row(rig, ref)).toHaveAttribute("data-sidebar-indicator", "user-paused");
    }
    await rig.window.waitForTimeout(5_000);
    expect(await noticesIn(rig, a)).toHaveLength(0);

    await select(rig, a);
    await expect(queuedRows(rig).filter({ hasText: "before quit 3" })).toHaveCount(1);
    await rig.window.getByTestId("thread-resume").click();
    // Main opened C when it resumed it, so it shows as running while its reply is held.
    await expandAll(rig);
    await expect(row(rig, c)).toHaveAttribute("data-sidebar-indicator", "running");
    holds.cBack.resolve();
    for (const first of ["Ask A", C5_BRIEF]) {
      await expect
        .poll(() => requestsOf(rig, first).filter((r) => lastUser(r) === CUT).length)
        .toBe(1);
      expect(
        countOf(
          requestsOf(rig, first).find((r) => lastUser(r) === CUT)!,
          CUT,
        ),
      ).toBe(1);
    }
    await expect
      .poll(() => requestsOf(rig, "Ask A").some((r) => countOf(r, "before quit 3") === 1))
      .toBe(true);
    for (const request of requestsOf(rig, "Ask A")) {
      expect(countOf(request, "before quit 3")).toBeLessThan(2);
    }
    const withQueued = requestsOf(rig, "Ask A").find((r) => countOf(r, "before quit 3") === 1)!;
    expect(countOf(withQueued, CUT)).toBe(1);
    expect(userMessages(withQueued).indexOf(CUT)).toBeLessThan(
      userMessages(withQueued).indexOf("before quit 3"),
    );
    await expect.poll(async () => (await noticesIn(rig, a)).length, { timeout: 30_000 }).toBe(1);
    const [notice] = await noticesIn(rig, a);
    expect(notice).toContain("Status: completed");
    expect(notice).toContain("C back 8T");
    await rig.window.waitForTimeout(2_000);
    expect(await noticesIn(rig, a)).toHaveLength(1);
  } finally {
    holds.a.resolve();
    holds.c.resolve();
    holds.cBack.resolve();
    for (const kind of ["tree", "queue"] as const) {
      await releasePauseWrite(rig, kind).catch(() => undefined);
    }
    await rig.close();
  }
});
