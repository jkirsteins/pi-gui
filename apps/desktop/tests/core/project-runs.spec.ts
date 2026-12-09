import { chmod, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { mkdtemp } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  chooseThreadGrouping,
  commitAllInGitRepo,
  createNamedThread,
  getDesktopState,
  initGitRepo,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";

const platformModifier = process.platform === "darwin" ? "meta" : "control";

interface Rig {
  readonly harness: DesktopHarness;
  readonly window: Page;
  readonly workspacePath: string;
  readonly projectName: string;
  readonly userDataDir: string;
  readonly notificationLogPath: string;
  readonly shell: string;
  readonly launchPaths: readonly string[];
}

async function makeProject(): Promise<string> {
  const workspacePath = await makeWorkspace("runs-project");
  await initGitRepo(workspacePath);
  const write = (name: string, text: string) => writeFile(join(workspacePath, name), text);
  await write(
    "package.json",
    JSON.stringify({
      name: "root-app",
      scripts: {
        hello: "node hello.js",
        boom: "node boom.js",
        where: "node where.js",
        serve: "node serve.js",
        envcheck: "node envcheck.js",
      },
    }),
  );
  await write("hello.js", 'process.stdout.write("\\x1b[31mRED_OUT\\x1b[0m\\n");\n');
  await write("boom.js", "process.exit(3);\n");
  await write("where.js", "console.log(process.cwd());\n");
  await write(
    "serve.js",
    `const fs = require("node:fs");
const { spawn } = require("node:child_process");
const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
fs.writeFileSync("child.pid", String(child.pid));
fs.writeFileSync("serve.pid", String(process.pid));
console.log("SERVE_READY");
setInterval(() => {}, 1000);
`,
  );
  await write(
    "envcheck.js",
    `console.log("MARK=" + process.env.PI_RUN_MARK);
console.log("FORCE=" + process.env.FORCE_COLOR);
process.stdin.on("end", () => console.log("STDIN_CLOSED"));
process.stdin.resume();
`,
  );
  await write("pnpm-workspace.yaml", "packages:\n  - 'packages/*'\n");
  await mkdir(join(workspacePath, "packages", "web"), { recursive: true });
  await writeFile(
    join(workspacePath, "packages", "web", "package.json"),
    JSON.stringify({ name: "@acme/web", scripts: { dev: "vite --port 4173" } }),
  );
  await write("Makefile", "build:\n\techo build\n");
  await write(".gitignore", "*.pid\n");
  await commitAllInGitRepo(workspacePath, "init");
  return workspacePath;
}

async function makeFakeShell(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-fake-shell-"));
  const shell = join(dir, "fake-shell.sh");
  await writeFile(
    shell,
    '#!/bin/sh\nPI_RUN_MARK=from-shell\nexport PI_RUN_MARK\nexec /bin/sh -c "$2"\n',
  );
  await chmod(shell, 0o755);
  return shell;
}

async function launch(
  userDataDir: string,
  workspacePaths: readonly string[],
  shell: string,
  notificationLogPath: string,
): Promise<{ harness: DesktopHarness; window: Page }> {
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: workspacePaths,
    notificationLogPath,
    testMode: "background",
    envOverrides: { SHELL: shell },
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePaths[0]!);
  return { harness, window };
}

async function setUp(extraWorkspaces: readonly string[] = []): Promise<Rig> {
  const userDataDir = await makeUserDataDir("pi-gui-project-runs-");
  const workspacePath = await makeProject();
  const launchPaths = [workspacePath, ...extraWorkspaces];
  const shell = await makeFakeShell();
  const notificationLogPath = join(userDataDir, "notifications.jsonl");
  const { harness, window } = await launch(userDataDir, launchPaths, shell, notificationLogPath);
  await createNamedThread(window, "Base thread");
  await chooseThreadGrouping(window, "workspace");
  return {
    harness,
    window,
    workspacePath,
    projectName: basename(workspacePath),
    userDataDir,
    notificationLogPath,
    shell,
    launchPaths,
  };
}

