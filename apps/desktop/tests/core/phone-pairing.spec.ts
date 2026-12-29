import { createServer } from "node:net";
import { access, copyFile, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  emitTestSessionEvent,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  allowAwaitingPhone,
  bridgeProcesses,
  buildTestPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  type TestPhoneIdentity,
  openPhoneAccessRow,
  openSecondWindow,
  pairingSecretOf,
  pendingPairingSecrets,
  readPairingCode,
  RELAY_WITHOUT_HANDOVER,
  remotePhonesFile,
  remoteBridge,
  remoteIdentity,
  roomIdOf,
  startInteractivePhone,
  startLocalRelay,
  startTestPhone,
  stopStartedRelays,
  waitForPresence,
  watchRoom,
  writeUiState,
} from "../helpers/remote-bridge";
import type { PiDesktopApi } from "../../contracts/ipc";
import { threadContext, threadUpdate } from "../helpers/state-push-log";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

const RELAY_ERROR = "Use a wss:// relay URL. ws:// works only for this Mac.";
const UNREACHABLE = "Can't reach the relay. Check the relay URL.";
const UNREADABLE = "Saved phones can't be read. Repair or remove remote-phones.json.";

async function expectStatus(window: Page, text: string, timeout: number): Promise<void> {
  const { row } = await openPhoneAccessRow(window);
  await expect(row.locator(".settings-row__description")).toHaveText(`Status: ${text}`, {
    timeout,
  });
}

async function launch(
  userDataDir: string,
  options: { env?: Record<string, string>; workspacePath?: string } = {},
): Promise<{ harness: DesktopHarness; window: Page }> {
  const harness = await launchDesktop(userDataDir, {
    testMode: "background",
    ...(options.env ? { envOverrides: options.env } : {}),
    ...(options.workspacePath ? { initialWorkspaces: [options.workspacePath] } : {}),
  });
  return { harness, window: await harness.firstWindow() };
}

async function profileWithRelay(): Promise<{ userDataDir: string; relayUrl: string }> {
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  await writeUiState(userDataDir, {
    version: 19,
    phoneAccessEnabled: true,
    remoteRelayUrl: relay.url,
  });
  return { userDataDir, relayUrl: relay.url };
}

async function openConnected(window: Page): Promise<void> {
  await expectStatus(window, "Connected to relay", 15_000);
}

async function bridgeConnected(harness: DesktopHarness): Promise<void> {
  await expect
    .poll(async () => (await remoteBridge(harness)).status, { timeout: 15_000 })
    .toBe("connected");
}

function phoneRow(window: Page, name: string) {
  return window.locator(".settings-row", { hasText: name }).filter({
    has: window.getByRole("button", { name: "Revoke" }),
  });
}

test("a pairing code shows its payload and expiry and works once", async () => {
  test.setTimeout(240_000);
  await buildTestPhone();
  const { userDataDir } = await profileWithRelay();
  const { harness, window } = await launch(userDataDir, {
    env: { PI_APP_TEST_PAIRING_TTL_MS: "15000" },
  });
  try {
    await openConnected(window);
    await window.getByRole("button", { name: "Pair a phone" }).click();
    await expect(window.getByRole("img", { name: "Pairing code" })).toBeVisible();
    await expect(window.getByText(/^Expires in 0:1\d$/)).toBeVisible();
    const code = await readPairingCode(window);
    expect(code.startsWith("PIR:")).toBe(true);

    const firstIdentity = newTestPhoneIdentity();
    const first = await startTestPhone({
      payload: code,
      identity: firstIdentity,
      pair: true,
      timeoutMs: 4_000,
    });
    const dialog = window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(dialog).toContainText("Unnamed phone");
    await expect(window.getByRole("img", { name: "Pairing code" })).toHaveCount(0);
    expect((await first.done).stdout).not.toContain("PHONE_OK");
    const second = await startTestPhone({
      payload: code,
      identity: newTestPhoneIdentity(),
      pair: true,
      timeoutMs: 8_000,
    });
    expect((await second.done).stdout).toContain("PHONE_FAIL relay closed 4446 not admitted");
    await dialog.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const firstAgain = await startTestPhone({
      payload: code,
      identity: firstIdentity,
      timeoutMs: 15_000,
    });
    expect((await firstAgain.done).stdout).toContain("PHONE_FAIL relay closed 4447 not paired");
    await expect(window.getByText("No phone paired")).toBeVisible();

    await window.getByRole("button", { name: "Pair a phone" }).click();
    const before = await readPairingCode(window);
    await window.waitForTimeout(16_000);
    await expect(window.getByText("This code expired.")).toBeVisible();
    await expect(window.getByRole("img", { name: "Pairing code" })).toHaveCount(0);
    const late = await startTestPhone({
      payload: before,
      identity: newTestPhoneIdentity(),
      pair: true,
      timeoutMs: 8_000,
    });
    expect((await late.done).stdout).toContain("PHONE_FAIL relay closed 4446 not admitted");
  } finally {
    await harness.close();
  }
});

