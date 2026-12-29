import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { makeUserDataDir, makeWorkspace } from "../helpers/electron-app";
import {
  disconnectApps,
  expectGone,
  findWatchdog,
  killAll,
  openThroughMacos,
  selectNewThread,
  startStrayProcess,
} from "../helpers/macos-app-launch";
import { resolvePackagedAppBundle } from "../helpers/packaged-app";

test.skip(process.platform !== "darwin", "macOS coalitions only");
test.afterEach(disconnectApps);

test("the packaged app contains its processes", async () => {
  test.setTimeout(120_000);
  const appBundle = await resolvePackagedAppBundle();
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("packaged-process-guard");
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-guard-"));
  const pids: number[] = [];
  try {
    const app = await openThroughMacos({
      appBundle,
      args: [],
      userDataDir,
      options: { initialWorkspaces: [workspace] },
    });
    pids.push(app.mainPid);
    await selectNewThread(app, workspace);
    const stray = await startStrayProcess(app.window, dir, "stubborn");
    pids.push(stray.pid);
    const watchdog = await findWatchdog(app.mainPid);
    expect(watchdog?.command, "the watchdog runs from the app bundle").toContain(
      join(appBundle, "Contents", "MacOS", "pi-gui-process-guard"),
    );
    if (!watchdog) return;
    pids.push(watchdog.pid);

    process.kill(app.mainPid, "SIGKILL");

    await expectGone([stray.pid, watchdog.pid], 5_000);
  } finally {
    killAll(pids);
  }
});
