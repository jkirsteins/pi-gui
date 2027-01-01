import { readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { RuntimeClient } from "@pi-gui/pi-sdk-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  pasteTinyPng,
  clickSession,
  seedLongSessionFixture,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  allowAwaitingPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  openPhoneAccessRow,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
  type InteractivePhone,
} from "../helpers/remote-bridge";
import {
  applySelectedTranscriptPatch,
  type DesktopAppState,
  type SelectedTranscriptRecord,
} from "../../contracts/desktop-state";
import { applyDesktopStateDelta } from "../../contracts/desktop-state-delta";
import type { PiDesktopStatePush } from "../../contracts/ipc";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";
import { installBrokenRunStartExtension } from "../helpers/broken-run-start-extension";
import { installSendGateExtension } from "../helpers/send-gate-extension";
import { type ScriptedChatRequest, type ScriptedReply } from "../helpers/scripted-openai-server";
import {
  archiveFromSidebar,
  childOf,
  childRef,
  createChild,
  isTitleRequest,
  selectedRef,
  startStopWorkRig,
  userMessages,
} from "../helpers/stop-work-rig";
import { threadContext, threadUpdate } from "../helpers/state-push-log";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

type Snapshot = Extract<Message, { type: "state_snapshot" }>;
type Change = Extract<Message, { type: "state_change" }>;

const isSnapshot = (message: Message): message is Snapshot => message.type === "state_snapshot";
const isChange = (message: Message): message is Change => message.type === "state_change";
const seqOf = (message: Message): number | undefined =>
  isSnapshot(message) || isChange(message) ? message.content.seq : undefined;

async function launchPhoneApp(options: {
  workspaceName: string;
  reply?: (request: ScriptedChatRequest) => ScriptedReply | Promise<ScriptedReply>;
  seed?: (agentDir: string, workspacePath: string) => Promise<void>;
  userDataDir?: string;
  workspacePath?: string;
  extraWorkspaces?: readonly string[];
  envOverrides?: Readonly<Record<string, string | undefined>>;
}) {
  const relay = await startLocalRelay();
  const userDataDir = options.userDataDir ?? (await makeUserDataDir());
  const workspacePath = options.workspacePath ?? (await makeWorkspace(options.workspaceName));
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath,
    userDataDir,
    reply: options.reply ?? (() => ({ text: "Scripted reply" })),
    ...(options.extraWorkspaces ? { extraWorkspaces: options.extraWorkspaces } : {}),
    ...(options.envOverrides ? { envOverrides: options.envOverrides } : {}),
    ...(options.seed ? { seed: (agentDir) => options.seed!(agentDir, workspacePath) } : {}),
  });
  return { rig, harness: rig.harness, window: rig.window, workspacePath, userDataDir };
}

async function pairInteractive(harness: DesktopHarness, window: Page): Promise<InteractivePhone> {
  await turnOnPhoneAccess(window);
  const payload = await createRemotePairing(harness);
  const phone = await startInteractivePhone({
    payload,
    identity: newTestPhoneIdentity(),
    pair: true,
  });
  await allowAwaitingPhone(window);
  return phone;
}

async function archiveGamma(window: Page): Promise<void> {
  await archiveFromSidebar(window, "Gamma");
  await expect
    .poll(
      async () =>
        (await getDesktopState(window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.title === "Gamma")?.archivedAt,
    )
    .toBeTruthy();
}
test("a paired phone gets the thread list and live numbered changes", async () => {
  test.setTimeout(180_000);
  const { rig, harness, window } = await launchPhoneApp({ workspaceName: "remote-api-list" });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Gamma");
    await createNamedThread(window, "Beta");
    await createNamedThread(window, "[Build] TASK-7: Alpha");
    await archiveGamma(window);
    const workspaceName = (await getDesktopState(window)).workspaces[0]!.name;

    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    const first = (await phone.next(isSnapshot)) as Snapshot;
    expect(first.content.seq).toBe(1);
    expect(first.content.projects).toHaveLength(1);
    expect(first.content.projects[0]!.name).toBe(workspaceName);
    const byTitle = new Map(first.content.threads.map((thread) => [thread.title, thread]));
    expect(byTitle.get("Alpha")).toMatchObject({
      project_id: first.content.projects[0]!.id,
      status: "idle",
      stage: "build",
      backlog_task: "TASK-7",
      needs_you: false,
    });
    expect(byTitle.has("Beta")).toBe(true);
    expect(byTitle.has("Gamma")).toBe(false);
    expect(first.content.threads).toHaveLength(2);

    const beta = await threadContext(window, "Beta");
    await emitTestSessionEvent(harness, threadUpdate(beta, { title: "Beta renamed" }));
    const change = (await phone.next(
      (message) =>
        isChange(message) &&
        (message.content.threads ?? []).some((thread) => thread.title === "Beta renamed"),
    )) as Change;
    const index = phone.received.indexOf(change);
    const before = phone.received
      .slice(0, index)
      .map(seqOf)
      .filter((seq): seq is number => seq !== undefined);
    expect(change.content.base).toBe(before[before.length - 1]);
    expect(change.content.seq).toBe(change.content.base + 1);

    phone.send({ type: "subscribe", content: {} });
    const again = (await phone.next(
      (message) => isSnapshot(message) && message.content.seq > change.content.seq,
    )) as Snapshot;
    expect(again.content.threads.map((thread) => thread.title).sort()).toEqual([
      "Alpha",
      "Beta renamed",
    ]);
  } finally {
    await phone?.close();
    await rig.close();
  }
});

async function expectWindowKeepsThread(window: Page, title: string, otherSessionId: string) {
  await expect(window.locator(".chat-header__title")).toHaveText(title);
  const state = await getDesktopState(window);
  const selected = state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === state.selectedSessionId);
  expect(selected?.title).toBe(title);
  expect(state.selectedSessionId).not.toBe(otherSessionId);
  await expect(window.locator(`.session-row[data-session-id="${otherSessionId}"]`)).not.toHaveClass(
    /session-row--active/,
  );
}

