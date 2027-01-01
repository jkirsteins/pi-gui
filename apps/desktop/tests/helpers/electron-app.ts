import { execFile, spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { delimiter, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { deflateSync } from "node:zlib";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { _electron as electron, type ElectronApplication } from "playwright";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { PiDesktopApi } from "../../contracts/ipc";
import { splitStageTitle } from "../../contracts/stage-title";
import type {
  DesktopAppState,
  NewThreadEnvironment,
  SelectedTranscriptRecord,
  SessionRecord,
  WorkspaceRecord,
} from "../../contracts/desktop-state";
import { resolvePackagedAppExecutable } from "./packaged-app";
import { TINY_PNG_BASE64, desktopShortcut } from "./native-input";

export {
  copyAppBundle,
  extractAppBundleFromReleaseZip,
  extractPackagedReleaseZipAppBundle,
  resolveAppBundleExecutable,
  resolvePackagedAppBundle,
  resolvePackagedAppExecutable,
  resolvePackagedReleaseZip,
} from "./packaged-app";
export * from "./native-input";

const desktopDir = resolve(__dirname, "..", "..");
const execFileAsync = promisify(execFile);
const require = createRequire(__filename);
const electronCheck = spawnSync(
  process.execPath,
  [resolve(desktopDir, "..", "..", "scripts", "check-electron-install.mjs")],
  { encoding: "utf8" },
);
if (electronCheck.status !== 0) {
  throw new Error(electronCheck.stderr.trim() || "Electron check failed");
}
const electronExecutablePath = require("electron") as string;
const REAL_AUTH_ENV_VAR = "PI_APP_REAL_AUTH";
// Quit is bounded at a few seconds in main; past this the app is stuck, not slow.
const APP_EXIT_TIMEOUT_MS = 30_000;
// After `will-quit` pi-gui's own quit work is done and only Electron tearing down its processes
// is left. On a heavily loaded machine that alone was measured at up to about 40 s (exit code 0),
// so it gets this much longer before the app counts as stuck.
const APP_TEARDOWN_GRACE_MS = 90_000;
export const WILL_QUIT_MARKER = "[test quit] will-quit";
const APP_OUTPUT_TAIL_LINES = 40;
const REAL_AUTH_SOURCE_DIR_ENV_VAR = "PI_APP_REAL_AUTH_SOURCE_DIR";
const REQUIRED_REAL_AUTH_FILES = ["auth.json"] as const;
const OPTIONAL_REAL_AUTH_FILES = ["settings.json", "models.json"] as const;
// Provider auth env vars the pi runtime honors that do NOT end in `_API_KEY`
// (see the runtime's `Environment Variables` help block). Every `*_API_KEY`
// var is scrubbed dynamically below, so this only needs the exceptions.
const NON_API_KEY_PROVIDER_ENV_VARS = [
  "ANTHROPIC_OAUTH_TOKEN",
  "AWS_PROFILE",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "AWS_BEARER_TOKEN_BEDROCK",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_GATEWAY_ID",
] as const;

// Any ambient provider credential connects a provider in the isolated runtime,
// which silently poisons "no providers connected" assertions on developer
// machines that export keys the hardcoded list happened to miss. Scrub the full
// class instead: every `*_API_KEY` var plus the documented non-suffixed ones.
function isProviderAuthEnvVar(key: string): boolean {
  return (
    key.endsWith("_API_KEY") || (NON_API_KEY_PROVIDER_ENV_VARS as readonly string[]).includes(key)
  );
}
export type PiAppWindow = Window & { piApp?: PiDesktopApi };
export type DesktopTestMode = "foreground" | "background";

export interface DesktopHarness {
  electronApp: ElectronApplication;
  firstWindow(): Promise<Page>;
  focusWindow(): Promise<void>;
  close(): Promise<void>;
}

/** Replaces the app's `<userData>/bin` launchers with the given scripts, so a bare tool name runs them. */
export async function replaceToolLaunchers(
  harness: DesktopHarness,
  scripts: { readonly openspec?: string; readonly backlog?: string },
): Promise<void> {
  const userData = await harness.electronApp.evaluate(({ app }) => app.getPath("userData"));
  for (const [name, script] of Object.entries(scripts)) {
    const file = join(userData, "bin", name);
    await access(file).catch(() => {
      throw new Error(`No ${name} launcher at ${file}`);
    });
    await writeFile(file, script, "utf8");
    await chmod(file, 0o755);
  }
}

export interface LaunchDesktopOptions {
  readonly initialWorkspaces?: readonly string[];
  readonly notificationLogPath?: string;
  readonly testMode?: DesktopTestMode;
  readonly agentDir?: string;
  readonly realAuthSourceDir?: string;
  readonly enabledModels?: readonly string[];
  readonly scrubProviderEnv?: boolean;
  readonly envOverrides?: Readonly<Record<string, string | undefined>>;
  readonly inheritParentEnv?: boolean;
  readonly recordVideoDir?: string;
  readonly recordVideoSize?: { readonly width: number; readonly height: number };
}

export interface SeedAgentDirOptions {
  readonly withOpenAiAuth?: boolean;
  readonly withDefaultModel?: boolean;
  readonly enabledModels?: readonly string[];
}

export interface RealAuthConfig {
  readonly enabled: boolean;
  readonly sourceDir?: string;
  readonly skipReason?: string;
}

export function getRealAuthConfig(): RealAuthConfig {
  if (process.env[REAL_AUTH_ENV_VAR] !== "1") {
    return {
      enabled: false,
      skipReason: `Set ${REAL_AUTH_ENV_VAR}=1 and ${REAL_AUTH_SOURCE_DIR_ENV_VAR}=/absolute/path/to/agent to run this spec.`,
    };
  }

  const sourceDir = process.env[REAL_AUTH_SOURCE_DIR_ENV_VAR]?.trim();
  if (!sourceDir) {
    return {
      enabled: false,
      skipReason: `Set ${REAL_AUTH_SOURCE_DIR_ENV_VAR}=/absolute/path/to/agent when ${REAL_AUTH_ENV_VAR}=1.`,
    };
  }

  return {
    enabled: true,
    sourceDir: resolve(sourceDir),
  };
}

function isWorkspacePaths(
  options: readonly string[] | LaunchDesktopOptions,
): options is readonly string[] {
  return Array.isArray(options);
}

function normalizeLaunchOptions(
  options: readonly string[] | LaunchDesktopOptions,
): LaunchDesktopOptions {
  return isWorkspacePaths(options) ? { initialWorkspaces: options } : options;
}

function electronCliArgs(entry?: string): string[] {
  const args = entry ? [entry] : [];
  if (process.platform === "linux") {
    // A never-shown X11 window draws ~1.5 frames/s, which starves rAF-driven layout
    // and native wheel scrolling in background test mode.
    args.push("--disable-gpu", "--no-sandbox", "--disable-frame-rate-limit");
  }
  return args;
}

export async function launchDesktop(
  userDataDir: string,
  options: readonly string[] | LaunchDesktopOptions = [],
): Promise<DesktopHarness> {
  const normalized = normalizeLaunchOptions(options);
  const agentDir = await prepareAgentDir(userDataDir, normalized);
  const env = buildDesktopLaunchEnv(userDataDir, agentDir, normalized);
  // Playwright's Electron video recorder can stall loadURL on Linux, leaving a
  // placeholder BrowserWindow whose URL never leaves empty. Skip it there;
  // callers still capture screenshots and traces.
  const recordVideo =
    normalized.recordVideoDir && process.platform !== "linux"
      ? {
          recordVideo: {
            dir: normalized.recordVideoDir,
            ...(normalized.recordVideoSize ? { size: normalized.recordVideoSize } : {}),
          },
        }
      : {};
  const electronApp = await electron.launch({
    args: electronCliArgs(desktopDir),
    cwd: desktopDir,
    env,
    ...recordVideo,
  });

  return createDesktopHarness(electronApp);
}

export async function spawnDesktopProcess(
  userDataDir: string,
  options: readonly string[] | LaunchDesktopOptions = [],
): Promise<ChildProcess> {
  const normalized = normalizeLaunchOptions(options);
  const agentDir = await prepareAgentDir(userDataDir, normalized);
  const env = buildDesktopLaunchEnv(userDataDir, agentDir, normalized);
  return spawn(electronExecutablePath, electronCliArgs(desktopDir), {
    cwd: desktopDir,
    env,
    stdio: "ignore",
  });
}

export async function launchPackagedDesktop(
  userDataDir: string,
  options: readonly string[] | LaunchDesktopOptions = [],
): Promise<DesktopHarness> {
  const normalized = normalizeLaunchOptions(options);
  const agentDir = await prepareAgentDir(userDataDir, normalized);
  const env = buildDesktopLaunchEnv(userDataDir, agentDir, normalized);
  const releaseDir = resolvePackagedReleaseDir(process.env.PI_APP_TEST_RELEASE_DIR);
  const executablePath = await resolvePackagedAppExecutable(releaseDir);
  return launchDesktopExecutable(executablePath, env);
}

export async function launchDesktopByExecutable(
  executablePath: string,
  userDataDir: string,
  options: readonly string[] | LaunchDesktopOptions = [],
): Promise<DesktopHarness> {
  const normalized = normalizeLaunchOptions(options);
  const agentDir = await prepareAgentDir(userDataDir, normalized);
  const env = buildDesktopLaunchEnv(userDataDir, agentDir, normalized);
  return launchDesktopExecutable(executablePath, env);
}

async function launchDesktopExecutable(
  executablePath: string,
  env: NodeJS.ProcessEnv,
): Promise<DesktopHarness> {
  const electronApp = await electron.launch({
    executablePath,
    args: electronCliArgs(),
    cwd: dirname(executablePath),
    env,
  });

  return createDesktopHarness(electronApp);
}

function isPlaceholderElectronPage(page: Page): boolean {
  const url = page.url();
  return url === "" || url === "about:blank";
}

async function waitForDesktopRendererPage(
  electronApp: ElectronApplication,
  timeoutMs = 30_000,
): Promise<Page> {
  const deadline = Date.now() + timeoutMs;
  const pick = () =>
    electronApp.windows().find((candidate) => !isPlaceholderElectronPage(candidate));
  const existing = pick();
  if (existing) {
    return existing;
  }

  while (Date.now() < deadline) {
    const found = pick();
    if (found) {
      return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const urls = electronApp.windows().map((candidate) => candidate.url() || "<empty>");
  throw new Error(
    `Timed out waiting for desktop renderer window (urls: ${urls.join(", ") || "<none>"})`,
  );
}

function createDesktopHarness(electronApp: ElectronApplication): DesktopHarness {
  let page: Page | undefined;
  const outputTail: string[] = [];
  let reachedWillQuit = false;
  electronApp.process().stderr?.on("data", (chunk: Buffer) => {
    const text = chunk.toString("utf8");
    if (!reachedWillQuit && text.includes(WILL_QUIT_MARKER)) {
      reachedWillQuit = true;
      allowElectronTeardown();
    }
    outputTail.push(...text.split("\n").filter(Boolean));
    outputTail.splice(0, Math.max(0, outputTail.length - APP_OUTPUT_TAIL_LINES));
  });

  async function getWindow(): Promise<Page> {
    if (!page) {
      // Playwright's Electron video recorder can expose an empty page before the
      // real BrowserWindow finishes loadURL. firstWindow() would attach to that
      // placeholder and hang on domcontentloaded.
      page = await waitForDesktopRendererPage(electronApp);
      await page.waitForLoadState("domcontentloaded");
      await page.waitForFunction(() => Boolean(globalThis.window.piApp), undefined, {
        timeout: 15_000,
      });
    }
    return page;
  }

  return {
    electronApp,
    firstWindow: () => getWindow(),
    focusWindow: async () => {
      const appPage = await getWindow();
      await electronApp.evaluate(({ BrowserWindow, app }) => {
        const window = BrowserWindow.getAllWindows()[0];
        window?.restore();
        window?.show();
        app.focus({ steal: true });
        window?.focus();
      });
      if (process.platform === "darwin") {
        await focusElectronAppProcess(electronApp);
      }
      await electronApp.evaluate(({ BrowserWindow, app }) => {
        const window = BrowserWindow.getAllWindows()[0];
        app.focus({ steal: true });
        window?.focus();
      });
      await appPage.bringToFront();
      await expect
        .poll(
          async () => {
            const nativeFocused = await electronApp.evaluate(({ BrowserWindow }) => {
              const window = BrowserWindow.getAllWindows()[0];
              return window?.isFocused() ?? false;
            });
            if (nativeFocused) {
              return true;
            }
            return appPage.evaluate(() => document.hasFocus());
          },
          { timeout: 5_000 },
        )
        .toBe(true);
    },
    close: async () => {
      // Playwright waits with no bound until the app and every process holding its output
      // pipes are gone, and the worker's teardown then hangs on the same wait. Log quit's
      // progress to the output and fail fast instead.
      let timer: NodeJS.Timeout | undefined;
      const timedOut = new Promise<false>((resolveTimeout) => {
        timer = setTimeout(() => resolveTimeout(false), APP_EXIT_TIMEOUT_MS);
      });
      const closed = electronApp
        .evaluate(({ app, BrowserWindow, dialog }) => {
          const log = (stage: string) => process.stderr.write(`[test quit] ${stage}\n`);
          // The quit prompt for running threads is answered "Quit now", so a test that quits
          // with threads running keeps the quit it always had. A test that checks the prompt
          // sets the marker and answers it itself.
          if (!(globalThis as { __piQuitPromptAnswered?: boolean }).__piQuitPromptAnswered) {
            const previous = dialog.showMessageBox;
            dialog.showMessageBox = ((...args: unknown[]) => {
              const options = (args.length > 1 ? args[1] : args[0]) as { buttons?: string[] };
              if (options?.buttons?.includes("Pause and quit")) {
                return Promise.resolve({ response: 1, checkboxChecked: false });
              }
              return (previous as (...rest: unknown[]) => unknown).apply(dialog, args);
            }) as never;
          }
          app.prependListener("before-quit", () => log("before-quit"));
          app.once("will-quit", () => log("will-quit"));
          for (const window of BrowserWindow.getAllWindows()) {
            window.on("close", (event) =>
              log(`window ${window.id} close${event.defaultPrevented ? " held" : ""}`),
            );
          }
        })
        .catch(() => undefined)
        .then(() => electronApp.close())
        .then(() => true);
      const exited = await Promise.race([closed, timedOut]).finally(() => clearTimeout(timer));
      if (exited) return;
      if (reachedWillQuit) {
        let graceTimer: NodeJS.Timeout | undefined;
        const graceOver = new Promise<false>((resolveGrace) => {
          graceTimer = setTimeout(() => resolveGrace(false), APP_TEARDOWN_GRACE_MS);
        });
        const exitedLate = await Promise.race([closed, graceOver]).finally(() =>
          clearTimeout(graceTimer),
        );
        if (exitedLate) return;
      }
      closed.catch(() => undefined);
      const appProcess = electronApp.process();
      const exitState =
        appProcess.exitCode === null && appProcess.signalCode === null
          ? "is still running"
          : `exited (${appProcess.exitCode ?? appProcess.signalCode})`;
      const leftovers = await processGroupListing(appProcess.pid);
      // Playwright launches the app as a process group leader, so this also ends the
      // processes it started that still hold its output pipes.
      if (appProcess.pid && process.platform !== "win32") {
        try {
          process.kill(-appProcess.pid, "SIGKILL");
        } catch {
          // The group is already gone.
        }
      } else {
        appProcess.kill("SIGKILL");
      }
      throw new Error(
        [
          reachedWillQuit
            ? `The app reached will-quit but did not exit within ${(APP_EXIT_TIMEOUT_MS + APP_TEARDOWN_GRACE_MS) / 1000} s of quitting, so it was killed. The app ${exitState}.`
            : `The app did not finish closing within ${APP_EXIT_TIMEOUT_MS / 1000} s of quitting, so it was killed. The app ${exitState}.`,
          `Processes left in its group:\n${leftovers}`,
          `Last app output:\n${outputTail.join("\n")}`,
        ].join("\n"),
      );
    },
  };
}

/**
 * Gives the running test the time the harness itself allows Electron's teardown, once the app
 * reached will-quit. The app's own work is done there, and the harness still kills the app and
 * fails at its own bound, so the test's time covers only what the test itself does.
 */
function allowElectronTeardown(): void {
  let info: ReturnType<typeof test.info>;
  try {
    info = test.info();
  } catch {
    // The app quits outside a test, for example in a worker fixture.
    return;
  }
  if (info.timeout > 0) info.setTimeout(info.timeout + APP_EXIT_TIMEOUT_MS + APP_TEARDOWN_GRACE_MS);
}

async function processGroupListing(groupId: number | undefined): Promise<string> {
  if (!groupId || process.platform === "win32") return "(not listed on this platform)";
  try {
    const { stdout } = await execFileAsync("ps", ["-A", "-o", "pid=,pgid=,command="], {
      timeout: 5_000,
    });
    const rows = stdout.split("\n").filter((row) => row.trim().split(/\s+/)[1] === String(groupId));
    return rows.join("\n") || "(none)";
  } catch (error) {
    return `(ps failed: ${String(error)})`;
  }
}

async function focusElectronAppProcess(electronApp: ElectronApplication): Promise<void> {
  const pid = await electronApp.evaluate(() => process.pid);
  const electronAppBundle = resolve(electronExecutablePath, "..", "..");
  try {
    await execFileAsync("open", ["-a", electronAppBundle], { timeout: 5_000 });
  } catch {
    // The bundle activate path is best-effort; continue with AppleScript/Electron focus.
  }
  try {
    await execFileAsync("osascript", ["-e", 'tell application "Electron" to activate'], {
      timeout: 5_000,
    });
  } catch {
    // Fall through to System Events when the Electron app name is unavailable.
  }
  try {
    await execFileAsync(
      "osascript",
      [
        "-e",
        `tell application "System Events"
          set targetProcess to first application process whose unix id is ${pid}
          set frontmost of targetProcess to true
          return name of targetProcess
        end tell`,
      ],
      { timeout: 2_000 },
    );
  } catch {
    // Fall back to Electron/Playwright focus APIs when System Events access is unavailable.
  }
}

const INHERITED_APP_ENV_VARS = [
  "PI_GUI_PROCESS_ROLE",
  "PI_GUI_RUNTIME_CONFIG",
  "PI_GUI_LAG_PROBE",
  "PI_SESSION_FILE",
  "PI_SESSION_ID",
  "PI_MODEL",
  "PI_PROVIDER",
  "PI_REASONING_LEVEL",
] as const;

export function buildDesktopLaunchEnv(
  userDataDir: string,
  agentDir: string,
  options: LaunchDesktopOptions,
): NodeJS.ProcessEnv {
  const baseEnv = options.inheritParentEnv === false ? {} : { ...process.env };
  // Ambient provider credentials must never turn a fixture test into a real request.
  // Explicit envOverrides remain available for tests of environment configuration.
  for (const key of Object.keys(baseEnv)) {
    if (isProviderAuthEnvVar(key)) delete baseEnv[key];
  }
  // A test launched from inside the app inherits that app's runtime variables; the launched
  // app is a fresh main process and must not think it is a runtime process.
  for (const key of INHERITED_APP_ENV_VARS) delete baseEnv[key];
  const env = {
    ...baseEnv,
    PI_APP_USER_DATA_DIR: userDataDir,
    PI_APP_INITIAL_WORKSPACES: (options.initialWorkspaces ?? []).join(delimiter),
    PI_APP_TEST_MODE: options.testMode ?? process.env.PI_APP_TEST_MODE ?? "foreground",
    PI_CODING_AGENT_DIR: agentDir,
    ...(options.notificationLogPath
      ? { PI_APP_NOTIFICATION_LOG_PATH: options.notificationLogPath }
      : {}),
    PI_APP_OPEN_DEVTOOLS: "0",
    ...(options.envOverrides ?? {}),
  };
  for (const [key, value] of Object.entries(options.envOverrides ?? {})) {
    if (value === undefined) {
      delete env[key];
    }
  }

  if (options.scrubProviderEnv || options.realAuthSourceDir) {
    for (const key of Object.keys(env)) {
      if (isProviderAuthEnvVar(key)) {
        delete env[key];
      }
    }
  }

  return env;
}

function resolvePackagedReleaseDir(rawPath: string | undefined): string | undefined {
  const trimmed = rawPath?.trim();
  if (!trimmed) {
    return undefined;
  }
  return resolve(desktopDir, trimmed);
}

async function prepareAgentDir(
  userDataDir: string,
  options: LaunchDesktopOptions,
): Promise<string> {
  if (process.env.PI_APP_TEST_LANE === "core" && options.realAuthSourceDir) {
    throw new Error("Core tests must not use real provider credentials; use the live lane.");
  }
  if (options.agentDir && options.realAuthSourceDir) {
    throw new Error(
      "Pass either agentDir or realAuthSourceDir to the desktop launch helper, not both.",
    );
  }

  if (options.agentDir) {
    return options.agentDir;
  }

  const agentDir = join(userDataDir, "agent");
  if (options.realAuthSourceDir) {
    await seedAgentDirFromRealAuth(agentDir, options.realAuthSourceDir);
    await writeAgentEnabledModels(agentDir, options.enabledModels);
    return agentDir;
  }

  await seedAgentDir(agentDir, { enabledModels: options.enabledModels });
  return agentDir;
}

async function seedAgentDirFromRealAuth(agentDir: string, sourceDir: string): Promise<void> {
  const resolvedSourceDir = resolve(sourceDir);
  await mkdir(agentDir, { recursive: true });

  for (const fileName of REQUIRED_REAL_AUTH_FILES) {
    await copyAgentFile(resolvedSourceDir, agentDir, fileName, true);
  }

  for (const fileName of OPTIONAL_REAL_AUTH_FILES) {
    await copyAgentFile(resolvedSourceDir, agentDir, fileName, false);
  }
}

async function copyAgentFile(
  sourceDir: string,
  targetDir: string,
  fileName: string,
  required: boolean,
): Promise<void> {
  const sourcePath = join(sourceDir, fileName);
  try {
    await copyFile(sourcePath, join(targetDir, fileName));
  } catch (error) {
    if (required && isMissingPathError(error)) {
      throw new Error(
        `Real-auth source dir is missing required file ${fileName}: ${sourcePath}. ` +
          `Set ${REAL_AUTH_SOURCE_DIR_ENV_VAR} to an agent dir with the full provider state.`,
      );
    }

    if (!required && isMissingPathError(error)) {
      return;
    }

    throw error;
  }
}

async function writeAgentEnabledModels(
  agentDir: string,
  enabledModels: readonly string[] | undefined,
): Promise<void> {
  if (!enabledModels) {
    return;
  }

  const settingsPath = join(agentDir, "settings.json");
  const existingSettings = await readJsonObject(settingsPath);
  const firstModel = enabledModels[0];
  const defaultSelection = firstModel ? splitModelPattern(firstModel) : undefined;
  await writeFile(
    settingsPath,
    `${JSON.stringify(
      {
        ...existingSettings,
        ...(defaultSelection
          ? {
              defaultProvider: defaultSelection.provider,
              defaultModel: defaultSelection.modelId,
            }
          : {}),
        enabledModels: [...enabledModels],
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

async function readJsonObject(filePath: string): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? Object.fromEntries(Object.entries(parsed))
      : {};
  } catch (error) {
    if (isMissingPathError(error)) {
      return {};
    }
    throw error;
  }
}

function splitModelPattern(pattern: string): { provider: string; modelId: string } | undefined {
  const separatorIndex = pattern.indexOf("/");
  if (separatorIndex <= 0 || separatorIndex >= pattern.length - 1) {
    return undefined;
  }
  return {
    provider: pattern.slice(0, separatorIndex),
    modelId: pattern.slice(separatorIndex + 1),
  };
}

function isMissingPathError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export async function makeUserDataDir(prefix = "pi-gui-user-data-"): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

export async function seedAgentDir(
  agentDir: string,
  options: SeedAgentDirOptions = {},
): Promise<void> {
  const {
    withOpenAiAuth = true,
    withDefaultModel = true,
    enabledModels = ["openai/gpt-5", "openai/gpt-4o"],
  } = options;
  await mkdir(agentDir, { recursive: true });
  await writeFile(
    join(agentDir, "auth.json"),
    `${JSON.stringify(
      withOpenAiAuth
        ? {
            openai: { type: "api_key", key: "test-openai-key" },
          }
        : {},
      null,
      2,
    )}\n`,
    "utf8",
  );
  await writeFile(
    join(agentDir, "settings.json"),
    `${JSON.stringify(
      {
        ...(withDefaultModel ? { defaultProvider: "openai", defaultModel: "gpt-5" } : {}),
        defaultThinkingLevel: "medium",
        enabledModels,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  await seedGpt5Model(agentDir);
}

/** Puts "openai/gpt-5", which `seedAgentDir` names and pi's catalog no longer has, back. */
export async function seedGpt5Model(agentDir: string): Promise<void> {
  await writeFile(
    join(agentDir, "models.json"),
    `${JSON.stringify({ providers: { openai: { models: [{ id: "gpt-5", name: "GPT-5", reasoning: true }] } } })}\n`,
    "utf8",
  );
}

export async function seedBranchedTreeSessionFixture(
  agentDir: string,
  workspacePath: string,
): Promise<{
  readonly sessionId: string;
  readonly title: "Tree fixture session";
}> {
  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as {
    SessionManager: {
      create(cwd: string): {
        appendMessage(message: {
          role: "user" | "assistant";
          content: string;
          timestamp: number;
          usage?: unknown;
        }): string;
        appendModelChange(provider: string, modelId: string): string;
        appendSessionInfo(name: string): string;
        appendThinkingLevelChange(thinkingLevel: string): string;
        branch(entryId: string): void;
        getSessionId(): string;
      };
    };
  };

  return withAgentDirEnv(agentDir, async () => {
    const sessionManager = SessionManager.create(workspacePath);
    let timestamp = Date.now();
    const nextTimestamp = () => {
      timestamp += 1_000;
      return timestamp;
    };
    const appendUser = (content: string) =>
      sessionManager.appendMessage({
        role: "user",
        content,
        timestamp: nextTimestamp(),
      });
    const appendAssistant = (content: string) =>
      sessionManager.appendMessage({
        role: "assistant",
        content,
        timestamp: nextTimestamp(),
      });

    sessionManager.appendModelChange("openai", "gpt-5.4");
    sessionManager.appendThinkingLevelChange("high");
    appendUser("Root question");
    const rootAnswerId = appendAssistant("Root answer");
    appendUser("Branch alpha");
    appendAssistant("Alpha answer");

    sessionManager.branch(rootAnswerId);
    appendUser("Branch beta");
    const betaAnswerId = appendAssistant("Beta answer");
    appendUser("Beta detail one");
    appendAssistant("Beta detail answer one");
    appendUser("Beta detail two");
    appendAssistant("Beta detail answer two");
    for (let index = 3; index <= 40; index += 1) {
      appendUser(`Beta detail ${index}`);
      appendAssistant(`Beta detail answer ${index}`);
    }

    sessionManager.branch(betaAnswerId);
    sessionManager.appendSessionInfo("Tree fixture session");

    return {
      sessionId: sessionManager.getSessionId(),
      title: "Tree fixture session",
    };
  });
}

/**
 * A long compacted-style session shaped like a real user report: 11 branches, each forking
 * off the previous one, about 3,450 entries, and a deepest root-to-leaf path of 518 entries.
 */
export async function seedLargeBranchedTreeSessionFixture(
  agentDir: string,
  workspacePath: string,
): Promise<{
  readonly sessionId: string;
  readonly title: "Large tree fixture session";
  readonly entryCount: number;
  readonly deepestPath: number;
}> {
  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as {
    SessionManager: {
      create(cwd: string): {
        appendMessage(message: {
          role: "user" | "assistant";
          content: string;
          timestamp: number;
        }): string;
        appendSessionInfo(name: string): string;
        branch(entryId: string): void;
        getSessionId(): string;
      };
    };
  };

  // [root-to-leaf length, depth on the previous branch where this one forks off]
  const branches: readonly (readonly [number, number])[] = [
    [164, 0],
    [518, 18],
    [372, 22],
    [433, 26],
    [448, 30],
    [378, 34],
    [367, 38],
    [325, 42],
    [290, 46],
    [471, 50],
    [58, 54],
  ];

  return withAgentDirEnv(agentDir, async () => {
    const sessionManager = SessionManager.create(workspacePath);
    let timestamp = Date.now();
    let entryCount = 0;
    let previousPath: string[] = [];
    for (const [length, forkDepth] of branches) {
      const path = previousPath.slice(0, forkDepth);
      const forkId = path.at(-1);
      if (forkId) {
        sessionManager.branch(forkId);
      }
      while (path.length < length) {
        const index = path.length;
        timestamp += 1_000;
        path.push(
          sessionManager.appendMessage({
            role: index % 2 === 0 ? "user" : "assistant",
            content: `Step ${index} on branch ${length}`,
            timestamp,
          }),
        );
        entryCount += 1;
      }
      previousPath = path;
    }
    sessionManager.appendSessionInfo("Large tree fixture session");

    return {
      sessionId: sessionManager.getSessionId(),
      title: "Large tree fixture session",
      entryCount,
      deepestPath: Math.max(...branches.map(([length]) => length)),
    };
  });
}

export async function seedExternalLinkSessionFixture(
  agentDir: string,
  workspacePath: string,
): Promise<{
  readonly sessionId: string;
  readonly title: "External link fixture session";
}> {
  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as {
    SessionManager: {
      create(cwd: string): {
        appendMessage(message: {
          role: "user" | "assistant";
          content: string;
          timestamp: number;
        }): string;
        appendSessionInfo(name: string): string;
        getSessionId(): string;
      };
    };
  };

  return withAgentDirEnv(agentDir, async () => {
    const sessionManager = SessionManager.create(workspacePath);
    let timestamp = Date.now();
    const nextTimestamp = () => {
      timestamp += 1_000;
      return timestamp;
    };

    sessionManager.appendMessage({
      role: "user",
      content: "Show me the related issue.",
      timestamp: nextTimestamp(),
    });
    sessionManager.appendMessage({
      role: "assistant",
      content:
        "Track this in [GitHub issue](https://github.com/minghinmatthewlam/pi-gui/issues/20). Ignore [email fallback](mailto:test@example.com).",
      timestamp: nextTimestamp(),
    });
    sessionManager.appendSessionInfo("External link fixture session");

    return {
      sessionId: sessionManager.getSessionId(),
      title: "External link fixture session",
    };
  });
}

export async function seedNamedTextSessionFixture(
  agentDir: string,
  workspacePath: string,
  session: {
    readonly title: string;
    /** Left out: the session has no user message. */
    readonly userText?: string;
    readonly assistantText: string;
    /** Saved as the session's last model selection. */
    readonly model?: { readonly provider: string; readonly modelId: string };
  },
): Promise<{
  readonly sessionId: string;
  readonly title: string;
}> {
  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as {
    SessionManager: {
      create(cwd: string): {
        appendMessage(message: {
          role: "user" | "assistant";
          content: string;
          timestamp: number;
        }): string;
        appendModelChange(provider: string, modelId: string): string;
        appendSessionInfo(name: string): string;
        getSessionId(): string;
      };
    };
  };

  return withAgentDirEnv(agentDir, async () => {
    const sessionManager = SessionManager.create(workspacePath);
    let timestamp = Date.now();
    const nextTimestamp = () => {
      timestamp += 1_000;
      return timestamp;
    };
    if (session.userText !== undefined) {
      sessionManager.appendMessage({
        role: "user",
        content: session.userText,
        timestamp: nextTimestamp(),
      });
    }
    sessionManager.appendMessage({
      role: "assistant",
      content: session.assistantText,
      timestamp: nextTimestamp(),
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
    });
    if (session.model)
      sessionManager.appendModelChange(session.model.provider, session.model.modelId);
    sessionManager.appendSessionInfo(session.title);
    return {
      sessionId: sessionManager.getSessionId(),
      title: session.title,
    };
  });
}

/** A saved session of `pairs` user and assistant message pairs, for long-thread work. */
export async function seedLongSessionFixture(
  agentDir: string,
  workspacePath: string,
  session: {
    readonly title: string;
    readonly pairs: number;
    /** Writes assistant messages in the shape a model request needs, so the thread can be continued. */
    readonly replayable?: { readonly provider: string; readonly model: string };
  },
): Promise<{ readonly sessionId: string; readonly title: string }> {
  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as {
    SessionManager: {
      create(cwd: string): {
        appendMessage(message: {
          role: "user" | "assistant";
          content: string | readonly { type: "text"; text: string }[];
          timestamp: number;
          usage?: object;
          [field: string]: unknown;
        }): string;
        appendSessionInfo(name: string): string;
        getSessionId(): string;
      };
    };
  };
  const usage = {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
  return withAgentDirEnv(agentDir, async () => {
    const sessionManager = SessionManager.create(workspacePath);
    let timestamp = Date.now();
    const { replayable } = session;
    for (let index = 0; index < session.pairs; index++) {
      const answer = `Answer ${index + 1}: part ${index + 1} reads its input, checks it, and writes the result.\n\n- first point of answer ${index + 1}\n- second point of answer ${index + 1}`;
      sessionManager.appendMessage({
        role: "user",
        content: `Question ${index + 1} in ${session.title}: how does part ${index + 1} work?`,
        timestamp: (timestamp += 1_000),
      });
      sessionManager.appendMessage({
        role: "assistant",
        content: replayable ? [{ type: "text" as const, text: answer }] : answer,
        timestamp: (timestamp += 1_000),
        usage,
        ...(replayable
          ? {
              api: "openai-completions",
              provider: replayable.provider,
              model: replayable.model,
              stopReason: "stop",
            }
          : {}),
      });
    }
    sessionManager.appendSessionInfo(session.title);
    return { sessionId: sessionManager.getSessionId(), title: session.title };
  });
}

export async function seedToolResultTreeSessionFixture(
  agentDir: string,
  workspacePath: string,
): Promise<{
  readonly sessionId: string;
  readonly title: "Tree tool fixture session";
}> {
  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as {
    SessionManager: {
      create(cwd: string): {
        appendMessage(message: Record<string, unknown>): string;
        appendSessionInfo(name: string): string;
        getSessionId(): string;
      };
    };
  };

  return withAgentDirEnv(agentDir, async () => {
    const sessionManager = SessionManager.create(workspacePath);
    let timestamp = Date.now();
    const nextTimestamp = () => {
      timestamp += 1_000;
      return timestamp;
    };

    sessionManager.appendMessage({
      role: "user",
      content: "Inspect README",
      timestamp: nextTimestamp(),
    });

    sessionManager.appendMessage({
      role: "assistant",
      content: [
        {
          type: "toolCall",
          id: "read-readme-call",
          name: "read",
          arguments: {
            path: join(workspacePath, "README.md"),
            offset: 1,
            limit: 20,
          },
        },
      ],
      api: "openai-responses",
      provider: "openai",
      model: "gpt-5.4",
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          total: 0,
        },
      },
      stopReason: "toolUse",
      timestamp: nextTimestamp(),
    });

    sessionManager.appendMessage({
      role: "toolResult",
      toolCallId: "read-readme-call",
      toolName: "read",
      content: [{ type: "text", text: "# tree-command-workspace" }],
      isError: false,
      timestamp: nextTimestamp(),
    });

    sessionManager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "README inspected." }],
      api: "openai-responses",
      provider: "openai",
      model: "gpt-5.4",
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          total: 0,
        },
      },
      stopReason: "stop",
      timestamp: nextTimestamp(),
    });

    sessionManager.appendSessionInfo("Tree tool fixture session");

    return {
      sessionId: sessionManager.getSessionId(),
      title: "Tree tool fixture session",
    };
  });
}

export async function seedForkSessionFixture(
  agentDir: string,
  workspacePath: string,
): Promise<{
  readonly sessionId: string;
  readonly title: "Fork fixture session";
}> {
  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as {
    SessionManager: {
      create(cwd: string): {
        appendMessage(message: {
          role: "user" | "assistant";
          content: string;
          timestamp: number;
        }): string;
        appendModelChange(provider: string, modelId: string): string;
        appendSessionInfo(name: string): string;
        appendThinkingLevelChange(thinkingLevel: string): string;
        getSessionId(): string;
      };
    };
  };

  return withAgentDirEnv(agentDir, async () => {
    const sessionManager = SessionManager.create(workspacePath);
    let timestamp = Date.now();
    const nextTimestamp = () => {
      timestamp += 1_000;
      return timestamp;
    };
    const appendUser = (content: string) =>
      sessionManager.appendMessage({ role: "user", content, timestamp: nextTimestamp() });
    const appendAssistant = (content: string) =>
      sessionManager.appendMessage({ role: "assistant", content, timestamp: nextTimestamp() });

    sessionManager.appendModelChange("openai", "gpt-5.4");
    sessionManager.appendThinkingLevelChange("high");
    appendUser("First fork question");
    appendAssistant("First fork answer");
    appendUser("Second fork question");
    appendAssistant("Second fork answer");
    appendUser("Third fork question");
    appendAssistant("Third fork answer");

    sessionManager.appendSessionInfo("Fork fixture session");

    return {
      sessionId: sessionManager.getSessionId(),
      title: "Fork fixture session",
    };
  });
}

async function withAgentDirEnv<T>(agentDir: string, action: () => Promise<T>): Promise<T> {
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  try {
    return await action();
  } finally {
    if (previousAgentDir === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    }
  }
}

export async function makeWorkspace(name: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-workspace-"));
  const workspacePath = join(root, name);
  await mkdir(workspacePath, { recursive: true });
  await writeFile(join(workspacePath, "README.md"), `# ${name}\n`, "utf8");
  return realpath(workspacePath);
}

export async function makeGitWorkspace(name: string): Promise<string> {
  const workspacePath = await makeWorkspace(name);
  await initGitRepo(workspacePath);
  await commitAllInGitRepo(workspacePath, "init");
  return workspacePath;
}

export async function writeProjectExtension(
  workspacePath: string,
  fileName: string,
  source: string,
): Promise<string> {
  const extensionsDir = join(workspacePath, ".pi", "extensions");
  await mkdir(extensionsDir, { recursive: true });
  const extensionPath = join(extensionsDir, fileName);
  await writeFile(extensionPath, source, "utf8");
  return extensionPath;
}

export async function initGitRepo(workspacePath: string): Promise<void> {
  await execFileAsync("git", ["init", "-b", "main"], { cwd: workspacePath });
  await execFileAsync("git", ["config", "user.name", "Pi App Tests"], { cwd: workspacePath });
  await execFileAsync("git", ["config", "user.email", "pi-gui-tests@example.com"], {
    cwd: workspacePath,
  });
}

export async function commitAllInGitRepo(workspacePath: string, message: string): Promise<void> {
  await execFileAsync("git", ["add", "-A"], { cwd: workspacePath });
  await execFileAsync("git", ["commit", "-m", message], { cwd: workspacePath });
}

export async function writeTinyPng(filePath: string): Promise<void> {
  await writeFile(filePath, Buffer.from(TINY_PNG_BASE64, "base64"));
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A valid one-colour RGB PNG of the given size. */
export function solidPng(
  width: number,
  height: number,
  rgb: readonly [number, number, number] = [200, 80, 40],
): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: width }, () => rgb).flat()),
  ]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Writes a valid one-colour RGB PNG of the given size. */