test("a new phone gets access only after the user allows it, also across a restart", async () => {
  test.setTimeout(240_000);
  const NAME = "Ana's iPhone" + "\u{1F4F1}".repeat(52);
  const { userDataDir } = await profileWithRelay();
  const identity = newTestPhoneIdentity();
  let session = await launch(userDataDir);
  try {
    await openConnected(session.window);
    const payload = await createRemotePairing(session.harness);
    const phone = await startTestPhone({
      payload,
      identity,
      pair: true,
      name: NAME,
      timeoutMs: 4_000,
    });
    const dialog = session.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toContainText(NAME, { timeout: 15_000 });
    expect((await phone.done).stdout).not.toContain("PHONE_OK");
    await session.harness.close();

    session = await launch(userDataDir);
    await bridgeConnected(session.harness);
    const again = await startTestPhone({ payload, identity, timeoutMs: 4_000 });
    await expect(session.window.getByRole("dialog", { name: "Allow this phone?" })).toContainText(
      NAME,
      { timeout: 15_000 },
    );
    expect((await again.done).stdout).not.toContain("PHONE_OK");

    await allowAwaitingPhone(session.window);
    const allowed = await startTestPhone({ payload, identity, timeoutMs: 20_000 });
    expect(await allowed.result).toMatch(/^PHONE_OK .*state_snapshot/);
    await allowed.done;
    const today = await session.window.evaluate(() => new Date().toLocaleDateString());
    await openPhoneAccessRow(session.window);
    await expect(session.window.getByText(NAME)).toBeVisible();
    await expect(session.window.getByText(`Paired ${today}`)).toBeVisible();
    await session.harness.close();

    session = await launch(userDataDir);
    await openConnected(session.window);
    await expect(session.window.getByText(NAME)).toBeVisible();
    await expect(session.window.getByRole("dialog")).toHaveCount(0);
    const last = await startTestPhone({ payload, identity, timeoutMs: 20_000 });
    expect(await last.result).toMatch(/^PHONE_OK /);
    await last.done;
  } finally {
    await session.harness.close();
  }
});