test("a phone opens a thread, pages back and follows streaming without changing the window", async () => {
  test.setTimeout(180_000);
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-open",
    seed: async (agentDir, workspacePath) => {
      await seedLongSessionFixture(agentDir, workspacePath, {
        title: "Long",
        pairs: 60,
        replayable: { provider: "scripted-test", model: "scripted" },
      });
    },
    reply: (request) =>
      userMessages(request).at(-1) === "stream please"
        ? { chunks: ["part one", " part two"], pause }
        : { text: "Scripted reply" },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const long = await threadContext(window, "Long");
    const longId = `${long.sessionRef.workspaceId}:${long.sessionRef.sessionId}`;
    const otherId = long.sessionRef.sessionId;
    await expectWindowKeepsThread(window, "Alpha", otherId);

    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: { thread: longId } });
    const snapshot = (await phone.next(isSnapshot)) as Snapshot;
    expect(snapshot.content.transcript?.thread).toBe(longId);
    expect(snapshot.content.transcript?.start).toBe(70);
    expect(snapshot.content.transcript?.entries).toHaveLength(50);
    expect(snapshot.content.transcript?.entries.at(-1)).toMatchObject({
      index: 119,
      kind: "assistant",
    });
    expect(snapshot.content.transcript?.entries.at(-1)?.text).toContain("Answer 60");
    await expectWindowKeepsThread(window, "Alpha", otherId);

    phone.send({ type: "page_request", content: { thread: longId, before: 70 } });
    const page = (await phone.next((message) => message.type === "transcript_page")) as Extract<
      Message,
      { type: "transcript_page" }
    >;
    expect(page.content.thread).toBe(longId);
    expect(page.content.start).toBe(20);
    expect(page.content.entries.map((entry) => entry.index)).toEqual(
      Array.from({ length: 50 }, (_, index) => 20 + index),
    );
    await expectWindowKeepsThread(window, "Alpha", otherId);

    phone.send({
      type: "command",
      content: {
        id: "c1",
        thread: longId,
        action: { type: "send", content: { text: "stream please" } },
      },
    });
    const result = await phone.next((message) => message.type === "command_result");
    expect(result).toEqual({ type: "command_result", content: { id: "c1", ok: true } });
    const streamingEntry = (message: Message, text: string, streaming: boolean) =>
      isChange(message) &&
      message.content.transcript?.thread === longId &&
      message.content.transcript.entries.some(
        (entry) =>
          entry.kind === "assistant" && entry.text === text && entry.streaming === streaming,
      );
    await phone.next((message) => streamingEntry(message, "part one", true));
    await expectWindowKeepsThread(window, "Alpha", otherId);
    release();
    await phone.next((message) => streamingEntry(message, "part one part two", false));
    await expectWindowKeepsThread(window, "Alpha", otherId);
  } finally {
    release();
    await phone?.close();
    await rig.close();
  }
});

const sendCommand = (
  id: string,
  thread: string,
  action: Extract<Message, { type: "command" }>["content"]["action"],
): Message => ({ type: "command", content: { id, thread, action } });
const say = (type: "send" | "steer" | "queue", text: string) => ({
  type,
  content: { text },
});
const resultOf = async (phone: InteractivePhone, id: string) =>
  (await phone.next(
    (message) => message.type === "command_result" && message.content.id === id,
  )) as Extract<Message, { type: "command_result" }>;

test("the app answers the phone when pi takes the message, and a crash before that fails it", async () => {
  test.setTimeout(180_000);
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gate = join(await makeUserDataDir("pi-gui-send-gate-"), "gate");
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-outcome",
    reply: (request) =>
      userMessages(request).at(-1) === "hold me"
        ? { chunks: ["part one", " part two"], pause }
        : { text: "Scripted reply" },
    seed: (_agentDir, workspacePath) => installSendGateExtension(workspacePath, gate),
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    const alphaStatus = async () =>
      (await getDesktopState(window)).workspaces
        .flatMap((workspace) => workspace.sessions)
        .find((session) => session.id === alpha.sessionRef.sessionId)?.status;
    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);
    const results = (id: string) =>
      phone!.received.filter(
        (message) => message.type === "command_result" && message.content.id === id,
      );

    const heldId = `m-${"a".repeat(32)}`;
    phone.send(sendCommand(heldId, alphaId, say("send", "hold me")));
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(results(heldId)).toEqual([]);
    await writeFile(gate, "");
    expect((await resultOf(phone, heldId)).content).toEqual({ id: heldId, ok: true });
    await expect(window.getByTestId("transcript")).toContainText("part one");
    expect(await alphaStatus()).toBe("running");

    release();
    await expect.poll(alphaStatus).toBe("idle");
    const crashId = `m-${"b".repeat(32)}`;
    phone.send(sendCommand(crashId, alphaId, say("send", "crash me")));
    const failed = (await resultOf(phone, crashId)).content;
    expect(failed.ok).toBe(false);
    expect(failed.error).toMatch(/\S/);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(results(crashId)).toHaveLength(1);
  } finally {
    release();
    await phone?.close();
    await rig.close();
  }
});

test("the phone gets a message before its answer", async () => {
  test.setTimeout(180_000);
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-order",
    reply: (request) =>
      userMessages(request).at(-1) === "run on"
        ? { chunks: ["part one", " part two"], pause }
        : { text: "Scripted reply" },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    phone = await pairInteractive(harness, window);
    await freshSnapshot(phone, alphaId);
    /** Where the first update with the id is, against where the answer is. */
    const order = async (id: string, type: "send" | "queue", text: string) => {
      phone!.send(sendCommand(id, alphaId, say(type, text)));
      expect((await resultOf(phone!, id)).content).toEqual({ id, ok: true });
      const update = phone!.received.findIndex(
        (message) =>
          (isSnapshot(message) || isChange(message)) && JSON.stringify(message).includes(id),
      );
      const answer = phone!.received.findIndex(
        (message) => message.type === "command_result" && message.content.id === id,
      );
      expect(update).toBeGreaterThanOrEqual(0);
      expect(update).toBeLessThan(answer);
    };

    await order(`m-${"c".repeat(32)}`, "send", "run on");
    await expect(window.getByTestId("transcript")).toContainText("part one");
    await order(`m-${"d".repeat(32)}`, "queue", "queued one");
  } finally {
    release();
    await phone?.close();
    await rig.close();
  }
});

