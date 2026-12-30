import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { EDITOR_CATALOG } from "../../electron/platform/editors/editor-catalog";
import { makeUserDataDir, makeWorkspace, type PiAppWindow } from "../helpers/electron-app";
import {
  connectToApp,
  delay,
  desktopDir,
  disconnectApps,
  electronBundle,
  expectGone,
  isAlive,
  killAll,
  lockPid,
  macosLaunchEnv,
  makeScriptApp,
  openBundle,
  openThroughMacos,
  portFile,
  type MacosApp,
  readPid,
  requestQuit,
  selectNewThread,
  shellQuote,
  startStrayProcess,
  strayScript,
  watchdogPid,
} from "../helpers/macos-app-launch";

const guardHelper = join(desktopDir, "build", "native", "pi-gui-process-guard");

test.skip(process.platform !== "darwin", "macOS coalitions only");
test.afterEach(disconnectApps);

/** The dev app opened through macOS with a test HOME, a workspace and a selected thread. */
async function openApp(userDataDir: string, workspace: string, home: string) {
  const app = await openThroughMacos({
    appBundle: electronBundle(),
    args: [desktopDir],
    userDataDir,
    options: { initialWorkspaces: [workspace], envOverrides: { HOME: home } },
  });
  return { ...app, workspaceId: await selectNewThread(app, workspace) };
}

async function makeAppFixture() {
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("process-guard");
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-guard-"));
  const home = join(dir, "home");
  await mkdir(join(home, "Applications"), { recursive: true });
  return { userDataDir, workspace, dir, home };
}

/** Opens a stand-in editor through "Open in editor" and returns its pid. */
async function openStandInEditor(
  app: Awaited<ReturnType<typeof openApp>>,
  fixture: { readonly dir: string; readonly home: string },
): Promise<number> {
  const pidFile = join(fixture.dir, "editor.pid");
  await app.window.evaluate(
    ({ workspaceId, editorId }) =>
      (globalThis.window as PiAppWindow).piApp?.openWorkspaceInEditor(workspaceId, editorId),
    { workspaceId: app.workspaceId, editorId: standInEditor().id },
  );
  return readPid(pidFile);
}

function bootId(): string {
  return execFileSync("/usr/sbin/sysctl", ["-n", "kern.bootsessionuuid"]).toString().trim();
}

function parentPid(pid: number): number {
  return Number(
    execFileSync("/bin/ps", ["-o", "ppid=", "-p", String(pid)])
      .toString()
      .trim(),
  );
}

/** The first catalog editor this Mac does not have, so that no real editor opens. */
function standInEditor() {
  const editor = EDITOR_CATALOG.find(
    (entry) => entry.macAppName && !existsSync(`/Applications/${entry.macAppName}.app`),
  );
  if (!editor?.macAppName) throw new Error("No free editor name for the stand-in");
  return { id: editor.id, name: editor.macAppName };
}

async function installStandInEditor(fixture: { readonly dir: string; readonly home: string }) {
  await makeScriptApp(
    join(fixture.home, "Applications"),
    standInEditor().name,
    `#!/bin/sh
echo $$ > ${shellQuote(join(fixture.dir, "editor.pid"))}
exec sleep 600
`,
  );
}