test("settings shows the paired phone and revoke cuts it off for good", async () => {
  test.setTimeout(240_000);
  const { userDataDir } = await profileWithRelay();
  const workspacePath = await makeWorkspace("phone-pairing-revoke");
  const identity = newTestPhoneIdentity();
  let session = await launch(userDataDir, { workspacePath });
  try {
    await openConnected(session.window);
    await createNamedThread(session.window, "Beta");
    const payload = await createRemotePairing(session.harness);
    let phone = await startInteractivePhone({
      payload,
      identity,
      pair: true,
      name: "Work phone",
    });
    await allowAwaitingPhone(session.window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next((message) => message.type === "state_snapshot");
    await openPhoneAccessRow(session.window);
    await expect(phoneRow(session.window, "Work phone")).toContainText("Connected");

    await phone.close();
    await expect(phoneRow(session.window, "Work phone")).toContainText("Last seen", {
      timeout: 15_000,
    });
    await expect(phoneRow(session.window, "Work phone")).not.toContainText("Connected");

    phone = await startInteractivePhone({ payload, identity, pair: false });
    phone.send({ type: "subscribe", content: {} });
    await phone.next((message) => message.type === "state_snapshot");
    const count = phone.received.length;
    await phoneRow(session.window, "Work phone").getByRole("button", { name: "Revoke" }).click();
    const beta = await threadContext(session.window, "Beta");
    await emitTestSessionEvent(session.harness, threadUpdate(beta, { title: "Beta renamed" }));
    await expect(session.window.getByText("No phone paired")).toBeVisible({ timeout: 10_000 });
    expect(
      await Promise.race([
        phone.failure,
        new Promise<string>((resolve) => setTimeout(() => resolve("timeout"), 10_000)),
      ]),
    ).toBe("PHONE_FAIL relay closed 4410 dropped");
    expect(phone.received.length).toBe(count);
    await phone.close();
    await session.harness.close();

    session = await launch(userDataDir, { workspacePath });
    await openConnected(session.window);
    await expect(session.window.getByText("No phone paired")).toBeVisible();
    const refused = await startTestPhone({ payload, identity, timeoutMs: 15_000 });
    expect((await refused.done).stdout).toContain("PHONE_FAIL relay closed 4447 not paired");
  } finally {
    await session.harness.close();
  }
});

test("allowing a new phone replaces the paired phone, and declining removes both", async () => {
  test.setTimeout(240_000);
  const { userDataDir } = await profileWithRelay();
  const { harness, window } = await launch(userDataDir);
  const replaces = (name: string) =>
    `It replaces "${name}". "${name}" loses access even if you decline, and must pair again.`;
  const notPaired = async (payload: string, identity: TestPhoneIdentity) => {
    const phone = await startTestPhone({ payload, identity, timeoutMs: 15_000 });
    expect((await phone.done).stdout).toContain("PHONE_FAIL relay closed 4447 not paired");
  };
  try {
    await openConnected(window);
    const a = newTestPhoneIdentity();
    const b = newTestPhoneIdentity();
    const c = newTestPhoneIdentity();
    const d = newTestPhoneIdentity();
    const payloadA = await createRemotePairing(harness);
    const pairA = await startTestPhone({
      payload: payloadA,
      identity: a,
      pair: true,
      name: "Phone A",
    });
    await allowAwaitingPhone(window);
    expect(await pairA.result).toMatch(/^PHONE_OK /);
    await pairA.done;

    const payloadB = await createRemotePairing(harness);
    const pairB = await startTestPhone({
      payload: payloadB,
      identity: b,
      pair: true,
      name: "Phone B",
      timeoutMs: 4_000,
    });
    const dialog = window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toContainText("Phone B", { timeout: 15_000 });
    await expect(dialog).toContainText(replaces("Phone A"));
    await pairB.done;
    await dialog.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await openPhoneAccessRow(window);
    await expect(window.getByText("No phone paired")).toBeVisible();
    await notPaired(payloadA, a);
    await notPaired(payloadB, b);

    const payloadC = await createRemotePairing(harness);
    const pairC = await startTestPhone({
      payload: payloadC,
      identity: c,
      pair: true,
      name: "Phone C",
      timeoutMs: 30_000,
    });
    await allowAwaitingPhone(window);
    await pairC.done;
    await expect(window.getByRole("dialog")).toHaveCount(0);
    const cAgain = await startTestPhone({ payload: payloadC, identity: c, timeoutMs: 15_000 });
    expect(await cAgain.result).toMatch(/^PHONE_OK /);
    await cAgain.done;

    const payloadD = await createRemotePairing(harness);
    const pairD = await startTestPhone({
      payload: payloadD,
      identity: d,
      pair: true,
      name: "Phone D",
      timeoutMs: 30_000,
    });
    await expect(dialog).toContainText("Phone D", { timeout: 15_000 });
    await expect(dialog).toContainText(replaces("Phone C"));
    await allowAwaitingPhone(window);
    await pairD.done;
    const dAgain = await startTestPhone({ payload: payloadD, identity: d, timeoutMs: 15_000 });
    expect(await dAgain.result).toMatch(/^PHONE_OK /);
    await dAgain.done;
    await openPhoneAccessRow(window);
    await expect(window.getByText("Phone D", { exact: true })).toBeVisible();
    await expect(window.getByText("Phone C", { exact: true })).toHaveCount(0);
    await notPaired(payloadC, c);
  } finally {
    await harness.close();
  }
});

test("the relay url can be changed and an unreachable relay is shown", async () => {
  test.setTimeout(240_000);
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  let session = await launch(userDataDir);
  const field = (window: Page) => window.getByRole("textbox", { name: "Relay URL" });
  const save = async (window: Page, url: string) => {
    await field(window).fill(url);
    await window.getByRole("button", { name: "Save relay URL" }).click();
  };
  const watchers: { close(): void }[] = [];
  try {
    await openPhoneAccessRow(session.window);
    await expect(field(session.window)).toHaveValue("wss://pi-relay.kirsteins.me");
    for (const bad of ["http://relay.example", "ws://relay.example"]) {
      await save(session.window, bad);
      await expect(session.window.getByText(RELAY_ERROR)).toBeVisible();
      expect((await remoteBridge(session.harness)).relayUrl).toBe("wss://pi-relay.kirsteins.me");
      await field(session.window).fill("x");
      await expect(session.window.getByText(RELAY_ERROR)).toBeVisible();
    }

    const long = `wss://${Array(4)
      .fill(`${"a".repeat(42)}\u00e9`)
      .join(".")}`;
    await save(session.window, long);
    await expect(session.window.getByText("The relay URL is too long.")).toBeVisible();
    expect((await remoteBridge(session.harness)).relayUrl).toBe("wss://pi-relay.kirsteins.me");

    const closed = await new Promise<number>((resolve) => {
      const server = createServer();
      server.listen(0, "127.0.0.1", () => {
        const { port } = server.address() as { port: number };
        server.close(() => resolve(port));
      });
    });
    await save(session.window, `ws://127.0.0.1:${closed}`);
    const { toggle } = await openPhoneAccessRow(session.window);
    await toggle.click();
    await expectStatus(session.window, UNREACHABLE, 15_000);

    await save(session.window, ` ${relay.url}? `);
    await expectStatus(session.window, "Connected to relay", 15_000);
    const identity = await remoteIdentity(session.harness);
    const watcher = await watchRoom(session.harness, relay.url, roomIdOf(identity!.relayKey));
    watchers.push(watcher);
    await waitForPresence(watcher, "online", 10_000);
    await session.harness.close();

    session = await launch(userDataDir);
    await openPhoneAccessRow(session.window);
    await expect(field(session.window)).toHaveValue(relay.url);
    await expectStatus(session.window, "Connected to relay", 15_000);
  } finally {
    watchers.forEach((watcher) => watcher.close());
    await session.harness.close();
  }
});

test("a saved phones file that cannot be read is never overwritten", async () => {
  test.setTimeout(300_000);
  const { userDataDir } = await profileWithRelay();
  const file = join(userDataDir, "remote-phones.json");
  const backup = `${file}.bak`;
  const remoteFiles = async () =>
    (await readdir(userDataDir)).filter((name) => name.startsWith("remote-phones.json"));
  let session = await launch(userDataDir);
  await session.harness.close();

  const expectUnreadable = async (bytes: Buffer) => {
    await writeFile(file, bytes);
    session = await launch(userDataDir);
    await expectStatus(session.window, UNREADABLE, 10_000);
    expect(await bridgeProcesses(session.harness)).toEqual([]);
    await session.harness.close();
    expect((await readFile(file)).equals(bytes)).toBe(true);
  };

  const cutOff = Buffer.from('{"version":1,"saved":');
  await writeFile(file, cutOff);
  session = await launch(userDataDir);
  try {
    await expectStatus(session.window, UNREADABLE, 10_000);
    expect(await bridgeProcesses(session.harness)).toEqual([]);
    await expect(session.window.getByRole("button", { name: "Pair a phone" })).toHaveCount(0);
    const { toggle } = await openPhoneAccessRow(session.window);
    await toggle.click();
    await expectStatus(session.window, "Off", 10_000);
    await toggle.click();
    await expectStatus(session.window, UNREADABLE, 10_000);
    await session.harness.close();
    expect((await readFile(file)).equals(cutOff)).toBe(true);
    expect(await remoteFiles()).toEqual(["remote-phones.json"]);

    await expectUnreadable(Buffer.from('{"version":2,"saved":{}}'));
    await expectUnreadable(Buffer.from('{"version":1,"saved":{"registry":{}}}'));

    await rm(file);
    session = await launch(userDataDir);
    await openConnected(session.window);
    const identity = newTestPhoneIdentity();
    const payload = await createRemotePairing(session.harness);
    const phone = await startTestPhone({ payload, identity, pair: true, name: "P" });
    await allowAwaitingPhone(session.window);
    expect(await phone.result).toMatch(/^PHONE_OK /);
    await phone.done;
    await session.harness.close();

    await copyFile(file, backup);
    await writeFile(file, cutOff);
    const backupBytes = await readFile(backup);
    session = await launch(userDataDir);
    await expectStatus(session.window, UNREADABLE, 10_000);
    expect(await bridgeProcesses(session.harness)).toEqual([]);
    await session.harness.close();
    expect((await readFile(file)).equals(cutOff)).toBe(true);
    expect((await readFile(backup)).equals(backupBytes)).toBe(true);

    await rm(file);
    session = await launch(userDataDir);
    await openConnected(session.window);
    await expect(session.window.getByText("No phone paired")).toBeVisible();
    const refused = await startTestPhone({ payload, identity, timeoutMs: 15_000 });
    expect((await refused.done).stdout).toContain("PHONE_FAIL handshake: Refused");
    await session.harness.close();
    await expect(access(file)).rejects.toThrow();

    await writeFile(backup, '{"version":1,"saved":');
    session = await launch(userDataDir);
    await openConnected(session.window);
    const qPayload = await createRemotePairing(session.harness);
    const q = await startTestPhone({
      payload: qPayload,
      identity: newTestPhoneIdentity(),
      pair: true,
      name: "Phone Q",
      timeoutMs: 10_000,
    });
    await expect(session.window.getByRole("dialog", { name: "Allow this phone?" })).toContainText(
      "Phone Q",
      { timeout: 15_000 },
    );
    expect((await remotePhonesFile(userDataDir)).saved.awaiting?.name).toBe("Phone Q");
    await q.done;
  } finally {
    await session.harness.close();
  }
});

test("a newly paired phone takes over the room and a revoked phone is dropped at once", async () => {
  test.setTimeout(240_000);
  const { userDataDir } = await profileWithRelay();
  const { harness, window } = await launch(userDataDir);
  let phoneA: Awaited<ReturnType<typeof startInteractivePhone>> | undefined;
  let phoneB: Awaited<ReturnType<typeof startInteractivePhone>> | undefined;
  try {
    await openConnected(window);
    phoneA = await startInteractivePhone({
      payload: await createRemotePairing(harness),
      identity: newTestPhoneIdentity(),
      pair: true,
      name: "Phone A",
    });
    await allowAwaitingPhone(window);
    phoneA.send({ type: "subscribe", content: {} });
    await phoneA.next((message) => message.type === "state_snapshot");

    await openPhoneAccessRow(window);
    await window.getByRole("button", { name: "Pair a phone" }).click();
    const code = await readPairingCode(window);
    phoneB = await startInteractivePhone({
      payload: code,
      identity: newTestPhoneIdentity(),
      pair: true,
      name: "Phone B",
    });
    expect(
      await Promise.race([
        phoneA.failure,
        new Promise<string>((resolve) => setTimeout(() => resolve("timeout"), 10_000)),
      ]),
    ).toBe("PHONE_FAIL relay closed 4403 another phone connected");
    const dialog = window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toContainText("Phone B", { timeout: 15_000 });
    await allowAwaitingPhone(window);
    phoneB.send({ type: "subscribe", content: {} });
    await phoneB.next((message) => message.type === "state_snapshot");
    await openPhoneAccessRow(window);
    await expect(phoneRow(window, "Phone B")).toContainText("Connected");

    const clicked = Date.now();
    await phoneRow(window, "Phone B").getByRole("button", { name: "Revoke" }).click();
    expect(
      await Promise.race([
        phoneB.failure,
        new Promise<string>((resolve) => setTimeout(() => resolve("timeout"), 5_000)),
      ]),
    ).toBe("PHONE_FAIL relay closed 4410 dropped");
    expect(Date.now() - clicked).toBeLessThan(5_000);
    await expect(window.getByText("No phone paired")).toBeVisible({ timeout: 10_000 });
  } finally {
    await phoneA?.close();
    await phoneB?.close();
    await harness.close();
  }
});

async function pairAndLeave(
  session: { harness: DesktopHarness; window: Page },
  identity: TestPhoneIdentity,
  name: string,
): Promise<string> {
  const payload = await createRemotePairing(session.harness);
  const phone = await startInteractivePhone({ payload, identity, pair: true, name });
  await allowAwaitingPhone(session.window);
  phone.send({ type: "subscribe", content: {} });
  await phone.next((message) => message.type === "state_snapshot");
  await openPhoneAccessRow(session.window);
  await expect(phoneRow(session.window, name)).toContainText("Connected");
  await phone.close();
  await expect(phoneRow(session.window, name)).toContainText("Last seen", { timeout: 15_000 });
  return payload;
}

async function unpairedPhone(payload: string, identity: TestPhoneIdentity): Promise<string> {
  const phone = await startTestPhone({ payload, identity, unpair: true, timeoutMs: 15_000 });
  return (await phone.done).stdout;
}

test("a phone that unpairs while the desktop is connected disappears from settings at once", async () => {
  test.setTimeout(240_000);
  const { userDataDir } = await profileWithRelay();
  const identity = newTestPhoneIdentity();
  const session = await launch(userDataDir);
  try {
    await openConnected(session.window);
    const payload = await pairAndLeave(session, identity, "Phone A");
    expect(await unpairedPhone(payload, identity)).toContain(
      "PHONE_FAIL relay closed 4410 dropped",
    );
    await expect(session.window.getByText("No phone paired")).toBeVisible({ timeout: 5_000 });
    await expect
      .poll(async () => {
        const saved = (await remotePhonesFile(userDataDir)).saved;
        return [saved.phone, saved.awaiting];
      })
      .toEqual([undefined, undefined]);
    const refused = await startTestPhone({ payload, identity, timeoutMs: 15_000 });
    expect((await refused.done).stdout).toContain("PHONE_FAIL relay closed 4447 not paired");
  } finally {
    await session.harness.close();
  }
});

test("a phone that unpairs while the desktop is offline is forgotten on the next start", async () => {
  test.setTimeout(240_000);
  const { userDataDir } = await profileWithRelay();
  const identity = newTestPhoneIdentity();
  let session = await launch(userDataDir);
  try {
    await openConnected(session.window);
    const payload = await pairAndLeave(session, identity, "Phone A");
    await session.harness.close();
    expect(await unpairedPhone(payload, identity)).toContain(
      "PHONE_FAIL relay closed 4410 dropped",
    );
    session = await launch(userDataDir);
    await openConnected(session.window);
    await expect(session.window.getByText("No phone paired")).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => {
        const saved = (await remotePhonesFile(userDataDir)).saved;
        return [saved.phone, saved.awaiting];
      })
      .toEqual([undefined, undefined]);
  } finally {
    await session.harness.close();
  }
});