test("phone commands drive a thread and invalid ones change nothing", async () => {
  test.setTimeout(240_000);
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-commands",
    reply: (request) => {
      const last = userMessages(request).at(-1);
      if (last === "phone start") return { chunks: ["part one", " part two"], pause };
      if (last === "phone hang") return { hang: true };
      return { text: "Scripted reply" };
    },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Gamma");
    const gamma = await threadContext(window, "Gamma");
    const gammaId = `${gamma.sessionRef.workspaceId}:${gamma.sessionRef.sessionId}`;
    await archiveGamma(window);
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    const alphaStatus = async () =>
      (await getDesktopState(window)).workspaces
        .flatMap((workspace) => workspace.sessions)
        .find((session) => session.id === alpha.sessionRef.sessionId)?.status;

    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);

    phone.send(sendCommand("c1", alphaId, say("send", "phone start")));
    expect(await resultOf(phone, "c1")).toEqual({
      type: "command_result",
      content: { id: "c1", ok: true },
    });
    const transcript = window.getByTestId("transcript");
    await expect(
      transcript.locator(".timeline-item--user", { hasText: "phone start" }),
    ).toHaveCount(1);
    await expect(transcript).toContainText("part one");
    await expect.poll(alphaStatus).toBe("running");

    const composer = window.getByTestId("composer");
    await composer.fill("desk queued");
    await composer.press("Enter");
    const card = window.getByTestId("queued-composer-message").first();
    await expect(card).toContainText("desk queued");
    await composer.fill("keep me");
    await pasteTinyPng(window, "keep-me.png");
    await expect(window.locator(".composer-attachment__preview")).toHaveAttribute(
      "title",
      "keep-me.png",
    );
    await card.getByRole("button", { name: "Edit" }).click();
    await expect(window.getByTestId("queued-composer-editing")).toContainText(
      "Editing queued message",
    );
    await expect(composer).toHaveValue("desk queued");
    const deskQueued = (await getDesktopState(window)).queuedComposerMessages.find(
      (message) => message.text === "desk queued",
    );
    expect(deskQueued).toBeDefined();
    expect((await getDesktopState(window)).editingQueuedMessageId).toBe(deskQueued!.id);

    phone.send(sendCommand("c2", alphaId, say("steer", "phone steer")));
    phone.send(sendCommand("c3", alphaId, say("queue", "phone queue")));
    expect((await resultOf(phone, "c2")).content.ok).toBe(true);
    expect((await resultOf(phone, "c3")).content.ok).toBe(true);
    await expect
      .poll(async () =>
        (await getDesktopState(window)).queuedComposerMessages.map((message) => message.text),
      )
      .toEqual(["desk queued", "phone queue"]);
    await expect(
      transcript.locator(".timeline-item--user", { hasText: "phone steer" }),
    ).toHaveCount(1);
    await expect(window.getByTestId("queued-composer-editing")).toContainText(
      "Editing queued message",
    );
    await expect(composer).toHaveValue("desk queued");
    expect((await getDesktopState(window)).editingQueuedMessageId).toBe(deskQueued!.id);

    await window.getByRole("button", { name: "Cancel" }).click();
    release();
    await expect(composer).toHaveValue("keep me");
    await expect(window.locator(".composer-attachment__preview")).toHaveAttribute(
      "title",
      "keep-me.png",
    );
    await expect.poll(alphaStatus).toBe("idle");
    const allUserTexts = () =>
      rig.server.requests.map((request) => userMessages(request).join("\u0000"));
    await expect.poll(() => allUserTexts().some((text) => text.includes("phone queue"))).toBe(true);
    const last = userMessages(rig.server.requests.at(-1)!);
    expect(last.indexOf("phone steer")).toBeGreaterThanOrEqual(0);
    expect(last.indexOf("phone steer")).toBeLessThan(last.indexOf("phone queue"));
    for (const text of ["phone steer", "phone queue"]) {
      const row = transcript.locator(".timeline-item--user", { hasText: text });
      await expect(row).toHaveCount(1);
      await expect(row.locator(".timeline-item__attachments")).toHaveCount(0);
    }

    phone.send(sendCommand("c4", alphaId, say("send", "phone hang")));
    expect((await resultOf(phone, "c4")).content.ok).toBe(true);
    await expect.poll(() => rig.server.pendingRequestCount()).toBe(1);
    await expect.poll(alphaStatus).toBe("running");
    phone.send(sendCommand("c5", alphaId, { type: "stop" }));
    expect((await resultOf(phone, "c5")).content.ok).toBe(true);
    await expect.poll(alphaStatus).not.toBe("running");

    const requestsBefore = rig.server.requests.length;
    const transcriptBefore = JSON.stringify((await getSelectedTranscript(window))?.transcript);
    phone.send(sendCommand("c6", "nope:nope", say("send", "nowhere")));
    phone.send(sendCommand("c7", gammaId, say("send", "to the archive")));
    for (const id of ["c6", "c7"]) {
      const result = await resultOf(phone, id);
      expect(result.content.ok).toBe(false);
      expect(result.content.error?.length ?? 0).toBeGreaterThan(0);
    }
    expect(rig.server.requests).toHaveLength(requestsBefore);
    expect(JSON.stringify((await getSelectedTranscript(window))?.transcript)).toBe(
      transcriptBefore,
    );
  } finally {
    release();
    await phone?.close();
    await rig.close();
  }
});

test("a phone stop is answered when it is done, and a failed one says why", async () => {
  test.setTimeout(180_000);
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-stop",
    reply: () => ({ hang: true }),
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    const alphaStatus = async () =>
      (await getDesktopState(window)).workspaces
        .flatMap((workspace) => workspace.sessions)
        .find((session) => session.id === alpha.sessionRef.sessionId)?.status;
    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);
    phone.send(sendCommand("c1", alphaId, say("send", "phone hang")));
    expect((await resultOf(phone, "c1")).content.ok).toBe(true);
    await expect.poll(alphaStatus).toBe("running");

    // The first cancel call is held until the test fails it; later ones run for real.
    await harness.electronApp.evaluate(async (_electron, entry) => {
      const { createRequire } = process.getBuiltinModule("module");
      const { RuntimeClient: Client } = createRequire(entry)("@pi-gui/pi-sdk-driver") as {
        RuntimeClient: typeof RuntimeClient;
      };
      const forwardRequest = Client.prototype.request;
      let held = false;
      Client.prototype.request = function (this: unknown, method, params, options) {
        if (method === "cancelCurrentRun" && !held) {
          held = true;
          return new Promise<never>((_resolve, reject) => {
            (globalThis as { __failTestStop?: () => void }).__failTestStop = () =>
              reject(new Error("forced stop failure"));
          });
        }
        return forwardRequest.call(this as RuntimeClient, method, params, options);
      } as typeof forwardRequest;
    }, resolve("apps/desktop/out/main/main.js"));
    phone.send(sendCommand("c2", alphaId, { type: "stop" }));
    await expect
      .poll(() =>
        harness.electronApp.evaluate(() =>
          Boolean((globalThis as { __failTestStop?: () => void }).__failTestStop),
        ),
      )
      .toBe(true);
    phone.send(sendCommand("c3", alphaId, say("queue", "phone queue")));
    expect((await resultOf(phone, "c3")).content.ok).toBe(true);
    const stopAnswers = () =>
      phone!.received.filter(
        (message) => message.type === "command_result" && message.content.id === "c2",
      );
    expect(stopAnswers()).toEqual([]);

    await harness.electronApp.evaluate(() =>
      (globalThis as { __failTestStop?: () => void }).__failTestStop!(),
    );
    const failed = (await resultOf(phone, "c2")).content;
    expect(failed.ok).toBe(false);
    expect(failed.error).toContain("forced stop failure");

    phone.send(sendCommand("c4", alphaId, { type: "stop" }));
    expect((await resultOf(phone, "c4")).content).toEqual({ id: "c4", ok: true });
    await expect.poll(alphaStatus).not.toBe("running");
    expect(stopAnswers()).toHaveLength(1);
  } finally {
    await phone?.close();
    await rig.close();
  }
});

