import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { launchPackagedDesktop, makeUserDataDir } from "../helpers/electron-app";
import {
  bridgeProcesses,
  openPhoneAccessRow,
  remoteBridge,
  startLocalRelay,
  stopStartedRelays,
  writeUiState,
} from "../helpers/remote-bridge";

test.afterEach(stopStartedRelays);

const expectedArch = process.env.PI_APP_TEST_EXPECTED_ARCH;
const releaseDir = resolve(
  __dirname,
  "../..",
  process.env.PI_APP_TEST_RELEASE_DIR?.trim() || "release",
);

test(`the packaged ${expectedArch ?? "?"} app loads the addon and connects to a local relay`, async () => {
  test.setTimeout(180_000);
  expect(expectedArch, "PI_APP_TEST_EXPECTED_ARCH is required").toMatch(/^(arm64|x64)$/);
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir("pi-gui-packaged-remote-");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const harness = await launchPackagedDesktop(userDataDir, { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    expect(await harness.electronApp.evaluate(() => process.arch)).toBe(expectedArch);

    const info = await remoteBridge(harness);
    for (const path of [info.entryPath, info.addonPath]) {
      expect(path.startsWith(`${releaseDir}/`), path).toBe(true);
      expect(path).toContain(".app/Contents/Resources/app.asar/");
    }
    await access(info.addonPath.replace("app.asar/", "app.asar.unpacked/"));

    const { toggle, row } = await openPhoneAccessRow(window);
    await toggle.click();
    await expect(row.locator(".settings-row__description")).toHaveText(
      "Status: Connected to relay",
      { timeout: 30_000 },
    );
    expect(await bridgeProcesses(harness)).toHaveLength(1);
  } finally {
    await harness.close();
  }
});