test("a relay without handover support shows out of date and still pairs when the room is free", async () => {
  test.setTimeout(240_000);
  const relay = await startLocalRelay({ dir: RELAY_WITHOUT_HANDOVER });
  const userDataDir = await makeUserDataDir();
  await writeUiState(userDataDir, {
    version: 19,
    phoneAccessEnabled: true,
    remoteRelayUrl: relay.url,
  });
  const { harness, window } = await launch(userDataDir);
  try {
    await expectStatus(
      window,
      "Relay out of date. A new phone can pair only while no other phone is connected.",
      15_000,
    );
    await expect(window.getByRole("button", { name: "Pair a phone" })).toBeVisible();
    const identity = newTestPhoneIdentity();
    const payload = await createRemotePairing(harness);
    const pairing = await startTestPhone({
      payload,
      identity,
      pair: true,
      name: "Old relay phone",
      timeoutMs: 30_000,
    });
    await allowAwaitingPhone(window);
    await pairing.done;
    const again = await startTestPhone({ payload, identity, timeoutMs: 20_000 });
    expect(await again.result).toMatch(/^PHONE_OK .*state_snapshot/);
    await again.done;
  } finally {
    await harness.close();
  }
});

test("a pairing code works only while its panel is on screen", async () => {
  test.setTimeout(300_000);
  await buildTestPhone();
  const { userDataDir } = await profileWithRelay();
  let session = await launch(userDataDir);
  let phoneA: Awaited<ReturnType<typeof startInteractivePhone>> | undefined;
  const pairButton = (page: Page) => page.getByRole("button", { name: "Pair a phone" });
  const goneFromFile = async (payload: string) => {
    const secret = pairingSecretOf(payload);
    await expect
      .poll(async () => (await pendingPairingSecrets(userDataDir)).includes(secret), {
        timeout: 10_000,
      })
      .toBe(false);
  };
  const tryCode = (payload: string, timeoutMs: number) =>
    startTestPhone({
      payload,
      identity: newTestPhoneIdentity(),
      pair: true,
      timeoutMs,
    }).then((phone) => phone.done);
  const expectRefusedAtRelay = async (payload: string) => {
    await goneFromFile(payload);
    expect((await tryCode(payload, 8_000)).stdout).toContain(
      "PHONE_FAIL relay closed 4403 another phone connected",
    );
  };
  try {
    await openConnected(session.window);
    const { window, harness } = session;
    phoneA = await startInteractivePhone({
      payload: await createRemotePairing(harness),
      identity: newTestPhoneIdentity(),
      pair: true,
      name: "Phone A",
    });
    await allowAwaitingPhone(window);
    phoneA.send({ type: "subscribe", content: {} });
    await phoneA.next((message) => message.type === "state_snapshot");

    await openPhoneAccessRow(window);
    await pairButton(window).click();
    const c1 = await readPairingCode(window);
    await window.getByRole("button", { name: "Close", exact: true }).click();
    await expect(window.getByRole("img", { name: "Pairing code" })).toHaveCount(0);
    await expectRefusedAtRelay(c1);

    await pairButton(window).click();
    const c2 = await readPairingCode(window);
    await pairButton(window).click();
    await expect.poll(() => readPairingCode(window)).not.toBe(c2);
    const c3 = await readPairingCode(window);
    await expectRefusedAtRelay(c2);
    expect(await pendingPairingSecrets(userDataDir)).toContain(pairingSecretOf(c3));

    await window.getByRole("button", { name: "Back to app" }).click();
    await expect(window.getByTestId("settings-surface")).toHaveCount(0);
    await expectRefusedAtRelay(c3);

    const second = await openSecondWindow(harness);
    await openPhoneAccessRow(second);
    await pairButton(second).click();
    const c4 = await readPairingCode(second);
    expect(await pendingPairingSecrets(userDataDir)).toContain(pairingSecretOf(c4));
    await second.close();
    await expectRefusedAtRelay(c4);

    expect(
      await Promise.race([
        phoneA.failure,
        new Promise<string>((resolve) => setTimeout(() => resolve("none"), 2_000)),
      ]),
    ).toBe("none");
    phoneA.send({ type: "subscribe", content: {} });
    await phoneA.next((message) => message.type === "state_snapshot");
    await phoneA.close();
    phoneA = undefined;

    for (const code of [c1, c2, c3, c4]) {
      expect((await tryCode(code, 8_000)).stdout).toContain(
        "PHONE_FAIL relay closed 4446 not admitted",
      );
    }

    await openPhoneAccessRow(window);
    await pairButton(window).click();
    const c5 = await readPairingCode(window);
    const identityW = newTestPhoneIdentity();
    const phoneW = await startTestPhone({
      payload: c5,
      identity: identityW,
      pair: true,
      name: "Phone W",
      timeoutMs: 4_000,
    });
    await expect(window.getByRole("img", { name: "Pairing code" })).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(window.getByRole("dialog", { name: "Allow this phone?" })).toContainText(
      "Phone W",
    );
    await phoneW.done;
    await allowAwaitingPhone(window);
    const connect = async () => {
      const again = await startTestPhone({ payload: c5, identity: identityW, timeoutMs: 20_000 });
      expect(await again.result).toMatch(/^PHONE_OK /);
      await again.done;
    };
    await connect();

    const r = await createRemotePairing(harness);
    await expect
      .poll(async () => (await pendingPairingSecrets(userDataDir)).includes(pairingSecretOf(r)))
      .toBe(true);
    await harness.close();
    expect(await pendingPairingSecrets(userDataDir)).toContain(pairingSecretOf(r));

    session = await launch(userDataDir);
    await openConnected(session.window);
    await goneFromFile(r);
    expect((await tryCode(r, 8_000)).stdout).toContain("PHONE_FAIL relay closed 4446 not admitted");
    await connect();
  } finally {
    await phoneA?.close();
    await session.harness.close();
  }
});