test("a phone pauses and resumes a thread, and an action that is not offered is refused", async () => {
  test.setTimeout(240_000);
  let release!: () => void;
  const hold = new Promise<void>((done) => {
    release = done;
  });
  let held = false;
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-pause",
    reply: () => {
      if (held) return { text: "Scripted reply" };
      held = true;
      return { tool: "list_threads", args: {}, hold };
    },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    const sidebarRow = window.locator(
      `[data-sidebar-indicator][data-session-id="${alpha.sessionRef.sessionId}"]`,
    );
    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);
    const onPhone = () =>
      phone!.received
        .flatMap((message) =>
          isSnapshot(message) || isChange(message) ? message.content.threads : [],
        )
        .filter((thread) => thread.id === alphaId)
        .at(-1);
    const answer = async (id: string, type: "pause" | "resume") => {
      phone!.send(sendCommand(id, alphaId, { type }));
      return (await resultOf(phone!, id)).content;
    };
    const agentRequests = () => rig.server.requests.filter((request) => !isTitleRequest(request));

    phone.send(sendCommand("c1", alphaId, say("send", "phone work")));
    expect((await resultOf(phone, "c1")).content.ok).toBe(true);
    await expect.poll(() => agentRequests().length).toBe(1);

    phone.send(sendCommand("p1", alphaId, { type: "pause" }));
    phone.send(sendCommand("p2", alphaId, { type: "pause" }));
    expect((await resultOf(phone, "p1")).content).toEqual({ id: "p1", ok: true });
    expect((await resultOf(phone, "p2")).content).toEqual({
      id: "p2",
      ok: false,
      error: "This thread cannot be paused now.",
    });
    await expect.poll(() => onPhone()?.pause).toBe("pausing");
    expect(onPhone()!.pause_action).toBeUndefined();

    release();
    await expect.poll(() => onPhone()?.pause).toBe("paused");
    expect(onPhone()!.pause_action).toBe("resume");
    await expect(sidebarRow).toHaveAttribute("data-sidebar-indicator", "user-paused");
    expect(agentRequests()).toHaveLength(1);

    expect(await answer("p3", "resume")).toEqual({ id: "p3", ok: true });
    await expect.poll(() => agentRequests().length).toBe(2);
    expect(agentRequests()[1]!.messages.at(-1)!.content).toContain("Resumed after a pause.");
    await expect.poll(() => onPhone()?.pause).toBeUndefined();

    await expect.poll(() => onPhone()?.status).toBe("idle");
    expect(await answer("p4", "resume")).toEqual({
      id: "p4",
      ok: false,
      error: "This thread cannot be resumed now.",
    });
    expect(await answer("p5", "pause")).toEqual({
      id: "p5",
      ok: false,
      error: "This thread cannot be paused now.",
    });
    expect(agentRequests()).toHaveLength(2);
    const state = await getDesktopState(window);
    expect(state.actionError).toBeUndefined();
    expect(state.lastError).toBeUndefined();
  } finally {
    release();
    await phone?.close();
    await rig.close();
  }
});

test("a phone resume whose run cannot start says why and can be tried again", async () => {
  test.setTimeout(240_000);
  let release!: () => void;
  const hold = new Promise<void>((done) => {
    release = done;
  });
  let held = false;
  let brokenFlag = "";
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-resume-fails",
    seed: (_agentDir, workspacePath) => {
      brokenFlag = join(workspacePath, "break-run-start");
      return installBrokenRunStartExtension(workspacePath, brokenFlag);
    },
    reply: () => {
      if (held) return { text: "Scripted reply" };
      held = true;
      return { tool: "list_threads", args: {}, hold };
    },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);
    const onPhone = () =>
      phone!.received
        .flatMap((message) =>
          isSnapshot(message) || isChange(message) ? message.content.threads : [],
        )
        .filter((thread) => thread.id === alphaId)
        .at(-1);
    const answer = async (id: string, type: "pause" | "resume") => {
      phone!.send(sendCommand(id, alphaId, { type }));
      return (await resultOf(phone!, id)).content;
    };
    const agentRequests = () => rig.server.requests.filter((request) => !isTitleRequest(request));

    phone.send(sendCommand("c1", alphaId, say("send", "phone work")));
    expect((await resultOf(phone, "c1")).content.ok).toBe(true);
    await expect.poll(() => agentRequests().length).toBe(1);
    expect(await answer("p1", "pause")).toEqual({ id: "p1", ok: true });
    release();
    await expect.poll(() => onPhone()?.pause).toBe("paused");

    await writeFile(brokenFlag, "");
    const failed = await answer("p2", "resume");
    expect(failed.ok).toBe(false);
    expect(failed.error).toBeTruthy();
    expect(agentRequests()).toHaveLength(1);
    await expect.poll(() => onPhone()?.pause).toBe("paused");
    expect(onPhone()!.pause_action).toBe("resume");
    // The failed run's event can arrive after the answer and must not end the pause.
    await window.waitForTimeout(1_000);
    expect(onPhone()!.pause).toBe("paused");
    expect(onPhone()!.pause_action).toBe("resume");

    await rm(brokenFlag);
    expect(await answer("p3", "resume")).toEqual({ id: "p3", ok: true });
    await expect.poll(() => agentRequests().length).toBe(2);
    await expect.poll(() => onPhone()?.status).toBe("idle");
    expect(agentRequests()).toHaveLength(2);
    const sent = JSON.stringify(agentRequests()[1]!.messages);
    expect(sent.split("Resumed after a pause.")).toHaveLength(2);
  } finally {
    release();
    await phone?.close();
    await rig.close();
  }
});

