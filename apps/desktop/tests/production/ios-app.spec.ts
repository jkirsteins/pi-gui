import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  clickSession,
  createNamedThread,
  makeUserDataDir,
  makeWorkspace,
} from "../helpers/electron-app";
import {
  createRemotePairing,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
} from "../helpers/remote-bridge";
import { startStopWorkRig } from "../helpers/stop-work-rig";

const repoRoot = resolve(__dirname, "..", "..", "..", "..");
const iosScript = resolve(repoRoot, "apps", "ios", "scripts", "ios.mjs");

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "The iOS simulator runs on macOS only");

test("the simulator app pairs, follows a thread and reconnects", async () => {
  test.setTimeout(900_000);

  // Build first, so the 5 minute pairing secret is not spent on the build.
  const built = spawnSync("node", [iosScript, "build"], { cwd: repoRoot, encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`ios.mjs build failed:\n${`${built.stdout}${built.stderr}`.slice(-4000)}`);
  }

  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ios-app");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const reply = () => ({ text: "Scripted reply" });
  let rig = await startStopWorkRig({ workspacePath, userDataDir, reply });
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  let exit: Promise<number | null> | undefined;
  try {
    await createNamedThread(rig.window, "Alpha");
    await turnOnPhoneAccess(rig.window);
    const payload = await createRemotePairing(rig.harness);

    child = spawn(
      "node",
      [
        iosScript,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DesktopE2ETests/testPairsFollowsAndReconnects",
        "--env",
        `PI_E2E_PAYLOAD=${payload}`,
      ],
      { cwd: repoRoot },
    );
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    exit = new Promise((done) => {
      child?.on("close", (code) => done(code));
      child?.on("error", () => done(-1));
    });

    const dialog = rig.window.getByRole("dialog", { name: "Allow this phone?" });
    await expect(dialog).toBeVisible({ timeout: 180_000 });
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    await clickSession(rig.window, "Alpha");
    const transcript = () => rig.window.getByTestId("transcript");
    await expect(transcript()).toContainText("from my phone", { timeout: 180_000 });
    await expect(transcript()).toContainText("Scripted reply", { timeout: 60_000 });

    await rig.close();
    rig = await startStopWorkRig({ workspacePath, userDataDir, reply });
    await clickSession(rig.window, "Alpha");
    await expect(transcript()).toContainText("after restart", { timeout: 180_000 });
    await expect(transcript()).toContainText("after relaunch", { timeout: 180_000 });

    await relay.stop();
    const code = await Promise.race([
      exit,
      new Promise<"timeout">((done) => setTimeout(() => done("timeout"), 300_000)),
    ]);
    if (code !== 0) {
      throw new Error(`The XCUITest run ended with ${String(code)}:\n${output.slice(-4000)}`);
    }
  } finally {
    if (child && child.exitCode === null) child.kill("SIGINT");
    await rig.close().catch(() => undefined);
  }
});