async function closeAnsweringQuit(harness: DesktopHarness): Promise<void> {
  await harness.electronApp
    .evaluate(({ dialog }) => {
      dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as never;
    })
    .catch(() => undefined);
  await harness.close();
}

function projectHeader(window: Page, projectName: string): Locator {
  return window.locator(".workspace-row", { hasText: projectName });
}

async function openRunMenu(window: Page, projectName: string): Promise<Locator> {
  await projectHeader(window, projectName).hover();
  await window.getByRole("button", { name: `Run a script in ${projectName}` }).click();
  const menu = window.getByTestId("run-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId("run-menu-header")).toContainText("Runs in");
  return menu;
}

function allScripts(menu: Locator): Locator {
  return menu.getByRole("region", { name: "All scripts" });
}

async function runFromMenu(window: Page, projectName: string, script: string): Promise<void> {
  const menu = await openRunMenu(window, projectName);
  await allScripts(menu)
    .getByRole("button", { name: `Run ${script}`, exact: true })
    .click();
  await expect(menu).toBeHidden();
}

function runRow(window: Page, script: string): Locator {
  return window
    .getByTestId("run-row")
    .filter({ has: window.locator(".session-row__title", { hasText: new RegExp(`^${script}$`) }) });
}

async function expectRunState(row: Locator, state: string): Promise<void> {
  await expect(row.first()).toHaveAttribute("data-run-state", state, { timeout: 20_000 });
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

async function expectPidsGone(pids: readonly number[]): Promise<void> {
  await expect.poll(() => pids.map(pidAlive), { timeout: 15_000 }).toEqual(pids.map(() => false));
}

async function startServe(rig: Rig): Promise<number[]> {
  await Promise.all(
    ["serve.pid", "child.pid"].map((name) => rm(join(rig.workspacePath, name), { force: true })),
  );
  await runFromMenu(rig.window, rig.projectName, "serve");
  return readServePids(rig.workspacePath);
}

async function readServePids(workspacePath: string): Promise<number[]> {
  let pids: number[] = [];
  await expect
    .poll(
      async () => {
        pids = await Promise.all(
          ["serve.pid", "child.pid"].map(async (name) =>
            Number(await readFile(join(workspacePath, name), "utf8").catch(() => "0")),
          ),
        );
        return pids.every((pid) => pid > 0);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  return pids;
}

async function xtermText(window: Page): Promise<string> {
  return (await window.getByTestId("run-output").locator(".xterm-rows").textContent()) ?? "";
}

async function mockPromptAnswers(
  harness: DesktopHarness,
  answers: number[],
  logPath: string,
): Promise<void> {
  await harness.electronApp.evaluate(
    ({ dialog }, { queued, path }) => {
      const fs = process.getBuiltinModule("node:fs");
      dialog.showMessageBox = (async (...args: unknown[]) => {
        const options = (args.length > 1 ? args[1] : args[0]) as { message?: string };
        fs.appendFileSync(path, `${options.message ?? ""}\n`);
        return { response: queued.shift() ?? 1, checkboxChecked: false };
      }) as never;
    },
    { queued: answers, path: logPath },
  );
}

async function promptLines(logPath: string): Promise<string[]> {
  return (await readFile(logPath, "utf8").catch(() => "")).split("\n").filter(Boolean);
}

async function appRunning(harness: DesktopHarness): Promise<boolean> {
  try {
    await harness.electronApp.evaluate(({ app }) => app.isReady());
    return true;
  } catch {
    return false;
  }
}

test("the menu lists, searches and pins the scripts", async () => {
  test.setTimeout(120_000);
  const otherPath = await makeWorkspace("runs-empty-project");
  const rig = await setUp([otherPath]);
  let harness = rig.harness;
  try {
    let window = rig.window;
    await waitForWorkspaceByPath(window, otherPath);

    const before = (await readdir(rig.workspacePath)).sort();
    const header = projectHeader(window, rig.projectName);
    await header.hover();
    const runButton = window.getByRole("button", { name: `Run a script in ${rig.projectName}` });
    const plusButton = window.getByRole("button", { name: `New thread in ${rig.projectName}` });
    const runBox = await runButton.boundingBox();
    const plusBox = await plusButton.boundingBox();
    expect(runBox!.x).toBeLessThan(plusBox!.x);

    let menu = await openRunMenu(window, rig.projectName);
    await expect(menu.getByTestId("run-menu-header")).toHaveText(
      `Runs in ${rig.projectName} on main`,
    );
    const all = allScripts(menu);
    await expect(all.getByText("package.json", { exact: true })).toBeVisible();
    await expect(all.getByText("@acme/web", { exact: true })).toBeVisible();
    await expect(all.getByText("Makefile", { exact: true })).toBeVisible();
    await expect(
      all.locator('[data-script-id="package:@acme/web:dev"] .run-menu__command'),
    ).toHaveText("vite --port 4173");
    await expect(all.locator('[data-script-id="make:build"] .run-menu__command')).toHaveText(
      "make build",
    );
    await expect(all.locator('[data-script-id="root:hello"] .run-menu__command')).toHaveText(
      "node hello.js",
    );

    await menu.getByLabel("Search scripts").fill("dev");
    await expect(menu.getByTestId("run-menu-script")).toHaveCount(1);
    await expect(menu.getByTestId("run-menu-script")).toHaveAttribute(
      "data-script-id",
      "package:@acme/web:dev",
    );
    await menu.getByLabel("Search scripts").fill("");
    await expect(menu.getByTestId("run-menu-script")).toHaveCount(7);

    await menu.getByRole("button", { name: "Pin hello", exact: true }).click();
    const pinned = menu.getByRole("region", { name: "Pinned" });
    await expect(pinned.getByTestId("run-menu-script")).toHaveCount(1);
    await expect(pinned.getByText("hello", { exact: true })).toBeVisible();
    await window.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    await harness.close();
    const third = await launch(
      rig.userDataDir,
      rig.launchPaths,
      rig.shell,
      rig.notificationLogPath,
    );
    harness = third.harness;
    window = third.window;
    await waitForWorkspaceByPath(window, otherPath);
    await chooseThreadGrouping(window, "workspace");
    menu = await openRunMenu(window, rig.projectName);
    await expect(
      menu.getByRole("region", { name: "Pinned" }).getByText("hello", { exact: true }),
    ).toBeVisible();
    await window.keyboard.press("Escape");

    menu = await openRunMenu(window, basename(otherPath));
    await expect(menu.getByText("No scripts found in package.json or Makefile")).toBeVisible();
    expect((await readdir(rig.workspacePath)).sort()).toEqual(before);
  } finally {
    await closeAnsweringQuit(harness);
  }
});

test("a script runs in the project folder and its row appears under the project", async () => {
  test.setTimeout(90_000);
  const rig = await setUp();
  try {
    const { window } = rig;
    const before = await getDesktopState(window);
    await runFromMenu(window, rig.projectName, "where");
    const row = runRow(window, "where");
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId("run-row-label")).toHaveText("main");
    await expectRunState(row, "succeeded");
    const after = await getDesktopState(window);
    expect(after.selectedSessionId).toBe(before.selectedSessionId);
    expect(after.activeView).toBe("threads");

    await row.click();
    await expect(window.getByTestId("run-view")).toBeVisible();
    await expect
      .poll(async () => (await xtermText(window)).replace(/\s+/g, ""), { timeout: 15_000 })
      .toContain(rig.workspacePath.replace(/\s+/g, ""));
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("rows show running, succeeded, failed and stopped runs", async () => {
  test.setTimeout(120_000);
  const rig = await setUp();
  try {
    const { window } = rig;
    await runFromMenu(window, rig.projectName, "hello");
    await runFromMenu(window, rig.projectName, "boom");
    await runFromMenu(window, rig.projectName, "serve");

    const hello = runRow(window, "hello");
    const boom = runRow(window, "boom");
    const serve = runRow(window, "serve");
    await expectRunState(hello, "succeeded");
    await expectRunState(boom, "failed");
    await expectRunState(serve, "running");
    await expect(hello.getByTestId("run-state-mark")).toHaveAttribute("data-state", "succeeded");
    await expect(boom.getByTestId("run-state-mark")).toHaveAttribute("title", "Exit code 3");

    for (const row of [hello, boom, serve]) {
      await expect(row.getByTestId("run-row-label")).toHaveText("main");
    }
    const baseThread = window.locator(".session-row", { hasText: "Base thread" });
    const baseY = (await baseThread.boundingBox())!.y;
    for (const row of [hello, boom, serve]) {
      expect((await row.boundingBox())!.y).toBeLessThan(baseY);
    }

    await expect(
      serve.getByTestId("run-state-mark").locator(".session-row__status--running"),
    ).toBeVisible();
    const seen = new Set<string>();
    await expect
      .poll(
        async () => {
          const text = (await serve.getByTestId("run-row-time").textContent()) ?? "";
          expect(text).toMatch(/^\d+s$/);
          seen.add(text);
          return seen.size;
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(1);
    await serve.hover();
    await expect(serve.getByRole("button", { name: "Archive serve" })).toHaveCount(0);

    await expect(hello.getByTestId("run-row-time")).toHaveText("now");
    await window.waitForTimeout(2000);
    await expect(hello.getByTestId("run-row-time")).toHaveText("now");

    await serve.getByRole("button", { name: "Stop serve" }).click();
    await expectRunState(serve, "stopped");
    await expect(serve.getByTestId("run-state-mark")).toHaveAttribute("data-state", "stopped");

    await boom.hover();
    await boom.getByRole("button", { name: "Archive boom" }).click();
    await expect(runRow(window, "boom")).toHaveCount(0);
    await window.getByRole("button", { name: /^Archived/ }).click();
    const archived = window.locator(".session-list--archived");
    await expect(archived.getByTestId("run-row")).toHaveCount(1);
    await expect(archived.getByTestId("run-row")).toContainText("boom");
    await archived.getByTestId("run-row").hover();
    await archived.getByRole("button", { name: "Restore boom" }).click();
    await expect(runRow(window, "boom")).toHaveCount(1);
    await expect(window.locator(".session-list--archived")).toHaveCount(0);

    await chooseThreadGrouping(window, "time");
    const today = window.locator('section[aria-label="Today"]');
    await expect(today.getByTestId("run-row")).toHaveCount(3);
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("selecting a run row opens its output with colours", async () => {
  test.setTimeout(90_000);
  const rig = await setUp();
  try {
    const { window } = rig;
    await runFromMenu(window, rig.projectName, "hello");
    const row = runRow(window, "hello");
    await expectRunState(row, "succeeded");
    await row.click();

    const view = window.getByTestId("run-view");
    await expect(view).toBeVisible();
    await expect(view.getByTestId("run-view-title")).toHaveText("hello");
    await expect(view.getByTestId("run-view-command")).toHaveText("npm run hello");
    await expect(view.getByTestId("run-view-state")).toHaveText("succeeded");
    await expect(view.getByTestId("run-view-started")).not.toHaveText("");
    await expect(view.getByTestId("run-view-duration")).toHaveText(/^\d+s$/);
    await expect(view.getByTestId("run-view-end")).toHaveText("Exit code 0");
    const red = view.getByTestId("run-output").locator(".xterm-rows .xterm-fg-1");
    await expect(red.filter({ hasText: "RED_OUT" }).first()).toBeVisible({ timeout: 15_000 });
    await expect(window.locator(".session-row--active")).toHaveCount(1);
    await expect(row.first()).toHaveClass(/session-row--active/);

    await window.locator(".session-row", { hasText: "Base thread" }).click();
    await expect(window.getByTestId("run-view")).toHaveCount(0);
    await expect(window.getByTestId("composer")).toBeVisible();
    await expect(window.locator(".session-row--active")).toHaveCount(1);
    await expect(runRow(window, "hello").first()).not.toHaveClass(/session-row--active/);
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("an active script shows stop and show instead of run", async () => {
  test.setTimeout(90_000);
  const rig = await setUp();
  try {
    const { window } = rig;
    let menu = await openRunMenu(window, rig.projectName);
    await menu.getByRole("button", { name: "Pin serve", exact: true }).click();
    await expect(menu.getByRole("region", { name: "Pinned" })).toBeVisible();
    await allScripts(menu).getByRole("button", { name: "Run serve", exact: true }).click();
    await expect(menu).toBeHidden();
    await expectRunState(runRow(window, "serve"), "running");

    menu = await openRunMenu(window, rig.projectName);
    const running = menu.getByRole("region", { name: "Running" });
    await expect(running.getByTestId("run-menu-running")).toContainText("serve");
    await expect(running.getByTestId("run-menu-running")).toContainText(/\d+s/);
    await expect(running.getByRole("button", { name: "Stop serve" })).toBeVisible();
    for (const name of ["Pinned", "All scripts"]) {
      const section = menu.getByRole("region", { name });
      await expect(section.getByRole("button", { name: "Stop serve" })).toBeVisible();
      await expect(section.getByRole("button", { name: "Show serve" })).toBeVisible();
      await expect(section.getByRole("button", { name: "Run serve", exact: true })).toHaveCount(0);
    }
    await allScripts(menu).getByRole("button", { name: "Show serve" }).click();
    await expect(window.getByTestId("run-view")).toBeVisible();
    await expect(window.getByTestId("run-view-title")).toHaveText("serve");

    const workspaceId = (await getDesktopState(window)).selectedWorkspaceId;
    const refusal = await window.evaluate(
      (id) =>
        globalThis.window.piApp!.startScriptRun(id, "root:serve").then(
          () => "started",
          (error: unknown) => String(error),
        ),
      workspaceId,
    );
    expect(refusal).toMatch(/already running/);
    const active = (await getDesktopState(window)).scriptRuns.filter(
      (run) => run.state === "running",
    );
    expect(active).toHaveLength(1);
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("a run sees the shell's environment and gets no input", async () => {
  test.setTimeout(90_000);
  const rig = await setUp();
  try {
    const { window } = rig;
    await runFromMenu(window, rig.projectName, "envcheck");
    const row = runRow(window, "envcheck");
    await expectRunState(row, "succeeded");
    await row.click();
    await expect.poll(() => xtermText(window), { timeout: 15_000 }).toContain("STDIN_CLOSED");
    const text = await xtermText(window);
    expect(text).toContain("MARK=from-shell");
    expect(text).toContain("FORCE=1");
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("stop from the menu, the row and the view ends the script and its child", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  try {
    const { window } = rig;

    let pids = await startServe(rig);
    let menu = await openRunMenu(window, rig.projectName);
    await menu
      .getByRole("region", { name: "Running" })
      .getByRole("button", { name: "Stop serve" })
      .click();
    await expectPidsGone(pids);
    await expectRunState(runRow(window, "serve"), "stopped");
    await window.keyboard.press("Escape");

    pids = await startServe(rig);
    const row = runRow(window, "serve").first();
    await expectRunState(row, "running");
    await row.hover();
    await row.getByRole("button", { name: "Stop serve" }).click();
    await expectPidsGone(pids);
    await expectRunState(row, "stopped");

    pids = await startServe(rig);
    const newest = runRow(window, "serve").first();
    await expectRunState(newest, "running");
    await newest.click();
    const view = window.getByTestId("run-view");
    await expect(view.getByTestId("run-view-spinner")).toBeVisible();
    const seen = new Set<string>();
    await expect
      .poll(
        async () => {
          const text = (await view.getByTestId("run-view-duration").textContent()) ?? "";
          expect(text).toMatch(/^\d+s$/);
          seen.add(text);
          return seen.size;
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(1);
    await view.getByRole("button", { name: "Stop", exact: true }).click();
    await expectPidsGone(pids);
    await expect(view.getByTestId("run-view-state")).toHaveText("stopped");
    await expectRunState(runRow(window, "serve").first(), "stopped");
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("a run keeps running after its window closes and every runtime crashes", async () => {
  test.setTimeout(120_000);
  const rig = await setUp();
  try {
    const { window, harness } = rig;
    const pids = await startServe(rig);
    await expectRunState(runRow(window, "serve"), "running");

    const existing = new Set(harness.electronApp.windows());
    await harness.electronApp.evaluate(({ BrowserWindow }, modifier) => {
      BrowserWindow.getAllWindows()[0]?.webContents.sendInputEvent({
        type: "keyDown",
        keyCode: "n",
        modifiers: [modifier as "meta" | "control", "shift"],
      });
    }, platformModifier);
    await expect
      .poll(() => harness.electronApp.windows().filter((page) => !existing.has(page)).length)
      .toBe(1);
    const second = harness.electronApp.windows().find((page) => !existing.has(page))!;
    await second.waitForFunction(() => Boolean(globalThis.window.piApp), undefined, {
      timeout: 15_000,
    });

    const firstWindow = await harness.electronApp.browserWindow(window);
    await firstWindow.evaluate((browserWindow: import("electron").BrowserWindow) => {
      browserWindow.close();
    });
    await expect.poll(() => harness.electronApp.windows().length).toBe(1);

    const runtimes = await harness.electronApp.evaluate(
      () =>
        (
          globalThis as unknown as {
            __PI_APP_TEST_HOOKS?: { runtimeProcesses(): { pid?: number }[] };
          }
        ).__PI_APP_TEST_HOOKS?.runtimeProcesses() ?? [],
    );
    const runtimePids = runtimes.flatMap((entry) => (entry.pid ? [entry.pid] : []));
    expect(runtimePids.length).toBeGreaterThan(0);
    for (const pid of runtimePids) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    }
    await second.waitForTimeout(2000);
    expect(pids.map(pidAlive)).toEqual([true, true]);
    await expectRunState(second.getByTestId("run-row").filter({ hasText: "serve" }), "running");
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("quit asks, cancel keeps the run, quit stops it", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  let harness = rig.harness;
  try {
    const { window } = rig;
    const pids = await startServe(rig);
    await expectRunState(runRow(window, "serve"), "running");
    const promptLog = join(rig.userDataDir, "prompts.log");
    await mockPromptAnswers(harness, [1, 1, 0], promptLog);

    await harness.electronApp.evaluate(({ app }) => app.quit());
    await expect.poll(async () => (await promptLines(promptLog)).length).toBe(1);
    expect(await appRunning(harness)).toBe(true);
    expect(pids.map(pidAlive)).toEqual([true, true]);

    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close();
    });
    await expect.poll(async () => (await promptLines(promptLog)).length).toBe(2);
    await expect
      .poll(() =>
        harness.electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
      )
      .toBe(1);
    expect(await appRunning(harness)).toBe(true);
    expect(pids.map(pidAlive)).toEqual([true, true]);

    const exited = new Promise<void>((resolve) =>
      harness.electronApp.process().once("exit", () => resolve()),
    );
    await harness.electronApp.evaluate(({ app }) => app.quit()).catch(() => undefined);
    await exited;
    expect(await promptLines(promptLog)).toEqual(
      Array(3).fill("1 run is still running. Quit and stop it?"),
    );
    await expectPidsGone(pids);

    const restarted = await launch(
      rig.userDataDir,
      rig.launchPaths,
      rig.shell,
      rig.notificationLogPath,
    );
    harness = restarted.harness;
    const row = runRow(restarted.window, "serve");
    await expect(row.first()).toHaveAttribute("data-run-state", "stopped");
    await expect(row.first().getByTestId("run-state-mark")).toHaveAttribute(
      "title",
      "Stopped (app quit)",
    );
  } finally {
    await closeAnsweringQuit(harness);
  }
});

test("success and failure notify, a stop does not", async () => {
  test.setTimeout(120_000);
  const rig = await setUp();
  try {
    const { window } = rig;
    await runFromMenu(window, rig.projectName, "hello");
    await runFromMenu(window, rig.projectName, "boom");
    await expectRunState(runRow(window, "hello"), "succeeded");
    await expectRunState(runRow(window, "boom"), "failed");
    await startServe(rig);
    const serve = runRow(window, "serve").first();
    await serve.hover();
    await serve.getByRole("button", { name: "Stop serve" }).click();
    await expectRunState(serve, "stopped");

    const read = async () =>
      (await readFile(rig.notificationLogPath, "utf8").catch(() => ""))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { title: string; body: string });
    await expect.poll(async () => (await read()).length, { timeout: 15_000 }).toBeGreaterThan(1);
    await window.waitForTimeout(1000);
    const entries = (await read()).filter((entry) => /^(hello|boom|serve) /.test(entry.body));
    expect(entries.every((entry) => entry.title === rig.projectName)).toBe(true);
    const bodies = entries.map((entry) => entry.body);
    expect(bodies.filter((body) => /^hello succeeded in \d+s$/.test(body))).toHaveLength(1);
    expect(bodies.filter((body) => body === "boom failed (exit 3)")).toHaveLength(1);
    expect(bodies.filter((body) => body.startsWith("serve "))).toHaveLength(0);
  } finally {
    await closeAnsweringQuit(rig.harness);
  }
});

test("output and result are shown after a restart", async () => {
  test.setTimeout(150_000);
  const rig = await setUp();
  let harness = rig.harness;
  try {
    const { window } = rig;
    await runFromMenu(window, rig.projectName, "hello");
    await runFromMenu(window, rig.projectName, "boom");
    await expectRunState(runRow(window, "hello"), "succeeded");
    await expectRunState(runRow(window, "boom"), "failed");
    await runRow(window, "hello").click();
    await expect(window.getByTestId("run-view")).toBeVisible();
    await expect(window.getByTestId("run-view-end")).toHaveText("Exit code 0");

    await harness.close();
    const restarted = await launch(
      rig.userDataDir,
      rig.launchPaths,
      rig.shell,
      rig.notificationLogPath,
    );
    harness = restarted.harness;
    const next = restarted.window;
    await expect(next.getByTestId("run-view")).toHaveCount(0);
    await expect(next.getByTestId("composer")).toBeVisible({ timeout: 20_000 });
    await expect(next.locator(".session-row--active")).toHaveCount(1);
    await expect(next.locator(".session-row--active")).toContainText("Base thread");

    const hello = runRow(next, "hello");
    const boom = runRow(next, "boom");
    await expect(hello.getByTestId("run-state-mark")).toHaveAttribute("data-state", "succeeded");
    await expect(boom.getByTestId("run-state-mark")).toHaveAttribute("data-state", "failed");
    await expect(boom.getByTestId("run-state-mark")).toHaveAttribute("title", "Exit code 3");

    await hello.click();
    await expect(next.getByTestId("run-view-end")).toHaveText("Exit code 0");
    const red = next.getByTestId("run-output").locator(".xterm-rows .xterm-fg-1");
    await expect(red.filter({ hasText: "RED_OUT" }).first()).toBeVisible({ timeout: 15_000 });
  } finally {
    await closeAnsweringQuit(harness);
  }
});
