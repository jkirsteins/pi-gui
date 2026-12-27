import { execFile, spawn } from "node:child_process";
import { createHash, createPrivateKey, createPublicKey, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import jsQR from "jsqr";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { PhoneAccessStatus } from "../../contracts/desktop-state";
import type { DesktopHarness } from "./electron-app";

const repoRoot = resolve(__dirname, "..", "..", "..", "..");
const cargoEnv = {
  ...process.env,
  PATH: `${join(homedir(), ".cargo", "bin")}${delimiter}${process.env.PATH ?? ""}`,
};

export interface LocalRelay {
  readonly url: string;
  readonly port: number;
  readonly persistDir: string;
  readonly pgid: number;
  stop(options?: { keep?: boolean }): Promise<string | undefined>;
}

export interface RelayClient {
  nextJson(ms?: number): Promise<Record<string, unknown>>;
  close(): void;
}

/** A copy of the relay code of commit 72412d28, which has no handover support: its ready has no version. */
export const RELAY_WITHOUT_HANDOVER = join(
  repoRoot,
  "apps",
  "relay",
  "test",
  "fixtures",
  "relay-without-handover",
);

export const DEFAULT_RELAY_URL = "wss://pi-relay.kirsteins.me";

async function relayModule<T>(file: string): Promise<T> {
  const url = pathToFileURL(join(repoRoot, "apps", "relay", file)).href;
  return (await import(url)) as T;
}

const startedRelays = new Set<LocalRelay>();

/** A relay under `wrangler dev` on 127.0.0.1. Tests never reach the hosted relay. */
export async function startLocalRelay(
  options: { port?: number; persistDir?: string; dir?: string } = {},
): Promise<LocalRelay> {
  const { startRelay } = await relayModule<{
    startRelay(options: { port?: number; persistDir?: string; dir?: string }): Promise<LocalRelay>;
  }>("test/wrangler-dev.mjs");
  const relay = await startRelay(options);
  const tracked: LocalRelay = {
    url: relay.url,
    port: relay.port,
    persistDir: relay.persistDir,
    pgid: relay.pgid,
    stop: (stopOptions) => {
      startedRelays.delete(tracked);
      return relay.stop(stopOptions);
    },
  };
  startedRelays.add(tracked);
  return tracked;
}

/** Stops every relay a test started and did not stop, even a frozen one. Run it after each test. */
export async function stopStartedRelays(): Promise<void> {
  for (const relay of [...startedRelays]) {
    try {
      process.kill(-relay.pgid, "SIGCONT");
    } catch {
      // the group is already gone
    }
    await relay.stop();
  }
}

/**
 * A phone socket that watches the room's presence. The relay tells only a proven phone about the
 * desktop, so the watcher uses a pairing code's phone id, which the desktop admits, and the
 * development proof. It sends pings like a phone does.
 */
export async function watchRoom(
  harness: DesktopHarness,
  relayUrl: string,
  room: string,
): Promise<RelayClient & { stopPings(): void }> {
  const client = await relayModule<{
    connectPhone(
      url: string,
      room: string,
      id: string,
      proof: { dev: "attest"; key: string },
    ): Promise<RelayClient & { closed: Promise<{ code: number }> }>;
    startPings(client: unknown, ms?: number): () => void;
  }>("scripts/relay-client.mjs");
  const id = phoneIdOf(pairingSecretOf(await createRemotePairing(harness)));
  for (let attempt = 0; ; attempt++) {
    const watcher = await client.connectPhone(relayUrl, room, id, { dev: "attest", key: id });
    const early = await Promise.race([
      watcher.closed,
      new Promise<undefined>((resolveWait) => setTimeout(() => resolveWait(undefined), 300)),
    ]);
    if (early?.code === 4446 && attempt < 10) continue;
    const stopPings = client.startPings(watcher, 2000);
    return {
      nextJson: (ms) => watcher.nextJson(ms),
      close: () => {
        stopPings();
        watcher.close();
      },
      stopPings,
    };
  }
}

/** The relay id of a phone that paired with `secret` (base64url): SHA-256 of a tag and the secret. */
function phoneIdOf(secret: string): string {
  return createHash("sha256")
    .update(
      Buffer.concat([Buffer.from("pi-remote-phone-id-v1\n"), Buffer.from(secret, "base64url")]),
    )
    .digest()
    .subarray(0, 16)
    .toString("base64url");
}

/** Reads presence messages until the desktop is `state`, or fails after `ms`. */
export async function waitForPresence(
  client: RelayClient,
  desktop: "online" | "offline",
  ms: number,
): Promise<void> {
  const deadline = Date.now() + ms;
  for (;;) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error(`The desktop was not ${desktop} within ${ms} ms`);
    const message = await client.nextJson(left);
    if (message.type === "presence" && message.desktop === desktop) return;
  }
}