test("a killed app leaves no stray process", async () => {
  test.setTimeout(120_000);
  const fixture = await makeAppFixture();
  await installStandInEditor(fixture);
  const pids: number[] = [];
  try {
    const app = await openApp(fixture.userDataDir, fixture.workspace, fixture.home);
    pids.push(app.mainPid);
    const stubborn = await startStrayProcess(app.window, fixture.dir, "stubborn");
    const tidy = await startStrayProcess(app.window, fixture.dir, "parent", "tidy");
    const editor = await openStandInEditor(app, fixture);
    const watchdog = await watchdogPid(app.mainPid);
    pids.push(stubborn.pid, tidy.pid, editor, ...(watchdog ? [watchdog] : []));

    process.kill(app.mainPid, "SIGKILL");

    await expectGone([stubborn.pid, tidy.pid, ...(watchdog ? [watchdog] : [])], 5_000);
    const latePid = await readPid(tidy.lateFile, 1_000);
    pids.push(latePid);
    expect(isAlive(latePid), "the late process").toBe(false);
    expect(existsSync(tidy.doneFile), "the tidy process finished its cleanup").toBe(true);
    expect(existsSync(`${tidy.lateFile}.done`), "the late process finished its cleanup").toBe(true);
    expect(watchdog, "a watchdog ran").toBeDefined();
    expect(isAlive(editor), "editor").toBe(true);
  } finally {
    killAll(pids);
  }
});

test("the terminal that started pi-gui and its other processes keep running", async () => {
  test.setTimeout(120_000);
  const electronPath = createRequire(__filename)("electron") as string;

  for (const ending of ["quit", "kill", "kill after the launcher exited"] as const) {
    const launcherExits = ending === "kill after the launcher exited";
    const dir = await mkdtemp(join(tmpdir(), "pi-gui-terminal-"));
    const userDataDir = await makeUserDataDir();
    const pids: number[] = [];
    try {
      const file = (name: string) => shellQuote(join(dir, name));
      const runApp = `${shellQuote(electronPath)} ${shellQuote(desktopDir)} --remote-debugging-port=0 >/dev/null 2>&1`;
      // A launcher that is gone before the app's exec: the worst order for the leader rule.
      const startApp = `${
        launcherExits
          ? `(while kill -0 $$ 2>/dev/null; do sleep 0.1; done; exec ${runApp}) &`
          : `${runApp} &`
      }
echo $! > ${file("app.pid")}
sleep 599 & echo $! > ${file("after.pid")}`;
      const terminal = await makeScriptApp(
        dir,
        "Stand-in Terminal",
        `#!/bin/sh
echo $$ > ${file("shell.pid")}
${
  launcherExits
    ? startApp
    : `sleep 600 & echo $! > ${file("before.pid")}
${startApp}
wait`
}
`,
      );
      await openBundle(terminal, [], await macosLaunchEnv(userDataDir));
      const shell = await readPid(join(dir, "shell.pid"));
      const bystanders: number[] = [];
      for (const name of launcherExits ? ["after"] : ["before", "after"]) {
        bystanders.push(await readPid(join(dir, `${name}.pid`)));
      }
      if (!launcherExits) bystanders.unshift(shell);
      pids.push(...bystanders, await readPid(join(dir, "app.pid")));
      const { mainPid } = await connectToApp(userDataDir);
      pids.push(mainPid);
      if (launcherExits) {
        await expectGone([shell], 5_000);
        expect(parentPid(mainPid), "launchd adopted the app").toBe(1);
      }

      if (ending === "quit") await requestQuit(mainPid);
      else process.kill(mainPid, "SIGKILL");
      await expectGone([mainPid], 20_000);
      await delay(4_000);

      expect(bystanders.filter(isAlive), `${ending}: the other processes`).toEqual(bystanders);
      expect(await watchdogPid(mainPid), `${ending}: watchdog`).toBeUndefined();
    } finally {
      killAll(pids);
    }
  }
});

/** A stand-in app's run whose watchdog and main process are gone: its record and stray remain. */
async function leaveEarlierRun(records: string, userDataDir: string, pids: number[]) {
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-earlier-"));
  const file = (name: string) => shellQuote(join(dir, name));
  const app = await makeScriptApp(
    dir,
    "Earlier Run",
    `#!/bin/sh
/usr/bin/perl ${shellQuote(strayScript)} ${file("stray.pid")} stubborn
echo $$ > ${file("main.pid")}
${shellQuote(guardHelper)} watch $$ ${shellQuote(records)} > ${file("coalition")} &
echo $! > ${file("watchdog.pid")}
# The id is printed once the record exists. Killed from here, within the 2 s that
# this watchdog gives the older strays before it ends them and removes their records.
while [ ! -s ${file("coalition")} ]; do sleep 0.01; done
kill -9 $! $$
`,
  );
  await openBundle(app, [], await macosLaunchEnv(userDataDir));
  const stray = await readPid(join(dir, "stray.pid"));
  const main = await readPid(join(dir, "main.pid"));
  const watchdog = await readPid(join(dir, "watchdog.pid"));
  pids.push(stray, main, watchdog);
  await expectGone([watchdog, main], 10_000);
  return stray;
}