test("a window that reloads while a code is being made cancels that code", async () => {
  test.setTimeout(120_000);
  const { userDataDir } = await profileWithRelay();
  const { harness, window } = await launch(userDataDir);
  let paused: number | undefined;
  try {
    await openConnected(window);
    const { pid } = await remoteBridge(harness);
    if (pid === undefined) throw new Error("The bridge does not run");
    process.kill(pid, "SIGSTOP");
    paused = pid;
    const pair = window.getByRole("button", { name: "Pair a phone" });
    await pair.click();
    await expect(pair).toBeDisabled();
    await window.reload({ waitUntil: "domcontentloaded" });
    process.kill(pid, "SIGCONT");
    paused = undefined;
    const code = await createRemotePairing(harness);
    await openPhoneAccessRow(window);
    await expect(window.getByRole("img", { name: "Pairing code" })).toHaveCount(0);
    await expect
      .poll(() => pendingPairingSecrets(userDataDir), { timeout: 10_000 })
      .toEqual([pairingSecretOf(code)]);
  } finally {
    if (paused !== undefined) process.kill(paused, "SIGCONT");
    await harness.close();
  }
});

test("main refuses an invalid pairing code id", async () => {
  const { harness, window } = await launch(await makeUserDataDir());
  try {
    const cancel = (id: unknown) =>
      window.evaluate(
        (value) =>
          (window as unknown as { piApp: PiDesktopApi }).piApp.cancelPhonePairing(value as string),
        id,
      );
    for (const id of ["bad", "A".repeat(21), "A".repeat(23), "A".repeat(21) + "+", 22]) {
      await expect(cancel(id)).rejects.toThrow("id must be a pairing code id");
    }
    await expect(cancel("A".repeat(22))).resolves.toBeUndefined();
  } finally {
    await harness.close();
  }
});