test("a phone archives a thread with the thread it started and is refused an unknown or archived thread", async () => {
  test.setTimeout(180_000);
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-archive",
    reply: () => ({ text: "ok" }),
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Parent thread");
    const parent = await selectedRef(window);
    const created = await createChild(harness, parent, "Role: implementer\nCHILD: hello");
    const child = childRef(await childOf(window, parent, String(created.details?.childSessionId)));
    const idOf = (ref: { workspaceId: string; sessionId: string }) =>
      `${ref.workspaceId}:${ref.sessionId}`;
    const archivedAt = async (ref: { workspaceId: string; sessionId: string }) =>
      (await getDesktopState(window)).workspaces
        .flatMap((workspace) => workspace.sessions)
        .find((session) => session.id === ref.sessionId)?.archivedAt;

    await clickSession(window, "Parent thread");
    const shown = await getDesktopState(window);
    expect(shown.activeView).toBe("threads");
    expect(shown.selectedSessionId).toBe(parent.sessionId);

    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);

    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((session) => session.id === child.sessionId)?.status,
      )
      .toBe("idle");
    expect(await archivedAt(child)).toBeUndefined();
    phone.send(sendCommand("c1", idOf(parent), { type: "archive" }));
    expect(await resultOf(phone, "c1")).toEqual({
      type: "command_result",
      content: { id: "c1", ok: true },
    });
    await expect.poll(() => archivedAt(parent)).toBeTruthy();
    await expect.poll(() => archivedAt(child)).toBeTruthy();
    await expect.poll(async () => (await getDesktopState(window)).activeView).toBe("new-thread");
    await expect(
      window.locator(".session-list .session-row").filter({ hasText: "Parent thread" }),
    ).toHaveCount(0);

    const removedIds = () =>
      new Set(
        phone!.received.flatMap((message) =>
          isChange(message) ? message.content.removed_threads : [],
        ),
      );
    await expect
      .poll(() => [idOf(parent), idOf(child)].every((id) => removedIds().has(id)))
      .toBe(true);

    phone.send(sendCommand("c2", idOf(parent), { type: "archive" }));
    phone.send(sendCommand("c3", "nope:nope", { type: "archive" }));
    await createNamedThread(window, "Second thread");
    const second = await selectedRef(window);
    phone.send(sendCommand("c4", idOf(second), { type: "archive" }));
    phone.send(sendCommand("c5", idOf(second), { type: "archive" }));
    const twice = [await resultOf(phone, "c4"), await resultOf(phone, "c5")].map(
      (result) => result.content,
    );
    expect(twice.filter((result) => result.ok)).toHaveLength(1);
    expect(twice.filter((result) => !result.ok).map((result) => result.error)).toEqual([
      expect.stringContaining("The thread is archived"),
    ]);
    await expect.poll(() => archivedAt(second)).toBeTruthy();
    await expect(window.getByTestId("new-thread-logo")).toBeVisible();
    await expect(
      window.locator(".chat-header__title").filter({ hasText: "Second thread" }),
    ).toHaveCount(0);
    expect(await getDesktopState(window)).toMatchObject({
      activeView: "new-thread",
      selectedWorkspaceId: second.workspaceId,
      selectedSessionId: "",
    });
    const archived = await resultOf(phone, "c2");
    expect(archived.content.ok).toBe(false);
    expect(archived.content.error).toContain("The thread is archived");
    const unknown = await resultOf(phone, "c3");
    expect(unknown.content.ok).toBe(false);
    expect(unknown.content.error).toContain("Unknown thread");
  } finally {
    await phone?.close();
    await rig.close();
  }
});

test("a phone archive of a thread that is still archiving is refused at once", async () => {
  test.setTimeout(180_000);
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-archiving",
    reply: () => ({ text: "ok" }),
  });
  const hook = (name: string): Promise<boolean> =>
    harness.electronApp.evaluate((_electron, hookName: string) => {
      const hooks = (
        globalThis as unknown as { __PI_APP_TEST_HOOKS: Record<string, () => unknown> }
      ).__PI_APP_TEST_HOOKS;
      return hooks[hookName]!() as never;
    }, name) as Promise<boolean>;
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Archiving thread");
    const thread = await selectedRef(window);
    const id = `${thread.workspaceId}:${thread.sessionId}`;
    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);

    await hook("holdSlowSteps");
    await window.evaluate((target) => {
      (globalThis as unknown as { archiving: Promise<unknown> }).archiving =
        globalThis.window.piApp.archiveSession(target);
    }, thread);
    await expect.poll(() => hook("slowStepHeld")).toBe(true);

    phone.send(sendCommand("c1", id, { type: "archive" }));
    const result = await Promise.race([
      resultOf(phone, "c1"),
      new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 2000)),
    ]);
    expect(result).not.toBe("timeout");
    if (result === "timeout") return;
    expect(result.content.ok).toBe(false);
    expect(result.content.error).toContain("The thread is archived");
    expect(await hook("slowStepHeld")).toBe(true);

    await hook("releaseSlowSteps");
    await window.evaluate(
      () => (globalThis as unknown as { archiving: Promise<unknown> }).archiving,
    );
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((session) => session.id === thread.sessionId)?.archivedAt,
      )
      .toBeTruthy();
  } finally {
    await hook("releaseSlowSteps").catch(() => undefined);
    await phone?.close();
    await rig.close();
  }
});

test("a phone message is sent while the thread's MCP card has an open row", async () => {
  test.setTimeout(180_000);
  const oauth = await startOAuthMcpServer();
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-mcp-card",
    seed: async (agentDir) => {
      await writeFile(
        join(agentDir, "mcp.json"),
        JSON.stringify({ mcpServers: { oauth: { url: oauth.url } } }),
      );
    },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    const row = window
      .getByTestId("transcript")
      .locator('[data-testid="mcp-card-row"][data-server-name="oauth"]');
    await expect(row).toHaveAttribute("data-state", "needs-auth", { timeout: 30_000 });

    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);
    phone.send(sendCommand("mc1", alphaId, say("send", "from my phone")));
    expect(await resultOf(phone, "mc1")).toEqual({
      type: "command_result",
      content: { id: "mc1", ok: true },
    });
    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("Scripted reply");
    await expect(row.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(row.getByRole("button", { name: "Skip" })).toBeVisible();
  } finally {
    await phone?.close();
    await rig.close();
    await oauth.close();
  }
});

