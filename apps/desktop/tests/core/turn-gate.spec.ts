import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  fireDueScheduledTasks,
  getDesktopState,
  getMainChildRecords,
  getMainQueuedMessages,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  runScheduledTaskRuntimeTool,
  clearSlowMainIpc,
  slowMainIpc,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedReply,
  type ScriptedOpenAiServer,
} from "../helpers/scripted-openai-server";
import { parseThreadMessage } from "../../contracts/thread-message";
import { DEFAULT_TURN_SLOT_SETTINGS, type TurnSlotSettings } from "../../contracts/desktop-state";

process.env.PI_APP_TEST_LANE ??= "core";
process.env.PI_APP_REAL_AUTH ??= "0";
process.env.PI_APP_TEST_MODE ??= "background";

const NOTICE = "[Worker run ended]";

type Reply = ScriptedReply | Promise<ScriptedReply>;
type ChatScript = (request: ScriptedChatRequest) => Reply | undefined;

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const userMessages = (request: ScriptedChatRequest) =>
  request.messages
    .filter((message) => message.role === "user")
    .map((message) => parseThreadMessage(message.content)?.body ?? message.content);
const firstUser = (request: ScriptedChatRequest) => userMessages(request)[0] ?? "";
const lastUser = (request: ScriptedChatRequest) => userMessages(request).at(-1) ?? "";
const endsWithToolResult = (request: ScriptedChatRequest) =>
  request.messages.at(-1)?.role === "tool";

/** A reply that streams its first part and stays open until `release` resolves. */
function held(release: Promise<void>, text: string): ScriptedReply {
  return { chunks: [`${text} (part 1) `, `${text} (part 2)`], pause: release };
}

interface Rig {
  harness: DesktopHarness;
  window: Page;
  server: ScriptedOpenAiServer;
  userDataDir: string;
  workspacePath: string;
  relaunch(): Promise<void>;
  close(): Promise<void>;
}

async function startRig(
  script: ChatScript,
  options: { extension?: string; settings?: Partial<TurnSlotSettings> } = {},
): Promise<Rig> {
  const server = await startScriptedOpenAiServer((request) => {
    if (!request.toolNames.includes("send_message_to_thread")) return { text: "Thread title" };
    return script(request) ?? { text: "ok" };
  });
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("turn-gate");
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  if (options.extension) {
    await writeProjectExtension(workspacePath, "ask-pick.ts", options.extension);
  }
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });
  const rig: Rig = {
    harness: await launch(),
    window: undefined as unknown as Page,
    server,
    userDataDir,
    workspacePath,
    async relaunch() {
      await rig.harness.close();
      rig.harness = await launch();
      rig.window = await rig.harness.firstWindow();
    },
    close: async () => {
      await rig.harness.close();
      await server.close();
    },
  };
  rig.window = await rig.harness.firstWindow();
  if (options.settings) await setSettings(rig, options.settings);
  return rig;
}

async function setSettings(rig: Rig, settings: Partial<TurnSlotSettings>): Promise<void> {
  await rig.window.evaluate(
    async (next) => {
      await globalThis.window.piApp?.setTurnSlotSettings(next);
    },
    { ...DEFAULT_TURN_SLOT_SETTINGS, ...settings },
  );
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
}

/** The user's own message from the composer of `ref`. */
async function userSend(rig: Rig, ref: SessionRef, text: string): Promise<void> {
  await select(rig, ref);
  // The composer belongs to the thread the window shows, which can lag the selection.
  const title = (await sessionOf(rig, ref))?.title ?? "";
  await expect(rig.window.locator(".chat-header__title")).toHaveText(title);
  await rig.window.getByTestId("composer").fill(text);
  await rig.window.getByTestId("composer").press("Enter");
}

async function transcriptOf(rig: Rig, ref: SessionRef) {
  await select(rig, ref);
  const record = await getSelectedTranscript(rig.window);
  return record?.transcript ?? [];
}

async function messagesOf(
  rig: Rig,
  ref: SessionRef,
  role: "user" | "assistant",
): Promise<string[]> {
  // A message another thread sent is a custom item, which counts as a user message by its body.
  return (await transcriptOf(rig, ref)).flatMap((item) =>
    item.kind === "message" && item.role === role
      ? [item.text]
      : role === "user" && item.kind === "custom" && item.threadMessage
        ? [parseThreadMessage(item.text)?.body ?? item.text]
        : [],
  );
}

const statusOf = async (rig: Rig, ref: SessionRef) => (await sessionOf(rig, ref))?.status;
const turnWaitOf = async (rig: Rig, ref: SessionRef) => (await sessionOf(rig, ref))?.turnWait;

let toolCalls = 0;
function tool(rig: Rig, toolName: string, sessionRef: SessionRef, params: unknown) {
  toolCalls += 1;
  return runOrchestrationRuntimeTool(rig.harness, {
    toolName,
    toolCallId: `turn-gate-call-${toolCalls}`,
    sessionRef,
    params,
  });
}