export async function writeSolidPng(
  filePath: string,
  width: number,
  height: number,
  rgb: readonly [number, number, number] = [200, 80, 40],
): Promise<void> {
  await writeFile(filePath, solidPng(width, height, rgb));
}

export async function writeTextFile(filePath: string, contents: string): Promise<void> {
  await writeFile(filePath, contents, "utf8");
}

export async function openStartupProblems(window: Page): Promise<Locator> {
  await window.getByTestId("sidebar-startup-problems").click();
  await expect(window.getByTestId("startup-problems-dialog")).toBeVisible();
  return window.getByTestId("startup-problems-list");
}

export async function getDesktopState(window: Page): Promise<DesktopAppState> {
  const state = await window.evaluate(() => {
    const app = globalThis.window.piApp;
    if (!app) {
      throw new Error("piApp IPC bridge is unavailable");
    }
    return app.getState();
  });

  if (!state) {
    throw new Error("Desktop state was unavailable");
  }

  return state;
}

export async function getSelectedTranscript(
  window: Page,
): Promise<SelectedTranscriptRecord | null> {
  return window.evaluate(async () => {
    const app = globalThis.window.piApp;
    if (!app) {
      throw new Error("piApp IPC bridge is unavailable");
    }
    return app.getSelectedTranscript();
  });
}

