import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  spawnDesktopProcess,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const SENTINEL = "#!/bin/sh\necho sentinel\n";

async function waitForProcessExit(
  child: ChildProcess,
  timeoutMs = 15_000,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return { code: child.exitCode, signal: child.signalCode };
  }
  let timeout: NodeJS.Timeout | undefined;
  try {
    const result = await Promise.race([
      once(child, "exit"),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Timed out waiting for second app process to exit")),
          timeoutMs,
        );
      }),
    ]);
    const [code, signal] = result as [number | null, NodeJS.Signals | null];
    return { code, signal };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

test("a second launch leaves the running app's launchers alone", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("bundled-tools-launchers");
  const options = {
    initialWorkspaces: [workspacePath],
    testMode: "background" as const,
    envOverrides: { PI_APP_TEST_BUNDLED_TOOLS: "1" },
  };
  const harness = await launchDesktop(userDataDir, options);
  let secondProcess: ChildProcess | undefined;
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await expect
      .poll(async () => harness.electronApp.evaluate(({ app }) => app.hasSingleInstanceLock()))
      .toBe(true);

    const launchers = ["openspec", "backlog"].map((name) => join(userDataDir, "bin", name));
    for (const file of launchers) {
      expect(await readFile(file, "utf8")).not.toBe(SENTINEL);
      await writeFile(file, SENTINEL, "utf8");
    }

    secondProcess = await spawnDesktopProcess(userDataDir, options);
    expect(await waitForProcessExit(secondProcess)).toEqual({ code: 0, signal: null });

    for (const file of launchers) expect(await readFile(file, "utf8")).toBe(SENTINEL);
  } finally {
    if (secondProcess && secondProcess.exitCode === null && secondProcess.signalCode === null) {
      secondProcess.kill();
    }
    await harness.close();
  }
});