test("a crash during the cleanup of old leftovers still ends everything", async () => {
  test.setTimeout(150_000);
  const userDataDir = await makeUserDataDir();
  const records = join(userDataDir, "process-guard");
  await mkdir(records, { recursive: true });
  const pids: number[] = [];
  try {
    const strays: number[] = [];
    for (let run = 0; run < 6; run++) {
      strays.push(await leaveEarlierRun(records, userDataDir, pids));
    }
    expect(await readdir(records), "records of the earlier runs").toHaveLength(6);
    expect(strays.filter(isAlive), "stray processes of the earlier runs").toEqual(strays);
    // Records of many finished runs. Ids this large are no running app's coalition.
    const boot = bootId();
    for (let n = 1; n <= 1000; n++) {
      await writeFile(join(records, `${boot}-${1_000_000_000_000_000 + n}`), "");
    }
    const earlier = await readdir(records);

    await openBundle(electronBundle(), [desktopDir], await macosLaunchEnv(userDataDir));
    await expect
      .poll(async () => (await readdir(records)).some((name) => !earlier.includes(name)), {
        timeout: 30_000,
        intervals: [10],
      })
      .toBe(true);
    const mainPid = await lockPid(userDataDir);
    pids.push(mainPid);
    process.kill(mainPid, "SIGKILL");

    const watchdog = await watchdogPid(mainPid);
    if (watchdog) pids.push(watchdog);
    expect(watchdog, "the watchdog of this run").toBeDefined();
    await expectGone([...strays, ...(watchdog ? [watchdog] : [])], 5_000);
  } finally {
    killAll(pids);
  }
});

test("the next launch ends what an earlier run left", async () => {
  test.setTimeout(150_000);
  const fixture = await makeAppFixture();
  const pids: number[] = [];
  try {
    const app = await openApp(fixture.userDataDir, fixture.workspace, fixture.home);
    pids.push(app.mainPid);
    const stubborn = await startStrayProcess(app.window, fixture.dir, "stubborn");
    pids.push(stubborn.pid);
    const watchdog = await watchdogPid(app.mainPid);
    expect(watchdog, "a watchdog ran").toBeDefined();
    if (!watchdog) return;

    process.kill(watchdog, "SIGKILL");
    process.kill(app.mainPid, "SIGKILL");
    await expectGone([watchdog, app.mainPid], 10_000);
    await delay(1_000);
    expect(isAlive(stubborn.pid), "the stray process survived without a watchdog").toBe(true);

    const next = await openApp(fixture.userDataDir, fixture.workspace, fixture.home);
    pids.push(next.mainPid);
    const nextWatchdog = await watchdogPid(next.mainPid);
    if (nextWatchdog) pids.push(nextWatchdog);

    await expectGone([stubborn.pid], 5_000);
    expect(isAlive(next.mainPid), "the new app").toBe(true);
  } finally {
    killAll(pids);
  }
});