export async function waitForSelectedSessionReady(
  window: Page,
  target: {
    readonly sessionId: string;
    readonly workspaceId?: string;
  },
  timeout = 15_000,
): Promise<void> {
  let expectedComposerDraft = "";
  let expectedTitle = "";

  await expect
    .poll(
      async () => {
        const [state, selectedTranscript] = await Promise.all([
          getDesktopState(window),
          getSelectedTranscript(window),
        ]);
        const workspace = state.workspaces.find(
          (entry) =>
            (!target.workspaceId || entry.id === target.workspaceId) &&
            entry.sessions.some((session) => session.id === target.sessionId),
        );
        const session = workspace?.sessions.find((entry) => entry.id === target.sessionId);
        if (
          !workspace ||
          !session ||
          !state.runtimeByWorkspace[workspace.id] ||
          state.selectedWorkspaceId !== workspace.id ||
          state.selectedSessionId !== session.id ||
          selectedTranscript?.workspaceId !== workspace.id ||
          selectedTranscript.sessionId !== session.id
        ) {
          return false;
        }
        expectedComposerDraft = state.composerDraft;
        expectedTitle = session.title;
        return true;
      },
      {
        intervals: [50, 100, 250, 500],
        message: `wait for selected session ${target.sessionId} to finish hydrating`,
        timeout,
      },
    )
    .toBe(true);

  await expect(window.locator(".chat-header__title")).toHaveText(expectedTitle, { timeout });
  await expect(window.getByTestId("transcript-skeleton")).toHaveCount(0, { timeout });
  await expect(window.getByTestId("composer")).toHaveValue(expectedComposerDraft, { timeout });

  let previousLayout = "";
  await expect
    .poll(
      async () => {
        const layout = await window.evaluate(() => {
          const composer = document.querySelector<HTMLElement>('[data-testid="composer-surface"]');
          const timeline = document.querySelector<HTMLElement>('[data-testid="timeline-pane"]');
          if (!composer || !timeline) {
            return "";
          }
          return [
            composer.getBoundingClientRect().height,
            timeline.getBoundingClientRect().height,
            timeline.clientHeight,
            timeline.scrollHeight,
          ].join(":");
        });
        const stable = Boolean(layout) && layout === previousLayout;
        previousLayout = layout;
        return stable;
      },
      {
        intervals: [50, 100, 250],
        message: `wait for selected session ${target.sessionId} layout to settle`,
        timeout,
      },
    )
    .toBe(true);
}

