import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, readlink, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import { chromium, type Browser } from "playwright";
import {
  buildDesktopLaunchEnv,
  seedAgentDir,
  waitForWorkspaceByPath,
  type LaunchDesktopOptions,
  type PiAppWindow,
} from "./electron-app";

const execFileAsync = promisify(execFile);
const require = createRequire(__filename);
export const desktopDir = resolve(__dirname, "..", "..");
export const strayScript = resolve(__dirname, "stray-process.pl");

const connections: Browser[] = [];

/** Call after each test: a dead app's connection left open breaks the next test's tracing. */
export async function disconnectApps(): Promise<void> {
  await Promise.all(connections.splice(0).map((browser) => browser.close()));
}

export function electronBundle(): string {
  return resolve(require("electron") as string, "..", "..", "..");
}

export interface MacosApp {
  readonly window: Page;
  readonly mainPid: number;
}

/** The environment a test app gets, with a seeded agent folder. */
export async function macosLaunchEnv(
  userDataDir: string,
  options: LaunchDesktopOptions = {},
): Promise<NodeJS.ProcessEnv> {
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  return buildDesktopLaunchEnv(userDataDir, agentDir, { testMode: "background", ...options });
}

/** `open -n` through LaunchServices, so the app gets a coalition of its own. */
export async function openBundle(
  appBundle: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const passed = Object.entries(env).flatMap(([key, value]) =>
    value !== undefined && value !== process.env[key] ? ["--env", `${key}=${value}`] : [],
  );
  const openArgs = ["-n", "-g", "-j", ...passed, appBundle, "--args", ...args];
  const deadline = Date.now() + 5_000;
  for (;;) {
    try {
      await execFileAsync("/usr/bin/open", openArgs, { env });
      return;
    } catch (error) {
      // Right after another run ended, LaunchServices can still refuse with -600.
      if (!String(error).includes("-600") || Date.now() > deadline) throw error;
      await delay(200);
    }
  }
}

export async function openThroughMacos(input: {
  readonly appBundle: string;
  readonly args: readonly string[];
  readonly userDataDir: string;
  readonly options?: LaunchDesktopOptions;
}): Promise<MacosApp> {
  const env = await macosLaunchEnv(input.userDataDir, input.options);
  await rm(portFile(input.userDataDir), { force: true });
  await openBundle(input.appBundle, [...input.args, "--remote-debugging-port=0"], env);
  return connectToApp(input.userDataDir);
}

export function portFile(userDataDir: string): string {
  return join(userDataDir, "DevToolsActivePort");
}

/** Waits for the app that is starting with this user data folder to show its window. */
export async function connectToApp(userDataDir: string): Promise<MacosApp> {
  let port = "";
  await expect
    .poll(
      async () => {
        const content = await readFile(portFile(userDataDir), "utf8").catch(() => "");
        port = content.includes("\n") ? (content.split("\n")[0] ?? "") : "";
        return port;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  connections.push(browser);
  let window: Page | undefined;
  await expect
    .poll(
      () => {
        window = browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((page) => !["", "about:blank"].includes(page.url()));
        return Boolean(window);
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  if (!window) throw new Error("No app window");
  await window.waitForFunction(() => Boolean((globalThis.window as PiAppWindow).piApp));
  return { window, mainPid: await lockPid(userDataDir) };
}

/** The pid of the main process that holds the single instance lock. */
export async function lockPid(userDataDir: string): Promise<number> {
  const target = await readlink(join(userDataDir, "SingletonLock"));
  return Number(target.split("-").pop());
}

/** Creates and selects a thread in the workspace, so that the composer shows. */
export async function selectNewThread(app: MacosApp, workspace: string): Promise<string> {
  const { id } = await waitForWorkspaceByPath(app.window, workspace);
  await app.window.evaluate(
    (workspaceId) =>
      (globalThis.window as PiAppWindow).piApp?.createSession({ workspaceId, title: "guard" }),
    id,
  );
  await expect(app.window.getByTestId("composer")).toBeVisible();
  return id;
}

export type StrayKind = "stubborn" | "tidy" | "parent";

/** Starts a stray process from the selected thread with a `!` command. */
export async function startStrayProcess(
  window: Page,
  dir: string,
  kind: StrayKind,
  name: string = kind,
): Promise<{ readonly pid: number; readonly doneFile: string; readonly lateFile: string }> {
  const pidFile = join(dir, `${name}.pid`);
  const composer = window.getByTestId("composer");
  await composer.fill(`!/usr/bin/perl ${shellQuote(strayScript)} ${shellQuote(pidFile)} ${kind}`);
  await composer.press("Enter");
  return { pid: await readPid(pidFile), doneFile: `${pidFile}.done`, lateFile: `${pidFile}.late` };
}

export async function readPid(pidFile: string, timeoutMs = 30_000): Promise<number> {
  let pid = 0;
  await expect
    .poll(
      async () => {
        pid = Number((await readFile(pidFile, "utf8").catch(() => "")).trim());
        return pid > 0;
      },
      { timeout: timeoutMs },
    )
    .toBe(true);
  return pid;
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function killAll(pids: readonly number[]): void {
  for (const pid of pids) {
    if (pid > 1 && isAlive(pid)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Gone since the check.
      }
    }
  }
}

export async function expectGone(pids: readonly number[], timeoutMs: number): Promise<void> {
  await expect
    .poll(() => pids.filter(isAlive), { timeout: timeoutMs, intervals: [50] })
    .toEqual([]);
}

/** The watchdog that watches this main process, with the command line it runs as. */
export async function findWatchdog(
  mainPid: number,
): Promise<{ readonly pid: number; readonly command: string } | undefined> {
  const { stdout } = await execFileAsync("/bin/ps", ["-axww", "-o", "pid=,command="], {
    maxBuffer: 64 * 1024 * 1024,
  });
  for (const line of stdout.split("\n")) {
    const match = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (match?.[2]?.includes(`pi-gui-process-guard watch ${mainPid} `)) {
      return { pid: Number(match[1]), command: match[2] };
    }
  }
  return undefined;
}

export async function watchdogPid(mainPid: number): Promise<number | undefined> {
  return (await findWatchdog(mainPid))?.pid;
}

/** Asks the app to quit the way Quit in the Dock does. */
export async function requestQuit(mainPid: number): Promise<void> {
  await execFileAsync("/usr/bin/osascript", [
    "-l",
    "JavaScript",
    "-e",
    `ObjC.import("AppKit"); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${mainPid}).terminate;`,
  ]);
}

/** A minimal agent app (no Dock icon) whose executable is a shell script. */
export async function makeScriptApp(dir: string, name: string, script: string): Promise<string> {
  const bundle = join(dir, `${name}.app`);
  const executable = "run";
  await mkdir(join(bundle, "Contents", "MacOS"), { recursive: true });
  await writeFile(
    join(bundle, "Contents", "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>${executable}</string>
<key>CFBundleIdentifier</key><string>test.pi-gui.stand-in.${process.pid}.${Date.now()}</string>
<key>CFBundleName</key><string>${name}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
</dict></plist>
`,
  );
  const path = join(bundle, "Contents", "MacOS", executable);
  await writeFile(path, script);
  await chmod(path, 0o755);
  return bundle;
}

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function delay(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}