async function feedLoad(rig: Rig, perCore: number, seconds: number): Promise<void> {
  await rig.harness.electronApp.evaluate(
    (_, reading) => {
      const hooks = (
        globalThis as {
          __PI_APP_TEST_HOOKS?: { feedTurnLoad?: (perCore: number, atMs: number) => void };
        }
      ).__PI_APP_TEST_HOOKS;
      hooks?.feedTurnLoad?.(reading.perCore, reading.atMs);
    },
    { perCore, atMs: seconds * 1000 },
  );
}

async function expandChildren(rig: Rig, parentTitle: string): Promise<void> {
  const expand = rig.window.getByRole("button", {
    name: `Expand children of ${parentTitle}`,
    exact: true,
  });
  if (await expand.count()) await expand.click();
}

function sidebarRow(rig: Rig, title: string) {
  return rig.window.locator("[data-sidebar-indicator]").filter({ hasText: title });
}

async function titleUnderPointer(row: Locator, markClass: string): Promise<string | null> {
  return row.locator(`.session-row__leading .${markClass}`).evaluate((mark) => {
    const box = mark.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit === mark ? mark.getAttribute("title") : null;
  });
}

test("a child started over the limit waits visibly and starts when a slot frees", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const releaseC = deferred();
  const brief = "CHILD: survey 7Q";
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") {
        if (lastUser(request).startsWith(NOTICE)) return { text: "Noted." };
        return held(releaseA.promise, "Reply A");
      }
      if (first === "Ask C") return held(releaseC.promise, "Reply C");
      if (first === brief) return { text: "Child reply" };
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    const c = await newThread(rig, "Thread C");

    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");

    const created = await tool(rig, "create_child_thread", a, { prompt: brief });
    expect(created.details?.deliveryStatus).toBe("waiting");
    const child = (await getDesktopState(rig.window)).childThreadLinks[0]!;
    const childRef = { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };
    const sent = await tool(rig, "send_message_to_thread", a, {
      thread_id: child.id,
      message: "Follow-up 9Z",
    });
    expect(sent.details?.status).toBe("waiting");
    expect(await statusOf(rig, a)).toBe("running");

    await expect.poll(() => turnWaitOf(rig, childRef)).toBe("slot");
    await expandChildren(rig, "Thread A");
    const row = sidebarRow(rig, child.title);
    await expect(row).toHaveAttribute("data-sidebar-indicator", "slot");
    await expect(row.locator('[title="Waiting for a free slot"]')).toHaveCount(1);
    await select(rig, childRef);
    await expect(rig.window.getByTestId("turn-wait")).toContainText("Waiting for a free slot");
    expect((await getDesktopState(rig.window)).queuedComposerMessages).toHaveLength(0);

    await userSend(rig, c, "Ask C");
    await expect.poll(() => statusOf(rig, c)).toBe("running");

    releaseA.resolve();
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
    expect(await turnWaitOf(rig, childRef)).toBe("slot");
    expect(await messagesOf(rig, a, "user")).not.toContainEqual(expect.stringContaining(NOTICE));

    releaseC.resolve();
    await expect
      .poll(async () => (await messagesOf(rig, childRef, "assistant")).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    // The follow-up starts its own turn after the brief's reply; under load that is a moment later.
    await expect
      .poll(
        async () =>
          (await messagesOf(rig, childRef, "user")).filter((text) => text === "Follow-up 9Z")
            .length,
      )
      .toBe(1);
    const childUser = await messagesOf(rig, childRef, "user");
    expect(childUser.filter((text) => text === brief)).toHaveLength(1);
    expect(childUser.filter((text) => text === "Follow-up 9Z")).toHaveLength(1);
    expect(childUser.indexOf(brief)).toBeLessThan(childUser.indexOf("Follow-up 9Z"));
    await expect(rig.window.getByTestId("turn-wait")).toHaveCount(0);
    await expect
      .poll(
        async () => (await messagesOf(rig, a, "user")).filter((t) => t.startsWith(NOTICE)).length,
        { timeout: 30_000 },
      )
      .toBe(1);
    // Every notice delivery the app has begun is over, including the turn each one starts.
    await rig.harness.electronApp.evaluate(async () => {
      const hooks = (
        globalThis as { __PI_APP_TEST_HOOKS?: { childNoticesSettled?: () => Promise<void> } }
      ).__PI_APP_TEST_HOOKS;
      await hooks?.childNoticesSettled?.();
    });
    // A notice is sent only while the child's marker is set, so none can follow once it is clear
    // and A has finished the turn the notice started.
    await expect
      .poll(
        async () => {
          const record = (await getMainChildRecords(rig.harness)).find(
            (entry) => entry.id === child.id,
          );
          return {
            marker: record?.noticeDue !== undefined,
            status: await statusOf(rig, a),
            wait: await turnWaitOf(rig, a),
          };
        },
        { timeout: 30_000 },
      )
      .toEqual({ marker: false, status: "idle", wait: undefined });
    expect(
      (await messagesOf(rig, a, "user")).filter((text) => text.startsWith(NOTICE)),
    ).toHaveLength(1);
  } finally {
    releaseA.resolve();
    releaseC.resolve();
    await rig.close();
  }
});