export interface TimelineScrollMetrics {
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly remainingFromBottom: number;
}

export async function getTimelineScrollMetrics(window: Page): Promise<TimelineScrollMetrics> {
  return window.evaluate(() => {
    const pane = document.querySelector<HTMLDivElement>("[data-testid='timeline-pane']");
    if (!pane) {
      throw new Error("Timeline pane was unavailable");
    }

    return {
      scrollTop: pane.scrollTop,
      scrollHeight: pane.scrollHeight,
      clientHeight: pane.clientHeight,
      remainingFromBottom: pane.scrollHeight - pane.scrollTop - pane.clientHeight,
    };
  });
}

export async function jumpTimelineToBottom(window: Page): Promise<void> {
  await window.evaluate(() => {
    const pane = document.querySelector<HTMLDivElement>("[data-testid='timeline-pane']");
    if (!pane) {
      throw new Error("Timeline pane was unavailable");
    }
    pane.scrollTop = pane.scrollHeight;
    pane.dispatchEvent(new Event("scroll", { bubbles: true }));
  });
}

export async function scrollTimelineAwayFromBottom(window: Page, pixels = 160): Promise<void> {
  const minimumRemainingFromBottom = Math.min(500, Math.max(1, pixels * 0.5));
  await expect
    .poll(async () =>
      window.evaluate(
        async ({ distance, minimumRemaining }) => {
          const pane = document.querySelector<HTMLDivElement>("[data-testid='timeline-pane']");
          if (!pane) {
            throw new Error("Timeline pane was unavailable");
          }

          const maxScrollTop = pane.scrollHeight - pane.clientHeight;
          if (maxScrollTop <= minimumRemaining) {
            return maxScrollTop;
          }

          pane.dispatchEvent(
            new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -distance }),
          );
          pane.scrollTop = Math.max(0, maxScrollTop - distance);
          pane.dispatchEvent(new Event("scroll", { bubbles: true }));
          await new Promise<void>((resolve) => {
            globalThis.window.requestAnimationFrame(() => {
              globalThis.window.requestAnimationFrame(() => resolve());
            });
          });
          return pane.scrollHeight - pane.scrollTop - pane.clientHeight;
        },
        { distance: pixels, minimumRemaining: minimumRemainingFromBottom },
      ),
    )
    .toBeGreaterThan(minimumRemainingFromBottom);
}