/** The room id of a relay key: unpadded base64url of the SHA-256 of the Ed25519 public key. */
export function roomIdOf(relayKey: string): string {
  const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
  const privateKey = createPrivateKey({
    key: Buffer.concat([pkcs8Prefix, Buffer.from(relayKey, "base64url")]),
    format: "der",
    type: "pkcs8",
  });
  const publicKey = createPublicKey(privateKey).export({ format: "jwk" }).x as string;
  return createHash("sha256").update(Buffer.from(publicKey, "base64url")).digest("base64url");
}

export interface RemoteBridgeInfo {
  readonly pid?: number;
  readonly status?: PhoneAccessStatus;
  readonly phoneConnected: boolean;
  readonly relayUrl: string;
  readonly entryPath: string;
  readonly addonPath: string;
}

interface Hooks {
  remoteBridge(): RemoteBridgeInfo;
  remoteIdentity(): Promise<{ noiseKey: string; relayKey: string } | undefined>;
  createRemotePairing(): Promise<string>;
  simulateResume(): void;
  holdPhoneCommands(): void;
  heldPhoneCommands(): number;
  releasePhoneCommands(): void;
  delayPhoneSubscribes(ms: number): void;
  resyncPhone(): void;
}

export function remoteBridge(harness: DesktopHarness): Promise<RemoteBridgeInfo> {
  return harness.electronApp.evaluate(() =>
    (globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }).__PI_APP_TEST_HOOKS.remoteBridge(),
  );
}

export function remoteIdentity(
  harness: DesktopHarness,
): Promise<{ noiseKey: string; relayKey: string } | undefined> {
  return harness.electronApp.evaluate(() =>
    (globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }).__PI_APP_TEST_HOOKS.remoteIdentity(),
  );
}

export function createRemotePairing(harness: DesktopHarness): Promise<string> {
  return harness.electronApp.evaluate(() =>
    (
      globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }
    ).__PI_APP_TEST_HOOKS.createRemotePairing(),
  );
}

export function simulateResume(harness: DesktopHarness): Promise<void> {
  return harness.electronApp.evaluate(() =>
    (globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }).__PI_APP_TEST_HOOKS.simulateResume(),
  );
}

export function holdPhoneCommands(harness: DesktopHarness): Promise<void> {
  return harness.electronApp.evaluate(() =>
    (
      globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }
    ).__PI_APP_TEST_HOOKS.holdPhoneCommands(),
  );
}

export function delayPhoneSubscribes(harness: DesktopHarness, ms: number): Promise<void> {
  return harness.electronApp.evaluate((_electron, delay) => {
    (
      globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }
    ).__PI_APP_TEST_HOOKS.delayPhoneSubscribes(delay);
  }, ms);
}

export function resyncPhone(harness: DesktopHarness): Promise<void> {
  return harness.electronApp.evaluate(() =>
    (globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }).__PI_APP_TEST_HOOKS.resyncPhone(),
  );
}

export function heldPhoneCommands(harness: DesktopHarness): Promise<number> {
  return harness.electronApp.evaluate(() =>
    (
      globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }
    ).__PI_APP_TEST_HOOKS.heldPhoneCommands(),
  );
}