const ASK_PICK_EXTENSION = String.raw`
export default function askPick(pi) {
  pi.registerTool({
    name: "ask_pick",
    label: "Ask pick",
    description: "Ask the user to choose an option",
    parameters: { type: "object", properties: {} },
    async execute(_id, _input, _signal, _onUpdate, ctx) {
      const value = await ctx.ui.select("Pick one", ["Alpha", "Beta"]);
      return { content: [{ type: "text", text: "picked " + value }], details: {} };
    },
  });
}
`;

const threadIdOf = (ref: SessionRef) => `${ref.workspaceId}:${ref.sessionId}`;

test("a parent shows its queued child's mark", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const releaseC = deferred();
  const brief = "CHILD: survey 7Q";
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") {
        if (lastUser(request).startsWith(NOTICE)) return { text: "Noted." };
        return held(releaseA.promise, "Reply A");
      }
      if (first === "Ask C") return held(releaseC.promise, "Reply C");
      if (first === brief) return { text: "Child reply" };
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    const c = await newThread(rig, "Thread C");

    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const created = await tool(rig, "create_child_thread", a, { prompt: brief });
    expect(created.details?.deliveryStatus).toBe("waiting");
    const child = (await getDesktopState(rig.window)).childThreadLinks[0]!;
    const childRef = { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };

    await userSend(rig, c, "Ask C");
    await expect.poll(() => statusOf(rig, c)).toBe("running");
    releaseA.resolve();
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
    await expect.poll(() => turnWaitOf(rig, childRef)).toBe("slot");

    const parentRow = sidebarRow(rig, "Thread A");
    const checkParent = async () => {
      await expect(parentRow).toHaveAttribute("data-sidebar-indicator", "slot");
      await expect(
        parentRow.locator('[title="A child thread is waiting for a free slot"]'),
      ).toHaveCount(1);
      await expect(parentRow.locator('[title="Waiting for a free slot"]')).toHaveCount(0);
      await expect
        .poll(() => titleUnderPointer(parentRow, "session-row__status--slot"))
        .toBe("A child thread is waiting for a free slot");
    };
    await checkParent();
    await expandChildren(rig, "Thread A");
    await checkParent();
    const childRow = sidebarRow(rig, child.title);
    await expect(childRow).toHaveAttribute("data-sidebar-indicator", "slot");
    await expect
      .poll(() => titleUnderPointer(childRow, "session-row__status--slot"))
      .toBe("Waiting for a free slot");

    releaseC.resolve();
    await expect
      .poll(async () => (await messagesOf(rig, childRef, "assistant")).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    await expect(parentRow).not.toHaveAttribute("data-sidebar-indicator", "slot");
  } finally {
    releaseA.resolve();
    releaseC.resolve();
    await rig.close();
  }
});