export interface OrchestrationRuntimeToolTestInput {
  readonly toolName: string;
  readonly toolCallId?: string;
  readonly sessionRef: SessionRef;
  readonly params: unknown;
}

export interface OrchestrationRuntimeToolTestResult {
  readonly content: readonly { readonly type: string; readonly text?: string }[];
  readonly details?: Readonly<Record<string, unknown>>;
}

export async function runOrchestrationRuntimeTool(
  harness: DesktopHarness,
  input: OrchestrationRuntimeToolTestInput,
): Promise<OrchestrationRuntimeToolTestResult> {
  await harness.firstWindow();
  return harness.electronApp.evaluate(async (_, payload) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: {
          runOrchestrationRuntimeTool?: (
            input: OrchestrationRuntimeToolTestInput,
          ) => Promise<OrchestrationRuntimeToolTestResult>;
        };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.runOrchestrationRuntimeTool) {
      throw new Error("Orchestration runtime-tool hook is unavailable");
    }
    return hooks.runOrchestrationRuntimeTool(payload);
  }, input);
}

/**
 * Runs the silence check once a minute from `from` for `minutes` minutes and returns the last
 * time given. The first call stops the app's own timed checks.
 */
export async function runSilenceChecks(
  harness: DesktopHarness,
  from: number,
  minutes: number,
): Promise<number> {
  await harness.firstWindow();
  return harness.electronApp.evaluate(
    async (_, { from, minutes }) => {
      const hooks = (
        globalThis as typeof globalThis & {
          __PI_APP_TEST_HOOKS?: { checkSilence?: (at: number) => Promise<void> };
        }
      ).__PI_APP_TEST_HOOKS;
      if (!hooks?.checkSilence) throw new Error("Silence check hook is unavailable");
      for (let minute = 0; minute <= minutes; minute += 1) {
        await hooks.checkSilence(from + minute * 60_000);
      }
      return from + minutes * 60_000;
    },
    { from, minutes },
  );
}

export async function runScheduledTaskRuntimeTool(
  harness: DesktopHarness,
  input: OrchestrationRuntimeToolTestInput,
): Promise<OrchestrationRuntimeToolTestResult> {
  await harness.firstWindow();
  return harness.electronApp.evaluate(async (_, payload) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: {
          runScheduledTaskRuntimeTool?: (
            input: OrchestrationRuntimeToolTestInput,
          ) => Promise<OrchestrationRuntimeToolTestResult>;
        };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.runScheduledTaskRuntimeTool) {
      throw new Error("Scheduled-task runtime-tool hook is unavailable");
    }
    return hooks.runScheduledTaskRuntimeTool(payload);
  }, input);
}

export async function fireDueScheduledTasks(
  harness: DesktopHarness,
  nowIso?: string,
): Promise<DesktopAppState> {
  await harness.firstWindow();
  return harness.electronApp.evaluate(async (_, payload) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: {
          fireDueScheduledTasks?: (nowIso?: string) => Promise<DesktopAppState>;
        };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.fireDueScheduledTasks) {
      throw new Error("Scheduled-task fire hook is unavailable");
    }
    return hooks.fireDueScheduledTasks(payload);
  }, nowIso);
}

export async function emitTestSessionEvent(
  harness: DesktopHarness,
  event: SessionDriverEvent,
): Promise<void> {
  await emitTestSessionEvents(harness, [event]);
}

export async function emitTestSessionEvents(
  harness: DesktopHarness,
  events: readonly SessionDriverEvent[],
): Promise<void> {
  await harness.electronApp.evaluate(async (_, payloads) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: { emitSessionEvent?: (event: SessionDriverEvent) => Promise<void> };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.emitSessionEvent) {
      throw new Error("Test session-event hook is unavailable");
    }
    for (const payload of payloads) {
      await hooks.emitSessionEvent(payload);
    }
  }, events);
}

export async function emitTestSessionEventsInOnePublish(
  harness: DesktopHarness,
  events: readonly SessionDriverEvent[],
): Promise<void> {
  await harness.electronApp.evaluate(async (_, payloads) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: {
          emitSessionEventsInOnePublish?: (events: readonly SessionDriverEvent[]) => Promise<void>;
        };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.emitSessionEventsInOnePublish) {
      throw new Error("Test session-event batch hook is unavailable");
    }
    await hooks.emitSessionEventsInOnePublish(payloads);
  }, events);
}

/**
 * Deterministically drive the main-process window-activation path (the same one
 * the real `focus` event fires), so a test can assert the focus reconcile without
 * depending on flaky native focus stealing.
 */
export async function triggerWindowActivation(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(async () => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: { handleWindowActivation?: () => void };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.handleWindowActivation) {
      throw new Error("Window-activation hook is unavailable");
    }
    hooks.handleWindowActivation();
  });
}

export async function setDeferredThreadTitleMode(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(async () => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: { setDeferredThreadTitleMode?: () => void };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.setDeferredThreadTitleMode) {
      throw new Error("Deferred thread-title hook is unavailable");
    }
    hooks.setDeferredThreadTitleMode();
  });
}

export async function setThreadActivitySummary(
  harness: DesktopHarness,
  answer: string | null,
): Promise<void> {
  await harness.electronApp.evaluate(async (_electron, value) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: { setThreadActivitySummary?: (answer: string | null) => void };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.setThreadActivitySummary) {
      throw new Error("Thread activity summary hook is unavailable");
    }
    hooks.setThreadActivitySummary(value);
  }, answer);
}

export async function tickThreadActivity(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(async () => {
    const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: { tickThreadActivity?: () => void } })
      .__PI_APP_TEST_HOOKS;
    if (!hooks?.tickThreadActivity) {
      throw new Error("Thread activity tick hook is unavailable");
    }
    hooks.tickThreadActivity();
  });
}

export async function waitForDeferredThreadTitleRequest(
  harness: DesktopHarness,
  timeout = 15_000,
): Promise<void> {
  await expect
    .poll(
      async () =>
        harness.electronApp.evaluate(async () => {
          const hooks = (
            globalThis as {
              __PI_APP_TEST_HOOKS?: { hasDeferredThreadTitle?: () => boolean };
            }
          ).__PI_APP_TEST_HOOKS;
          if (!hooks?.hasDeferredThreadTitle) {
            throw new Error("Deferred thread-title hook is unavailable");
          }
          return hooks.hasDeferredThreadTitle();
        }),
      { timeout },
    )
    .toBe(true);
}

export async function resolveDeferredThreadTitleEventually(
  harness: DesktopHarness,
  title: string,
  timeout = 15_000,
): Promise<void> {
  let resolved = false;
  await expect
    .poll(
      async () => {
        if (resolved) {
          return "resolved";
        }
        try {
          await resolveDeferredThreadTitle(harness, title);
          resolved = true;
          return "resolved";
        } catch (error) {
          if (String(error).includes("Deferred thread-title request is unavailable")) {
            return "pending";
          }
          throw error;
        }
      },
      { timeout },
    )
    .toBe("resolved");
}

export async function resolveDeferredThreadTitle(
  harness: DesktopHarness,
  title: string,
): Promise<void> {
  await harness.electronApp.evaluate(async (_, nextTitle) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: { resolveDeferredThreadTitle?: (title: string) => void };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.resolveDeferredThreadTitle) {
      throw new Error("Deferred thread-title resolve hook is unavailable");
    }
    hooks.resolveDeferredThreadTitle(nextTitle);
  }, title);
}

export async function rejectDeferredThreadTitle(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(async () => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: { rejectDeferredThreadTitle?: () => void };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.rejectDeferredThreadTitle) {
      throw new Error("Deferred thread-title reject hook is unavailable");
    }
    hooks.rejectDeferredThreadTitle();
  });
}

export async function seedTranscriptMessages(
  harness: DesktopHarness,
  window: Page,
  options: {
    readonly count: number;
    readonly textFactory?: (index: number) => string;
  },
): Promise<{ readonly sessionRef: SessionRef; readonly messages: readonly string[] }> {
  const state = await getDesktopState(window);
  const selectedWorkspace = state.workspaces.find(
    (workspace) => workspace.id === state.selectedWorkspaceId,
  );
  const selectedSession = selectedWorkspace?.sessions.find(
    (session) => session.id === state.selectedSessionId,
  );
  assertExists(selectedWorkspace, "Expected selected workspace while seeding transcript");
  assertExists(selectedSession, "Expected selected session while seeding transcript");

  const sessionRef = {
    workspaceId: selectedWorkspace.id,
    sessionId: selectedSession.id,
  } satisfies SessionRef;
  const workspace = {
    workspaceId: selectedWorkspace.id,
    path: selectedWorkspace.path,
    displayName: selectedWorkspace.name,
  };
  const messages = Array.from({ length: options.count }, (_, index) =>
    options.textFactory ? options.textFactory(index) : `seeded transcript row ${index}`,
  );

  for (const [index, text] of messages.entries()) {
    const startedAt = new Date(Date.now() + index * 2_000).toISOString();
    const completedAt = new Date(Date.now() + index * 2_000 + 1_000).toISOString();
    const runId = `test-run-${index}`;

    await emitTestSessionEvent(harness, {
      type: "sessionUpdated",
      sessionRef,
      timestamp: startedAt,
      runId,
      snapshot: {
        ref: sessionRef,
        workspace,
        title: selectedSession.title,
        status: "running",
        updatedAt: startedAt,
        preview: text,
        runningRunId: runId,
      },
    });
    await emitTestSessionEvent(harness, {
      type: "assistantDelta",
      sessionRef,
      timestamp: startedAt,
      runId,
      text,
    });
    await emitSuccessfulRunCompletion(harness, {
      sessionRef,
      workspace,
      title: selectedSession.title,
      runId,
      completedAt,
      preview: text,
    });
  }

  return { sessionRef, messages };
}

export async function streamAssistantDeltas(
  harness: DesktopHarness,
  window: Page,
  chunks: readonly string[],
  runId = `stream-run-${Date.now()}`,
): Promise<{ readonly sessionRef: SessionRef; readonly fullText: string }> {
  const state = await getDesktopState(window);
  const selectedWorkspace = state.workspaces.find(
    (workspace) => workspace.id === state.selectedWorkspaceId,
  );
  const selectedSession = selectedWorkspace?.sessions.find(
    (session) => session.id === state.selectedSessionId,
  );
  assertExists(selectedWorkspace, "Expected selected workspace while streaming transcript");
  assertExists(selectedSession, "Expected selected session while streaming transcript");

  const sessionRef = {
    workspaceId: selectedWorkspace.id,
    sessionId: selectedSession.id,
  } satisfies SessionRef;
  const workspace = {
    workspaceId: selectedWorkspace.id,
    path: selectedWorkspace.path,
    displayName: selectedWorkspace.name,
  };
  const startedAt = new Date().toISOString();
  const completedAt = new Date(Date.now() + chunks.length * 1_000 + 1_000).toISOString();
  const fullText = chunks.join("");

  await emitTestSessionEvent(harness, {
    type: "sessionUpdated",
    sessionRef,
    timestamp: startedAt,
    runId,
    snapshot: {
      ref: sessionRef,
      workspace,
      title: selectedSession.title,
      status: "running",
      updatedAt: startedAt,
      preview: fullText,
      runningRunId: runId,
    },
  });

  for (const [index, chunk] of chunks.entries()) {
    await emitTestSessionEvent(harness, {
      type: "assistantDelta",
      sessionRef,
      timestamp: new Date(Date.now() + index * 1_000).toISOString(),
      runId,
      text: chunk,
    });
  }

  await emitSuccessfulRunCompletion(harness, {
    sessionRef,
    workspace,
    title: selectedSession.title,
    runId,
    completedAt,
    preview: fullText,
  });

  return { sessionRef, fullText };
}