export function releasePhoneCommands(harness: DesktopHarness): Promise<void> {
  return harness.electronApp.evaluate(() =>
    (
      globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }
    ).__PI_APP_TEST_HOOKS.releasePhoneCommands(),
  );
}

export interface AppProcess {
  readonly pid: number;
  readonly type: string;
  /** The name given to `utilityProcess.fork` as `serviceName`. */
  readonly name?: string;
}

export function appProcesses(harness: DesktopHarness): Promise<AppProcess[]> {
  return harness.electronApp.evaluate(({ app }) =>
    app.getAppMetrics().map((metric) => ({
      pid: metric.pid,
      type: metric.type,
      name: metric.name,
    })),
  );
}

export const BRIDGE_SERVICE_NAME = "pi-gui remote bridge";

export async function bridgeProcesses(harness: DesktopHarness): Promise<AppProcess[]> {
  return (await appProcesses(harness)).filter((entry) => entry.name === BRIDGE_SERVICE_NAME);
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

export async function writeUiState(
  userDataDir: string,
  state: Record<string, unknown>,
): Promise<void> {
  await mkdir(userDataDir, { recursive: true });
  await writeFile(join(userDataDir, "ui-state.json"), JSON.stringify(state));
}

/** The "Phone access" switch and its row in Settings > General. */
export async function openPhoneAccessRow(window: Page) {
  const surface = window.getByTestId("settings-surface");
  if (!(await surface.isVisible())) {
    await window.keyboard.press(process.platform === "darwin" ? "Meta+," : "Control+,");
    await expect(surface).toBeVisible();
  }
  await window.getByRole("button", { name: "General", exact: true }).click();
  const toggle = window.getByRole("switch", { name: "Phone access" });
  return {
    toggle,
    row: window.locator(".settings-row", { has: toggle }),
  };
}

/** Turns phone access on in Settings and waits until the desktop reports it connected to the relay. */
export async function turnOnPhoneAccess(window: Page): Promise<void> {
  const { toggle, row } = await openPhoneAccessRow(window);
  await toggle.click();
  await expect(row.locator(".settings-row__description")).toHaveText("Status: Connected to relay", {
    timeout: 15_000,
  });
  await window.keyboard.press("Escape");
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

const testPhonePath = join(repoRoot, "target", "release", "examples", "test_phone");
let testPhoneBuild: Promise<void> | undefined;

/** Builds the Rust test phone once per test process. */
export function buildTestPhone(): Promise<void> {
  testPhoneBuild ??= promisify(execFile)(
    "cargo",
    ["build", "--locked", "--release", "-p", "pi-remote-node", "--example", "test_phone"],
    { cwd: repoRoot, env: cargoEnv },
  ).then(() => undefined);
  return testPhoneBuild;
}

export interface TestPhoneIdentity {
  readonly keyHex: string;
}

export function newTestPhoneIdentity(): TestPhoneIdentity {
  return { keyHex: randomBytes(32).toString("hex") };
}

export interface TestPhoneRun {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface RunningTestPhone {
  /** Resolves when the phone exits. */
  readonly done: Promise<TestPhoneRun>;
  /** Resolves with the first stdout line starting with `PHONE_`. */
  readonly result: Promise<string>;
  kill(): void;
}

/** Starts the Rust test phone. `holdMs` keeps its socket open after it printed PHONE_OK. */
export async function startTestPhone(options: {
  payload: string;
  identity: TestPhoneIdentity;
  pair?: boolean;
  holdMs?: number;
  timeoutMs?: number;
  name?: string;
  /** Sends the relay `unpair` after the proof and does no handshake. */
  unpair?: boolean;
}): Promise<RunningTestPhone> {
  await buildTestPhone();
  const args = [
    "--payload",
    options.payload,
    "--key",
    options.identity.keyHex,
    "--timeout-ms",
    String(options.timeoutMs ?? 60_000),
  ];
  if (options.pair) args.push("--pair");
  if (options.unpair) args.push("--unpair");
  if (options.name !== undefined) args.push("--name", options.name);
  if (options.holdMs) args.push("--hold-ms", String(options.holdMs));
  const child = spawn(testPhonePath, args, { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  let onResult: (line: string) => void = () => undefined;
  const result = new Promise<string>((resolveResult) => {
    onResult = resolveResult;
  });
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
    const line = stdout.split("\n").find((entry) => entry.startsWith("PHONE_"));
    if (line) onResult(line);
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const done = new Promise<TestPhoneRun>((resolveDone) => {
    child.once("exit", (code) => resolveDone({ code, stdout, stderr }));
  });
  return { done, result, kill: () => child.kill() };
}

/** Runs the test phone to its end. */
export async function runTestPhone(
  options: Parameters<typeof startTestPhone>[0],
): Promise<TestPhoneRun> {
  return (await startTestPhone(options)).done;
}

export interface InteractivePhone {
  send(message: Message): void;
  /** The first message not yet taken that matches; rejects after `timeoutMs` (default 30000). */
  next(match: (message: Message) => boolean, timeoutMs?: number): Promise<Message>;
  /** Every message received so far, taken or not. */
  readonly received: readonly Message[];
  /** Resolves with the first `PHONE_FAIL` line the phone prints. */
  readonly failure: Promise<string>;
  close(): Promise<void>;
}

/** Starts the Rust test phone in interactive mode; resolves once its session is open. */
export async function startInteractivePhone(options: {
  payload: string;
  identity: TestPhoneIdentity;
  pair: boolean;
  name?: string;
}): Promise<InteractivePhone> {
  await buildTestPhone();
  const args = [
    "--payload",
    options.payload,
    "--key",
    options.identity.keyHex,
    "--timeout-ms",
    "600000",
    "--interactive",
  ];
  if (options.pair) args.push("--pair");
  if (options.name !== undefined) args.push("--name", options.name);
  const child = spawn(testPhonePath, args, { stdio: ["pipe", "pipe", "pipe"] });
  const received: Message[] = [];
  const taken = new Set<Message>();
  const waiting: { match: (message: Message) => boolean; resolve: (message: Message) => void }[] =
    [];
  let failure: string | undefined;
  let onFailure: (line: string) => void = () => undefined;
  const failurePromise = new Promise<string>((resolveFailure) => {
    onFailure = resolveFailure;
  });
  let stdout = "";
  let stderr = "";
  let ready: () => void = () => undefined;
  let failed: (error: Error) => void = () => undefined;
  const readyPromise = new Promise<void>((resolveReady, rejectReady) => {
    ready = resolveReady;
    failed = rejectReady;
  });
  const deliver = () => {
    for (const entry of [...waiting]) {
      const message = received.find((candidate) => !taken.has(candidate) && entry.match(candidate));
      if (message) {
        taken.add(message);
        waiting.splice(waiting.indexOf(entry), 1);
        entry.resolve(message);
      }
    }
  };
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
    const lines = stdout.split("\n");
    stdout = lines.pop() ?? "";
    for (const line of lines) {
      if (line === "PHONE_READY") ready();
      else if (line.startsWith("PHONE_FAIL")) {
        failure = line;
        onFailure(line);
        failed(new Error(line));
      } else if (line.startsWith("PHONE_MSG ")) {
        received.push(JSON.parse(line.slice("PHONE_MSG ".length)) as Message);
        deliver();
      }
    }
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  child.once("exit", (code) => {
    failure ??= `the test phone exited with ${code}: ${stderr}`;
    failed(new Error(failure));
  });
  await readyPromise;
  return {
    received,
    failure: failurePromise,
    send: (message) => {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    },
    next: (match, timeoutMs = 30_000) =>
      new Promise<Message>((resolveNext, rejectNext) => {
        const found = received.find((candidate) => !taken.has(candidate) && match(candidate));
        if (found) {
          taken.add(found);
          resolveNext(found);
          return;
        }
        const entry = {
          match,
          resolve: (message: Message) => {
            clearTimeout(timer);
            resolveNext(message);
          },
        };
        const timer = setTimeout(() => {
          waiting.splice(waiting.indexOf(entry), 1);
          rejectNext(
            new Error(
              `No matching message within ${timeoutMs} ms. Received: ${received
                .map((message) => message.type)
                .join(", ")}${failure ? `. ${failure}` : ""}`,
            ),
          );
        }, timeoutMs);
        waiting.push(entry);
      }),
    close: async () => {
      child.stdin.end();
      if (child.exitCode === null) {
        await new Promise<void>((resolveExit) => {
          child.once("exit", () => resolveExit());
          setTimeout(() => child.kill(), 2000);
        });
      }
    },
  };
}

/** Waits for the dialog "Allow this phone?" and clicks Allow. */
export async function allowAwaitingPhone(window: Page): Promise<void> {
  const dialog = window.getByRole("dialog", { name: "Allow this phone?" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 15_000 });
}

/** Screenshots the "Pairing code" image, reads its pixels back in the page and decodes them. */
export async function readPairingCode(window: Page): Promise<string> {
  const image = window.getByRole("img", { name: "Pairing code" });
  await expect(image).toBeVisible();
  const png = await image.screenshot();
  const pixels = await window.evaluate(
    async (dataUrl) => {
      const picture = new Image();
      picture.src = dataUrl;
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      const context = canvas.getContext("2d")!;
      context.drawImage(picture, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height);
      return { width: data.width, height: data.height, data: Array.from(data.data) };
    },
    `data:image/png;base64,${png.toString("base64")}`,
  );
  const decoded = jsQR(Uint8ClampedArray.from(pixels.data), pixels.width, pixels.height);
  expect(decoded, "the pairing code decodes").not.toBeNull();
  return decoded!.data;
}

/** The saved phones file in the profile, parsed. */
export async function remotePhonesFile(userDataDir: string): Promise<{
  version: number;
  saved: {
    registry: Record<string, unknown>;
    phone?: { key: string; name?: string };
    awaiting?: { key: string; name?: string };
  };
}> {
  return JSON.parse(await readFile(join(userDataDir, "remote-phones.json"), "utf8")) as never;
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The 16-byte pairing secret of a `PIR:` payload (after the format byte and the desktop key), as base64url. */
export function pairingSecretOf(payload: string): string {
  const text = payload.replace(/^PIR:/, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of text) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("The payload is not base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 0xff);
    }
  }
  return Buffer.from(bytes.slice(33, 49)).toString("base64url");
}

/** The secret of each pending pairing code in `remote-phones.json`. */
export async function pendingPairingSecrets(userDataDir: string): Promise<string[]> {
  const file = await remotePhonesFile(userDataDir);
  const pairings = (file.saved.registry as { pairings?: { secret: string }[] }).pairings ?? [];
  return pairings.map((pairing) => pairing.secret);
}

/** Opens another window with Shift+Cmd+N and resolves once its renderer is ready. */
export async function openSecondWindow(harness: DesktopHarness): Promise<Page> {
  const existing = new Set(harness.electronApp.windows());
  await harness.electronApp.evaluate(
    ({ BrowserWindow }, modifier) => {
      BrowserWindow.getAllWindows()[0]?.webContents.sendInputEvent({
        type: "keyDown",
        keyCode: "n",
        modifiers: [modifier, "shift"],
      });
    },
    process.platform === "darwin" ? "meta" : "control",
  );
  const opened = await harness.electronApp.waitForEvent("window", {
    predicate: (candidate) => !existing.has(candidate),
  });
  await opened.waitForLoadState("domcontentloaded");
  await opened.waitForFunction(() => Boolean(globalThis.window.piApp), undefined, {
    timeout: 15_000,
  });
  return opened;
}
