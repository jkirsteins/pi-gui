import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  fireDueScheduledTasks,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  runScheduledTaskRuntimeTool,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedReply,
  type ScriptedOpenAiServer,
} from "../helpers/scripted-openai-server";
import { DEFAULT_TURN_SLOT_SETTINGS, type TurnSlotSettings } from "../../contracts/desktop-state";

process.env.PI_APP_TEST_LANE ??= "core";
process.env.PI_APP_REAL_AUTH ??= "0";
process.env.PI_APP_TEST_MODE ??= "background";

const NOTICE = "[Worker run ended]";

type Reply = ScriptedReply | Promise<ScriptedReply>;
type Script = (request: ScriptedChatRequest) => Reply | undefined;

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const userMessages = (request: ScriptedChatRequest) =>
  request.messages.filter((message) => message.role === "user").map((message) => message.content);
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
  script: Script,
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
  await rig.window.evaluate(async (next) => {
    await globalThis.window.piApp?.setTurnSlotSettings(next);
  }, { ...DEFAULT_TURN_SLOT_SETTINGS, ...settings });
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
  await rig.window.getByTestId("composer").fill(text);
  await rig.window.getByTestId("composer").press("Enter");
}

async function transcriptOf(rig: Rig, ref: SessionRef) {
  await select(rig, ref);
  const record = await getSelectedTranscript(rig.window);
  return record?.transcript ?? [];
}

async function messagesOf(rig: Rig, ref: SessionRef, role: "user" | "assistant"): Promise<string[]> {
  return (await transcriptOf(rig, ref)).flatMap((item) =>
    item.kind === "message" && item.role === role ? [item.text] : [],
  );
}

const statusOf = async (rig: Rig, ref: SessionRef) => (await sessionOf(rig, ref))?.status;
const turnWaitOf = async (rig: Rig, ref: SessionRef) => (await sessionOf(rig, ref))?.turnWait;

function tool(rig: Rig, toolName: string, sessionRef: SessionRef, params: unknown) {
  return runOrchestrationRuntimeTool(rig.harness, { toolName, sessionRef, params });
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
    const child = (await getDesktopState(rig.window)).orchestrationChildren[0]!;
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
    const childUser = await messagesOf(rig, childRef, "user");
    expect(childUser.filter((text) => text === brief)).toHaveLength(1);
    expect(childUser.filter((text) => text === "Follow-up 9Z")).toHaveLength(1);
    expect(childUser.indexOf(brief)).toBeLessThan(childUser.indexOf("Follow-up 9Z"));
    await expect(rig.window.getByTestId("turn-wait")).toHaveCount(0);
    await expect.poll(async () => (await messagesOf(rig, a, "user")).filter((t) => t.startsWith(NOTICE)).length, {
      timeout: 30_000,
    }).toBe(1);
    await rig.window.waitForTimeout(2_000);
    expect((await messagesOf(rig, a, "user")).filter((text) => text.startsWith(NOTICE))).toHaveLength(1);
  } finally {
    releaseA.resolve();
    releaseC.resolve();
    await rig.close();
  }
});