async function emitSuccessfulRunCompletion(
  harness: DesktopHarness,
  options: {
    readonly sessionRef: SessionRef;
    readonly workspace: {
      readonly workspaceId: string;
      readonly path: string;
      readonly displayName: string;
    };
    readonly title: string;
    readonly runId: string;
    readonly completedAt: string;
    readonly preview: string;
  },
): Promise<void> {
  const { completedAt, preview, runId, sessionRef, title, workspace } = options;

  await emitTestSessionEvent(harness, {
    type: "runCompleted",
    sessionRef,
    timestamp: completedAt,
    runId,
    snapshot: {
      ref: sessionRef,
      workspace,
      title,
      status: "idle",
      updatedAt: completedAt,
      preview,
    },
  });
}

export function persistedSessionDataPaths(
  userDataDir: string,
  sessionRef: SessionRef,
): {
  transcriptPath: string;
  attachmentPath: string;
  encodedSessionKey: string;
  rawSessionKey: string;
} {
  const rawSessionKey = `${sessionRef.workspaceId}:${sessionRef.sessionId}`;
  const encodedSessionKey = encodeURIComponent(rawSessionKey);
  return {
    transcriptPath: join(userDataDir, "transcripts", `${encodedSessionKey}.json`),
    attachmentPath: join(userDataDir, "attachments", `${encodedSessionKey}.json`),
    encodedSessionKey,
    rawSessionKey,
  };
}

export function assertExists<T>(value: T | undefined | null, message: string): asserts value is T {
  if (value == null) {
    throw new Error(message);
  }
}

export async function waitForWorkspaceByPath(
  window: Page,
  workspacePath: string,
  timeout = 15_000,
): Promise<WorkspaceRecord> {
  await expect
    .poll(
      async () => {
        const state = await getDesktopState(window);
        return state.workspaces.find((workspace) => workspace.path === workspacePath) ?? null;
      },
      { timeout },
    )
    .not.toBeNull();

  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.path === workspacePath);
  assertExists(workspace, `Expected workspace for path ${workspacePath}`);
  return workspace;
}

/**
 * Starts a thread in the Worktree environment of `root`, with no prompt so no model request is
 * sent, and resolves with the new worktree workspace, which is selected.
 */