test("a watchdog that dies at its start leaves no gap", async () => {
  test.setTimeout(120_000);
  const fixture = await makeAppFixture();
  const standIn = join(fixture.dir, "stand-in-guard");
  const firstStart = join(fixture.dir, "first-start");
  const secondStart = join(fixture.dir, "second-start");
  const helper = shellQuote(guardHelper);
  await writeFile(
    standIn,
    `#!/bin/sh
if [ ! -e ${shellQuote(firstStart)} ]; then : > ${shellQuote(firstStart)}; kill -9 $$; fi
sleep 5
: > ${shellQuote(secondStart)}
exec ${helper} "$@"
`,
  );
  await chmod(standIn, 0o755);
  const pids: number[] = [];
  try {
    const app = await openThroughMacos({
      appBundle: electronBundle(),
      args: [desktopDir],
      userDataDir: fixture.userDataDir,
      options: { envOverrides: { PI_APP_TEST_PROCESS_GUARD: standIn } },
    });
    pids.push(app.mainPid);
    expect([firstStart, secondStart].filter(existsSync), "starts of the stand-in").toEqual([
      firstStart,
      secondStart,
    ]);
    const boot = bootId();
    const records = await readdir(join(fixture.userDataDir, "process-guard"));
    const watchdog = await watchdogPid(app.mainPid);
    if (watchdog) pids.push(watchdog);

    expect(records.filter((name) => name.startsWith(`${boot}-`))).toHaveLength(1);
    expect(watchdog, "the watchdog runs").toBeDefined();
  } finally {
    killAll(pids);
  }
});

test("a normal quit ends stray processes and keeps the editor", async () => {
  test.setTimeout(120_000);
  const fixture = await makeAppFixture();
  await installStandInEditor(fixture);
  const pids: number[] = [];
  try {
    const app = await openApp(fixture.userDataDir, fixture.workspace, fixture.home);
    pids.push(app.mainPid);
    const stubborn = await startStrayProcess(app.window, fixture.dir, "stubborn");
    const tidy = await startStrayProcess(app.window, fixture.dir, "tidy");
    const editor = await openStandInEditor(app, fixture);
    const watchdog = await watchdogPid(app.mainPid);
    pids.push(stubborn.pid, tidy.pid, editor, ...(watchdog ? [watchdog] : []));

    await requestQuit(app.mainPid);
    await expectGone([app.mainPid], 10_000);

    // No wait: both must be gone by the time main has exited.
    expect([stubborn.pid, tidy.pid].filter(isAlive), "strays when main is gone").toEqual([]);
    expect(existsSync(tidy.doneFile), "the tidy process finished its cleanup").toBe(true);
    expect(watchdog, "a watchdog ran").toBeDefined();
    if (watchdog) await expectGone([watchdog], 5_000);
    expect(isAlive(editor), "editor").toBe(true);
  } finally {
    killAll(pids);
  }
});

test("a restarted app is guarded too", async () => {
  test.setTimeout(150_000);
  const fixture = await makeAppFixture();
  const pids: number[] = [];
  try {
    const app = await openApp(fixture.userDataDir, fixture.workspace, fixture.home);
    pids.push(app.mainPid);
    const first = await startStrayProcess(app.window, fixture.dir, "stubborn", "first");
    pids.push(first.pid);

    await rm(portFile(fixture.userDataDir), { force: true });
    await app.window
      .evaluate(() => (globalThis.window as PiAppWindow).piApp?.relaunchApplication())
      .catch(() => {
        // The window can close before the call returns.
      });
    await expectGone([app.mainPid], 20_000);
    const next = await connectToApp(fixture.userDataDir);
    pids.push(next.mainPid);
    expect(next.mainPid).not.toBe(app.mainPid);
    await expectGone([first.pid], 5_000);

    await selectNewThread(next, fixture.workspace);
    const second = await startStrayProcess(next.window, fixture.dir, "stubborn", "second");
    const watchdog = await watchdogPid(next.mainPid);
    pids.push(second.pid, ...(watchdog ? [watchdog] : []));
    expect(watchdog, "the restarted app has a watchdog").toBeDefined();

    process.kill(next.mainPid, "SIGKILL");
    await expectGone([second.pid, ...(watchdog ? [watchdog] : [])], 5_000);
  } finally {
    killAll(pids);
  }
});
