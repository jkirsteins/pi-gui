import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
  type PiAppWindow,
} from "../helpers/electron-app";
import {
  DEFAULT_RELAY_URL,
  bridgeProcesses,
  allowAwaitingPhone,
  createRemotePairing,
  isAlive,
  newTestPhoneIdentity,
  openPhoneAccessRow,
  remoteBridge,
  remoteIdentity,
  roomIdOf,
  runTestPhone,
  simulateResume,
  startLocalRelay,
  stopStartedRelays,
  startTestPhone,
  waitForPresence,
  watchRoom,
  writeUiState,
  type LocalRelay,
} from "../helpers/remote-bridge";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

async function statusText(window: Page): Promise<string> {
  const { row } = await openPhoneAccessRow(window);
  return (await row.locator(".settings-row__description").textContent()) ?? "";
}

async function expectStatus(window: Page, text: string, timeout: number): Promise<void> {
  const { row } = await openPhoneAccessRow(window);
  await expect(row.locator(".settings-row__description")).toHaveText(`Status: ${text}`, {
    timeout,
  });
}

async function launchWithRelay(
  userDataDir: string,
  extra: { agentDir?: string; workspacePath?: string } = {},
): Promise<{ harness: DesktopHarness; window: Page }> {
  const harness = await launchDesktop(userDataDir, {
    testMode: "background",
    ...(extra.agentDir ? { agentDir: extra.agentDir, scrubProviderEnv: true } : {}),
    ...(extra.workspacePath ? { initialWorkspaces: [extra.workspacePath] } : {}),
  });
  return { harness, window: await harness.firstWindow() };
}

async function connectedRoom(harness: DesktopHarness): Promise<string> {
  const identity = await remoteIdentity(harness);
  expect(identity).toBeDefined();
  return roomIdOf(identity!.relayKey);
}

async function turnOn(window: Page): Promise<void> {
  const { toggle } = await openPhoneAccessRow(window);
  await toggle.click();
  await expectStatus(window, "Connected to relay", 15_000);
}

/** Pairs a Rust test phone and returns its identity and the payload used. */
async function pairTestPhone(harness: DesktopHarness, window: Page) {
  const identity = newTestPhoneIdentity();
  const payload = await createRemotePairing(harness);
  const phone = await startTestPhone({ payload, identity, pair: true });
  await allowAwaitingPhone(window);
  const run = await phone.done;
  expect(run.stdout, run.stderr).toContain("PHONE_OK");
  expect(run.code).toBe(0);
  return { identity, payload };
}