export async function createWorktreeThread(
  window: Page,
  root: WorkspaceRecord,
): Promise<WorkspaceRecord> {
  const before = new Set((await getDesktopState(window)).workspaces.map((entry) => entry.id));
  await window.evaluate(
    (rootWorkspaceId) =>
      globalThis.window.piApp.startThread({ rootWorkspaceId, environment: "worktree" }),
    root.id,
  );
  await expect
    .poll(
      async () => {
        const state = await getDesktopState(window);
        return state.workspaces.some(
          (entry) =>
            entry.kind === "worktree" && entry.rootWorkspaceId === root.id && !before.has(entry.id),
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  const state = await getDesktopState(window);
  const worktree = state.workspaces.find(
    (entry) =>
      entry.kind === "worktree" && entry.rootWorkspaceId === root.id && !before.has(entry.id),
  );
  assertExists(worktree, "Expected the new worktree workspace");
  return worktree;
}

export async function addWorkspaceViaIpc(window: Page, workspacePath: string): Promise<void> {
  await window.evaluate(async (pathValue) => {
    const app = globalThis.window.piApp;
    if (!app) {
      throw new Error("piApp IPC bridge is unavailable");
    }
    await app.addWorkspacePath(pathValue);
  }, workspacePath);
}

export async function waitForSessionByTitle(
  window: Page,
  workspaceId: string,
  title: string,
  timeout = 15_000,
): Promise<SessionRecord> {
  await expect
    .poll(
      async () => {
        const state = await getDesktopState(window);
        const workspace = state.workspaces.find((entry) => entry.id === workspaceId);
        return workspace?.sessions.find((session) => session.title === title) ?? null;
      },
      { timeout },
    )
    .not.toBeNull();

  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === workspaceId);
  const session = workspace?.sessions.find((entry) => entry.title === title);
  assertExists(session, `Expected session ${title}`);
  return session;
}

export async function selectSession(window: Page, sessionTitle: string): Promise<void> {
  await clickSession(window, sessionTitle);
  await expect(window.locator(".chat-header__title")).toHaveText(sessionTitle);
}

/**
 * Waits until transcript rows stop moving. Rows are placed from estimates and move once
 * measured; a click whose press and release straddle that move is lost without an error.
 * A resize (such as opening the side panel) reaches the timeline only after the next
 * layout, so let one full frame run before reading the state.
 */
export async function waitForTimelineLayout(window: Page): Promise<void> {
  await window.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(window.getByTestId("timeline-pane")).toHaveAttribute("data-layout", "settled");
}

export async function selectSidePanel(
  window: Page,
  choice: "Files" | "Review" | "Terminal",
): Promise<void> {
  const workbench = window.getByTestId("workbench");
  if (!(await workbench.isVisible())) {
    await window.getByTestId("toggle-side-panel").click();
  }
  const existing = workbench.getByRole("tab", { name: choice, exact: true });
  if (await existing.count()) {
    await existing.click();
  } else {
    const chooser = window.getByTestId("workbench-chooser");
    if (!(await chooser.isVisible())) {
      await window.getByTestId("workbench-add-tab").click();
    }
    await chooser.getByRole("button", { name: choice, exact: true }).click();
  }
  await expect(existing).toHaveAttribute("aria-selected", "true");
}

export type ReviewScopeLabel =
  "Last Turn" | "Selected Turn" | "Uncommitted" | "Unstaged" | "Staged" | "Branch";

/** Chooses a comparison from the Review panel's scope menu. */
export async function chooseReviewScope(window: Page, scope: ReviewScopeLabel): Promise<void> {
  await window.getByRole("button", { name: "Review scope", exact: true }).click();
  await window
    .getByRole("menu", { name: "Review scope", exact: true })
    .getByRole("menuitemradio", { name: scope, exact: true })
    .click();
  await expect(reviewScopeButton(window)).toHaveText(scope);
}

/** Opens the Review "…" menu, which lists checkouts and the resolved comparison. */
export async function openReviewOptions(window: Page) {
  await window.getByRole("button", { name: "Review options", exact: true }).click();
  return window.getByRole("menu", { name: "Review options", exact: true });
}

export async function chooseReviewCheckout(window: Page, checkoutId: string): Promise<void> {
  const menu = await openReviewOptions(window);
  await menu.locator(`[role="menuitemradio"][data-option-id="${checkoutId}"]`).click();
}

/** The resolved comparison shown at the top of the Review "…" menu; press Escape to close. */
export async function reviewComparisonIdentity(window: Page) {
  return (await openReviewOptions(window)).getByTestId("review-comparison-identity");
}

export function reviewScopeButton(window: Page) {
  return window.getByRole("button", { name: "Review scope", exact: true });
}

/** The sidebar row of a thread. A lifecycle title is drawn as a stage badge, a task ID and the
 * task name, with the full title kept in the title span's `title` attribute. */
export function sessionRowSelect(window: Page, sessionTitle: string): Locator {
  const rows = window.locator(".session-row__select");
  return splitStageTitle(sessionTitle).title !== sessionTitle
    ? rows.filter({ has: window.getByTitle(sessionTitle, { exact: true }) })
    : rows.filter({ hasText: sessionTitle });
}

export async function clickSession(window: Page, sessionTitle: string): Promise<void> {
  await sessionRowSelect(window, sessionTitle).click();
}

export async function openNewThread(window: Page): Promise<void> {
  const composer = window.getByTestId("new-thread-composer");
  if (await composer.isVisible().catch(() => false)) {
    return;
  }
  const button = window
    .locator(".sidebar")
    .getByRole("button", { name: "New thread", exact: true });
  await expect(button).toBeVisible({ timeout: 15_000 });
  await expect(button).toBeEnabled({ timeout: 15_000 });
  await button.click();
  await expect(composer).toBeVisible({ timeout: 15_000 });
}

export async function expectNewThreadWorkspace(window: Page, workspacePath: string): Promise<void> {
  const workspace = await waitForWorkspaceByPath(window, workspacePath);
  await expect(window.getByTestId("new-thread-composer")).toBeVisible({ timeout: 15_000 });
  await expect(window.getByTestId("new-thread-project-picker")).toHaveText(workspace.name);
}

export async function startThreadFromSurface(
  window: Page,
  options: {
    readonly environment?: NewThreadEnvironment;
    readonly prompt?: string;
    readonly workspaceName?: string;
  } = {},
): Promise<void> {
  const { environment = "local", prompt = "Start thread", workspaceName } = options;

  await openNewThread(window);
  if (workspaceName) {
    await window.getByTestId("new-thread-project-picker").click();
    await window
      .getByRole("menu", { name: "Project" })
      .getByRole("menuitemradio", { name: workspaceName, exact: true })
      .click();
  }
  if (environment === "worktree") {
    await window.getByRole("button", { name: "Worktree", exact: true }).click();
  } else {
    await window.getByRole("button", { name: "Local", exact: true }).click();
  }
  const startButton = window.getByRole("button", { name: "Start thread" });
  if (prompt) {
    await window.getByLabel("New thread prompt").fill(prompt);
  }
  await expect(startButton).toBeEnabled({ timeout: 15_000 });
  // Right after launch the composer drops its "Starting pi..." line and can flash a model notice,
  // which moves the button by up to 27 px. A press that lands before the move releases outside
  // the button, so no click fires. Click only once the button has stopped moving.
  await expect
    .poll(
      async () => {
        const boxes: string[] = [];
        for (let read = 0; read < 3; read += 1) {
          if (read > 0) await window.waitForTimeout(100);
          boxes.push(JSON.stringify(await startButton.boundingBox()));
        }
        return new Set(boxes).size === 1;
      },
      { message: "The Start thread button kept moving", timeout: 10_000 },
    )
    .toBe(true);
  await startButton.click();
  const pending = window.getByRole("button", { name: "Starting thread...", exact: true });
  const composer = window.getByTestId("composer");
  const startError = window.getByTestId("composer-error-banner");
  const startView = window.getByTestId("thread-start");
  // A registered click shows the start as pending, shows the starting thread, opens the thread, or shows why it failed.
  await expect(
    pending.or(startView).or(composer).or(startError).first(),
    "The Start thread click did not register: the button never showed the start as pending",
  ).toBeVisible();
  const failedStart = startView.locator('[role="alert"]');
  try {
    await expect(composer.or(startError).or(failedStart).first()).toBeVisible({
      timeout: 15_000,
    });
  } catch (error) {
    if (await pending.isVisible()) {
      throw new Error(
        "The thread start is still in progress 15 s after clicking Start thread (the button still reads Starting thread...)",
        { cause: error },
      );
    }
    if (await startView.isVisible()) {
      throw new Error(
        "The thread is still being set up 15 s after clicking Start thread (the starting thread is still shown)",
        { cause: error },
      );
    }
    throw error;
  }
  if (!(await composer.isVisible())) {
    const failure = (await startError.isVisible()) ? startError : failedStart;
    throw new Error(`The thread start failed: ${(await failure.innerText()).trim()}`);
  }
  await expect(composer).toBeFocused({ timeout: 15_000 });
}

export async function startThreadViaIpc(
  window: Page,
  options: {
    readonly environment?: NewThreadEnvironment;
    readonly prompt?: string;
    readonly provider?: string;
    readonly modelId?: string;
    readonly thinkingLevel?: string;
    readonly workspaceName?: string;
  } = {},
): Promise<void> {
  const {
    environment = "local",
    prompt = "Start thread",
    provider,
    modelId,
    thinkingLevel,
    workspaceName,
  } = options;

  const rootWorkspaceId = await window.evaluate(
    async ({ requestedWorkspaceName }) => {
      const app = globalThis.window.piApp;
      if (!app) {
        throw new Error("piApp IPC bridge is unavailable");
      }

      const state = await app.getState();
      const targetWorkspace = requestedWorkspaceName
        ? state.workspaces.find((workspace) => workspace.name === requestedWorkspaceName)
        : state.workspaces.find((workspace) => workspace.id === state.selectedWorkspaceId);
      if (!targetWorkspace) {
        throw new Error(
          requestedWorkspaceName
            ? `Workspace not found: ${requestedWorkspaceName}`
            : "No selected workspace while starting thread",
        );
      }
      return targetWorkspace.rootWorkspaceId ?? targetWorkspace.id;
    },
    { requestedWorkspaceName: workspaceName },
  );

  await window.evaluate(
    async ({
      rootWorkspaceId,
      nextEnvironment,
      nextPrompt,
      nextProvider,
      nextModelId,
      nextThinkingLevel,
    }) => {
      const app = globalThis.window.piApp;
      if (!app) {
        throw new Error("piApp IPC bridge is unavailable");
      }
      await app.startThread({
        rootWorkspaceId,
        environment: nextEnvironment,
        prompt: nextPrompt,
        provider: nextProvider,
        modelId: nextModelId,
        thinkingLevel: nextThinkingLevel,
      });
    },
    {
      rootWorkspaceId,
      nextEnvironment: environment,
      nextPrompt: prompt,
      nextProvider: provider,
      nextModelId: modelId,
      nextThinkingLevel: thinkingLevel,
    },
  );
  await expect(window.getByTestId("composer")).toBeVisible({ timeout: 15_000 });
}

export async function createNamedThread(
  window: Page,
  title: string,
  options: {
    readonly environment?: NewThreadEnvironment;
    readonly workspaceName?: string;
  } = {},
): Promise<void> {
  const { environment = "local", workspaceName } = options;
  if (environment !== "local") {
    await startThreadFromSurface(window, {
      environment,
      prompt: title,
      workspaceName,
    });
    return;
  }

  const targetWorkspaceId = await window.evaluate(
    ({ requestedWorkspaceName }) => {
      const app = globalThis.window.piApp;
      if (!app) {
        throw new Error("piApp IPC bridge is unavailable");
      }
      return app.getState().then((state) => {
        if (requestedWorkspaceName) {
          const namedWorkspace = state.workspaces.find(
            (workspace) => workspace.name === requestedWorkspaceName,
          );
          if (!namedWorkspace) {
            throw new Error(`Workspace not found: ${requestedWorkspaceName}`);
          }
          return namedWorkspace.id;
        }

        if (!state.selectedWorkspaceId) {
          throw new Error("No selected workspace");
        }

        return state.selectedWorkspaceId;
      });
    },
    { requestedWorkspaceName: workspaceName },
  );

  await createSessionViaIpc(window, targetWorkspaceId, title);
  await selectSession(window, title);
  const composer = window.getByTestId("composer");
  await expect(composer).toBeVisible({ timeout: 15_000 });
  await composer.click();
  await expect(composer).toBeFocused({ timeout: 15_000 });
}

export async function chooseThreadGrouping(
  window: Page,
  grouping: "time" | "workspace",
): Promise<void> {
  const label = grouping === "time" ? "Time" : "Workspace";
  await window.getByRole("button", { name: "Customize Sidebar" }).click();
  await window.getByRole("menuitem", { name: "Grouping" }).click();
  await window.getByRole("menuitemradio", { name: label, exact: true }).click();
  await expectThreadGrouping(window, grouping);
}

export async function expectThreadGrouping(
  window: Page,
  grouping: "time" | "workspace",
): Promise<void> {
  const label = grouping === "time" ? "Time" : "Workspace";
  await window.getByRole("button", { name: "Customize Sidebar" }).click();
  await window.getByRole("menuitem", { name: "Grouping" }).click();
  await expect(window.getByRole("menuitemradio", { name: label, exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expectCompactGroupingMenu(window);
  await window.keyboard.press("Escape");
  await expect(window.getByRole("menu", { name: "Customize Sidebar" })).toBeHidden();
}

async function expectCompactGroupingMenu(window: Page): Promise<void> {
  const viewportWidth = await window.evaluate(() => document.documentElement.clientWidth);
  const submenu = window.getByRole("menu", { name: "Grouping" });
  const submenuBox = await submenu.boundingBox();
  const timeBox = await window
    .getByRole("menuitemradio", { name: "Time", exact: true })
    .boundingBox();
  expect(submenuBox, "Grouping submenu should be visible").not.toBeNull();
  expect(timeBox, "Time option should be visible").not.toBeNull();
  expect(
    submenuBox!.width,
    `Grouping submenu is ${submenuBox!.width}px in a ${viewportWidth}px window`,
  ).toBeLessThan(viewportWidth / 2);
  expect(submenuBox!.width).toBeLessThan(240);
  expect(timeBox!.width).toBeGreaterThan(submenuBox!.width * 0.7);
}

export async function createSessionViaIpc(
  window: Page,
  workspaceIdOrPath: string,
  title: string,
): Promise<void> {
  await window.evaluate(
    async ({ workspaceTarget, targetTitle }) => {
      const app = globalThis.window.piApp;
      if (!app) {
        throw new Error("piApp IPC bridge is unavailable");
      }

      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const state = await app.getState();
        const workspace = state.workspaces.find(
          (entry) => entry.id === workspaceTarget || entry.path === workspaceTarget,
        );
        if (workspace) {
          await app.createSession({ workspaceId: workspace.id, title: targetTitle });
          return;
        }
        await new Promise((resolve) => globalThis.window.setTimeout(resolve, 100));
      }

      throw new Error(`Workspace not found: ${workspaceTarget}`);
    },
    { workspaceTarget: workspaceIdOrPath, targetTitle: title },
  );

  await expect(sessionRowSelect(window, title)).toBeVisible({
    timeout: 15_000,
  });
}

export const HYDRATE_TEST_SENTINEL = "hydrate-test-sentinel-token=/private/secret-path";

export type IpcInvokeControlMode = "passthrough" | "reject" | "replace" | "record";

export interface IpcInvokeControlSnapshot {
  readonly mode: IpcInvokeControlMode;
  readonly invokeCount: number;
  readonly rejectCount: number;
  readonly sentinel: string;
}

export async function installIpcInvokeControl(
  harness: DesktopHarness,
  channel: string,
  options: {
    readonly mode: IpcInvokeControlMode;
    readonly sentinel?: string;
    readonly replacement?: unknown;
  },
): Promise<void> {
  await wrapMainIpcChannels(harness, [channel], {
    mode: options.mode,
    sentinel: options.sentinel ?? HYDRATE_TEST_SENTINEL,
    replacement: options.replacement,
  });
}

export interface SlowMainIpcOptions {
  readonly channels: readonly string[] | "all";
  readonly delayMs?: number;
  readonly hold?: boolean;
  /** Runs main's handler at once and holds only the answer. Ignores `failWith`. */
  readonly holdReply?: boolean;
  readonly failWith?: string;
}

interface WrapPatch {
  readonly mode?: IpcInvokeControlMode;
  readonly sentinel?: string;
  readonly replacement?: unknown;
  readonly slow?: SlowMainIpcOptions;
}

// Wraps main's IPC invoke handlers from the test process. The control lives only in this helper.
async function wrapMainIpcChannels(
  harness: DesktopHarness,
  channels: readonly string[] | "all",
  patch: WrapPatch,
): Promise<void> {
  await harness.electronApp.evaluate(
    ({ ipcMain }, payload) => {
      type InvokeHandler = (...args: unknown[]) => unknown;
      type Control = {
        mode: "passthrough" | "reject" | "replace" | "record";
        invokeCount: number;
        replyCount: number;
        invokeArgs: unknown[][];
        rejectCount: number;
        sentinel: string;
        replacement?: unknown;
        original: InvokeHandler;
        delayMs: number;
        hold: boolean;
        holdReply: boolean;
        failWith?: string;
        heldResolvers: Array<() => void>;
        delayResolvers: Array<() => void>;
        cleared: boolean;
      };
      const invokeHandlers = (
        ipcMain as typeof ipcMain & { readonly _invokeHandlers?: Map<string, InvokeHandler> }
      )._invokeHandlers;
      if (!invokeHandlers) {
        throw new Error("Electron ipcMain._invokeHandlers is unavailable");
      }
      const store = globalThis as typeof globalThis & {
        __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, Control>;
      };
      store.__PI_TEST_IPC_INVOKE_CONTROL__ ??= {};
      const controls = store.__PI_TEST_IPC_INVOKE_CONTROL__;
      const names =
        payload.channels === "all"
          ? [...invokeHandlers.keys()].filter((name) => !name.startsWith("ELECTRON_"))
          : payload.channels;

      for (const name of names) {
        const originalHandler = invokeHandlers.get(name);
        if (!originalHandler) {
          throw new Error(`No IPC handler registered for ${name}`);
        }
        let control = controls[name];
        if (!control) {
          const created: Control = {
            mode: "passthrough",
            invokeCount: 0,
            replyCount: 0,
            invokeArgs: [],
            rejectCount: 0,
            sentinel: "",
            original: originalHandler,
            delayMs: 0,
            hold: false,
            holdReply: false,
            heldResolvers: [],
            delayResolvers: [],
            cleared: false,
          };
          control = created;
          controls[name] = created;
          ipcMain.removeHandler(name);
          ipcMain.handle(name, async (...args) => {
            const answer = async () => {
              created.invokeCount += 1;
              created.invokeArgs.push(args.slice(1));
              if (created.delayMs > 0) {
                await new Promise<void>((resolve) => {
                  const wake = () => {
                    clearTimeout(timer);
                    resolve();
                  };
                  const timer = setTimeout(() => {
                    const index = created.delayResolvers.indexOf(wake);
                    if (index !== -1) created.delayResolvers.splice(index, 1);
                    resolve();
                  }, created.delayMs);
                  created.delayResolvers.push(wake);
                });
              }
              if (created.cleared) {
                return created.original(...args);
              }
              if (created.holdReply) {
                const result = await created.original(...args);
                await new Promise<void>((resolve) => created.heldResolvers.push(resolve));
                return result;
              }
              if (created.hold) {
                await new Promise<void>((resolve) => created.heldResolvers.push(resolve));
              }
              if (created.failWith !== undefined) {
                created.rejectCount += 1;
                throw new Error(created.failWith);
              }
              if (created.mode === "reject") {
                created.rejectCount += 1;
                throw new Error(created.sentinel);
              }
              if (created.mode === "replace") {
                return created.replacement;
              }
              if (created.mode === "record") {
                return undefined;
              }
              return created.original(...args);
            };
            try {
              return await answer();
            } finally {
              created.replyCount += 1;
            }
          });
        }
        if (payload.mode !== undefined) {
          control.mode = payload.mode;
          control.sentinel = payload.sentinel ?? control.sentinel;
          control.replacement = payload.replacement;
        }
        if (payload.slow) {
          control.delayMs = payload.slow.delayMs ?? 0;
          control.hold = payload.slow.hold ?? false;
          control.holdReply = payload.slow.holdReply ?? false;
          control.failWith = payload.slow.failWith;
        }
      }
    },
    { channels, ...patch },
  );
}

export async function slowMainIpc(
  harness: DesktopHarness,
  options: SlowMainIpcOptions,
): Promise<void> {
  await wrapMainIpcChannels(harness, options.channels, { slow: options });
}

export async function releaseMainIpc(harness: DesktopHarness, channel?: string): Promise<void> {
  await harness.electronApp.evaluate((_electron, target) => {
    type Control = { hold: boolean; holdReply: boolean; heldResolvers: Array<() => void> };
    const store = globalThis as typeof globalThis & {
      __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, Control>;
    };
    const controls = store.__PI_TEST_IPC_INVOKE_CONTROL__ ?? {};
    for (const [name, control] of Object.entries(controls)) {
      if (target !== undefined && name !== target) {
        continue;
      }
      control.hold = false;
      control.holdReply = false;
      for (const resolve of control.heldResolvers.splice(0)) {
        resolve();
      }
    }
  }, channel);
}

export async function readMainIpcCalls(harness: DesktopHarness, channel: string): Promise<number> {
  return harness.electronApp.evaluate((_electron, target) => {
    const store = globalThis as typeof globalThis & {
      __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, { invokeCount: number }>;
      __PI_TEST_IPC_RETIRED_COUNTS__?: Record<string, number>;
    };
    return (
      store.__PI_TEST_IPC_INVOKE_CONTROL__?.[target]?.invokeCount ??
      store.__PI_TEST_IPC_RETIRED_COUNTS__?.[target] ??
      0
    );
  }, channel);
}

export async function readMainIpcCallArgs(
  harness: DesktopHarness,
  channel: string,
): Promise<unknown[][]> {
  return harness.electronApp.evaluate((_electron, target) => {
    const store = globalThis as typeof globalThis & {
      __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, { invokeArgs: unknown[][] }>;
    };
    return [...(store.__PI_TEST_IPC_INVOKE_CONTROL__?.[target]?.invokeArgs ?? [])];
  }, channel);
}

export async function waitForMainIpcCalls(
  harness: DesktopHarness,
  channel: string,
  count: number,
): Promise<void> {
  await expect.poll(() => readMainIpcCalls(harness, channel)).toBeGreaterThanOrEqual(count);
}

export async function readMainIpcReplies(
  harness: DesktopHarness,
  channel: string,
): Promise<number> {
  return harness.electronApp.evaluate((_electron, target) => {
    const store = globalThis as typeof globalThis & {
      __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, { replyCount: number }>;
    };
    return store.__PI_TEST_IPC_INVOKE_CONTROL__?.[target]?.replyCount ?? 0;
  }, channel);
}

export async function waitForMainIpcReplies(
  harness: DesktopHarness,
  channel: string,
  count: number,
): Promise<void> {
  await expect.poll(() => readMainIpcReplies(harness, channel)).toBeGreaterThanOrEqual(count);
}

/** Main answers in order over one pipe, so its state answer arrives after the earlier ones. */
export async function waitForRendererToApplyReplies(window: Page): Promise<void> {
  await getDesktopState(window);
  await window.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

export async function clearSlowMainIpc(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(({ ipcMain }) => {
    type InvokeHandler = (...args: unknown[]) => unknown;
    type Control = {
      invokeCount: number;
      original: InvokeHandler;
      heldResolvers: Array<() => void>;
      delayResolvers: Array<() => void>;
      cleared: boolean;
      hold: boolean;
      holdReply: boolean;
      delayMs: number;
      failWith?: string;
      mode: string;
    };
    const store = globalThis as typeof globalThis & {
      __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, Control>;
      __PI_TEST_IPC_RETIRED_COUNTS__?: Record<string, number>;
    };
    const controls = store.__PI_TEST_IPC_INVOKE_CONTROL__ ?? {};
    store.__PI_TEST_IPC_RETIRED_COUNTS__ ??= {};
    for (const [name, control] of Object.entries(controls)) {
      // An invoke still in its delay is woken here, sees `cleared` and runs unchanged.
      control.cleared = true;
      control.hold = false;
      control.holdReply = false;
      control.delayMs = 0;
      control.failWith = undefined;
      control.mode = "passthrough";
      for (const resolve of control.delayResolvers.splice(0)) {
        resolve();
      }
      for (const resolve of control.heldResolvers.splice(0)) {
        resolve();
      }
      store.__PI_TEST_IPC_RETIRED_COUNTS__[name] = control.invokeCount;
      ipcMain.removeHandler(name);
      ipcMain.handle(name, control.original);
      delete controls[name];
    }
  });
}

export async function setIpcInvokeControl(
  harness: DesktopHarness,
  channel: string,
  patch: {
    readonly mode?: IpcInvokeControlMode;
    readonly replacement?: unknown;
  },
): Promise<void> {
  await harness.electronApp.evaluate(
    (_electron, payload) => {
      type Control = {
        mode: "passthrough" | "reject" | "replace" | "record";
        invokeCount: number;
        rejectCount: number;
        sentinel: string;
        replacement?: unknown;
      };
      const store = globalThis as typeof globalThis & {
        __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, Control>;
      };
      const control = store.__PI_TEST_IPC_INVOKE_CONTROL__?.[payload.channel];
      if (!control) {
        throw new Error(`No IPC invoke control installed for ${payload.channel}`);
      }
      if (payload.mode !== undefined) {
        control.mode = payload.mode;
      }
      if (payload.replacement !== undefined) {
        control.replacement = payload.replacement;
      }
    },
    { channel, mode: patch.mode, replacement: patch.replacement },
  );
}

export async function readIpcInvokeControl(
  harness: DesktopHarness,
  channel: string,
): Promise<IpcInvokeControlSnapshot> {
  return harness.electronApp.evaluate((_electron, targetChannel) => {
    type Control = {
      mode: "passthrough" | "reject" | "replace" | "record";
      invokeCount: number;
      rejectCount: number;
      sentinel: string;
    };
    const store = globalThis as typeof globalThis & {
      __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, Control>;
    };
    const control = store.__PI_TEST_IPC_INVOKE_CONTROL__?.[targetChannel];
    if (!control) {
      throw new Error(`No IPC invoke control installed for ${targetChannel}`);
    }
    return {
      mode: control.mode,
      invokeCount: control.invokeCount,
      rejectCount: control.rejectCount,
      sentinel: control.sentinel,
    };
  }, channel);
}

export async function reloadDesktopRenderer(window: Page): Promise<void> {
  await window.reload();
  await window.waitForLoadState("domcontentloaded");
  await window.waitForFunction(() => Boolean(globalThis.window.piApp), undefined, {
    timeout: 15_000,
  });
}

export async function rejectIpcInvokes(
  harness: DesktopHarness,
  channel: string,
  sentinel = HYDRATE_TEST_SENTINEL,
): Promise<void> {
  await installIpcInvokeControl(harness, channel, { mode: "reject", sentinel });
}

async function runPaletteAction(window: Page, title: "Skills" | "Extensions"): Promise<void> {
  const palette = window.getByTestId("command-palette");
  await window.keyboard.press(desktopShortcut("K"));
  await expect(palette).toBeVisible();
  await window.keyboard.type(title);
  await palette
    .getByRole("option", { name: new RegExp(`^${title}`) })
    .first()
    .click();
  await expect(palette).toHaveCount(0);
}

export async function openSkillsViaPalette(window: Page): Promise<void> {
  await runPaletteAction(window, "Skills");
  await expect(window.getByTestId("skills-surface")).toBeVisible();
}

export async function openExtensionsViaPalette(window: Page): Promise<void> {
  await runPaletteAction(window, "Extensions");
  await expect(window.getByTestId("extensions-surface")).toBeVisible();
}

/** Test mode: main's full child records, which the window no longer receives. */
export async function getMainChildRecords(
  harness: DesktopHarness,
): Promise<DesktopAppState["orchestrationChildren"]> {
  await harness.firstWindow();
  return harness.electronApp.evaluate(() => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: {
          orchestrationChildren?: () => DesktopAppState["orchestrationChildren"];
        };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.orchestrationChildren) throw new Error("Child-record hook is unavailable");
    return hooks.orchestrationChildren();
  });
}

/** Test mode: main's whole queue of a thread, thread messages included. */
export async function getMainQueuedMessages(
  harness: DesktopHarness,
  sessionRef: SessionRef,
): Promise<DesktopAppState["queuedComposerMessages"]> {
  return harness.electronApp.evaluate((_, ref) => {
    const hooks = (
      globalThis as {
        __PI_APP_TEST_HOOKS?: {
          queuedMessages?: (ref: SessionRef) => DesktopAppState["queuedComposerMessages"];
        };
      }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.queuedMessages) throw new Error("Queue hook is unavailable");
    return hooks.queuedMessages(ref);
  }, sessionRef);
}

/** Accepts the next native dialog (window.confirm) the page opens. */
export function acceptNextDialog(window: Page): void {
  window.once("dialog", async (dialog) => {
    await dialog.accept();
  });
}

/** Accepts every native dialog (window.confirm) the page opens from now on. */
export function acceptDialogs(window: Page): void {
  window.on("dialog", async (dialog) => {
    await dialog.accept();
  });
}

/** A running thread's picker reads Default, and its Default line names the value in use. */
export async function expectDefaultLine(
  window: Page,
  value: string,
  picker: "model" | "effort" = "model",
): Promise<void> {
  const scope = window.locator(".composer__bar");
  const badge = scope.locator(".model-selector__badge").nth(picker === "model" ? 0 : 1);
  await expect(badge).toHaveText("Default");
  await badge.click();
  const line = scope.locator(".model-selector__dropdown .model-selector__item").first();
  await expect(line.locator("span")).toHaveText(["Default", value]);
  await badge.click();
  await expect(scope.locator(".model-selector__dropdown")).toHaveCount(0);
}

/** Closes the first-run setup panel, which a profile with no credential and no default shows. */
export async function skipModelSetup(window: Page): Promise<void> {
  await window.locator(".sidebar").getByRole("button", { name: "New thread", exact: true }).click();
  const panel = window.getByTestId("model-setup-panel");
  await panel.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(panel).toHaveCount(0);
}

/** pi takes no message until the app quits: every send is refused with this reason. */
export async function refuseSends(harness: DesktopHarness, reason: string): Promise<void> {
  await harness.electronApp.evaluate(
    (_electron, input) => {
      const { createRequire } = process.getBuiltinModule("module");
      const { RuntimeClient: Client } = createRequire(input.entry)("@pi-gui/pi-sdk-driver") as {
        RuntimeClient: {
          prototype: { request: (method: string, ...rest: unknown[]) => Promise<unknown> };
        };
      };
      const forward = Client.prototype.request;
      Client.prototype.request = function (this: unknown, method: string, ...rest: unknown[]) {
        return method === "sendUserMessage"
          ? Promise.reject(new Error(input.reason))
          : forward.call(this, method, ...rest);
      };
    },
    { entry: resolve("apps/desktop/out/main/main.js"), reason },
  );
}
