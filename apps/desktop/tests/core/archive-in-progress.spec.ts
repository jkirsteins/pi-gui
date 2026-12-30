import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { desktopIpc } from "../../contracts/ipc";
import type { DesktopAppState } from "../../contracts/desktop-state";
import {
  createNamedThread,
  getDesktopState,
  makeUserDataDir,
  makeWorkspace,
  slowMainIpc,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  allowAwaitingPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  openSecondWindow,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
  type InteractivePhone,
} from "../helpers/remote-bridge";
import { type ScriptedChatRequest, type ScriptedReply } from "../helpers/scripted-openai-server";
import {
  childOf,
  childRef,
  createChild,
  endsWithToolResult,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
} from "../helpers/stop-work-rig";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

const APPROVE = "APPROVE";
const QUESTION = "Approve the plan?";

const APPROVAL_EXTENSION = `
export default function approval(pi) {
  pi.registerTool({
    name: "approve_plan",
    label: "Approve plan",
    description: "Ask the user to approve the plan",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const approved = await ctx.ui.confirm(${JSON.stringify(QUESTION)}, "Summary", { signal });
      return { content: [{ type: "text", text: approved ? "approved" : "not approved" }], details: {} };
    },
  });
}
`;

function reply(request: ScriptedChatRequest): ScriptedReply {
  if (userMessages(request).at(-1) === APPROVE && !endsWithToolResult(request)) {
    return { tool: "approve_plan", args: {} };
  }
  return { text: "Done." };
}

async function launch(name: string, options: { phone: boolean }) {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(name);
  await writeProjectExtension(workspacePath, "approval.ts", APPROVAL_EXTENSION);
  if (options.phone) {
    const relay = await startLocalRelay();
    await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  }
  return startStopWorkRig({ workspacePath, userDataDir, reply });
}

function callHook<T>(harness: DesktopHarness, name: string, ...args: unknown[]): Promise<T> {
  return harness.electronApp.evaluate(
    (_electron, call) => {
      const hooks = (
        globalThis as unknown as {
          __PI_APP_TEST_HOOKS: Record<string, (...args: unknown[]) => unknown>;
        }
      ).__PI_APP_TEST_HOOKS;
      return hooks[call.name]!(...call.args) as never;
    },
    { name, args },
  ) as Promise<T>;
}

const idOf = (ref: SessionRef) => `${ref.workspaceId}:${ref.sessionId}`;

/** "Alpha" with a thread named "Worker" that it started, both idle. */
async function createAlphaWithWorker(harness: DesktopHarness, window: Page) {
  await createNamedThread(window, "Alpha");
  const alpha = await selectedRef(window);
  const created = await createChild(harness, alpha, "Role: implementer\nDo the work.");
  const worker = childRef(await childOf(window, alpha, String(created.details?.childSessionId)));
  await window.evaluate(
    (target) => globalThis.window.piApp.renameSession(target, "Worker"),
    worker,
  );
  // The worker's report runs "Alpha" once; both are idle afterwards.
  await expect
    .poll(async () => (await sessionOf(window, worker))?.status, { timeout: 30_000 })
    .toBe("idle");
  await expect
    .poll(async () => (await sessionOf(window, alpha))?.status, { timeout: 30_000 })
    .toBe("idle");
  return { alpha, worker };
}

const listedRow = (window: Page, title: string) =>
  window.locator(".session-list:not(.session-list--archived) .session-row").filter({
    has: window.locator(".session-row__title", { hasText: title }),
  });

/** Accepts the confirm question in the page and records when. */
async function acceptConfirmInPage(window: Page): Promise<void> {
  await window.evaluate(() => {
    const scope = globalThis as unknown as { acceptedAt?: number };
    globalThis.window.confirm = () => {
      scope.acceptedAt = performance.now();
      return true;
    };
  });
}

async function archiveAlphaRow(window: Page): Promise<void> {
  await acceptConfirmInPage(window);
  const row = listedRow(window, "Alpha");
  await row.hover();
  await row.getByLabel("Archive Alpha").click();
}

/** Records on every frame whether an "Alpha" row is outside the Archived group. */
async function watchAlphaRow(window: Page): Promise<void> {
  await window.evaluate(() => {
    const frames: { at: number; listed: boolean }[] = [];
    (globalThis as unknown as { frames_: typeof frames }).frames_ = frames;
    const tick = () => {
      const listed = [...document.querySelectorAll(".session-row")].some(
        (row) =>
          !row.closest(".session-list--archived") &&
          row.querySelector(".session-row__title")?.textContent === "Alpha",
      );
      frames.push({ at: performance.now(), listed });
      requestAnimationFrame(tick);
    };
    tick();
  });
}