test("turning phone access on and off starts and ends the bridge", async () => {
  test.setTimeout(180_000);
  for (const uiState of [undefined, { version: 19, sidebarCollapsed: true }]) {
    const userDataDir = await makeUserDataDir();
    if (uiState) await writeUiState(userDataDir, uiState);
    const { harness, window } = await launchWithRelay(userDataDir);
    try {
      const { toggle } = await openPhoneAccessRow(window);
      await expect(toggle).not.toBeChecked();
      await expectStatus(window, "Off", 5_000);
      expect(await bridgeProcesses(harness)).toEqual([]);
      expect((await remoteBridge(harness)).relayUrl).toBe(DEFAULT_RELAY_URL);
    } finally {
      await harness.close();
    }
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const { harness, window } = await launchWithRelay(userDataDir);
  const watchers: { close(): void }[] = [];
  try {
    await turnOn(window);
    const mainPid = await harness.electronApp.evaluate(() => process.pid);
    const bridges = await bridgeProcesses(harness);
    expect(bridges).toHaveLength(1);
    expect(bridges[0]!.type).toBe("Utility");
    expect(bridges[0]!.pid).not.toBe(mainPid);
    const pid = bridges[0]!.pid;

    const watcher = await watchRoom(harness, relay.url, await connectedRoom(harness));
    watchers.push(watcher);
    await waitForPresence(watcher, "online", 5_000);

    const { toggle } = await openPhoneAccessRow(window);
    await toggle.click();
    await expectStatus(window, "Off", 5_000);
    await expect.poll(() => isAlive(pid), { timeout: 5_000 }).toBe(false);
    await waitForPresence(watcher, "offline", 5_000);
    expect(await bridgeProcesses(harness)).toEqual([]);
  } finally {
    watchers.forEach((watcher) => watcher.close());
    await harness.close();
  }
});

test("the bridge comes back in the same room after a restart", async () => {
  test.setTimeout(180_000);
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  let room: string;
  let keys: { noiseKey: string; relayKey: string };
  {
    const { harness, window } = await launchWithRelay(userDataDir);
    try {
      await turnOn(window);
      const identity = await remoteIdentity(harness);
      expect(identity).toBeDefined();
      keys = identity!;
      room = roomIdOf(keys.relayKey);
    } finally {
      await harness.close();
    }
  }

  const { harness, window } = await launchWithRelay(userDataDir);
  const watchers: { close(): void }[] = [];
  try {
    await expectStatus(window, "Connected to relay", 15_000);
    const watcher = await watchRoom(harness, relay.url, room);
    watchers.push(watcher);
    await waitForPresence(watcher, "online", 5_000);
    expect((await remoteIdentity(harness))!.relayKey).toBe(keys.relayKey);

    const uiState = JSON.parse(await readFile(join(userDataDir, "ui-state.json"), "utf8")) as {
      phoneAccessEnabled?: boolean;
    };
    expect(uiState.phoneAccessEnabled).toBe(true);

    const file = await readFile(join(userDataDir, "remote-identity"));
    expect(file.subarray(0, 3).toString("latin1")).toBe("v10");
    for (const key of [keys.noiseKey, keys.relayKey]) {
      const raw = Buffer.from(key, "base64url");
      for (const form of [
        raw,
        Buffer.from(raw.toString("hex")),
        Buffer.from(raw.toString("base64")),
        Buffer.from(raw.toString("base64url")),
      ]) {
        expect(file.includes(form)).toBe(false);
      }
    }
  } finally {
    watchers.forEach((watcher) => watcher.close());
    await harness.close();
  }
});

test("a Rust test phone pairs and gets an encrypted answer", async () => {
  test.setTimeout(180_000);
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const { harness, window } = await launchWithRelay(userDataDir);
  try {
    await turnOn(window);
    const identity = newTestPhoneIdentity();
    const payload = await createRemotePairing(harness);

    const first = await startTestPhone({ payload, identity, pair: true, holdMs: 10_000 });
    await allowAwaitingPhone(window);
    const line = await first.result;
    expect(line).toMatch(/^PHONE_OK /);
    expect(JSON.parse(line.slice("PHONE_OK ".length))).toEqual({
      type: "state_snapshot",
      content: { seq: 1, projects: [], threads: [] },
    });
    await expect.poll(async () => (await remoteBridge(harness)).phoneConnected).toBe(true);
    first.kill();
    await first.done;

    const second = await runTestPhone({ payload, identity });
    expect(second.stdout, second.stderr).toMatch(/PHONE_OK /);
    expect(second.code).toBe(0);
  } finally {
    await harness.close();
  }
});

test("the bridge reconnects after network loss, a relay restart and wake", async () => {
  test.setTimeout(240_000);
  let relay: LocalRelay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const { harness, window } = await launchWithRelay(userDataDir);
  let frozen = false;
  const watchers: { close(): void }[] = [];
  try {
    await turnOn(window);
    const phone = await pairTestPhone(harness, window);

    // Network loss: the relay's processes stop answering, then resume.
    process.kill(-relay.pgid, "SIGSTOP");
    frozen = true;
    await new Promise((resolve) => setTimeout(resolve, 25_000));
    expect(await statusText(window)).toBe("Status: Reconnecting");
    process.kill(-relay.pgid, "SIGCONT");
    frozen = false;
    await expectStatus(window, "Connected to relay", 45_000);

    // Relay redeploy: stop it and start it again on the same port and state folder.
    const { port, persistDir } = relay;
    await relay.stop({ keep: true });
    await expectStatus(window, "Reconnecting", 30_000);
    relay = await startLocalRelay({ port, persistDir });
    await expectStatus(window, "Connected to relay", 45_000);
    const again = await runTestPhone({ payload: phone.payload, identity: phone.identity });
    expect(again.stdout, again.stderr).toMatch(/PHONE_OK /);

    // Wake from sleep: main's resume handler opens a new connection at once.
    const watcher = await watchRoom(harness, relay.url, await connectedRoom(harness));
    watchers.push(watcher);
    await waitForPresence(watcher, "online", 5_000);
    await simulateResume(harness);
    await waitForPresence(watcher, "online", 3_000);
    await expectStatus(window, "Connected to relay", 5_000);
  } finally {
    if (frozen) process.kill(-relay.pgid, "SIGCONT");
    watchers.forEach((watcher) => watcher.close());
    await harness.close();
  }
});

test("a killed bridge shows Stopped unexpectedly and the switch recovers it", async () => {
  test.setTimeout(240_000);
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("remote-bridge-crash");
  const model = await startScriptedOpenAiServer(() => ({ text: "Scripted reply" }));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const { harness, window } = await launchWithRelay(userDataDir, { agentDir, workspacePath });
  try {
    await turnOn(window);
    const phone = await pairTestPhone(harness, window);

    const [bridge] = await bridgeProcesses(harness);
    expect(bridge).toBeDefined();
    process.kill(bridge!.pid, "SIGKILL");
    await expectStatus(window, "Stopped unexpectedly", 5_000);
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    expect(await bridgeProcesses(harness)).toEqual([]);
    expect(await statusText(window)).toBe("Status: Stopped unexpectedly");

    // The app keeps working: a thread still reaches the model and shows its reply.
    await window.keyboard.press("Escape");
    await expect(window.getByTestId("settings-surface")).toHaveCount(0);
    await createNamedThread(window, "Still working");
    await window.getByTestId("composer").fill("hello");
    await window.getByTestId("send").click();
    await expect(window.getByTestId("transcript")).toContainText("Scripted reply", {
      timeout: 30_000,
    });

    // The switch off and on again starts a new bridge with the same identity and registry.
    const { toggle } = await openPhoneAccessRow(window);
    await toggle.click();
    await expectStatus(window, "Off", 5_000);
    await toggle.click();
    await expectStatus(window, "Connected to relay", 15_000);
    const again = await runTestPhone({ payload: phone.payload, identity: phone.identity });
    expect(again.stdout, again.stderr).toMatch(/PHONE_OK /);
  } finally {
    await harness.close();
    await model.close();
  }
});

test("phone access stays off while saved settings cannot be written", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  await writeUiState(userDataDir, {
    version: 19,
    phoneAccessEnabled: true,
    remoteRelayUrl: "ws://127.0.0.1:9",
  });
  await mkdir(join(userDataDir, "attachments"), { recursive: true });
  await writeFile(join(userDataDir, "attachments", "probe.json"), "{");
  const { harness, window } = await launchWithRelay(userDataDir);
  try {
    const { toggle, row } = await openPhoneAccessRow(window);
    await expect(toggle).not.toBeChecked();
    await expectStatus(window, "Off", 5_000);
    expect(await bridgeProcesses(harness)).toEqual([]);
    await toggle.click();
    const message = "Settings cannot change while saved settings cannot be written.";
    const alert = row.locator("xpath=following-sibling::*[1]");
    await expect(alert).toHaveAttribute("role", "alert", { timeout: 5_000 });
    await expect(alert.locator(".action-error__message")).toHaveText(message);
    await expect(row).not.toHaveAttribute("aria-busy", "true");
    await expect(toggle).not.toBeChecked();
    await expectStatus(window, "Off", 5_000);
    expect(await bridgeProcesses(harness)).toEqual([]);
    const relayResult = await window.evaluate(() =>
      (globalThis.window as PiAppWindow).piApp!.setRemoteRelayUrl("ws://127.0.0.1:10"),
    );
    expect(relayResult.actionError).toBe(message);
  } finally {
    await harness.close();
  }
  const saved = JSON.parse(await readFile(join(userDataDir, "ui-state.json"), "utf8")) as {
    phoneAccessEnabled?: boolean;
    remoteRelayUrl?: string;
  };
  expect(saved.phoneAccessEnabled).toBe(true);
  expect(saved.remoteRelayUrl).toBe("ws://127.0.0.1:9");
});

test("a relay a test did not stop is stopped after the test", async () => {
  const { pgid } = await startLocalRelay();
  await stopStartedRelays();
  let code: string | undefined;
  try {
    process.kill(-pgid, 0);
  } catch (error) {
    code = (error as NodeJS.ErrnoException).code;
  }
  expect(code).toBe("ESRCH");
});
