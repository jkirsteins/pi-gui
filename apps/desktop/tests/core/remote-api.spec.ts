import { expect, test, type Page } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  createRemotePairing,
  newTestPhoneIdentity,
  openPhoneAccessRow,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  writeUiState,
  type InteractivePhone,
} from "../helpers/remote-bridge";
import { threadContext, threadUpdate } from "../helpers/state-push-log";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

type Snapshot = Extract<Message, { type: "state_snapshot" }>;
type Change = Extract<Message, { type: "state_change" }>;

const isSnapshot = (message: Message): message is Snapshot => message.type === "state_snapshot";
const isChange = (message: Message): message is Change => message.type === "state_change";
const seqOf = (message: Message): number | undefined =>
  isSnapshot(message) || isChange(message) ? message.content.seq : undefined;

async function turnOn(window: Page): Promise<void> {
  const { toggle, row } = await openPhoneAccessRow(window);
  await toggle.click();
  await expect(row.locator(".settings-row__description")).toHaveText("Status: Connected to relay", {
    timeout: 15_000,
  });
  await window.keyboard.press("Escape");
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

async function launchPhoneApp(options: { workspaceName: string }) {
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(options.workspaceName);
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const harness = await launchDesktop(userDataDir, {
    testMode: "background",
    initialWorkspaces: [workspacePath],
  });
  const window = await harness.firstWindow();
  return { harness, window };
}

async function pairInteractive(harness: DesktopHarness, window: Page): Promise<InteractivePhone> {
  await turnOn(window);
  const payload = await createRemotePairing(harness);
  return startInteractivePhone({ payload, identity: newTestPhoneIdentity(), pair: true });
}

async function archiveThread(window: Page, title: string): Promise<void> {
  const context = await threadContext(window, title);
  await window.evaluate(
    (target) => globalThis.window.piApp!.archiveSession(target),
    context.sessionRef,
  );
}

test("a paired phone gets the thread list and live numbered changes", async () => {
  test.setTimeout(180_000);
  const { harness, window } = await launchPhoneApp({ workspaceName: "remote-api-list" });
  let phone: InteractivePhone | undefined;
  try {
    await createNamedThread(window, "Gamma");
    await createNamedThread(window, "Beta");
    await createNamedThread(window, "[Build] TASK-7: Alpha");
    await archiveThread(window, "Gamma");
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
    await harness.close();
  }
});