const watched = (window: Page) =>
  window.evaluate(() => {
    const scope = globalThis as unknown as {
      frames_: { at: number; listed: boolean }[];
      acceptedAt?: number;
    };
    const gone = scope.frames_.findIndex((frame) => !frame.listed);
    return {
      goneAfterAccept:
        gone < 0 || scope.acceptedAt === undefined
          ? undefined
          : scope.frames_[gone]!.at - scope.acceptedAt,
      cameBack: gone >= 0 && scope.frames_.slice(gone).some((frame) => frame.listed),
    };
  });

async function expectInArchivedGroup(window: Page): Promise<void> {
  await window.locator(".archived-thread-group__toggle").click();
  await expect(
    window.locator(".session-list--archived .session-row").filter({ hasText: "Alpha" }),
  ).toBeVisible();
}

test("a thread with an open card stays gone while its archive runs", async () => {
  test.setTimeout(180_000);
  const rig = await launch("archive-in-progress-card", { phone: false });
  const { harness, window } = rig;
  try {
    await createNamedThread(window, "Keep me");
    await createNamedThread(window, "Alpha");
    const alpha = await selectedRef(window);
    await window.getByTestId("composer").fill(APPROVE);
    await window.getByTestId("send").click();
    await expect(window.getByRole("region", { name: QUESTION })).toBeVisible({ timeout: 30_000 });

    const second = await openSecondWindow(harness);
    await expect(listedRow(second, "Keep me")).toHaveCount(1);
    await expect(listedRow(second, "Alpha")).toHaveCount(1);
    await watchAlphaRow(window);
    await watchAlphaRow(second);
    await slowMainIpc(harness, { channels: [desktopIpc.archiveSession], delayMs: 2_000 });
    await callHook(harness, "holdSlowSteps");

    await archiveAlphaRow(window);
    await expect.poll(() => callHook<boolean>(harness, "slowStepHeld")).toBe(true);
    expect((await watched(window)).goneAfterAccept).toBeLessThanOrEqual(150);
    await expect(listedRow(second, "Alpha")).toHaveCount(0);

    await callHook(harness, "releaseSlowSteps");
    await expect.poll(async () => (await sessionOf(window, alpha))?.archivedAt).toBeTruthy();
    await expectInArchivedGroup(window);
    await expectInArchivedGroup(second);
    expect((await watched(window)).cameBack).toBe(false);
    expect((await watched(second)).cameBack).toBe(false);
  } finally {
    await callHook(harness, "releaseSlowSteps").catch(() => undefined);
    await rig.close();
  }
});

type Snapshot = Extract<Message, { type: "state_snapshot" }>;
type Change = Extract<Message, { type: "state_change" }>;
const isSnapshot = (message: Message): message is Snapshot => message.type === "state_snapshot";
const isChange = (message: Message): message is Change => message.type === "state_change";

const listedByMessage = (message: Message): string[] =>
  isSnapshot(message) || isChange(message)
    ? (message.content.threads ?? []).map((thread) => thread.id)
    : [];

/** The thread ids the phone lists after all of `messages`. */
function listedOnPhone(messages: readonly Message[]): Set<string> {
  let listed = new Set<string>();
  for (const message of messages) {
    if (isSnapshot(message)) listed = new Set(listedByMessage(message));
    else if (isChange(message)) {
      for (const id of message.content.removed_threads ?? []) listed.delete(id);
      for (const id of listedByMessage(message)) listed.add(id);
    }
  }
  return listed;
}

const removedOnPhone = (messages: readonly Message[]) =>
  new Set(
    messages.flatMap((message) =>
      isChange(message) ? (message.content.removed_threads ?? []) : [],
    ),
  );

async function pairPhone(harness: DesktopHarness, window: Page) {
  await turnOnPhoneAccess(window);
  const payload = await createRemotePairing(harness);
  const identity = newTestPhoneIdentity();
  const phone = await startInteractivePhone({ payload, identity, pair: true });
  await allowAwaitingPhone(window);
  return { phone, payload, identity };
}

async function subscribe(phone: InteractivePhone): Promise<Snapshot> {
  phone.send({ type: "subscribe", content: {} });
  return (await phone.next(isSnapshot)) as Snapshot;
}

const startArchiveFromPage = (window: Page, target: SessionRef) =>
  window.evaluate((ref) => {
    (globalThis as unknown as { archiving: Promise<unknown> }).archiving =
      globalThis.window.piApp.archiveSession(ref);
  }, target);