test("a message from the phone is marked in the desktop transcript after a restart", async () => {
  test.setTimeout(240_000);
  const first = await launchPhoneApp({ workspaceName: "remote-api-mark" });
  let phone: InteractivePhone | undefined;
  let second: Awaited<ReturnType<typeof launchPhoneApp>> | undefined;
  try {
    const { rig, harness, window } = first;
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;

    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);
    phone.send(sendCommand("m1", alphaId, say("send", "from my phone")));
    expect((await resultOf(phone, "m1")).content.ok).toBe(true);
    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("Scripted reply");

    const composer = window.getByTestId("composer");
    await composer.fill("from my desk");
    await window.getByTestId("send").click();
    await expect(
      transcript.locator(".timeline-item--user", { hasText: "from my desk" }),
    ).toHaveCount(1);
    await expect(transcript).toContainText("Scripted reply");
    await expect.poll(() => rig.server.requests.length).toBeGreaterThanOrEqual(2);

    const expectMarks = async (page: Page) => {
      const transcriptOf = page.getByTestId("transcript");
      const phoneRow = transcriptOf.locator(".timeline-item--user", { hasText: "from my phone" });
      const deskRow = transcriptOf.locator(".timeline-item--user", { hasText: "from my desk" });
      await expect(phoneRow).toHaveCount(1);
      await expect(deskRow).toHaveCount(1);
      await expect(phoneRow.getByTestId("sent-from-phone")).toHaveText("Sent from phone");
      await expect(deskRow.getByTestId("sent-from-phone")).toHaveCount(0);
    };
    await expectMarks(window);

    await phone.close();
    phone = undefined;
    await rig.close();
    second = await launchPhoneApp({
      workspaceName: "remote-api-mark",
      userDataDir: first.userDataDir,
      workspacePath: first.workspacePath,
    });
    await clickSession(second.window, "Alpha");
    await expect(second.window.locator(".chat-header__title")).toHaveText("Alpha");
    await expectMarks(second.window);
  } finally {
    await phone?.close();
    await second?.rig.close();
    await first.rig.close().catch(() => undefined);
  }
});

/** Subscribes again and resolves with the new snapshot, which has the thread's queue and transcript. */
async function freshSnapshot(phone: InteractivePhone, thread: string): Promise<Snapshot> {
  const from = phone.received.length;
  const find = () =>
    phone.received
      .slice(from)
      .filter(isSnapshot)
      .find((message) => message.content.transcript?.thread === thread);
  phone.send({ type: "subscribe", content: { thread } });
  await expect.poll(() => find() !== undefined).toBe(true);
  return find()!;
}

test("queued messages keep their ids into the transcript and over a restart", async () => {
  test.setTimeout(240_000);
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = await launchPhoneApp({
    workspaceName: "remote-api-ids",
    reply: (request) =>
      userMessages(request).at(-1) === "start"
        ? { chunks: ["held", " reply"], pause }
        : { text: "Scripted reply" },
  });
  const phoneId = `m-${"a".repeat(32)}`;
  const texts = ["desk queued", "phone queued"];
  let phone: InteractivePhone | undefined;
  let second: Awaited<ReturnType<typeof startStopWorkRig>> | undefined;
  try {
    const { rig, harness, window } = first;
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    await turnOnPhoneAccess(window);
    const payload = await createRemotePairing(harness);
    const identity = newTestPhoneIdentity();
    phone = await startInteractivePhone({ payload, identity, pair: true });
    await allowAwaitingPhone(window);
    await freshSnapshot(phone, alphaId);

    const composer = window.getByTestId("composer");
    await composer.fill("start");
    await composer.press("Enter");
    await expect(window.getByTestId("transcript")).toContainText("held");
    await composer.fill("desk queued");
    await composer.press("Enter");
    await expect(window.getByTestId("queued-composer-message")).toHaveCount(1);
    phone.send(sendCommand(phoneId, alphaId, say("queue", "phone queued")));
    expect((await resultOf(phone, phoneId)).content.ok).toBe(true);
    await expect(window.getByTestId("queued-composer-message")).toHaveCount(2);

    const windowQueue = (await getDesktopState(window)).queuedComposerMessages.map(
      ({ id, text }) => ({ id, text }),
    );
    expect(windowQueue.map((message) => message.text)).toEqual(texts);
    const ids = windowQueue.map((message) => message.id);
    expect(ids[0]).toMatch(/^m-[0-9a-f]{32}$/);
    expect(ids[1]).toBe(phoneId);
    const phoneQueue = (await freshSnapshot(phone, alphaId)).content.queue ?? [];
    expect(phoneQueue.map(({ id, text }) => ({ id, text }))).toEqual(windowQueue);

    const windowIds = async (page: Page) =>
      ((await getSelectedTranscript(page))?.transcript ?? []).flatMap((item) =>
        item.kind === "message" && item.role === "user" && texts.includes(item.text)
          ? [item.messageId]
          : [],
      );
    const phoneIds = (snapshot: Snapshot) =>
      snapshot.content
        .transcript!.entries.filter((entry) => texts.includes(entry.text))
        .map((entry) => entry.message_id);

    release();
    await expect
      .poll(() => rig.server.requests.some((r) => userMessages(r).includes("phone queued")))
      .toBe(true);
    await expect
      .poll(async () =>
        (await getDesktopState(window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === alpha.sessionRef.sessionId),
      )
      .toMatchObject({ status: "idle" });
    expect((await getDesktopState(window)).queuedComposerMessages).toEqual([]);
    expect(await windowIds(window)).toEqual(ids);
    const after = await freshSnapshot(phone, alphaId);
    expect(after.content.queue ?? []).toEqual([]);
    expect(phoneIds(after)).toEqual(ids);

    await phone.close();
    phone = undefined;
    await rig.close();
    // The same profile and relay, so the phone stays paired.
    second = await startStopWorkRig({
      workspacePath: first.workspacePath,
      userDataDir: first.userDataDir,
      reply: () => ({ text: "Scripted reply" }),
    });
    await clickSession(second.window, "Alpha");
    await expect(second.window.locator(".chat-header__title")).toHaveText("Alpha");
    await expect.poll(() => windowIds(second!.window)).toEqual(ids);
    phone = await startInteractivePhone({ payload, identity, pair: false });
    await freshSnapshot(phone, alphaId);
    phone.send(sendCommand(phoneId, alphaId, say("queue", "phone queued")));
    expect((await resultOf(phone, phoneId)).content.ok).toBe(true);
    const restarted = await freshSnapshot(phone, alphaId);
    expect(restarted.content.queue ?? []).toEqual([]);
    expect(phoneIds(restarted)).toEqual(ids);
    expect(await windowIds(second.window)).toEqual(ids);
    expect(second.server.requests).toHaveLength(0);
  } finally {
    release();
    await phone?.close();
    await second?.close();
    await first.rig.close().catch(() => undefined);
  }
});

test("a phone start answers while pi is held, shows its setup, then gets its reply under the same id", async () => {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir();
  const gate = join(userDataDir, "start-gate");
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-start",
    userDataDir,
    envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: gate },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const alphaId = (await threadContext(window, "Alpha")).sessionRef.sessionId;
    const expectWindowOnAlpha = async () => {
      await expect(window.locator(".chat-header__title")).toHaveText("Alpha");
      expect((await getDesktopState(window)).selectedSessionId).toBe(alphaId);
    };
    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    const first = (await phone.next(isSnapshot)) as Snapshot;
    const project = first.content.projects[0]!.id;

    await writeFile(gate, "");
    phone.send({
      type: "start_thread",
      content: { id: "s1", project, environment: "local", kind: "spec", text: "Say hello" },
    } as Message);
    const result = (await phone.next(
      (message) => message.type === "command_result" && message.content.id === "s1",
    )) as Extract<Message, { type: "command_result" }>;
    expect(result.content.ok).toBe(true);
    const thread = result.content.thread!;
    expect(thread).toBeTruthy();
    const listedAs = (message: Message, status: string) =>
      (isSnapshot(message) || isChange(message)) &&
      (message.content.threads ?? []).some(
        (entry) => entry.id === thread && entry.title === "New thread" && entry.status === status,
      );
    await phone.next((message) => listedAs(message, "running"));
    await expectWindowOnAlpha();

    phone.send({ type: "subscribe", content: { thread } });
    const held = (await phone.next(
      (message) => isSnapshot(message) && message.content.transcript?.thread === thread,
    )) as Snapshot;
    const entries = held.content.transcript!.entries;
    expect(entries[0]).toMatchObject({ kind: "user", text: "Say hello" });
    expect(entries.slice(1).every((entry) => entry.kind === "tool")).toBe(true);
    const startingPi = (message: Message) =>
      (isSnapshot(message) || isChange(message)) &&
      message.content.transcript?.thread === thread &&
      message.content.transcript.entries.some(
        (entry) => entry.text === "Starting pi" && entry.streaming,
      );
    if (!startingPi(held)) await phone.next(startingPi);
    await expectWindowOnAlpha();

    await rm(gate);
    await phone.next(
      (message) =>
        (isSnapshot(message) || isChange(message)) &&
        message.content.transcript?.thread === thread &&
        message.content.transcript.entries.some(
          (entry) => entry.kind === "assistant" && entry.text === "Scripted reply",
        ),
      90_000,
    );
    await phone.next((message) => listedAs(message, "idle"), 90_000);
    expect(phone.received.filter((message) => message.type === "subscribe")).toEqual([]);
    await expectWindowOnAlpha();
  } finally {
    await rm(gate, { force: true });
    await phone?.close();
    await rig.close();
  }
});