test("a turn with an open question frees its slot", async () => {
  test.setTimeout(120_000);
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") {
        return endsWithToolResult(request)
          ? { text: "A is done after the pick" }
          : { tool: "ask_pick", args: {} };
      }
      if (first === "Hello B") return { text: "B reply" };
      return undefined;
    },
    { extension: ASK_PICK_EXTENSION, settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    const c = await newThread(rig, "Thread C");

    await userSend(rig, a, "Ask A");
    await select(rig, a);
    await expect(rig.window.locator("[data-question-card]")).toContainText("Pick one", {
      timeout: 30_000,
    });
    expect(await statusOf(rig, a)).toBe("running");

    const sent = await tool(rig, "send_message_to_thread", c, {
      thread_id: threadIdOf(b),
      message: "Hello B",
    });
    expect(sent.details?.status).not.toBe("waiting");
    await expect
      .poll(async () => (await messagesOf(rig, b, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("B reply");
    await select(rig, a);
    await expect(rig.window.locator("[data-question-card]")).toContainText("Pick one");

    await answerCard(rig.window, "Alpha");
    await expect
      .poll(async () => (await messagesOf(rig, a, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("A is done after the pick");
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
  } finally {
    await rig.close();
  }
});

test("resume anyway starts a waiting thread at once", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") return held(releaseA.promise, "Reply A");
      if (first === "Hello B") return { text: "B reply" };
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");

    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const sent = await tool(rig, "send_message_to_thread", a, {
      thread_id: threadIdOf(b),
      message: "Hello B",
    });
    expect(sent.details?.status).toBe("waiting");
    await expect.poll(() => turnWaitOf(rig, b)).toBe("slot");

    await select(rig, b);
    await rig.window.getByTestId("turn-wait-resume").click();
    await expect
      .poll(async () => (await messagesOf(rig, b, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("B reply");
    expect(await statusOf(rig, a)).toBe("running");
    await expect(rig.window.getByTestId("turn-wait")).toHaveCount(0);
    await expect(rig.window.locator('[data-sidebar-indicator="slot"]')).toHaveCount(0);
    expect(await turnWaitOf(rig, b)).toBeUndefined();
  } finally {
    releaseA.resolve();
    await rig.close();
  }
});

test("stop on a top-level thread drops its own start waiting at the turn gate", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const rig = await startRig(
    (request) => {
      if (request.messages.some((message) => message.content.includes("Hello B 3"))) {
        return { text: "Unexpected B run" };
      }
      if (firstUser(request) === "Ask A") return held(releaseA.promise, "Reply A");
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");

    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const sent = await tool(rig, "send_message_to_thread", a, {
      thread_id: threadIdOf(b),
      message: "Hello B 3",
    });
    expect(sent.details?.status).toBe("waiting");
    await expect.poll(() => turnWaitOf(rig, b)).toBe("slot");

    await select(rig, b);
    await rig.window.evaluate(() => globalThis.window.piApp?.cancelCurrentRun());
    await expect.poll(() => turnWaitOf(rig, b)).toBeUndefined();

    releaseA.resolve();
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
    await rig.window.waitForTimeout(3_000);
    expect(
      rig.server.requests.some((request) =>
        request.messages.some((message) => message.content.includes("Hello B 3")),
      ),
    ).toBe(false);
  } finally {
    releaseA.resolve();
    await rig.close();
  }
});

test("a busy machine pauses a scheduled run and a reviewer, then resumes them", async () => {
  test.setTimeout(180_000);
  const releaseA = deferred();
  const reviewerBrief = "Role: reviewer | Effort: high | Task: Check";
  const ordinaryBrief = "CHILD: ordinary work";
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") {
        return lastUser(request).startsWith(NOTICE)
          ? { text: "Noted." }
          : held(releaseA.promise, "Reply A");
      }
      if (first === "Hello V") return { text: "V reply" };
      if (first === reviewerBrief) return { text: "Reviewer reply" };
      if (first === ordinaryBrief) return { text: "Ordinary reply" };
      if (first === "Ping SCHED") return { text: "Sched reply" };
      return undefined;
    },
    { settings: { loadPauseEnabled: true } },
  );
  try {
    const v = await newThread(rig, "Thread V");
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    await select(rig, v);
    await feedLoad(rig, 2.5, 0);

    const before = new Set(
      (await getDesktopState(rig.window)).workspaces.flatMap((w) => w.sessions.map((s) => s.id)),
    );
    const created = await runScheduledTaskRuntimeTool(rig.harness, {
      toolName: "create_scheduled_task",
      sessionRef: a,
      params: {
        title: "Sched ping",
        instruction: "Ping SCHED",
        repeat: "interval",
        every_minutes: 15,
      },
    });
    expect(created.details?.error).toBeUndefined();
    const fired = fireDueScheduledTasks(
      rig.harness,
      new Date(Date.now() + 20 * 60_000).toISOString(),
    );
    fired.catch(() => undefined);

    const reviewerCreated = await tool(rig, "create_child_thread", a, { prompt: reviewerBrief });
    expect(reviewerCreated.details?.deliveryStatus).toBe("waiting");
    const ordinaryCreated = await tool(rig, "create_child_thread", a, { prompt: ordinaryBrief });
    expect(ordinaryCreated.details?.deliveryStatus).not.toBe("waiting");
    await tool(rig, "send_message_to_thread", a, { thread_id: threadIdOf(v), message: "Hello V" });

    const children = await getMainChildRecords(rig.harness);
    const reviewer = children.find((child) => child.goal.startsWith("Role: reviewer"))!;
    const reviewerRef = {
      workspaceId: reviewer.childWorkspaceId,
      sessionId: reviewer.childSessionId,
    };
    const scheduledId = await (async () => {
      let found: string | undefined;
      await expect
        .poll(async () => {
          const state = await getDesktopState(rig.window);
          found = state.workspaces
            .flatMap((w) => w.sessions)
            .find(
              (s) => !before.has(s.id) && s.turnWait === "load" && s.id !== reviewerRef.sessionId,
            )?.id;
          return found;
        })
        .toBeTruthy();
      return found!;
    })();
    const scheduledRef = { workspaceId: reviewerRef.workspaceId, sessionId: scheduledId };
    expect(await turnWaitOf(rig, reviewerRef)).toBe("load");

    await expandChildren(rig, "Thread A");
    for (const ref of [scheduledRef, reviewerRef]) {
      const title = (await sessionOf(rig, ref))!.title;
      const row = sidebarRow(rig, title);
      await expect(row).toHaveAttribute("data-sidebar-indicator", "paused");
      await expect(row.locator('[title="Paused - high load"]')).toHaveCount(1);
    }
    await expect
      .poll(async () => (await messagesOf(rig, v, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("V reply");
    const ordinary = children.find((child) => child.goal === ordinaryBrief)!;
    await expect
      .poll(
        async () =>
          (
            await messagesOf(
              rig,
              { workspaceId: ordinary.childWorkspaceId, sessionId: ordinary.childSessionId },
              "assistant",
            )
          ).join("|"),
        { timeout: 30_000 },
      )
      .toContain("Ordinary reply");

    await select(rig, reviewerRef);
    await expect(rig.window.getByTestId("turn-wait")).toContainText("Paused - high load");
    await expect(rig.window.getByTestId("turn-wait-resume")).toHaveText("Resume anyway");
    expect(await statusOf(rig, reviewerRef)).toBe("idle");

    await feedLoad(rig, 1.0, 100);
    await feedLoad(rig, 1.0, 160);
    for (const [ref, text, reply] of [
      [reviewerRef, reviewerBrief, "Reviewer reply"],
      [scheduledRef, "Ping SCHED", "Sched reply"],
    ] as const) {
      await expect
        .poll(async () => (await messagesOf(rig, ref, "assistant")).join("|"), { timeout: 30_000 })
        .toContain(reply);
      expect((await messagesOf(rig, ref, "user")).filter((entry) => entry === text)).toHaveLength(
        1,
      );
    }
    await expect(rig.window.locator('[data-sidebar-indicator="paused"]')).toHaveCount(0);

    releaseA.resolve();
    await expect
      .poll(async () => (await messagesOf(rig, a, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("Reply A (part 1) Reply A (part 2)");
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
    await fired;
  } finally {
    releaseA.resolve();
    await rig.close();
  }
});

test("a parent shows its child's high-load pause", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const releaseC = deferred();
  const reviewerBrief = "Role: reviewer | Effort: high | Task: Check";
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") {
        return lastUser(request).startsWith(NOTICE)
          ? { text: "Noted." }
          : held(releaseA.promise, "Reply A");
      }
      if (first === "Ask C") return held(releaseC.promise, "Reply C");
      if (first === reviewerBrief) return { text: "Reviewer reply" };
      return undefined;
    },
    { settings: { loadPauseEnabled: true } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    const c = await newThread(rig, "Thread C");
    await userSend(rig, c, "Ask C");
    await expect.poll(() => statusOf(rig, c)).toBe("running");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    await feedLoad(rig, 2.5, 0);
    const created = await tool(rig, "create_child_thread", a, { prompt: reviewerBrief });
    expect(created.details?.deliveryStatus).toBe("waiting");
    const child = (await getDesktopState(rig.window)).childThreadLinks[0]!;
    const childRef = { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };
    await expect.poll(() => turnWaitOf(rig, childRef)).toBe("load");
    releaseA.resolve();
    await expect.poll(() => statusOf(rig, a)).toBe("idle");

    const parentRow = sidebarRow(rig, "Thread A");
    await expect(parentRow).toHaveAttribute("data-sidebar-indicator", "paused");
    await expect(parentRow.locator('[title="A child thread is paused - high load"]')).toHaveCount(
      1,
    );
    await expect(parentRow.locator('[title="Paused - high load"]')).toHaveCount(0);
    await expect
      .poll(() => titleUnderPointer(parentRow, "session-row__status--paused"))
      .toBe("A child thread is paused - high load");

    await feedLoad(rig, 1.0, 100);
    await feedLoad(rig, 1.0, 160);
    await expect
      .poll(async () => (await messagesOf(rig, childRef, "assistant")).join("|"), {
        timeout: 30_000,
      })
      .toContain("Reviewer reply");
    await expect(parentRow).not.toHaveAttribute("data-sidebar-indicator", "paused");
  } finally {
    releaseA.resolve();
    releaseC.resolve();
    await rig.close();
  }
});

test("the agent turns settings default, refuse a bad value and survive a restart", async () => {
  test.setTimeout(120_000);
  const rig = await startRig(() => undefined);
  const open = async () => {
    const settings = rig.window.getByRole("button", { name: "Settings", exact: true });
    if (await settings.count()) await settings.click();
    await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
    return rig.window.getByTestId("settings-surface");
  };
  const field = (surface: ReturnType<Page["locator"]>, name: string) =>
    surface.getByLabel(name, { exact: true });
  try {
    let surface = await open();
    await expect(field(surface, "Limit turns at once")).toBeChecked();
    await expect(field(surface, "Turns at once")).toHaveValue("5");
    await expect(field(surface, "Pause when the machine is busy")).not.toBeChecked();
    await expect(field(surface, "Pause above")).toHaveValue("2.0");
    await expect(field(surface, "Resume below")).toHaveValue("1.5");
    await expect(field(surface, "Resume after")).toHaveValue("60");

    await field(surface, "Turns at once").fill("3");
    await field(surface, "Turns at once").press("Enter");
    await field(surface, "Pause when the machine is busy").click();
    await expect(field(surface, "Pause when the machine is busy")).toBeChecked();
    // Both saves have reached main before the next edit, so their answers cannot clear its error.
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings)
      .toMatchObject({ cap: 3, loadPauseEnabled: true });
    await field(surface, "Resume below").fill("2.5");
    await field(surface, "Resume below").press("Enter");
    await expect(surface).toContainText("Resume below must be lower than Pause above");

    await rig.relaunch();
    surface = await open();
    await expect(field(surface, "Turns at once")).toHaveValue("3");
    await expect(field(surface, "Pause when the machine is busy")).toBeChecked();
    await expect(field(surface, "Resume below")).toHaveValue("1.5");
  } finally {
    await rig.close();
  }
});

test("the load floor setting defaults to 1, refuses a bad value and survives a restart", async () => {
  test.setTimeout(120_000);
  const rig = await startRig(() => undefined);
  const open = async () => {
    const settings = rig.window.getByRole("button", { name: "Settings", exact: true });
    if (await settings.count()) await settings.click();
    await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
    return rig.window.getByTestId("settings-surface");
  };
  const floor = (surface: ReturnType<Page["locator"]>) =>
    surface.getByLabel("Always allow at least", { exact: true });
  try {
    let surface = await open();
    await expect(floor(surface)).toHaveValue("1");

    await floor(surface).fill("0");
    await floor(surface).press("Enter");
    await expect(surface).toContainText(
      "Always allow at least must be a whole number from 1 to 50",
    );

    await floor(surface).fill("2");
    await floor(surface).press("Enter");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings.loadFloor)
      .toBe(2);

    await rig.relaunch();
    surface = await open();
    await expect(floor(surface)).toHaveValue("2");
  } finally {
    await rig.close();
  }
});

test("a model's send_message_to_thread that waits is delivered once", async () => {
  test.setTimeout(120_000);
  const releaseC = deferred();
  const message = "One agent message";
  let b!: SessionRef;
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") {
        if (request.messages.some((entry) => entry.role === "tool")) {
          return { text: "A finished one tool call" };
        }
        return { tool: "send_message_to_thread", args: { thread_id: threadIdOf(b), message } };
      }
      if (first === "Ask C") return held(releaseC.promise, "Reply C");
      if (first === message) return { text: "B reply" };
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    b = await newThread(rig, "Thread B");
    const c = await newThread(rig, "Thread C");
    await userSend(rig, c, "Ask C");
    await expect.poll(() => statusOf(rig, c)).toBe("running");
    await userSend(rig, a, "Ask A");
    await expect
      .poll(async () => (await messagesOf(rig, a, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("A finished one tool call");
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
    expect(await turnWaitOf(rig, b)).toBe("slot");
    releaseC.resolve();
    await expect
      .poll(async () => (await messagesOf(rig, b, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("B reply");
    await expect.poll(() => statusOf(rig, b)).toBe("idle");
    expect(await messagesOf(rig, b, "user")).toEqual([message]);
  } finally {
    releaseC.resolve();
    await rig.close();
  }
});

test("follow-ups held at the gate all arrive in order", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const releaseChild = deferred();
  const brief = "Burst child brief";
  const rig = await startRig(
    (request) => {
      if (firstUser(request) === "Ask A") {
        if (lastUser(request).startsWith(NOTICE)) return { text: "Noted." };
        return held(releaseA.promise, "Reply A");
      }
      if (firstUser(request) === brief) return held(releaseChild.promise, "Reply child");
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const created = await tool(rig, "create_child_thread", a, { prompt: brief });
    expect(created.details?.deliveryStatus).toBe("waiting");
    const child = (await getDesktopState(rig.window)).childThreadLinks[0]!;
    const ref = { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };
    const followUps = [
      "Burst one",
      "Burst two",
      "Burst three",
      "Burst four",
      "Burst five",
      "Burst six",
    ];
    for (const message of followUps) {
      const sent = await tool(rig, "send_message_to_thread", a, { thread_id: child.id, message });
      expect(sent.details?.status).toBe("waiting");
    }
    await select(rig, ref);
    releaseA.resolve();
    await expect.poll(() => statusOf(rig, ref)).toBe("running");
    await expect
      .poll(async () => {
        const text = (await getMainQueuedMessages(rig.harness, ref)).at(-1)?.text;
        return text === undefined ? undefined : (parseThreadMessage(text)?.body ?? text);
      })
      .toBe(followUps.at(-1));
    releaseChild.resolve();
    await expect.poll(() => statusOf(rig, ref), { timeout: 30_000 }).toBe("idle");
    expect(await messagesOf(rig, ref, "user")).toEqual([brief, ...followUps]);
  } finally {
    releaseA.resolve();
    releaseChild.resolve();
    await rig.close();
  }
});

test("a child follow-up from the window starts at once over the limit", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const brief = "Follow-up target with held brief";
  const message = "User follow-up";
  const rig = await startRig(
    (request) => {
      if (firstUser(request) === "Ask A") return held(releaseA.promise, "Reply A");
      if (firstUser(request) === message) return { text: "User follow-up reply" };
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const created = await tool(rig, "create_child_thread", a, { prompt: brief });
    expect(created.details?.deliveryStatus).toBe("waiting");
    const child = (await getDesktopState(rig.window)).childThreadLinks[0]!;
    const ref = { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };
    await rig.window.evaluate(
      async (input) => {
        await globalThis.window.piApp!.sendChildThreadFollowUp(input);
      },
      { childThreadId: child.id, text: message },
    );
    expect(await statusOf(rig, a)).toBe("running");
    await expect
      .poll(async () => (await messagesOf(rig, ref, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("User follow-up reply");
    expect(await statusOf(rig, a)).toBe("running");
  } finally {
    releaseA.resolve();
    await rig.close();
  }
});

test("stop_child_thread drops a brief waiting at the gate", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const brief = "A brief that must not run";
  const rig = await startRig(
    (request) => {
      const first = firstUser(request);
      if (first === "Ask A") return held(releaseA.promise, "Reply A");
      if (lastUser(request) === "After stop") return { text: "After stop reply" };
      if (first === brief) return { text: "Unexpected run" };
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const created = await tool(rig, "create_child_thread", a, { prompt: brief });
    expect(created.details?.deliveryStatus).toBe("waiting");
    const child = (await getDesktopState(rig.window)).childThreadLinks[0]!;
    const ref = { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };
    const stop = await tool(rig, "stop_child_thread", a, {
      thread_id: child.id,
      reason: "Cancel pending work",
    });
    expect(stop.details?.stopped).toBe(true);
    expect(await turnWaitOf(rig, ref)).toBeUndefined();

    releaseA.resolve();
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
    await userSend(rig, ref, "After stop");
    await expect
      .poll(async () => (await messagesOf(rig, ref, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("After stop reply");
    await expect.poll(() => statusOf(rig, ref)).toBe("idle");
    expect(await messagesOf(rig, ref, "user")).toEqual(["After stop"]);
  } finally {
    releaseA.resolve();
    await rig.close();
  }
});

test("a failed turn action shows its error inline", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const rig = await startRig(
    (request) => (firstUser(request) === "Ask A" ? held(releaseA.promise, "Reply A") : undefined),
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    const b = await newThread(rig, "Thread B");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const sent = await tool(rig, "send_message_to_thread", a, {
      thread_id: threadIdOf(b),
      message: "Hello B",
    });
    expect(sent.details?.status).toBe("waiting");
    await expect.poll(() => turnWaitOf(rig, b)).toBe("slot");

    await slowMainIpc(rig.harness, {
      channels: ["pi-gui:resume-thread-turn", "pi-gui:set-turn-slot-settings"],
      failWith: "forced turn failure",
    });
    await select(rig, b);
    await rig.window.getByTestId("turn-wait-resume").click();
    await expect(rig.window.getByTestId("topbar").getByRole("alert")).toContainText(
      "forced turn failure",
    );

    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
    await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
    const surface = rig.window.getByTestId("settings-surface");
    await surface.getByLabel("Turns at once", { exact: true }).fill("4");
    await surface.getByLabel("Turns at once", { exact: true }).press("Enter");
    await expect(surface.getByRole("alert")).toContainText("forced turn failure");
  } finally {
    releaseA.resolve();
    await clearSlowMainIpc(rig.harness).catch(() => undefined);
    await rig.close();
  }
});

test("a settings update keeps the value being typed in another field", async () => {
  test.setTimeout(120_000);
  const rig = await startRig(() => undefined);
  try {
    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
    await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
    const surface = rig.window.getByTestId("settings-surface");
    const pauseAbove = surface.getByLabel("Pause above", { exact: true });
    await pauseAbove.fill("2.87");
    await expect(pauseAbove).toBeFocused();

    await rig.window.evaluate(async () => {
      await globalThis.window.piApp?.setTurnSlotSettings({ cap: 3 });
    });
    // The push of the other change has arrived once its field shows it.
    await expect(surface.getByLabel("Turns at once", { exact: true })).toHaveValue("3");
    await expect(pauseAbove).toHaveValue("2.87");
    await expect(pauseAbove).toBeFocused();

    await pauseAbove.press("Enter");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings.pauseAbove)
      .toBe(2.87);
  } finally {
    await rig.close();
  }
});

test("archiving a paused scheduled run records no run", async () => {
  test.setTimeout(180_000);
  const releaseC = deferred();
  const rig = await startRig(
    (request) =>
      firstUser(request) === "Ask C" ? held(releaseC.promise, "Reply C") : { text: "Sched reply" },
    { settings: { loadPauseEnabled: true } },
  );
  try {
    const caller = await newThread(rig, "Thread V");
    const c = await newThread(rig, "Thread C");
    await userSend(rig, c, "Ask C");
    await expect.poll(() => statusOf(rig, c)).toBe("running");
    await feedLoad(rig, 2.5, 0);
    const before = new Set(
      (await getDesktopState(rig.window)).workspaces.flatMap((w) => w.sessions.map((s) => s.id)),
    );
    const create = async (title: string, params: Record<string, unknown>) => {
      const created = await runScheduledTaskRuntimeTool(rig.harness, {
        toolName: "create_scheduled_task",
        sessionRef: caller,
        params: { title, instruction: `Run ${title}`, ...params },
      });
      expect(created.details?.error).toBeUndefined();
      return created.details?.taskId as string;
    };
    const recurringId = await create("Recurring", { repeat: "interval", every_minutes: 15 });
    const onceId = await create("Once", {
      repeat: "once",
      at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    const fired = fireDueScheduledTasks(
      rig.harness,
      new Date(Date.now() + 20 * 60_000).toISOString(),
    );
    fired.catch(() => undefined);

    let runThreads: SessionRef[] = [];
    await expect
      .poll(async () => {
        const state = await getDesktopState(rig.window);
        runThreads = state.workspaces.flatMap((w) =>
          w.sessions
            .filter((s) => !before.has(s.id) && s.turnWait === "load")
            .map((s) => ({ workspaceId: w.id, sessionId: s.id })),
        );
        return runThreads.length;
      })
      .toBe(2);
    const taskOf = async (id: string) =>
      (await getDesktopState(rig.window)).scheduledTasks.find((task) => task.id === id)!;
    const claimedNextRunAt = (await taskOf(recurringId)).nextRunAt;
    expect(claimedNextRunAt).toBeTruthy();

    for (const ref of runThreads) {
      await rig.window.evaluate(async (target) => {
        await globalThis.window.piApp?.archiveSession(target);
      }, ref);
    }
    await fired;

    const recurring = await taskOf(recurringId);
    const once = await taskOf(onceId);
    expect(recurring.runs).toEqual([]);
    expect(recurring.lastError).toBeUndefined();
    expect(recurring.status).toBe("active");
    expect(recurring.nextRunAt).toBe(claimedNextRunAt);
    expect(once.runs).toEqual([]);
    expect(once.lastError).toBeUndefined();
    expect(once.status).toBe("completed");
    for (const ref of runThreads) {
      expect(await messagesOf(rig, ref, "user")).toEqual([]);
    }
  } finally {
    releaseC.resolve();
    await rig.close();
  }
});

test("stopping a parent drops its child's start waiting at the gate", async () => {
  test.setTimeout(120_000);
  const releaseA = deferred();
  const brief = "A brief that must not run";
  const rig = await startRig(
    (request) => {
      if (firstUser(request) === "Ask A") return held(releaseA.promise, "Reply A");
      if (lastUser(request) === "After stop") return { text: "After stop reply" };
      if (firstUser(request) === brief) return { text: "Unexpected run" };
      return undefined;
    },
    { settings: { cap: 1 } },
  );
  try {
    const a = await newThread(rig, "Thread A");
    await userSend(rig, a, "Ask A");
    await expect.poll(() => statusOf(rig, a)).toBe("running");
    const created = await tool(rig, "create_child_thread", a, { prompt: brief });
    expect(created.details?.deliveryStatus).toBe("waiting");
    const child = (await getDesktopState(rig.window)).childThreadLinks[0]!;
    const ref = { workspaceId: child.childWorkspaceId, sessionId: child.childSessionId };
    expect(await turnWaitOf(rig, ref)).toBe("slot");

    // The window's Stop stops the selected thread.
    await select(rig, a);
    await rig.window.evaluate(async () => {
      await globalThis.window.piApp?.cancelCurrentRun();
    });
    await expect.poll(() => statusOf(rig, a)).toBe("idle");
    await expect.poll(() => turnWaitOf(rig, ref)).toBeUndefined();

    await userSend(rig, ref, "After stop");
    await expect
      .poll(async () => (await messagesOf(rig, ref, "assistant")).join("|"), { timeout: 30_000 })
      .toContain("After stop reply");
    await expect.poll(() => statusOf(rig, ref)).toBe("idle");
    expect(await messagesOf(rig, ref, "user")).toEqual(["After stop"]);
  } finally {
    releaseA.resolve();
    await rig.close();
  }
});

test("two refused settings keep their own errors across an unrelated save", async () => {
  test.setTimeout(120_000);
  const rig = await startRig(() => undefined);
  try {
    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
    await rig.window.getByRole("button", { name: "Agent turns", exact: true }).click();
    const surface = rig.window.getByTestId("settings-surface");
    const row = (label: string) =>
      surface.locator(".settings-row__field", {
        has: rig.window.getByLabel(label, { exact: true }),
      });
    const input = (label: string) => surface.getByLabel(label, { exact: true });
    const mark = "Resume below must be lower than Pause above";
    const cap = "Turns at once must be a whole number from 1 to 50";

    await input("Resume below").fill("2.87");
    await input("Resume below").press("Enter");
    await expect(row("Resume below").getByRole("alert")).toHaveText(mark);

    await input("Turns at once").fill("0");
    await input("Turns at once").press("Enter");
    await expect(row("Turns at once").getByRole("alert")).toHaveText(cap);
    await expect(row("Resume below").getByRole("alert")).toHaveText(mark);

    await input("Resume after").fill("30");
    await input("Resume after").press("Enter");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings.resumeAfterSeconds)
      .toBe(30);

    // Only the refresh effect can uncheck this switch, so the refresh has reached the page.
    await rig.window.evaluate(async () => {
      await globalThis.window.piApp?.setTurnSlotSettings({ capEnabled: false });
    });
    await expect(surface.getByRole("switch", { name: "Limit turns at once" })).not.toBeChecked();

    await expect(input("Resume below")).toHaveValue("2.87");
    await expect(row("Resume below").getByRole("alert")).toHaveText(mark);
    await expect(input("Turns at once")).toHaveValue("0");
    await expect(row("Turns at once").getByRole("alert")).toHaveText(cap);
    await expect(input("Resume after")).toHaveValue("30");
    await expect(row("Resume after").getByRole("alert")).toHaveCount(0);
    const settings = (await getDesktopState(rig.window)).turnSlotSettings;
    expect(settings.resumeBelow).toBe(1.5);
    expect(settings.cap).toBe(5);

    await input("Resume below").fill("1.2");
    await input("Resume below").press("Enter");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).turnSlotSettings.resumeBelow)
      .toBe(1.2);
    await expect(row("Resume below").getByRole("alert")).toHaveCount(0);
    await expect(row("Turns at once").getByRole("alert")).toHaveText(cap);
    await expect(input("Turns at once")).toHaveValue("0");
  } finally {
    await rig.close();
  }
});