const archiveReturned = (window: Page) =>
  window.evaluate(
    () => (globalThis as unknown as { archiving: Promise<unknown> }).archiving,
  ) as Promise<DesktopAppState>;

test("the phone does not list a thread whose archive runs", async () => {
  test.setTimeout(180_000);
  const rig = await launch("archive-in-progress-phone", { phone: true });
  const { harness, window } = rig;
  let phone: InteractivePhone | undefined;
  try {
    const { alpha, worker } = await createAlphaWithWorker(harness, window);
    const ids = [idOf(alpha), idOf(worker)];
    const paired = await pairPhone(harness, window);
    phone = paired.phone;
    await subscribe(phone);
    expect([...listedOnPhone(phone.received)]).toEqual(expect.arrayContaining(ids));

    await callHook(harness, "holdSlowSteps");
    await startArchiveFromPage(window, alpha);
    await expect.poll(() => callHook<boolean>(harness, "slowStepHeld")).toBe(true);
    const first = phone;
    await expect.poll(() => ids.every((id) => removedOnPhone(first.received).has(id))).toBe(true);
    const afterRemoval = first.received.length;

    await first.close();
    phone = await startInteractivePhone({
      payload: paired.payload,
      identity: paired.identity,
      pair: false,
    });
    const again = await subscribe(phone);
    expect(await callHook<boolean>(harness, "slowStepHeld")).toBe(true);
    expect(again.content.threads.map((thread) => thread.id)).not.toContain(ids[0]);
    expect(again.content.threads.map((thread) => thread.id)).not.toContain(ids[1]);

    await callHook(harness, "releaseSlowSteps");
    const returned = await archiveReturned(window);
    const sessions = returned.workspaces.flatMap((workspace) => workspace.sessions);
    for (const ref of [alpha, worker]) {
      const session = sessions.find((candidate) => candidate.id === ref.sessionId);
      expect(session?.archivedAt).toBeTruthy();
      expect(session?.archivePending).toBeUndefined();
    }
    await window.waitForTimeout(1_000);
    const later = [...first.received.slice(afterRemoval), ...phone.received];
    expect(later.flatMap(listedByMessage).filter((id) => ids.includes(id))).toEqual([]);
  } finally {
    await callHook(harness, "releaseSlowSteps").catch(() => undefined);
    await phone?.close();
    await rig.close();
  }
});

test("a failed archive lists the threads that are not archived again", async () => {
  test.setTimeout(180_000);
  const rig = await launch("archive-in-progress-failure", { phone: true });
  const { harness, window } = rig;
  let phone: InteractivePhone | undefined;
  try {
    const { alpha, worker } = await createAlphaWithWorker(harness, window);
    const ids = [idOf(alpha), idOf(worker)];
    const second = await openSecondWindow(harness);
    await expect(listedRow(second, "Alpha")).toHaveCount(1);
    phone = (await pairPhone(harness, window)).phone;
    const connected = phone;
    await subscribe(connected);
    expect([...listedOnPhone(connected.received)]).toEqual(expect.arrayContaining(ids));

    await callHook(harness, "failArchive", alpha.sessionId, "forced archive failure");
    await callHook(harness, "holdSlowSteps");
    await archiveAlphaRow(window);
    await expect.poll(() => callHook<boolean>(harness, "slowStepHeld")).toBe(true);
    await expect(listedRow(window, "Alpha")).toHaveCount(0);
    await expect(listedRow(second, "Alpha")).toHaveCount(0);
    await expect.poll(() => listedOnPhone(connected.received).has(ids[0]!)).toBe(false);
    await callHook(harness, "releaseSlowSteps");

    await expect(listedRow(window, "Alpha")).toHaveCount(1);
    await expect(listedRow(second, "Alpha")).toHaveCount(1);
    await expect.poll(() => listedOnPhone(connected.received).has(ids[0]!)).toBe(true);
    await expect.poll(async () => (await sessionOf(window, worker))?.archivedAt).toBeTruthy();
    await expect(listedRow(window, "Worker")).toHaveCount(0);
    await expect(listedRow(second, "Worker")).toHaveCount(0);
    expect(listedOnPhone(connected.received).has(ids[1]!)).toBe(false);

    const alert = listedRow(window, "Alpha").locator(
      "xpath=following-sibling::*[1][@role='alert']",
    );
    await expect(alert).toContainText("forced archive failure");
    const state = await getDesktopState(window);
    expect(
      state.workspaces
        .flatMap((workspace) => workspace.sessions)
        .filter((session) => session.archivePending),
    ).toEqual([]);
  } finally {
    await callHook(harness, "releaseSlowSteps").catch(() => undefined);
    await phone?.close();
    await rig.close();
  }
});