type RecordedPush = { readonly channel: string; readonly payload: unknown };
interface PushRecordGlobals {
  __piFullPushes?: RecordedPush[];
}

/** Records every state and transcript push to the only window, with its payload. */
async function recordWindowPushes(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(({ BrowserWindow }) => {
    const g = globalThis as unknown as PushRecordGlobals;
    const log: RecordedPush[] = [];
    g.__piFullPushes = log;
    const contents = BrowserWindow.getAllWindows()[0]!.webContents;
    const original = contents.send.bind(contents) as (channel: string, ...args: unknown[]) => void;
    (contents as unknown as { send: typeof original }).send = (channel, ...args) => {
      if (channel === "pi-gui:state-changed" || channel === "pi-gui:selected-transcript-changed") {
        log.push({ channel, payload: structuredClone(args[0]) });
      }
      original(channel, ...args);
    };
  });
}

test("a queued message with an image leaves the queue when it is delivered", async () => {
  test.setTimeout(240_000);
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-delivery",
    reply: (request) =>
      userMessages(request).at(-1) === "start"
        ? { chunks: ["held", " reply"], pause }
        : { text: "Scripted reply" },
  });
  let phone: InteractivePhone | undefined;
  const text = "look at this";
  try {
    await createNamedThread(window, "Alpha");
    const alpha = await threadContext(window, "Alpha");
    const alphaId = `${alpha.sessionRef.workspaceId}:${alpha.sessionRef.sessionId}`;
    phone = await pairInteractive(harness, window);
    await freshSnapshot(phone, alphaId);

    const composer = window.getByTestId("composer");
    await composer.fill("start");
    await composer.press("Enter");
    await expect(window.getByTestId("transcript")).toContainText("held");
    await composer.fill(text);
    await pasteTinyPng(window, "queued.png");
    await expect(window.locator(".composer-attachment")).toHaveCount(1);
    await composer.press("Enter");
    await expect(window.getByTestId("queued-composer-message")).toHaveCount(1);
    await expect
      .poll(async () => (await freshSnapshot(phone!, alphaId)).content.queue?.map((q) => q.text))
      .toEqual([text]);

    let state: DesktopAppState = await getDesktopState(window);
    let transcript: SelectedTranscriptRecord | null = await getSelectedTranscript(window);
    await recordWindowPushes(harness);
    const phoneFrom = phone.received.length;

    release();
    await expect
      .poll(() => rig.server.requests.some((r) => JSON.stringify(userMessages(r)).includes(text)))
      .toBe(true);
    await expect
      .poll(async () =>
        (await getDesktopState(window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === alpha.sessionRef.sessionId),
      )
      .toMatchObject({ status: "idle" });
    expect((await getDesktopState(window)).queuedComposerMessages).toEqual([]);
    const rows = ((await getSelectedTranscript(window))?.transcript ?? []).flatMap((item) =>
      item.kind === "message" && item.role === "user" && item.text === text ? [item] : [],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.attachments).toHaveLength(1);
    await expect
      .poll(async () => (await freshSnapshot(phone!, alphaId)).content.queue ?? [])
      .toEqual([]);

    const pushes = await harness.electronApp.evaluate(() => [
      ...((globalThis as unknown as PushRecordGlobals).__piFullPushes ?? []),
    ]);
    expect(pushes.length).toBeGreaterThan(0);
    const overlaps: string[] = [];
    const inTranscript = () =>
      transcript?.transcript.some(
        (item) => item.kind === "message" && item.role === "user" && item.text === text,
      ) === true;
    for (const [index, push] of pushes.entries()) {
      if (push.channel === "pi-gui:state-changed") {
        const sent = push.payload as PiDesktopStatePush;
        state = sent.kind === "full" ? sent.state : applyDesktopStateDelta(state, sent.delta);
      } else {
        const payload = push.payload as Parameters<typeof applySelectedTranscriptPatch>[1] &
          SelectedTranscriptRecord;
        if (!payload || "transcript" in payload) transcript = payload;
        else {
          const next = applySelectedTranscriptPatch(transcript, payload);
          expect(next, "a transcript patch that does not fit").toBeDefined();
          transcript = next!;
        }
      }
      if (inTranscript() && state.queuedComposerMessages.some((m) => m.text === text)) {
        overlaps.push(`window push ${index}`);
      }
    }
    expect(inTranscript()).toBe(true);

    let queue: readonly { text: string }[] = [];
    let entries: { kind: string; text: string }[] = [];
    for (const [index, message] of phone.received.entries()) {
      if (message.type === "state_snapshot") {
        queue = message.content.queue ?? [];
        entries = message.content.transcript?.entries ?? [];
      } else if (message.type === "state_change") {
        queue = message.content.queue ?? queue;
        const page = message.content.transcript;
        if (page) entries = [...entries.slice(0, page.start), ...page.entries];
      } else continue;
      if (
        index >= phoneFrom &&
        entries.some((entry) => entry.kind === "user" && entry.text === text) &&
        queue.some((queued) => queued.text === text)
      ) {
        overlaps.push(`phone message ${index}`);
      }
    }
    expect(entries.filter((entry) => entry.text === text)).toHaveLength(1);
    expect(overlaps).toEqual([]);
  } finally {
    release();
    await phone?.close();
    await rig.close();
  }
});

test("A phone with the thread open drops the old branch", async () => {
  test.setTimeout(180_000);
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-branch-switch",
    reply: (request) => ({ text: `answer to ${userMessages(request).at(-1)}` }),
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Main");
    const composer = window.getByTestId("composer");
    for (const text of ["one", "two"]) {
      await composer.fill(text);
      await composer.press("Enter");
      await expect(window.getByTestId("transcript")).toContainText(`answer to ${text}`);
      await expect
        .poll(async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((workspace) => workspace.sessions)
            .every((session) => session.status === "idle"),
        )
        .toBe(true);
    }
    const main = await threadContext(window, "Main");
    const thread = `${main.sessionRef.workspaceId}:${main.sessionRef.sessionId}`;

    phone = await pairInteractive(harness, window);
    const from = phone.received.length;
    phone.send({ type: "subscribe", content: { thread } });
    // The phone's copy: a snapshot's page, then every change, which replaces from `start` on.
    const copy = () => {
      let entries: string[] = [];
      let first = 0;
      for (const message of phone!.received.slice(from)) {
        if (!isSnapshot(message) && !isChange(message)) continue;
        const page = message.content.transcript;
        if (page?.thread !== thread) continue;
        if (isSnapshot(message)) first = page.start;
        entries = [
          ...entries.slice(0, page.start - first),
          ...page.entries.map((entry) => entry.text),
        ];
      }
      return entries;
    };
    await expect.poll(copy).toEqual(["one", "answer to one", "two", "answer to two"]);

    await window.keyboard.press("Escape");
    await clickSession(window, "Main");
    await composer.fill("/tree");
    await composer.press("Enter");
    const modal = window.getByTestId("tree-modal");
    await modal.locator(".tree-row__content", { hasText: "answer to one" }).click();
    await modal.getByRole("button", { name: "Continue" }).click();
    await modal.getByRole("button", { name: "No summary" }).click();
    await modal.getByRole("button", { name: "Switch branch" }).click();
    await expect(modal).toHaveCount(0);

    await expect.poll(copy).toEqual(["one", "answer to one"]);
    // A later read of the session file must not bring the old branch back.
    await window.waitForTimeout(1_000);
    expect(copy()).toEqual(["one", "answer to one"]);
  } finally {
    await phone?.close();
    await rig.close();
  }
});

test("the phone lists and picks models of projects the desktop has not opened", async () => {
  test.setTimeout(180_000);
  const second = await makeWorkspace("remote-api-models-b");
  const third = await makeWorkspace("remote-api-models-c");
  const { rig, harness, window } = await launchPhoneApp({
    workspaceName: "remote-api-models-a",
    extraWorkspaces: [second, third],
    seed: async (agentDir) => {
      const modelsPath = join(agentDir, "models.json");
      const models = JSON.parse(await readFile(modelsPath, "utf8")) as {
        providers: { "scripted-test": { models: { id: string }[] } };
      };
      const scripted = models.providers["scripted-test"];
      scripted.models.push({ ...scripted.models[0], id: "scripted-two" });
      await writeFile(modelsPath, JSON.stringify(models));
      const settingsPath = join(agentDir, "settings.json");
      const settings = JSON.parse(await readFile(settingsPath, "utf8")) as {
        enabledModels: string[];
      };
      settings.enabledModels.push("scripted-test/scripted-two");
      await writeFile(settingsPath, JSON.stringify(settings));
      await seedLongSessionFixture(agentDir, second, {
        title: "In B",
        pairs: 1,
        replayable: { provider: "scripted-test", model: "scripted" },
      });
    },
  });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Alpha");
    const shown = await getDesktopState(window);
    const workspaceNamed = (name: string) =>
      shown.workspaces.find((workspace) => workspace.path.includes(name))!;
    const b = workspaceNamed("remote-api-models-b");
    const c = workspaceNamed("remote-api-models-c");
    const bThread = `${b.id}:${b.sessions[0]!.id}`;
    expect(shown.runtimeByWorkspace[b.id]).toBeUndefined();
    expect(shown.runtimeByWorkspace[c.id]).toBeUndefined();

    phone = await pairInteractive(harness, window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next(isSnapshot);

    phone.send({ type: "thread_model_options_request", content: { thread: bThread } });
    const threadOptions = (await phone.next(
      (message) => message.type === "thread_model_options",
    )) as Extract<Message, { type: "thread_model_options" }>;
    phone.send({ type: "new_thread_options_request", content: { project: c.id } });
    const newOptions = (await phone.next(
      (message) => message.type === "new_thread_options",
    )) as Extract<Message, { type: "new_thread_options" }>;
    for (const options of [threadOptions, newOptions]) {
      expect(options.content.models?.map((model) => model.model).sort()).toEqual([
        "scripted",
        "scripted-two",
      ]);
    }

    phone.send(
      sendCommand("m1", bThread, {
        type: "set_model",
        content: { provider: "scripted-test", model: "scripted-two" },
      }),
    );
    expect((await resultOf(phone, "m1")).content).toEqual({ id: "m1", ok: true });
    phone.send({
      type: "start_thread",
      content: {
        id: "s1",
        project: c.id,
        environment: "local",
        kind: "spec",
        text: "start in C",
        model: { provider: "scripted-test", model: "scripted-two" },
      },
    } as Message);
    const started = await phone.next(
      (message) => message.type === "command_result" && message.content.id === "s1",
    );
    expect(started).toMatchObject({ content: { id: "s1", ok: true } });
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces.find((workspace) => workspace.id === b.id)!.sessions[0]!.config
          ?.modelId;
      })
      .toBe("scripted-two");
    const after = await getDesktopState(window);
    expect(after.selectedWorkspaceId).toBe(shown.selectedWorkspaceId);
    expect(after.selectedSessionId).toBe(shown.selectedSessionId);
    await expect(window.locator(".chat-header__title")).toHaveText("Alpha");
  } finally {
    await phone?.close();
    await rig.close();
  }
});
