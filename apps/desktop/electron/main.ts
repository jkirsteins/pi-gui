import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  powerMonitor,
  protocol,
  shell,
  type MenuItemConstructorOptions,
  type MessageBoxOptions,
} from "electron";
import { attachRendererCrashRecovery } from "./windows/renderer-crash-recovery";
import {
  BUNDLED_CLAUDE_BRIDGE_NAME,
  findClaudeExecutable,
  isValidHttpBaseUrl,
} from "@pi-gui/pi-sdk-driver";
import { EndOfRunLog } from "./diagnostics/end-of-run-log";
import { createMainHostHandlers } from "./runtime/main-host-handlers";
import { createRuntimeSpawner } from "./runtime/spawn-runtime";
import { RUNTIME_ONLY_ENV } from "./runtime/runtime-config";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import type {
  AgentToolResult,
  ExtensionContext,
  ExtensionToolContext,
} from "@earendil-works/pi-coding-agent";
import { readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { augmentPosixPath } from "../scripts/augment-path.cjs";
import { withActionErrorScope } from "./application/action-error-scope";
import { DesktopAppStore, resolveGlobalSettingsPath } from "./application/app-store";
import { ProviderApiKeyStore, moveAuthFileApiKeys } from "./providers/provider-api-keys";
import { TOOL_IMAGE_SCHEME } from "../contracts/tool-output-images";
import { LOCAL_IMAGE_SCHEME } from "../contracts/local-images";
import { localImageResponse } from "./conversation/local-images";
import { WORKSPACE_ICON_SCHEME } from "../contracts/workspace-icon";
import { WindowOwner } from "./windows/window-owner";
import { ClaudeCodeCheck } from "./claude-code/claude-code-check";
import { McpStatusOwner } from "./mcp/mcp-status-owner";
import { resolveBundledTools, writeToolLaunchers, type BundledTools } from "./bundled-tools";
import { BacklogOwner } from "./platform/backlog/backlog-owner";
import { bundledMcpServers, resolveChromeDevtoolsMcpBin } from "./mcp/bundled-mcp-servers";
import { launchHubProcess } from "./mcp/hub/hub-process";
import { launchBridgeProcess, remoteBridgePaths } from "./remote/bridge-process";
import { imageBufferSize } from "./ipc/composer-attachment-pixels";
import { readState } from "../../../plugins/lifecycle/src/state";
import { isTaskWorkspace } from "../contracts/task-threads";
import { TaskStateWatcher } from "./workbench/task-state-watcher";
import { readThreadIntent } from "./workbench/thread-intent";
import { archiveIfLive } from "./remote/phone-commands";
import { PhoneView } from "./remote/phone-view";
import { phoneBadgeSink, watchPhoneBadge } from "./remote/phone-badge";
import { phonePushSink, RemoteBridgeOwner } from "./remote/remote-bridge-owner";
import { loadOrCreateRemoteIdentity, readRemoteIdentity } from "./remote/remote-identity";
import { readRemotePhones, writeRemotePhones } from "./remote/remote-phones-file";
import { projectOf } from "./mcp/project-dir";
import { SharedMcpServers } from "./mcp/shared-mcp-servers";
import { startProcessGuard, type ProcessGuard } from "./platform/process-guard";
import { installPupSkills } from "./skills/pup-skills";
import { PendingComposerDraftFlusher } from "./windows/pending-draft-flush";
import { windowChromeArguments, windowChromeOptions } from "./windows/window-chrome";
import { TurnCheckpointStore } from "./workbench/checkpoint-store";
import {
  DesktopExtensionViewOwner,
  DESKTOP_EXTENSION_SCHEME,
} from "./extensions/extension-view-owner";
import { performExtensionViewHostAction } from "./extensions/extension-view-actions";
import { lifecycleRoot } from "./extensions/lifecycle-builtin";
import { bootstrapRoot } from "./extensions/project-bootstrap";
import { extensionFrameDocument } from "./extensions/extension-frame-document";
import { ReviewOwner } from "./workbench/review-owner";
import { registerDesktopIpc } from "./ipc/register-desktop-ipc";
import { RENDER_COUNTS_ARGUMENT } from "../contracts/render-counts";
import {
  blockStartupForTest,
  lagProbeWindowArguments,
  startLagProbe,
} from "./diagnostics/lag-probe";
import { beginSection, milestone, section } from "./diagnostics/lag-probe-active";
import { installLagProbeIpc } from "./diagnostics/lag-probe-ipc";
import {
  createOrchestrationRuntimeExtension,
  createOrchestrationRuntimeTools,
  type OrchestrationRuntimeBridge,
} from "./orchestration/orchestration-runtime";
import {
  createScheduledTaskRuntimeExtension,
  createScheduledTaskRuntimeTools,
  type ScheduledTaskRuntimeBridge,
} from "./scheduled-tasks/scheduled-task-runtime";
import { getChangedFiles, getFileDiff, stageFile } from "./platform/files/app-store-diff";
import { listWorkspaceFiles, readWorkspaceFile } from "./platform/files/app-store-files";
import { resolveExistingWorkspacePath } from "./platform/files/workspace-paths";
import { MAIN_DEV_RELOAD_MARKER } from "./dev-reload-main-probe";
import { NotificationManager } from "./platform/notification-manager";
import { ThreadNotifier } from "./platform/thread-notifier";
import { isSessionActivelyViewed } from "./conversation/session-visibility";
import { NotificationPermissionService } from "./platform/notification-permission";
import { checkForUpdate, initUpdateChecker, openReleasesPage } from "./platform/update-checker";
import { ThemeManager } from "./platform/theme-manager";
import { readBaseSync } from "./platform/files/base-branch-sync";
import { EditorService } from "./platform/editors/editor-service";
import { windowBackgroundFor } from "../contracts/theme";
import { TerminalService } from "./platform/terminal-service";
import type { DesktopAppState, DesktopAppViewState } from "../contracts/desktop-state";
import {
  desktopCommands,
  desktopIpc,
  getDesktopCommandFromShortcut,
  isSinglePressCommand,
  isCloseFocusedSurfaceShortcut,
  getSidePanelTabCommand,
  platformShortcutModifier,
  type CustomProviderProbeInput,
  type CustomProviderProbeResult,
  type PupSkillsStatus,
} from "../contracts/ipc";
import {
  assertComposerImageBytes,
  assertComposerImageFileSizes,
  assertComposerImagePixels,
  SUPPORTED_COMPOSER_IMAGE_TYPES,
  type ClipboardImageRead,
} from "../contracts/composer-attachments";
import type {
  ComposerAttachment,
  ComposerFileAttachment,
  ComposerImageAttachment,
} from "../contracts/desktop-state";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import type { GenerateThreadTitleOptions, PickWorkspaceIconOptions } from "@pi-gui/pi-sdk-driver";
import type { SessionRef, WorkspaceRef } from "@pi-gui/session-driver";

// This process is main however it was started: an app started by a thread's command must not
// take itself for a runtime process, which may not write the catalog.
for (const name of RUNTIME_ONLY_ENV) delete process.env[name];

protocol.registerSchemesAsPrivileged([
  {
    scheme: DESKTOP_EXTENSION_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
  { scheme: TOOL_IMAGE_SCHEME, privileges: { standard: true, secure: true } },
  { scheme: LOCAL_IMAGE_SCHEME, privileges: { standard: true, secure: true } },
  { scheme: WORKSPACE_ICON_SCHEME, privileges: { standard: true, secure: true } },
]);

const isDev = Boolean(process.env.ELECTRON_RENDERER_URL);
const appTestMode = resolveAppTestMode(process.env.PI_APP_TEST_MODE);
const windowTestMode = appTestMode ?? "foreground";
if (process.platform === "darwin" && appTestMode === "background") app.dock?.hide();
let dockVisibleAtReady: boolean | undefined;
const devReloadMarkersEnabled = process.env.PI_APP_DEV_RELOAD_MARKERS === "1";
const TURN_CAPTURE_BACKSTOP_MS = 10_000;
let store: DesktopAppStore;
let extensionViewOwner: DesktopExtensionViewOwner | undefined;
let windowOwner: WindowOwner;
let mcpStatusOwner: McpStatusOwner | undefined;
let sharedMcpServers: SharedMcpServers | undefined;
let remoteBridgeOwner: RemoteBridgeOwner | undefined;
/** Test only: while set, a hub that exited is not started again. */
let taskArchiveGate: { held: Promise<void>; failWith?: string } | undefined;
let releaseTaskArchiveGate: () => void = () => undefined;
let taskArchiveWaiting = false;
let hubRestartGate: Promise<void> | undefined;
let releaseHubRestarts: () => void = () => undefined;
let claudeCodeCheck: ClaudeCodeCheck | undefined;
const themeManager = new ThemeManager();
const editorService = new EditorService();
let mainWindow: BrowserWindow | null = null;
let notificationManager: NotificationManager | undefined;
const silentSessionIds = new Set<string>();
const runtimeEntryPath = path.join(__dirname, "runtime.js");
const signInUrlsOpened: string[] = [];
let releaseSessionEvents: (() => void) | undefined;
let notificationPermissionService: NotificationPermissionService | undefined;
let terminalService: TerminalService | undefined;
let integratedTerminalShell = "";
let applicationRelaunchRequested = false;

/** Test mode only: how long a pairing secret lasts, from PI_APP_TEST_PAIRING_TTL_MS. */
function testPairingTtlMs(): number | undefined {
  const value = Number(process.env.PI_APP_TEST_PAIRING_TTL_MS);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function requestApplicationRelaunch(): void {
  if (applicationRelaunchRequested) {
    return;
  }
  applicationRelaunchRequested = true;
  app.quit();
}

interface OrchestrationRuntimeToolTestInput {
  readonly toolName: string;
  readonly toolCallId?: string;
  readonly sessionRef: SessionRef;
  readonly params: unknown;
}

interface ScheduledTaskRuntimeToolTestInput {
  readonly toolName: string;
  readonly toolCallId?: string;
  readonly sessionRef: SessionRef;
  readonly params: unknown;
}

function createStoreBackedScheduledTaskRuntimeBridge(): ScheduledTaskRuntimeBridge {
  return {
    createScheduledTask: async (ctx, input) => {
      await store.initialize();
      return store.createScheduledTaskToolResult(sessionRefFromExtensionContext(ctx), input);
    },
    listScheduledTasks: async () => {
      await store.initialize();
      return store.listScheduledTasksToolResult();
    },
    updateScheduledTask: async (_ctx, input) => {
      await store.initialize();
      return store.updateScheduledTaskToolResult(input);
    },
  };
}

async function runScheduledTaskRuntimeToolForTest(
  bridge: ScheduledTaskRuntimeBridge,
  input: ScheduledTaskRuntimeToolTestInput,
): Promise<AgentToolResult<unknown>> {
  await store.initialize();
  const tool = createScheduledTaskRuntimeTools(bridge, () => input.sessionRef).find(
    (entry) => entry.name === input.toolName,
  );
  if (!tool) {
    throw new Error(`Unknown scheduled-task runtime tool: ${input.toolName}`);
  }
  return tool.execute(
    input.toolCallId ?? `test-${input.toolName}`,
    input.params,
    undefined,
    undefined,
    createTestExtensionContext(input.sessionRef),
  );
}

let stopNotifications: (() => void) | undefined;
let threadNotifier: ThreadNotifier | undefined;
let stopUpdateChecker: (() => void) | undefined;
let stopPruningTerminals: (() => void) | undefined;
let retainedTerminalWorkspacePathSignature = "";
const terminalFocusedWebContentsIds = new Set<number>();
const sidePanelFocusedWebContentsIds = new Set<number>();
const surfaceCloseShortcutIds = new Set<number>();
// "flushing" while quit saves drafts and the store; "done" once quit may proceed.
let quitFlush: "idle" | "flushing" | "done" = "idle";
// "asking" while the stop-the-runs prompt is open; "stopped" once the user chose Quit.
let quitRuns: "idle" | "asking" | "stopping" | "stopped" = "idle";
// "asking" while the pause-or-quit prompt for running threads is open; "waiting" while paused
// trees finish their step; "done" once the user chose Quit now or every thread has paused.
let quitThreads: "idle" | "asking" | "waiting" | "done" = "idle";
let stopQuitWait: (() => void) | undefined;

const SUPPORTED_IMAGE_TYPES = SUPPORTED_COMPOSER_IMAGE_TYPES;
const SUPPORTED_IMAGE_MIME_TYPES = new Set<string>(
  SUPPORTED_IMAGE_TYPES.map((type) => type.mimeType),
);
const NEW_WINDOW_MENU_ITEM_ID = "file.new-window";

async function deliverMergeNotice(target: SessionRef, body: string): Promise<void> {
  await store.initialize();
  const state = await store.getState();
  threadNotifier?.notifyMerge(target, body, state);
}

function createStoreBackedOrchestrationRuntimeBridge(): OrchestrationRuntimeBridge {
  return {
    muteNotifications: (ctx) => {
      silentSessionIds.add(ctx.sessionManager.getSessionId());
    },
    decisionPolicy: async (ctx) => {
      await store.initialize();
      return store.decisionPolicyOf(sessionRefFromExtensionContext(ctx));
    },
    mergeNotice: (ctx, body) => {
      void deliverMergeNotice(sessionRefFromExtensionContext(ctx), body).catch((error: unknown) => {
        console.error("[merge-notice] delivery failed", error);
      });
    },
    archiveTaskPending: async (ctx) => {
      const sessionRef = sessionRefFromExtensionContext(ctx);
      // Before any await: main applies the run's end after this request.
      store.noteTaskArchivePending(sessionRef);
      await store.initialize();
      // Run inside a window's action so that window moves off the thread now.
      const window = windowOwner.windowShowingSession(sessionRef) ?? windowOwner.active();
      await withActionErrorScope(() =>
        windowOwner.runStateAction(window, () => store.moveOffPendingArchive(sessionRef)),
      );
    },
    archiveTask: async (ctx) => {
      // Before any await: main applies the run's end after this request, and the answer waits for the archive.
      const sessionRef = sessionRefFromExtensionContext(ctx);
      store.noteTaskArchiveRequested(sessionRef);
      await store.initialize();
      // Run inside a window's action so that window moves off the archived thread.
      const window = windowOwner.windowShowingSession(sessionRef) ?? windowOwner.active();
      const gate = taskArchiveGate;
      if (gate) {
        taskArchiveWaiting = true;
        await gate.held;
        taskArchiveWaiting = false;
      }
      const state = await withActionErrorScope(() =>
        windowOwner.runStateAction(window, () => {
          if (gate?.failWith === undefined) return store.archiveSession(sessionRef);
          store.clearArchivePending(sessionRef);
          return store.withError(new Error(gate.failWith));
        }),
      );
      if (state.actionError !== undefined) {
        store.settleQuickAnswer(sessionRef, state.actionError);
        throw new Error(state.actionError);
      }
    },
    joinMergeQueue: async (ctx, input) => {
      await store.initialize();
      await store.joinMergeQueue(sessionRefFromExtensionContext(ctx), input);
    },
    runParentCommand: async (ctx, command) => {
      await store.initialize();
      await store.runParentCommand(sessionRefFromExtensionContext(ctx), command);
    },
    standDownTask: async (ctx) => {
      await store.initialize();
      await store.standDownTask(sessionRefFromExtensionContext(ctx));
    },
    pullRequests: async (ctx) => {
      await store.initialize();
      return store.pullRequestsForSession(sessionRefFromExtensionContext(ctx));
    },
    archiveChildThreads: async (ctx, threadIds) => {
      await store.initialize();
      return store.archiveChildThreadsToolResult(sessionRefFromExtensionContext(ctx), threadIds);
    },
    createChildThread: async (ctx, input) => {
      await store.initialize();
      return store.createChildThreadToolResult(sessionRefFromExtensionContext(ctx), input);
    },
    startThread: async (ctx, input) => {
      await store.initialize();
      return store.startThreadToolResult(sessionRefFromExtensionContext(ctx), input);
    },
    listThreads: async (ctx, input) => {
      await store.initialize();
      return store.listThreadsToolResult(sessionRefFromExtensionContext(ctx), input.workspace);
    },
    readThread: async (ctx, threadId) => {
      await store.initialize();
      return store.readThreadToolResult(sessionRefFromExtensionContext(ctx), threadId);
    },
    sendMessageToThread: async (ctx, input) => {
      await store.initialize();
      return store.sendMessageToThreadToolResult(sessionRefFromExtensionContext(ctx), input);
    },
    stopChildThread: async (ctx, input) => {
      await store.initialize();
      return store.stopChildThreadToolResult(sessionRefFromExtensionContext(ctx), input);
    },
  };
}

function sessionRefFromExtensionContext(ctx: ExtensionContext): SessionRef {
  const sessionId = ctx.sessionManager.getSessionId();
  const cwd = path.resolve(ctx.sessionManager.getCwd?.() ?? ctx.cwd);
  const sessionRef = store.findSessionRefByCwdAndSessionId(cwd, sessionId);
  if (!sessionRef) {
    throw new Error(`Unable to resolve orchestration session for ${cwd}:${sessionId}`);
  }
  return sessionRef;
}

async function runOrchestrationRuntimeToolForTest(
  bridge: OrchestrationRuntimeBridge,
  input: OrchestrationRuntimeToolTestInput,
): Promise<AgentToolResult<unknown>> {
  await store.initialize();
  const tool = createOrchestrationRuntimeTools(bridge).find(
    (entry) => entry.name === input.toolName,
  );
  if (!tool) {
    throw new Error(`Unknown orchestration runtime tool: ${input.toolName}`);
  }
  return tool.execute(
    input.toolCallId ?? `test-${input.toolName}`,
    input.params,
    undefined,
    undefined,
    createTestExtensionContext(input.sessionRef),
  );
}

function createTestExtensionContext(sessionRef: SessionRef): ExtensionToolContext {
  const workspace = store
    .snapshot()
    .workspaces.find(
      (entry) =>
        entry.id === sessionRef.workspaceId &&
        entry.sessions.some((session) => session.id === sessionRef.sessionId),
    );
  if (!workspace) {
    throw new Error(`Unknown test session: ${sessionRef.workspaceId}:${sessionRef.sessionId}`);
  }

  return {
    hasUI: false,
    mode: "json",
    cwd: workspace.path,
    sessionManager: {
      getSessionId: () => sessionRef.sessionId,
      getCwd: () => workspace.path,
    } as ExtensionContext["sessionManager"],
    ui: {} as ExtensionContext["ui"],
    modelRegistry: {} as ExtensionContext["modelRegistry"],
    scopedModels: [],
    model: undefined,
    signal: undefined,
    isIdle: () => true,
    isProjectTrusted: () => true,
    abort: () => undefined,
    hasPendingMessages: () => false,
    shutdown: () => undefined,
    getContextUsage: () => undefined,
    compact: () => undefined,
    getSystemPrompt: () => "",
    tools: [],
    executeTool: () => Promise.reject(new Error("Nested tool calls are not available in tests")),
  };
}
const OPEN_FOLDER_MENU_ITEM_ID = "file.open-folder";
const CHECK_FOR_UPDATES_MENU_ITEM_ID = "app.check-for-updates";
const QUIT_FLUSH_TIMEOUT_MS = 5_000;
// Inside the quit budget: runtimes asked to stop get this long before they are killed.
const RUNTIME_QUIT_BUDGET_MS = 3_000;
// Part of the quit budget above: renderers get this long to send their debounced drafts.
const DRAFT_FLUSH_TIMEOUT_MS = 2_000;
const composerDraftFlusher = new PendingComposerDraftFlusher(DRAFT_FLUSH_TIMEOUT_MS);
// Windows whose draft was flushed and whose close is now allowed through.
const windowsClosingAfterDraftFlush = new WeakSet<BrowserWindow>();

function getTerminalService(): TerminalService {
  if (!terminalService) {
    terminalService = new TerminalService({
      getWorkspacePath: (workspaceId) => store.getWorkspacePath(workspaceId),
      getIntegratedTerminalShell: () => integratedTerminalShell,
      isPackaged: app.isPackaged,
    });
  }
  return terminalService;
}

// Resolve the bundled application icon. In dev the repo's `resources/icon.png`
// sits two levels up from the compiled `out/main/main.js`; in a packaged build
// it is copied to `process.resourcesPath` via `extraResources` in
// electron-builder.yml. On macOS packaged builds the window/dock icon already
// comes from `icon.icns` in the app bundle, so we only need the PNG for dev
// and for Linux/Windows window chrome.
const appIconPath = app.isPackaged
  ? path.join(process.resourcesPath, "icon.png")
  : path.join(__dirname, "..", "..", "resources", "icon.png");
const appIcon = nativeImage.createFromPath(appIconPath);

function parseExternalWebUrl(url: string): URL | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
  } catch {
    return null;
  }
}

function appRendererUrl(): string {
  if (isDev && process.env.ELECTRON_RENDERER_URL) {
    return process.env.ELECTRON_RENDERER_URL;
  }
  const indexPath = path.join(__dirname, "..", "renderer", "index.html");
  return pathToFileURL(indexPath).toString();
}

function isInAppNavigationUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const appUrl = new URL(appRendererUrl());
    return parsed.href === appUrl.href || (isDev && parsed.origin === appUrl.origin);
  } catch {
    return false;
  }
}

function openExternalWebUrl(url: string): boolean {
  const parsed = parseExternalWebUrl(url);
  if (!parsed) {
    return false;
  }
  void shell.openExternal(parsed.toString()).catch((error) => {
    console.error(`Failed to open external URL: ${parsed.toString()}`, error);
  });
  return true;
}

/** MCP sign-in pages: any https URL, or http only on this machine (a local OAuth server). */
function openMcpSignInUrl(url: string): void {
  if (appTestMode) signInUrlsOpened.push(url);
  const parsed = parseExternalWebUrl(url);
  const loopback =
    parsed?.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname.toLowerCase());
  if (!parsed || (parsed.protocol !== "https:" && !loopback)) {
    // Sign-in URLs carry state and codes in their query, so logs name the origin at most.
    console.error(
      `Refusing to open an MCP sign-in URL${parsed ? ` on ${parsed.origin}` : " that is not http or https"}`,
    );
    showMcpSignInUrl(url, "The app opens only https links, or http links on this computer.");
    return;
  }
  shell.openExternal(parsed.toString()).catch((error: unknown) => {
    console.error(`Failed to open an MCP sign-in URL on ${parsed.origin}`, error);
    showMcpSignInUrl(parsed.toString(), "The app could not open your browser.");
  });
}

/** When the browser cannot be opened, the link is shown so the person can copy it. */
function showMcpSignInUrl(url: string, reason: string): void {
  const window = mainWindow && canPublishToWindow(mainWindow) ? mainWindow : undefined;
  const options: MessageBoxOptions = {
    type: "warning",
    title: app.getName(),
    message: "Open this MCP sign-in link yourself",
    detail: `${reason} Check the link before you open it:\n\n${url}`,
    buttons: ["Copy link", "Close"],
    defaultId: 0,
    cancelId: 1,
  };
  (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    .then(({ response }) => {
      if (response === 0) clipboard.writeText(url);
    })
    .catch((error: unknown) => {
      console.error("Failed to show the MCP sign-in link", error);
    });
}

async function openExternalLink(url: string): Promise<void> {
  const parsed = parseExternalWebUrl(url);
  if (!parsed) {
    throw new Error(`Refusing to open unsupported URL: ${url}`);
  }
  await shell.openExternal(parsed.toString());
}

function readClipboardImageAttachment(): ClipboardImageRead {
  const image = clipboard.readImage();
  if (image.isEmpty()) {
    return { ok: false };
  }

  const size = image.getSize();
  try {
    assertComposerImagePixels(size.width, size.height);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  const png = image.toPNG();
  if (png.length === 0) {
    return { ok: false };
  }
  try {
    assertComposerImageBytes(png.length);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  return {
    ok: true,
    attachment: {
      id: randomUUID(),
      kind: "image",
      name: "pasted-image.png",
      mimeType: "image/png",
      data: png.toString("base64"),
    },
  };
}

function dispatchCloseFocusedSurface(window: BrowserWindow, event: Electron.Event): void {
  event.preventDefault();
  const webContentsId = window.webContents.id;
  surfaceCloseShortcutIds.add(webContentsId);
  setImmediate(() => {
    surfaceCloseShortcutIds.delete(webContentsId);
  });
  window.webContents.send(desktopIpc.appCommand, desktopCommands.closeFocusedSurface);
}

// The native window colour matches the renderer's theme, so load, reload and
// resize never flash another theme's colour.
function currentWindowBackground(): string {
  return windowBackgroundFor(
    store?.snapshot().themePresetId ?? "default",
    themeManager.getResolvedTheme(),
  );
}

// Windows created transparent keep their glass until the next launch.
const opaqueAppWindows = new Set<BrowserWindow>();

function refreshWindowBackgrounds(): void {
  if (!store) return;
  const color = currentWindowBackground();
  for (const window of opaqueAppWindows) {
    if (!window.isDestroyed()) window.setBackgroundColor(color);
  }
}

function createWindow(): BrowserWindow {
  const backgroundTestMode = windowTestMode === "background";
  const enableTransparency = store ? store.snapshot().enableTransparency : false;
  const window = new BrowserWindow({
    width: 1480,
    height: 980,
    minWidth: 560,
    minHeight: 600,
    transparent: enableTransparency,
    vibrancy: process.platform === "darwin" && enableTransparency ? "under-window" : undefined,
    ...windowChromeOptions(process.platform),
    backgroundColor: enableTransparency ? "#00000000" : currentWindowBackground(),
    show: false,
    icon: appIcon,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keep hidden test windows responsive so Playwright exercises the same UI flows.
      backgroundThrottling: !backgroundTestMode,
      additionalArguments: [
        ...windowChromeArguments(process.platform),
        ...lagProbeWindowArguments(),
        ...(process.env.PI_APP_TEST_RENDER_COUNTS === "1" ? [RENDER_COUNTS_ARGUMENT] : []),
      ],
    },
  });
  milestone("window-created");

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!isInAppNavigationUrl(url)) {
      openExternalWebUrl(url);
    }
    return { action: "deny" };
  });
  window.webContents.on("will-frame-navigate", (event) => {
    if (event.isMainFrame) return;
    try {
      const url = new URL(event.url);
      if (
        url.protocol !== `${DESKTOP_EXTENSION_SCHEME}:` ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
      )
        throw new Error("Unexpected frame navigation");
      if (!extensionViewOwner) throw new Error("Extension host unavailable");
      extensionViewOwner.getConnectionContext(url.hostname, window.webContents.id);
    } catch {
      event.preventDefault();
    }
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (isInAppNavigationUrl(url)) {
      return;
    }
    event.preventDefault();
    openExternalWebUrl(url);
  });

  window.on("close", (event) => {
    if (surfaceCloseShortcutIds.has(window.webContents.id)) {
      event.preventDefault();
      surfaceCloseShortcutIds.delete(window.webContents.id);
      return;
    }
    // Quit flushes every window's draft and then the store before it closes any window. A
    // close during that flush would drop this window's draft, and closing the last window
    // would re-enter quit and skip the store flush, so quit closes it once the flush ends.
    if (quitFlush === "flushing") {
      event.preventDefault();
      return;
    }
    if (quitFlush === "done" || windowsClosingAfterDraftFlush.delete(window)) return;
    // Otherwise hold this close until the renderer sends its debounced draft, since closing
    // the window would discard it.
    event.preventDefault();
    void composerDraftFlusher
      .flush([window])
      .finally(() => {
        if (window.isDestroyed()) return;
        windowsClosingAfterDraftFlush.add(window);
        window.close();
      })
      .catch((error: unknown) => {
        console.error("[main] Closing the window after its draft flush failed", error);
      });
  });
  window.once("ready-to-show", () => {
    milestone("window-shown");
    if (!backgroundTestMode) {
      window.show();
    }
  });
  window.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") {
      return;
    }

    // Side panel tab chords act from the terminal and extension views too. The
    // key is not consumed: that would also swallow the modifier's keyup, leaving
    // the tab hints up, and on Windows and Linux it would let the Alt release
    // open the hidden menu bar. The page takes no default action for these keys,
    // and the renderer's own handling of the same keydown is idempotent.
    const sidePanelTabCommand = getSidePanelTabCommand(process.platform, input);
    if (sidePanelTabCommand) {
      if (!input.isAutoRepeat) window.webContents.send(desktopIpc.appCommand, sidePanelTabCommand);
      return;
    }

    const lowerKey = input.key.toLowerCase();
    const platformModifier = platformShortcutModifier(process.platform, input);
    const command = getDesktopCommandFromShortcut({
      modifier: platformModifier,
      alt: input.alt,
      shift: input.shift,
      key: input.key,
      code: input.code,
    });
    const webContentsId = window.webContents.id;
    const terminalFocused = terminalFocusedWebContentsIds.has(webContentsId);
    const closeFocusedSurface =
      isCloseFocusedSurfaceShortcut({
        meta: input.meta,
        control: input.control,
        alt: input.alt,
        shift: input.shift,
        key: input.key,
        code: input.code,
        platform: process.platform,
      }) &&
      (terminalFocused || sidePanelFocusedWebContentsIds.has(webContentsId));
    if (terminalFocused) {
      // Control chords belong to the shell, so only macOS Command chords open
      // a palette or act on the thread from the terminal. New Tab stays with the
      // terminal, which opens another shell.
      if (
        process.platform === "darwin" &&
        isSinglePressCommand(command) &&
        command !== desktopCommands.newSidePanelTab
      ) {
        event.preventDefault();
        if (!input.isAutoRepeat) window.webContents.send(desktopIpc.appCommand, command);
      } else if (command === desktopCommands.toggleSidePanel) {
        event.preventDefault();
        window.webContents.send(desktopIpc.appCommand, command);
      } else if (closeFocusedSurface) {
        dispatchCloseFocusedSurface(window, event);
      }
      return;
    }
    if (closeFocusedSurface) {
      dispatchCloseFocusedSurface(window, event);
      return;
    }
    if (platformModifier && input.shift && lowerKey === "n") {
      event.preventDefault();
      createAppWindow(windowOwner.viewForWindow(window));
      return;
    }

    if (platformModifier && !input.shift && lowerKey === "o") {
      event.preventDefault();
      void pickWorkspaceViaDialog(window).catch((error: unknown) => {
        console.error("[main] pickWorkspaceViaDialog failed", error);
      });
      return;
    }

    if (platformModifier && !input.shift && lowerKey === "v") {
      const clipboardImage = readClipboardImageAttachment();
      if (clipboardImage.ok || clipboardImage.message) {
        event.preventDefault();
        window.webContents.send(desktopIpc.clipboardImagePasted, clipboardImage);
        return;
      }
    }

    if (command) {
      event.preventDefault();
      // Holding a palette chord would open and close it at the repeat rate.
      if (isSinglePressCommand(command) && input.isAutoRepeat) {
        return;
      }
      window.webContents.send(desktopIpc.appCommand, command);
    }
  });

  const loadAppPage = () =>
    window.loadURL(isDev ? (process.env.ELECTRON_RENDERER_URL as string) : appRendererUrl());
  void loadAppPage().catch((error: unknown) => {
    console.error("[main] loadURL failed", error);
  });
  if (isDev && process.env.PI_APP_OPEN_DEVTOOLS !== "0") {
    window.webContents.openDevTools({ mode: "detach" });
  }
  attachRendererCrashRecovery(window, loadAppPage);

  if (!enableTransparency) {
    opaqueAppWindows.add(window);
    window.once("closed", () => opaqueAppWindows.delete(window));
  }

  return window;
}

function createAppWindow(sourceView?: DesktopAppViewState): BrowserWindow {
  const window = createWindow();
  const webContentsId = window.webContents.id;
  windowOwner.add(window, sourceView);
  themeManager.trackWindow(window);

  window.once("closed", () => {
    windowOwner.remove(window);
    terminalFocusedWebContentsIds.delete(webContentsId);
    sidePanelFocusedWebContentsIds.delete(webContentsId);
    surfaceCloseShortcutIds.delete(webContentsId);
    terminalService?.disposeWebContents(webContentsId);
    void store
      .cancelPendingDialogsWithoutVisibleWindow((sessionRef) =>
        windowOwner.isSessionVisibleInAnotherWindow(sessionRef),
      )
      .catch((error: unknown) => {
        console.error("[main] cancelPendingDialogsWithoutVisibleWindow failed", error);
      });
    if (windowOwner.size() === 0) {
      terminalService?.dispose();
      terminalService = undefined;
    }
  });

  return window;
}

function canPublishToWindow(window: BrowserWindow): boolean {
  return (
    !window.isDestroyed() && !window.webContents.isDestroyed() && !window.webContents.isCrashed()
  );
}

function resolveAppTestMode(value: string | undefined): "foreground" | "background" | undefined {
  return value === "foreground" || value === "background" ? value : undefined;
}

function resolveDialogWindow(parentWindow?: BrowserWindow | null): BrowserWindow | undefined {
  return windowOwner.resolveDialogWindow(parentWindow);
}

async function stateForWindow(window?: BrowserWindow | null): Promise<DesktopAppState> {
  return windowOwner.stateForWindow(window);
}

function runWindowScopedForWindow(
  window: BrowserWindow | null | undefined,
  action: () => Promise<DesktopAppState>,
  options: { readonly forceActiveWindow?: boolean } = {},
): Promise<DesktopAppState> {
  return windowOwner.runStateAction(window, action, options);
}

async function pickWorkspacePathViaDialog(
  parentWindow?: BrowserWindow | null,
): Promise<string | undefined> {
  const window = resolveDialogWindow(parentWindow);
  const result = window
    ? await dialog.showOpenDialog(window, {
        properties: ["openDirectory"],
        title: "Open workspace folder",
      })
    : await dialog.showOpenDialog({
        properties: ["openDirectory"],
        title: "Open workspace folder",
      });
  if (result.canceled || result.filePaths.length === 0) {
    return undefined;
  }
  return result.filePaths[0] as string;
}

async function addPickedWorkspace(
  window: BrowserWindow | null | undefined,
  workspacePath: string,
): Promise<DesktopAppState> {
  const nextState = await store.addWorkspace(workspacePath);
  if (!nextState.selectedWorkspaceId) {
    return nextState;
  }
  const newThreadState =
    nextState.activeView === "new-thread" ? nextState : await store.setActiveView("new-thread");
  if (window) {
    window.webContents.send(desktopIpc.workspacePicked, nextState.selectedWorkspaceId);
  }
  return newThreadState;
}

async function pickWorkspaceViaDialog(
  parentWindow?: BrowserWindow | null,
): Promise<DesktopAppState> {
  const window = resolveDialogWindow(parentWindow);
  const workspacePath = await pickWorkspacePathViaDialog(window);
  if (!workspacePath) {
    return stateForWindow(window);
  }
  return runWindowScopedForWindow(window, () => addPickedWorkspace(window, workspacePath));
}

async function runManualUpdateCheck(): Promise<void> {
  const window = mainWindow && canPublishToWindow(mainWindow) ? mainWindow : undefined;
  const showDialog = (options: MessageBoxOptions) =>
    window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options);

  try {
    const result = await checkForUpdate();

    if (result.status === "update-available") {
      // The manual menu path always confirms with a dialog — a notification may
      // be silently suppressed if the OS permission is denied.
      const choice = await showDialog({
        type: "info",
        title: app.getName(),
        message: `Version ${result.latestVersion} is available.`,
        detail: `You have ${result.currentVersion}.`,
        buttons: ["Download", "Later"],
        defaultId: 0,
        cancelId: 1,
      });
      if (choice.response === 0) {
        await openReleasesPage(result.releaseUrl);
      }
      return;
    }

    if (result.status === "up-to-date") {
      await showDialog({
        type: "info",
        title: app.getName(),
        message: `You're up to date on version ${result.currentVersion}.`,
        buttons: ["OK"],
      });
      return;
    }

    await showDialog({
      type: "warning",
      title: app.getName(),
      message: "Could not check for updates right now.",
      detail: result.message,
      buttons: ["OK"],
    });
  } catch (error) {
    console.error("pi-gui: manual update check failed:", error);
    await showDialog({
      type: "warning",
      title: app.getName(),
      message: "Could not check for updates right now.",
      detail: error instanceof Error ? error.message : String(error),
      buttons: ["OK"],
    }).catch(() => undefined);
  }
}

function installApplicationMenu(): void {
  if (process.platform !== "darwin") {
    return;
  }

  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        {
          id: CHECK_FOR_UPDATES_MENU_ITEM_ID,
          label: "Check for Updates…",
          click: () => {
            void runManualUpdateCheck().catch((error: unknown) => {
              console.error("[main] runManualUpdateCheck failed", error);
            });
          },
        },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        {
          label: "New Thread",
          accelerator: "CommandOrControl+N",
          click: () => {
            const window = BrowserWindow.getFocusedWindow() ?? mainWindow;
            window?.webContents.send(desktopIpc.appCommand, desktopCommands.openNewThread);
          },
        },
        {
          id: NEW_WINDOW_MENU_ITEM_ID,
          label: "New Window",
          accelerator: "CommandOrControl+Shift+N",
          click: () => {
            createAppWindow(windowOwner.foregroundView());
          },
        },
        { type: "separator" },
        {
          id: OPEN_FOLDER_MENU_ITEM_ID,
          label: "Open Folder…",
          accelerator: "Command+O",
          click: () => {
            void pickWorkspaceViaDialog(mainWindow).catch((error: unknown) => {
              console.error("[main] pickWorkspaceViaDialog failed", error);
            });
          },
        },
        { type: "separator" },
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        // Cmd+R toggles Review and Shift+Cmd+R renames the thread, so neither
        // reload has a shortcut.
        {
          label: "Reload",
          click: () => BrowserWindow.getFocusedWindow()?.webContents.reload(),
        },
        {
          label: "Force Reload",
          click: () => BrowserWindow.getFocusedWindow()?.webContents.reloadIgnoringCache(),
        },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Ensure npm (and other Homebrew/npm-global binaries) are available even when
// pi-gui is launched via Finder/Dock (which hands the process a minimal PATH).
// POSIX-only; on Windows the PATH is left untouched (see augmentPosixPath).
// Tests that need an exact PATH (no gh, say, on a Mac runner whose Homebrew has one) opt out.
const augmentedPath = augmentPosixPath();
if (augmentedPath.changed && !(appTestMode && process.env.PI_APP_TEST_EXACT_PATH === "1")) {
  process.env.PATH = augmentedPath.path;
}

app.setName("pi");
// Tests never touch the real Keychain: safeStorage still runs, against a mock one.
if (process.env.PI_APP_TEST_MODE) {
  app.commandLine.appendSwitch("use-mock-keychain");
  // Linux CI has no keyring: the basic store lets safeStorage run there, as the mock keychain does on macOS.
  if (process.platform === "linux") app.commandLine.appendSwitch("password-store", "basic");
}
// Chromium writes its bounce-tracking database last at shutdown; under load that held quit for up to a minute.
const disabledFeatures = app.commandLine.getSwitchValue("disable-features");
app.commandLine.appendSwitch(
  "disable-features",
  disabledFeatures ? `${disabledFeatures},DIPS` : "DIPS",
);

// The bundled Claude bridge stays out of tests, which keep their model lists, unless one asks for it.
const claudeBridgeBundled =
  !process.env.PI_APP_TEST_MODE || process.env.PI_APP_TEST_CLAUDE_BRIDGE === "1";

const reportClaudeCodeCheckFailure = (error: unknown) =>
  console.error("[main] Claude Code check failed", error);

const configuredUserDataDir = process.env.PI_APP_USER_DATA_DIR?.trim() || app.getPath("userData");
app.setPath("userData", configuredUserDataDir);
const endOfRunLog = new EndOfRunLog(configuredUserDataDir);

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  // app.quit() before ready can leave a windowless macOS process alive.
  // Duplicate instances have no store or windows, so exit immediately.
  app.exit(0);
}

let processGuard: ProcessGuard | undefined;
if (hasSingleInstanceLock && process.platform === "darwin") {
  const standIn = appTestMode ? process.env.PI_APP_TEST_PROCESS_GUARD : undefined;
  processGuard = startProcessGuard({
    helperPath:
      standIn ||
      (app.isPackaged
        ? path.join(process.resourcesPath, "..", "MacOS", "pi-gui-process-guard")
        : path.join(app.getAppPath(), "build", "native", "pi-gui-process-guard")),
    recordsDir: path.join(configuredUserDataDir, "process-guard"),
    appBundle: path.resolve(process.execPath, "..", "..", ".."),
    background: appTestMode === "background",
  });
}

// The pinned openspec and backlog stay out of tests, which keep the stand-ins on their PATH, unless one asks for them.
let bundledTools: BundledTools | undefined;
if (
  hasSingleInstanceLock &&
  (!process.env.PI_APP_TEST_MODE || process.env.PI_APP_TEST_BUNDLED_TOOLS === "1")
) {
  bundledTools = resolveBundledTools({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appPath: app.getAppPath(),
    execPath: process.execPath,
    platform: process.platform,
    arch: process.arch,
  });
  if (bundledTools) {
    const launcherDir = path.join(configuredUserDataDir, "bin");
    writeToolLaunchers(launcherDir, bundledTools, process.platform);
    process.env.PATH = [launcherDir, process.env.PATH].filter(Boolean).join(path.delimiter);
  } else {
    console.warn("[main] Bundled openspec and backlog not found; using the ones on PATH.");
  }
}

app.on("second-instance", () => {
  const window = windowOwner.foreground();
  if (!window) {
    return;
  }
  if (window.isMinimized()) {
    window.restore();
  }
  window.show();
  window.focus();
});

app
  .whenReady()
  .then(async () => {
    if (!hasSingleInstanceLock) {
      return;
    }
    // Nothing that could be left behind runs before the watchdog has recorded this run.
    await processGuard?.ready;
    dockVisibleAtReady = app.dock?.isVisible();
    startLagProbe();
    milestone("app-ready");

    // On macOS, packaged builds already render the dock icon from `icon.icns`
    // in the app bundle. In dev we override the generic Electron dock icon with
    // the real PNG so the running app looks right end-to-end.
    if (process.platform === "darwin" && !app.isPackaged) {
      app.dock?.setIcon(appIcon);
    }

    let startupRefreshHeld = false;
    let releaseStartupRefresh: (() => void) | undefined;
    let generateThreadTitleOverride:
      | ((
          workspace: WorkspaceRef,
          options: GenerateThreadTitleOptions,
        ) => Promise<string | null | undefined>)
      | undefined;
    let pickWorkspaceIconOverride:
      | ((
          workspace: WorkspaceRef,
          options: PickWorkspaceIconOptions,
        ) => Promise<string | null | undefined>)
      | undefined;
    let summarizeThreadActivityOverride:
      | ((input: { title: string; excerpt: string }) => Promise<string | null | undefined>)
      | undefined;
    const workspaceIconScans: string[] = [];
    let deferredThreadTitle:
      | {
          resolve: (title: string | null) => void;
          reject: (error: Error) => void;
        }
      | undefined;
    // Before the first thread starts, so every thread loads the skills of the pup installed now.
    const pupSkillsDir = path.join(configuredUserDataDir, "pup-skills");
    const pupSkillsStatus: PupSkillsStatus = await installPupSkills({
      dir: pupSkillsDir,
      env: process.env,
    }).catch((error: unknown) => ({
      state: "failed" as const,
      error: error instanceof Error ? error.message : String(error),
    }));
    if (pupSkillsStatus.state !== "ok") {
      console.warn("[main] Datadog skills from pup are unavailable:", pupSkillsStatus);
    }
    const frameBridgeBody = await readFile(
      createRequire(__filename).resolve("@pi-gui/extension-ui/frame-bridge"),
      "utf8",
    );
    const endServices = beginSection("startup.services");
    const bundledServers = bundledMcpServers({
      env: process.env,
      execPath: process.execPath,
      chromeDevtoolsBin: resolveChromeDevtoolsMcpBin({ isPackaged: app.isPackaged }),
    });
    // The hub starts before any thread does; a session waits for its address.
    const sharedMcp = new SharedMcpServers({
      appExecPath: process.execPath,
      savedAnswersPath: path.join(configuredUserDataDir, "mcp-hub", "servers.json"),
      homeDir: os.homedir(),
      servers: () => bundledServers,
      isEnabled: (name) => store.isBundledMcpServerEnabled(name),
      projectForCwd: projectOf,
      resolveBacklog: async () => bundledTools?.backlog.command ?? "backlog",
      beforeRestart: () => hubRestartGate,
      launchHub: launchHubProcess,
    });
    sharedMcpServers = sharedMcp;
    sharedMcp
      .start()
      .catch((error: unknown) => console.error("[main] MCP hub did not start:", error));
    const orchestrationRuntimeBridge = createStoreBackedOrchestrationRuntimeBridge();
    const scheduledTaskRuntimeBridge = createStoreBackedScheduledTaskRuntimeBridge();
    const checkpoints = new TurnCheckpointStore(configuredUserDataDir);
    const relayToRuntime = (target: SessionRef, method: string, ...params: unknown[]) =>
      store.runtimeDriver.router
        .request(target, method, params, { ifRunning: true })
        .then(() => undefined);
    const extensionViews: DesktopExtensionViewOwner = new DesktopExtensionViewOwner({
      viewRuntime: {
        activate: (target, generation, id) =>
          relayToRuntime(target, "views.activate", target, generation, id),
        dispose: (target, generation, id) =>
          relayToRuntime(target, "views.dispose", generation, id),
        connect: (target, generation, id, connectionId) =>
          relayToRuntime(target, "views.connect", connectionId, generation, id),
        receive: (target, connectionId, message) =>
          relayToRuntime(target, "views.receive", connectionId, message),
        close: (target, connectionId, reason) =>
          relayToRuntime(target, "views.close", connectionId, reason),
      },
      frameDocument: extensionFrameDocument,
      hostAssets: {
        "frame-bridge.js": {
          body: frameBridgeBody,
          contentType: "text/javascript; charset=utf-8",
        },
      },
      onHostAction: (context) =>
        performExtensionViewHostAction(
          {
            store,
            windows: windowOwner,
            views: extensionViews,
            openExternal: openExternalLink,
            saveComposerDraft: (window) => composerDraftFlusher.flush([window]),
          },
          context,
        ),
      onDiagnostic: (target, source, message) =>
        console.error("[extension-view]", target.sessionId, source, message),
    });
    extensionViewOwner = extensionViews;
    protocol.handle(DESKTOP_EXTENSION_SCHEME, (request) =>
      extensionViews.assetResponse(request.url),
    );
    const spawnRuntime = createRuntimeSpawner({
      entryPath: runtimeEntryPath,
      baseConfig: {
        additionalSkillPaths: [pupSkillsDir],
        turnCaptureTimeoutMs: TURN_CAPTURE_BACKSTOP_MS,
        lifecycleRoot: lifecycleRoot({
          isPackaged: app.isPackaged,
          resourcesPath: process.resourcesPath,
          appPath: app.getAppPath(),
        }),
        bootstrapRoot: bootstrapRoot({
          isPackaged: app.isPackaged,
          resourcesPath: process.resourcesPath,
          appPath: app.getAppPath(),
        }),
        claudeBridgeBundled,
        bundledTools,
        execPath: process.execPath,
        testMode: Boolean(appTestMode),
      },
    });
    const hostHandlers = createMainHostHandlers({
      // The store bounds each capture from when it starts; this only stops a stuck boundary,
      // including one waiting behind another run's capture in the same checkout.
      recordBoundary: (boundary, signal) => checkpoints.recordBoundary(boundary, signal),
      openUrl: openMcpSignInUrl,
      recordSlowEndOfRunStep: (step) => endOfRunLog.record(step),
      turnGate: {
        acquire: (request, signal) => store.acquireTurnSlot(request, signal),
        release: (sessionRef, messageId) => store.releaseTurnSlot(sessionRef, messageId),
      },
      views: () => extensionViews,
      orchestration: orchestrationRuntimeBridge,
      scheduledTasks: scheduledTaskRuntimeBridge,
      workflows: {
        loadBacklog: async (caller) => {
          const result = await backlogOwner.getTasks(
            store.projectWorkspaceIdOf(caller.workspaceId),
          );
          if (!result.ok) throw new Error(result.message);
          return result.value;
        },
        workflowOf: (caller) => store.workflowOf(caller),
        changeWorkflow: (caller, change) => store.changeWorkflow(caller, change),
        decisionValues: (caller) => store.decisionPolicyOf(caller).values,
        decidesPlanChanges: (caller) => store.decidesPlanChanges(caller),
        answerQuestion: (caller, input) =>
          store.answerWorkflowQuestion(caller, input.questionId, input.answer, input.decision),
        putQuestion: (caller, input) => store.putWorkflowQuestion(caller, input),
        approve: (caller, workflow) => store.addWorkflow(caller, workflow),
      },
      workspaceOfCaller: (caller) =>
        store.findSessionRefByCwdAndSessionId(path.resolve(caller.cwd), caller.sessionId)
          ?.workspaceId,
      onDiagnostic: (source, message) => console.error("[extension-view]", source, message),
    });
    endServices();
    const endStore = beginSection("startup.store");
    blockStartupForTest();
    const providerApiKeys = new ProviderApiKeyStore(configuredUserDataDir);
    try {
      await providerApiKeys.load();
      await moveAuthFileApiKeys(
        path.join(path.dirname(resolveGlobalSettingsPath()), "auth.json"),
        providerApiKeys,
      );
    } catch (error) {
      console.error("[provider-api-keys] saved API keys are not available", error);
    }
    store = new DesktopAppStore({
      userDataDir: configuredUserDataDir,
      providerApiKeys,
      recordEndOfRunStep: (step) => endOfRunLog.record(step),
      initialWorkspacePaths: resolveInitialWorkspacePaths(),
      getWindow: () => mainWindow,
      shouldKeepSessionDialogs: (sessionRef) =>
        windowOwner?.isSessionVisibleInAnotherWindow(sessionRef) ?? false,
      runtime: {
        spawn: spawnRuntime,
        hostHandlers,
        claudeBridgeBundled,
        onProcessLost: (refs) => {
          for (const ref of refs) {
            extensionViewOwner?.dropTarget(ref).catch(() => undefined);
          }
        },
      },
      onBuiltinExtensionToggled: (name) => {
        if (name === BUNDLED_CLAUDE_BRIDGE_NAME)
          claudeCodeCheck?.check().catch(reportClaudeCodeCheckFailure);
      },
      ...(appTestMode ? {} : { turnLoadSampleMs: 5000, diskSampleMs: 5000 }),
      ...(appTestMode && process.env.PI_APP_TEST_HOLD_STARTUP_REFRESH === "1"
        ? {
            holdStartupRefresh: () =>
              new Promise<void>((resolve) => {
                releaseStartupRefresh = resolve;
                startupRefreshHeld = true;
              }),
          }
        : {}),
      generateThreadTitleOverride: async (workspace, options) =>
        generateThreadTitleOverride?.(workspace, options),
      pickWorkspaceIconOverride: async (workspace, options) =>
        pickWorkspaceIconOverride?.(workspace, options),
      summarizeThreadActivityOverride: async (input) => summarizeThreadActivityOverride?.(input),
      ...(appTestMode
        ? { onWorkspaceIconScan: (projectPath: string) => workspaceIconScans.push(projectPath) }
        : {}),
      bundledMcpServers: bundledServers,
      sharedMcp: {
        sharedMcpServer: (request) => sharedMcp.sharedMcpServer(request),
        onHubLost: (listener) => sharedMcp.onHubLost(listener),
        statusConfig: (name) => sharedMcp.statusConfig(name),
        stop: (name) => sharedMcp.stop(name),
      },
    });
    protocol.handle(TOOL_IMAGE_SCHEME, (request) => store.transcriptImageResponse(request.url));
    protocol.handle(LOCAL_IMAGE_SCHEME, (request) => localImageResponse(request.url));
    protocol.handle(WORKSPACE_ICON_SCHEME, (request) => store.workspaceIconResponse(request.url));
    windowOwner = new WindowOwner(store, {
      onActiveWindowChanged: (window) => {
        mainWindow = window;
        notificationManager?.trackWindow(window);
        notificationPermissionService?.trackWindow(window);
      },
    });
    store.setViewedThreads(() => windowOwner.visibleSelectedThreads());
    store.setThreadStartHandOver(async (id, ref) => {
      for (const window of windowOwner.windowsShowingThreadStart(id)) {
        await windowOwner.runStateAction(window, () => store.openStartedThread(id, ref));
      }
    });
    endStore();
    await store.initialize();
    milestone("store-ready");
    const endOwners = beginSection("startup.owners");
    store.subscribeToScriptRunOutput((chunk) => {
      for (const window of windowOwner.allWindows()) {
        if (canPublishToWindow(window)) {
          window.webContents.send(desktopIpc.scriptRunOutput, chunk);
        }
      }
    });
    mcpStatusOwner = new McpStatusOwner(
      {
        runMcp: (workspaceId, args, options) => store.runMcpCli(workspaceId, args, options),
        hasEnabledServers: (workspaceId) => store.hasEnabledMcpServers(workspaceId),
        oauthServers: (workspaceId) => store.listMcpOAuthServers(workspaceId),
        publish: (status) => {
          for (const window of windowOwner.allWindows()) {
            if (canPublishToWindow(window)) {
              window.webContents.send(desktopIpc.mcpStatusChanged, status);
            }
          }
          store.mcpStatusChanged(status);
        },
        signInFinished: (result) => store.mcpSignInFinished(result),
        now: () => Date.now(),
        bundled: {
          servers: () =>
            store.listBundledMcpServers().map((server) => ({
              name: server.name,
              enabled: store.isBundledMcpServerEnabled(server.name),
            })),
          configuredNames: (workspaceId) => store.listMcpServerNames(workspaceId),
          read: (workspaceId, names) => store.readBundledMcpStatus(workspaceId, names),
          signIn: (workspaceId, name, options) =>
            store.signInBundledMcpServer(workspaceId, name, options),
          signOut: (workspaceId, name) => store.signOutBundledMcpServer(workspaceId, name),
        },
      },
      { staleAfterMs: mcpStaleAfterMs() },
    );
    store.attachMcpStatus(mcpStatusOwner);
    claudeCodeCheck = new ClaudeCodeCheck({
      isBridgeActive: () =>
        claudeBridgeBundled && store.isBuiltinExtensionEnabled(BUNDLED_CLAUDE_BRIDGE_NAME),
      findClaude: () => findClaudeExecutable(),
      publish: (status) => {
        for (const window of windowOwner.allWindows()) {
          if (canPublishToWindow(window)) {
            window.webContents.send(desktopIpc.claudeCodeStatusChanged, status);
          }
        }
        // "off" may be the user's own bridge, and "failed" found nothing out.
        void store
          .setClaudeCodeReady(status.state !== "missing" && status.state !== "logged-out")
          .catch(reportClaudeCodeCheckFailure);
      },
    });
    claudeCodeCheck.check().catch(reportClaudeCodeCheckFailure);
    themeManager.setMode(store.snapshot().themeMode);
    let phoneView: PhoneView | undefined;
    let heldPhoneMessages: Parameters<PhoneView["receive"]>[0][] | undefined;
    let phoneSubscribeDelayMs = 0;
    const threadIntents = {
      read: (ref: SessionRef) =>
        readThreadIntent(store.snapshot(), ref, {
          transcript: (target) => store.getThreadTranscript(target),
          taskState: (workspacePath) => readState(workspacePath),
        }),
    };
    const taskStateWatcher = new TaskStateWatcher((root) => {
      for (const workspace of store.getWorkspaceRecords()) {
        if (workspace.path === root) store.bumpTaskStateRevision(workspace.id);
      }
    });
    store.subscribe((state) => {
      taskStateWatcher.sync(
        state.workspaces.filter((workspace) => isTaskWorkspace(workspace)).map((w) => w.path),
      );
    });
    app.on("will-quit", () => taskStateWatcher.dispose());
    // webContents ids are positive, so the phone's backlog watch cannot clash with a window's.
    const PHONE_BACKLOG_SUBSCRIBER = -1;
    let phoneBacklogChanged: (() => void) | undefined;
    const backlogOwner = new BacklogOwner({
      command: bundledTools?.backlog,
      repositories: () =>
        store
          .snapshot()
          .workspaces.filter((workspace) => workspace.kind === "primary")
          .map((workspace) => ({ id: workspace.id, name: workspace.name, path: workspace.path })),
      onChanged: (webContentsId, repositoryId) => {
        if (webContentsId === PHONE_BACKLOG_SUBSCRIBER) {
          phoneBacklogChanged?.();
          return;
        }
        const target = windowOwner
          .allWindows()
          .find((window) => !window.isDestroyed() && window.webContents.id === webContentsId);
        if (target) target.webContents.send(desktopIpc.backlogChanged, { repositoryId });
      },
    });

    const bridgeOwner: RemoteBridgeOwner = new RemoteBridgeOwner({
      platform: process.platform,
      userDataDir: configuredUserDataDir,
      settings: () => store.phoneAccessSettings(),
      setStatus: (status) => store.setPhoneAccessStatus(status),
      launch: launchBridgeProcess,
      loadIdentity: loadOrCreateRemoteIdentity,
      loadPhones: readRemotePhones,
      savePhones: writeRemotePhones,
      setPhones: (phones) => store.setPhoneAccessPhones(phones),
      pairingTtlMs: appTestMode ? testPairingTtlMs() : undefined,
      log: (message, error) => console.error(message, error),
      phone: {
        connected: (version) => {
          phoneView?.dispose();
          phoneView = new PhoneView({
            ...(version === undefined ? {} : { phoneVersion: version }),
            snapshot: () => store.snapshot(),
            subscribe: (listener) => store.subscribe(listener),
            subscribeToExtensionUi: (listener) => store.subscribeToExtensionUi(listener),
            getThreadTranscript: (sessionRef) => store.getThreadTranscript(sessionRef),
            threadIntent: (sessionRef) => threadIntents.read(sessionRef),
            loadModels: (workspaceId) => store.loadWorkspaceRuntime(workspaceId),
            send: (message) => bridgeOwner.sendToPhone(message),
            uploads: {
              root: path.join(configuredUserDataDir, "remote-uploads"),
              measure: imageBufferSize,
            },
            commands: {
              snapshot: () => store.snapshot(),
              queuedMessages: (sessionRef) => store.getQueuedComposerMessages(sessionRef),
              steerQueued: (sessionRef, messageId) =>
                store.steerQueuedComposerMessage(sessionRef, messageId),
              removeQueued: (sessionRef, messageId) =>
                store.removeQueuedComposerMessage(sessionRef, messageId),
              editQueued: (sessionRef, messageId, text) =>
                store.replaceQueuedMessageTextFromPhone(sessionRef, messageId, text),
              submit: (sessionRef, text, deliverAs, attachments, messageId) =>
                store.submitPhoneMessage(sessionRef, text, deliverAs, attachments, messageId),
              hasMessage: (sessionRef, messageId) => store.hasPhoneMessage(sessionRef, messageId),
              // Not in the window action queue, which a long command can hold.
              stop: (sessionRef) => withActionErrorScope(() => store.cancelCurrentRun(sessionRef)),
              pause: (sessionRef) => withActionErrorScope(() => store.pauseThread(sessionRef)),
              resume: (sessionRef) => withActionErrorScope(() => store.resumeThread(sessionRef)),
              archive: (sessionRef) =>
                withActionErrorScope(() =>
                  windowOwner.runStateAction(windowOwner.windowShowingSession(sessionRef), () =>
                    archiveIfLive(
                      {
                        snapshot: () => store.snapshot(),
                        archivingThreads: () => store.archivingThreadRefs(),
                        archiveSession: (ref) => store.archiveSession(ref),
                      },
                      sessionRef,
                    ),
                  ),
                ),
              leaveMergeQueue: (sessionRef) => store.leaveMergeQueue(sessionRef),
              isSubThread: (sessionRef) => store.isSubThread(sessionRef),
              answerCard: (sessionRef, answer) => store.answerCardFromPhone(sessionRef, answer),
              mcpWait: (sessionRef, server, action) =>
                store.runMcpWaitAction(sessionRef, server, action),
              setModel: (sessionRef, provider, modelId, billing) =>
                store.setSessionModelFromPhone(sessionRef, provider, modelId, billing),
              setThinkingLevel: (sessionRef, level) =>
                store.setSessionThinkingLevelFromPhone(sessionRef, level),
              setThreadDecision: (sessionRef, type, pick) =>
                store.setThreadLeadDecision(sessionRef, type, pick),
            },
            readProjectIcon: (workspaceId) => store.readWorkspaceIcon(workspaceId),
            taskReports: () => store.taskReportList(),
            start: {
              snapshot: () => store.snapshot(),
              startThread: (input) => store.startThreadFromPhone(input),
            },
            create: store.phoneCreateHost(),
            mergeQueue: {
              snapshot: () => store.snapshot(),
              resumeLane: (laneId) => store.resumeMergeLane(laneId),
            },
            projects: {
              snapshot: () => store.snapshot(),
              runAction: (action) =>
                withActionErrorScope(() => windowOwner.runStateAction(undefined, action)),
              renameWorkspace: (id, name) => store.renameWorkspace(id, name),
              hideWorkspaceIcon: (id) => store.hideWorkspaceIcon(id),
              detectWorkspaceIcon: (id) => store.detectWorkspaceIcon(id),
              removeWorkspace: (id) => store.removeWorkspace(id),
              removeWorktree: (input) => store.removeWorktree(input),
              listProjectScripts: (id) => store.listProjectScripts(id),
              setLeadDecisionDefault: (id, type, value) =>
                store.setLeadDecisionDefault(id, type, value),
              startScriptRun: (id, script) => store.startScriptRunFromPhone(id, script),
              stopScriptRun: (runId) => store.stopScriptRun(runId),
            },
            runs: {
              snapshot: () => store.snapshot(),
              subscribe: (listener) => store.subscribe(listener),
              runOutput: (runId) => store.getScriptRunOutput(runId),
              subscribeToOutput: (listener) => store.subscribeToScriptRunOutput(listener),
            },
            backlog: {
              listRepositories: () => backlogOwner.listRepositories({ counts: false }),
              getTasks: (repositoryId) => backlogOwner.getTasks(repositoryId),
              getTask: (repositoryId, taskId) => backlogOwner.getTask(repositoryId, taskId),
              watch: (repositoryId, onChanged) => {
                phoneBacklogChanged = repositoryId === null ? undefined : onChanged;
                backlogOwner.watch(PHONE_BACKLOG_SUBSCRIBER, repositoryId);
              },
            },
          });
        },
        disconnected: () => {
          phoneView?.dispose();
          phoneView = undefined;
        },
        received: (message) => {
          if (heldPhoneMessages && message.type === "command") heldPhoneMessages.push(message);
          else if (phoneSubscribeDelayMs > 0 && message.type === "subscribe") {
            const view = phoneView;
            setTimeout(() => view?.receive(message), phoneSubscribeDelayMs);
          } else phoneView?.receive(message);
        },
      },
    });
    remoteBridgeOwner = bridgeOwner;
    const handlePowerResume = () => bridgeOwner.resume();
    powerMonitor.on("resume", handlePowerResume);
    store.subscribe(() => bridgeOwner.sync());
    endOwners();
    integratedTerminalShell = (await store.getState()).integratedTerminalShell;
    const endIpc = beginSection("startup.ipc");
    nativeTheme.on("updated", refreshWindowBackgrounds);
    let windowBackgroundPresetId = store.snapshot().themePresetId;
    stopPruningTerminals = store.subscribe((state) => {
      integratedTerminalShell = state.integratedTerminalShell;
      if (state.themePresetId !== windowBackgroundPresetId) {
        windowBackgroundPresetId = state.themePresetId;
        refreshWindowBackgrounds();
      }
      const workspacePaths = state.workspaces.map((workspace) => workspace.path);
      const workspacePathSignature = workspacePaths.join("\0");
      if (workspacePathSignature !== retainedTerminalWorkspacePathSignature) {
        retainedTerminalWorkspacePathSignature = workspacePathSignature;
        terminalService?.retainWorkspacePaths(workspacePaths);
      }
    });
    installApplicationMenu();
    if (appTestMode) {
      Object.assign(globalThis, {
        __PI_APP_TEST_HOOKS: {
          remoteBridge: () => ({
            pid: bridgeOwner.pid,
            status: store.snapshot().phoneAccess?.status,
            phoneConnected: bridgeOwner.connectedPhone,
            relayUrl: store.phoneAccessSettings().relayUrl,
            ...remoteBridgePaths,
          }),
          remoteIdentity: () => readRemoteIdentity(configuredUserDataDir),
          createRemotePairing: async () => (await bridgeOwner.createPairing()).payload,
          simulateResume: handlePowerResume,
          holdPhoneCommands: () => {
            heldPhoneMessages ??= [];
          },
          heldPhoneCommands: () => heldPhoneMessages?.length ?? 0,
          releasePhoneCommands: () => {
            const held = heldPhoneMessages ?? [];
            heldPhoneMessages = undefined;
            for (const message of held) phoneView?.receive(message);
          },
          delayPhoneSubscribes: (ms: number) => {
            phoneSubscribeDelayMs = ms;
          },
          resyncPhone: () => {
            const thread = phoneView?.openThread();
            phoneView?.receive({ type: "subscribe", content: { thread } });
          },
          startupRefreshHeld: () => startupRefreshHeld,
          releaseStartupRefresh: () => releaseStartupRefresh?.(),
          pendingAutoTitleCount: () => store.pendingAutoTitleCountForTest(),
          extensionFlagSessionCount: () => store.extensionFlagSessionCountForTest(),
          mcpServers: () => sharedMcp.copies(),
          expireIdleMcpServers: () => sharedMcp.expireIdle(),
          mcpHub: () => sharedMcp.hubInfo(),
          holdTaskArchive: () => {
            const gate: { held: Promise<void>; failWith?: string } = {
              held: new Promise<void>((resolve) => {
                releaseTaskArchiveGate = resolve;
              }),
            };
            taskArchiveGate = gate;
          },
          taskArchiveHeld: () => taskArchiveWaiting,
          releaseTaskArchive: (failWith?: string) => {
            if (taskArchiveGate && failWith !== undefined) taskArchiveGate.failWith = failWith;
            taskArchiveGate = undefined;
            releaseTaskArchiveGate();
          },
          failNextRuntimeAnswer: (message: string) => store.failNextRuntimeAnswerForTest(message),
          failArchive: (sessionId: string, message: string) =>
            store.failArchiveForTest(sessionId, message),
          failNextFork: (message: string) => store.failNextForkForTest(message),
          holdHubRestarts: () => {
            hubRestartGate = new Promise<void>((resolve) => {
              releaseHubRestarts = () => {
                hubRestartGate = undefined;
                resolve();
              };
            });
          },
          releaseHubRestarts: () => releaseHubRestarts(),
          emitSessionEvent: (event: SessionDriverEvent) => store.emitTestSessionEvent(event),
          emitSessionEventsInOnePublish: (events: readonly SessionDriverEvent[]) =>
            store.emitTestSessionEvents(events),
          runtimeProcesses: () => store.runtimeProcesses(),
          orchestrationChildren: () => store.snapshot().orchestrationChildren,
          queuedMessages: (sessionRef: SessionRef) => store.getQueuedComposerMessages(sessionRef),
          feedTurnLoad: (perCore: number, atMs: number) => store.feedTurnLoad(perCore, atMs),
          feedDiskFree: (bytes: number) => store.feedDiskFree(bytes),
          childNoticesSettled: () => store.childNoticesSettled(),
          scriptRunNotificationsSettled: () =>
            notificationManager?.scriptRunNotificationsSettled() ?? Promise.resolve(),
          sendUnheard: (sessionRef: SessionRef, text: string) =>
            store.sendUnheardForTest(sessionRef, text),
          sessionEventsReceived: (sessionRef: SessionRef) =>
            store.sessionEventsReceivedForTest(sessionRef),
          holdSessionEvents: () => {
            releaseSessionEvents = store.holdSessionEventsForTest();
          },
          releaseSessionEvents: () => releaseSessionEvents?.(),
          holdStateRefreshes: () => store.holdStateRefreshesForTest(),
          stateRefreshHeld: () => store.stateRefreshHeldForTest(),
          releaseStateRefreshes: () => store.releaseStateRefreshesForTest(),
          holdSlowSteps: () => store.holdSlowStepsForTest(),
          slowStepHeld: () => store.slowStepHeldForTest(),
          releaseSlowSteps: () => store.releaseSlowStepsForTest(),
          holdSelectionHydrations: () => store.holdSelectionHydrationsForTest(),
          selectionHydrationHeld: () => store.selectionHydrationHeldForTest(),
          releaseSelectionHydrations: () => store.releaseSelectionHydrationsForTest(),
          startingPromptWaits: (sessionRef: SessionRef) =>
            store.startingPromptWaitsForTest(sessionRef),
          holdStartThreadPrompts: () => store.holdStartThreadPromptsForTest(),
          releaseStartThreadPrompts: () => store.releaseStartThreadPromptsForTest(),
          holdScheduledUiStateSaves: () => store.holdScheduledUiStateSavesForTest(),
          roundTripRuntime: (sessionRef: SessionRef) => store.roundTripForTest(sessionRef),
          runtimeEntry: () => runtimeEntryPath,
          signInUrlsOpened: () => [...signInUrlsOpened],
          dockVisibleAtReady: () => dockVisibleAtReady,
          notificationsMuted: (sessionId: string) =>
            notificationManager?.isMuted(sessionId) ?? silentSessionIds.has(sessionId),
          handleWindowActivation: () => {
            if (mainWindow) {
              windowOwner.activate(mainWindow);
            }
          },
          promptForText: (message: string, placeholder?: string, allowEmpty?: boolean) =>
            promptForText(mainWindow, message, placeholder ?? "", allowEmpty ?? false),
          runOrchestrationRuntimeTool: (input: OrchestrationRuntimeToolTestInput) =>
            runOrchestrationRuntimeToolForTest(orchestrationRuntimeBridge, input),
          runScheduledTaskRuntimeTool: (input: ScheduledTaskRuntimeToolTestInput) =>
            runScheduledTaskRuntimeToolForTest(scheduledTaskRuntimeBridge, input),
          tickWorkflows: () => store.tickWorkflows(),
          tickTaskProgress: () => store.tickTaskProgress(),
          tickMergeQueue: () => store.tickMergeQueue(),
          checkSilence: (at: number) => store.checkSilence(at),
          fireDueScheduledTasks: (nowIso?: string) =>
            store.fireDueScheduledTasks(nowIso ? new Date(nowIso) : undefined),
          setDeferredThreadTitleMode: () => {
            generateThreadTitleOverride = () =>
              new Promise<string | null>((resolve, reject) => {
                deferredThreadTitle = { resolve, reject };
              });
          },
          setThreadActivitySummary: (answer: string | null) => {
            summarizeThreadActivityOverride = async () => answer;
          },
          tickThreadActivity: () => store.tickThreadActivity(),
          setWorkspaceIconPick: (answer: string | null) => {
            pickWorkspaceIconOverride = async () => answer;
          },
          workspaceIconsSettled: () => store.workspaceIconsSettled(),
          workspaceIconScans: () => [...workspaceIconScans],
          hasDeferredThreadTitle: () => Boolean(deferredThreadTitle),
          resolveDeferredThreadTitle: (title: string) => {
            if (!deferredThreadTitle) {
              throw new Error("Deferred thread-title request is unavailable");
            }
            const pending = deferredThreadTitle;
            deferredThreadTitle = undefined;
            pending.resolve(title);
          },
          rejectDeferredThreadTitle: () => {
            if (!deferredThreadTitle) {
              throw new Error("Deferred thread-title request is unavailable");
            }
            const pending = deferredThreadTitle;
            deferredThreadTitle = undefined;
            pending.reject(new Error("Deferred thread-title rejected by test"));
          },
        },
      });
    }
    notificationPermissionService = new NotificationPermissionService(() => mainWindow);
    notificationPermissionService.subscribe((status) => {
      for (const window of windowOwner.allWindows()) {
        if (canPublishToWindow(window)) {
          window.webContents.send(desktopIpc.notificationPermissionStatusChanged, status);
        }
      }
    });
    notificationManager = new NotificationManager(
      store,
      () => mainWindow,
      notificationPermissionService,
      async (sessionRef) => {
        const window = windowOwner.foreground();
        await runWindowScopedForWindow(window, () => store.selectSession(sessionRef), {
          forceActiveWindow: true,
        });
      },
      silentSessionIds,
    );
    const manager = notificationManager;
    const stopManager = manager.start();
    threadNotifier = new ThreadNotifier({
      store,
      isMuted: (id) => silentSessionIds.has(id),
      isActivelyViewed: (state, target) => {
        const window = mainWindow;
        return !!window && !window.isDestroyed() && isSessionActivelyViewed(state, target, window);
      },
      showOnDesktop: (notification) => manager.showThreadNotification(notification),
      showLimitOnDesktop: (notification) => manager.showLimitNotification(notification),
      pushToPhone: phonePushSink(() => remoteBridgeOwner),
    });
    const notifier = threadNotifier;
    const stopThreadNotifier = notifier.start();
    const stopLimitNotices = store.subscribeToProviderLimitStarts((status, state) => {
      notifier.notifyProviderLimit(status, state);
    });
    // Never removed: a check can still be saving at quit, and the save says the notification was given.
    store.subscribeToStalledTasks((work, silentMs, state) => {
      notifier.notifyStalled(work, silentMs, state);
    });
    const stopPhoneBadge = watchPhoneBadge(
      store,
      phoneBadgeSink(() => remoteBridgeOwner),
    );
    stopNotifications = () => {
      stopPhoneBadge();
      stopLimitNotices();
      stopThreadNotifier();
      threadNotifier = undefined;
      stopManager();
    };
    if (!isDev) {
      stopUpdateChecker = initUpdateChecker();
    }

    installLagProbeIpc();
    registerDesktopIpc({
      windows: windowOwner,
      owners: {
        state: store,
        workbench: store,
        threadIntent: threadIntents,
        backlog: backlogOwner,
        extensionViews,
        review: new ReviewOwner({
          checkpoints,
          userDataDir: app.getPath("userData"),
          resolveCheckoutPath: (checkoutId) => store.getWorkspacePath(checkoutId),
          isTaskCheckout: (checkoutId) =>
            store
              .getWorkspaceRecords()
              .some((workspace) => workspace.id === checkoutId && isTaskWorkspace(workspace)),
          validateTask: (target) =>
            store
              .getWorkspaceRecords()
              .some(
                (workspace) =>
                  workspace.id === target.workspaceId &&
                  workspace.sessions.some((session) => session.id === target.sessionId),
              ),
        }),
        workspace: store,
        conversation: store,
        orchestration: store,
        scheduledTasks: store,
        scriptRuns: store,
        settings: store,
        phonePairing: bridgeOwner,
        mcp: mcpStatusOwner,
        mcpCards: store,
        claudeCode: claudeCodeCheck,
        composerDraftFlush: composerDraftFlusher,
      },
      capabilities: {
        pupSkillsStatus: () => pupSkillsStatus,
        ping: () =>
          devReloadMarkersEnabled
            ? `pi desktop ready:${MAIN_DEV_RELOAD_MARKER}`
            : "pi desktop ready",
        theme: themeManager,
        editors: editorService,
        getBaseSync: (path, fetch) => readBaseSync(path, { fetch }),
        openExternal: openExternalLink,
        refinePrompt: (draft) => store.refinePrompt(draft),
        pickWorkspace: (window) => pickWorkspaceViaDialog(window),
        createLoginCallbacks: (window) => createRuntimeLoginCallbacks(window),
        probeCustomProviderModels,
        notificationPermission: () => notificationPermissionService,
        terminal: getTerminalService,
        optionalTerminal: () => terminalService,
        setTerminalFocused: (webContentsId, focused) => {
          if (focused) {
            terminalFocusedWebContentsIds.add(webContentsId);
          } else {
            terminalFocusedWebContentsIds.delete(webContentsId);
          }
        },
        setSidePanelFocused: (webContentsId, focused) => {
          if (focused) {
            sidePanelFocusedWebContentsIds.add(webContentsId);
          } else {
            sidePanelFocusedWebContentsIds.delete(webContentsId);
          }
        },
        setTransparency: (enabled) => {
          if (process.platform !== "darwin") {
            return;
          }
          for (const window of windowOwner.allWindows()) {
            if (!window.isDestroyed()) {
              window.setVibrancy(enabled ? "under-window" : null);
            }
          }
        },
        pickNewProjectBaseFolder: async (window) => {
          const parent = resolveDialogWindow(window);
          const options = {
            properties: ["openDirectory", "createDirectory"] as (
              "openDirectory" | "createDirectory"
            )[],
            title: "Choose where to create the project",
          };
          const result = parent
            ? await dialog.showOpenDialog(parent, options)
            : await dialog.showOpenDialog(options);
          return result.canceled || result.filePaths.length === 0 ? undefined : result.filePaths[0];
        },
        pickComposerAttachments: async (window, existing = []) => {
          const parent = resolveDialogWindow(window);
          const result = parent
            ? await dialog.showOpenDialog(parent, {
                properties: ["openFile", "multiSelections"],
                title: "Attach files",
              })
            : await dialog.showOpenDialog({
                properties: ["openFile", "multiSelections"],
                title: "Attach files",
              });
          if (result.canceled || result.filePaths.length === 0) {
            return undefined;
          }
          return readComposerAttachmentsFromPaths(result.filePaths, existing);
        },
        validateComposerAttachments: (attachments) =>
          attachments.flatMap(validateComposerAttachmentPayload),
        listWorkspaceFiles,
        readWorkspaceFile,
        revealWorkspaceFile: async (workspacePath, filePath) => {
          const resolved = await resolveExistingWorkspacePath(workspacePath, filePath);
          shell.showItemInFolder(resolved);
        },
        getChangedFiles,
        getFileDiff,
        stageFile,
        relaunchApplication: requestApplicationRelaunch,
        quitNow: quitNowDuringWait,
      },
    });

    endIpc();
    section("startup.window", () => createAppWindow());
    void notificationPermissionService.getCurrentStatus().catch((error: unknown) => {
      console.error("[main] getCurrentStatus failed", error);
    });

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createAppWindow();
        if (notificationPermissionService) {
          void notificationPermissionService.getCurrentStatus().catch((error: unknown) => {
            console.error("[main] getCurrentStatus failed", error);
          });
        }
      }
    });
  })
  .catch((error: unknown) => {
    console.error("[main] Application startup failed", error);
    app.exit(1);
  });

app.on("window-all-closed", () => {
  // macOS normally keeps the app alive after its final window closes. The
  // Electron harness closes windows to end each isolated run, so let explicit
  // test-mode launches quit instead of leaving their process behind forever.
  if (process.platform !== "darwin" || appTestMode !== undefined) {
    // Quitting may still be cancelled, so keep the services until it goes ahead.
    if (store && quitRuns !== "stopped" && store.activeScriptRunCount() > 0) {
      app.quit();
      return;
    }
    stopNotifications?.();
    stopNotifications = undefined;
    notificationManager = undefined;
    notificationPermissionService?.dispose();
    notificationPermissionService = undefined;
    stopUpdateChecker?.();
    stopUpdateChecker = undefined;
    stopPruningTerminals?.();
    stopPruningTerminals = undefined;
    terminalService?.dispose();
    terminalService = undefined;
    app.quit();
  }
});

/** Window focus and showing a folder read MCP state again at most this often: each read connects to every server. */
function mcpStaleAfterMs(): number {
  const configured = Number(process.env.PI_APP_MCP_STALE_AFTER_MS);
  return Number.isFinite(configured) && configured >= 0 ? configured : 30_000;
}

function runningThreadsQuitMessage(count: number): string {
  return count === 1 ? "1 thread is running" : `${count} threads are running`;
}

/**
 * The prompt for a quit while threads run. Pause and quit pauses every tree with running work and
 * quits once those threads stop running; Quit now quits at once and pauses nothing new.
 */
async function askToPauseThreads(quittingStore: DesktopAppStore): Promise<void> {
  const window = mainWindow && canPublishToWindow(mainWindow) ? mainWindow : undefined;
  const options = {
    type: "question" as const,
    message: runningThreadsQuitMessage(quittingStore.workingThreadCount()),
    detail:
      "Running threads will finish their current step and be paused. You can resume them after restart.",
    buttons: ["Pause and quit", "Quit now", "Cancel"],
    defaultId: 0,
    cancelId: 2,
  };
  try {
    const { response } = await (window
      ? dialog.showMessageBox(window, options)
      : dialog.showMessageBox(options));
    if (response === 1) {
      quitThreads = "done";
      app.quit();
      return;
    }
    if (response === 0) {
      // Waiting from the choice on, so a Quit now pressed during the save is not dropped.
      quitThreads = "waiting";
      await quittingStore.pauseForQuit();
      if (quitThreads !== "waiting") return;
      if (windowOwner.allWindows().length === 0) createAppWindow();
      const finish = () => {
        if (quitThreads !== "waiting" || !quittingStore.quitWaitDone()) return;
        quitThreads = "done";
        stopQuitWait?.();
        stopQuitWait = undefined;
        quittingStore.clearQuitWait();
        app.quit();
      };
      stopQuitWait = quittingStore.subscribe(finish);
      finish();
      return;
    }
  } catch (error) {
    if (quitThreads === "done") return;
    console.error("[main] The quit prompt for running threads failed", error);
    quittingStore.withError(error).catch(() => undefined);
    quittingStore.clearQuitWait();
  }
  quitThreads = "idle";
  if (windowOwner.allWindows().length === 0) {
    createAppWindow();
  }
}

/** Quit now in the wait notice: quits at once; threads still running stay paused, cut off. */
function quitNowDuringWait(): void {
  if (quitThreads !== "waiting") return;
  quitThreads = "done";
  stopQuitWait?.();
  stopQuitWait = undefined;
  app.quit();
}

function scriptRunsQuitMessage(count: number): string {
  return count === 1
    ? "1 run is still running. Quit and stop it?"
    : `${count} runs are still running. Quit and stop them?`;
}

async function askToStopScriptRuns(quittingStore: DesktopAppStore): Promise<void> {
  const window = mainWindow && canPublishToWindow(mainWindow) ? mainWindow : undefined;
  const options = {
    type: "warning" as const,
    message: scriptRunsQuitMessage(quittingStore.activeScriptRunCount()),
    buttons: ["Quit", "Cancel"],
    defaultId: 0,
    cancelId: 1,
  };
  try {
    const { response } = await (window
      ? dialog.showMessageBox(window, options)
      : dialog.showMessageBox(options));
    if (response === 0) {
      quitRuns = "stopping";
      try {
        await quittingStore.stopScriptRunsForQuit();
      } catch (error) {
        console.error("[main] Stopping script runs for quit failed", error);
      }
      quitRuns = "stopped";
      app.quit();
      return;
    }
  } catch (error) {
    console.error("[main] The quit prompt for script runs failed", error);
  }
  quitRuns = "idle";
  quitThreads = "idle";
  if (windowOwner.allWindows().length === 0) {
    createAppWindow();
  }
}

// Not earlier: app.relaunch() starts a helper process that the quit step would end.
app.on("will-quit", () => {
  if (applicationRelaunchRequested) app.relaunch(processGuard?.relaunchOptions());
});

app.on("before-quit", (event) => {
  if (quitRuns === "asking" || quitRuns === "stopping") {
    event.preventDefault();
    return;
  }
  if (quitThreads === "asking" || quitThreads === "waiting") {
    event.preventDefault();
    return;
  }
  if (store && quitThreads === "idle" && store.workingThreadCount() > 0) {
    event.preventDefault();
    quitThreads = "asking";
    askToPauseThreads(store).catch((error: unknown) => {
      console.error("[main] The quit prompt for running threads failed", error);
    });
    return;
  }
  if (store && quitRuns !== "stopped" && store.activeScriptRunCount() > 0) {
    event.preventDefault();
    quitRuns = "asking";
    askToStopScriptRuns(store).catch((error: unknown) => {
      console.error("[main] The quit prompt for script runs failed", error);
    });
    return;
  }
  if (store && quitRuns === "idle" && store.scriptRunGroupsStopping()) {
    event.preventDefault();
    quitRuns = "stopping";
    store
      .stopScriptRunsForQuit()
      .catch((error: unknown) =>
        console.error("[main] Stopping script runs for quit failed", error),
      )
      .finally(() => {
        quitRuns = "stopped";
        app.quit();
      });
    return;
  }
  sharedMcpServers?.dispose();
  remoteBridgeOwner?.dispose();
  mcpStatusOwner?.dispose();
  stopNotifications?.();
  stopNotifications = undefined;
  notificationManager = undefined;
  notificationPermissionService?.dispose();
  notificationPermissionService = undefined;
  stopUpdateChecker?.();
  stopUpdateChecker = undefined;
  stopPruningTerminals?.();
  stopPruningTerminals = undefined;
  terminalService?.dispose();
  terminalService = undefined;
  if (quitFlush === "done" || !store) {
    return;
  }

  event.preventDefault();
  // A second quit request during the flush waits for the one already running.
  if (quitFlush === "flushing") return;
  quitFlush = "flushing";
  const quittingStore = store;
  // Renderers send their debounced drafts first so the store flush below includes them.
  const flush = composerDraftFlusher
    .flush(windowOwner.allWindows())
    .then(() =>
      Promise.all([
        quittingStore.flushPersistence(),
        extensionViewOwner?.dispose(),
        quittingStore.shutdownRuntimes(RUNTIME_QUIT_BUDGET_MS),
      ]),
    )
    .catch((error: unknown) => {
      console.error("pi-gui: persistence flush failed during quit:", error);
    })
    // After the runtimes, so that no running command is signalled while its thread saves.
    .then(() => processGuard?.endOtherProcesses(app.getAppMetrics().map((metric) => metric.pid)));
  // Never let a hung flush block quit forever — quit after a bounded wait.
  const flushDeadline = new Promise<void>((resolve) => {
    setTimeout(() => {
      console.warn("pi-gui: persistence flush timed out during quit; quitting anyway.");
      resolve();
    }, QUIT_FLUSH_TIMEOUT_MS);
  });
  void Promise.race([flush, flushDeadline])
    .finally(() => {
      quitFlush = "done";
      app.quit();
    })
    .catch((error: unknown) => {
      console.error("[main] Quit after persistence flush failed", error);
    });
});

function resolveInitialWorkspacePaths(): readonly string[] {
  const raw = process.env.PI_APP_INITIAL_WORKSPACES;
  if (raw !== undefined) {
    return raw
      .split(path.delimiter)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
}

async function readComposerAttachmentsFromPaths(
  filePaths: readonly string[],
  existing: readonly ComposerAttachment[] = [],
): Promise<ComposerAttachment[]> {
  const planned = filePaths.map((filePath) => ({
    filePath,
    mimeType: mimeTypeForPath(filePath),
  }));
  const imageSizes = await Promise.all(
    planned
      .filter((entry) => entry.mimeType.startsWith("image/"))
      .map(async (entry) => (await stat(entry.filePath)).size),
  );
  assertComposerImageFileSizes(imageSizes, existing);
  return Promise.all(planned.map((entry) => readComposerAttachment(entry.filePath)));
}

async function readComposerAttachment(filePath: string): Promise<ComposerAttachment> {
  const mimeType = mimeTypeForPath(filePath);
  if (mimeType.startsWith("image/")) {
    return readComposerImageAttachment(filePath, mimeType);
  }

  const stats = await stat(filePath);
  return {
    id: randomUUID(),
    kind: "file",
    name: path.basename(filePath),
    mimeType,
    fsPath: filePath,
    ...(typeof stats.size === "number" ? { sizeBytes: stats.size } : {}),
  };
}

async function readComposerImageAttachment(
  filePath: string,
  mimeType: string,
): Promise<ComposerImageAttachment> {
  const stats = await stat(filePath);
  assertComposerImageBytes(stats.size);
  const buffer = await readFile(filePath);
  assertComposerImageBytes(buffer.length);
  const image = nativeImage.createFromBuffer(buffer);
  if (!image.isEmpty()) {
    const size = image.getSize();
    assertComposerImagePixels(size.width, size.height);
  }
  return {
    id: randomUUID(),
    kind: "image",
    name: path.basename(filePath),
    mimeType,
    data: buffer.toString("base64"),
  };
}

function mimeTypeForPath(filePath: string): string {
  const extension = path.extname(filePath).slice(1).toLowerCase();
  const supported = SUPPORTED_IMAGE_TYPES.find((type) => type.extension === extension);
  if (supported) {
    return supported.mimeType;
  }
  return "application/octet-stream";
}

function validateComposerAttachmentPayload(attachment: ComposerAttachment): ComposerAttachment[] {
  if (attachment.kind === "image") {
    if (
      typeof attachment.data !== "string" ||
      typeof attachment.mimeType !== "string" ||
      !SUPPORTED_IMAGE_MIME_TYPES.has(attachment.mimeType)
    ) {
      return [];
    }
    return [
      {
        ...attachment,
        kind: "image",
      },
    ];
  }

  if (
    attachment.kind !== "file" ||
    typeof attachment.fsPath !== "string" ||
    typeof attachment.mimeType !== "string" ||
    typeof attachment.name !== "string"
  ) {
    return [];
  }

  const normalized: ComposerFileAttachment = {
    ...attachment,
    kind: "file",
    fsPath: attachment.fsPath.trim(),
    name: attachment.name.trim() || path.basename(attachment.fsPath),
  };
  if (!normalized.fsPath) {
    return [];
  }
  return [normalized];
}

function createRuntimeLoginCallbacks(window?: BrowserWindow | null) {
  return {
    onAuth: async ({
      url,
      instructions,
    }: {
      readonly url: string;
      readonly instructions?: string;
    }) => {
      await shell.openExternal(url);
      if (instructions?.trim()) {
        await showLoginInstructions(window, instructions.trim());
      }
    },
    onPrompt: async ({
      message,
      placeholder,
      allowEmpty,
    }: {
      readonly message: string;
      readonly placeholder?: string;
      readonly allowEmpty?: boolean;
    }) => promptForText(window, message, placeholder, allowEmpty ?? false),
  };
}

async function showLoginInstructions(
  parentWindow: BrowserWindow | null | undefined,
  message: string,
): Promise<void> {
  const window = resolveDialogWindow(parentWindow);
  if (!window) {
    throw new Error("Main window is not available for login instructions.");
  }
  window.show();
  window.focus();
  await window.webContents.executeJavaScript(`window.alert(${JSON.stringify(message)})`, true);
}

// Electron does not implement window.prompt(), so provider-login text prompts
// are served by a small dedicated modal window instead.
async function promptForText(
  parentWindow: BrowserWindow | null | undefined,
  message: string,
  placeholder = "",
  allowEmpty = false,
): Promise<string> {
  const parent = resolveDialogWindow(parentWindow);
  if (!parent) {
    throw new Error("Main window is not available for login.");
  }
  parent.show();
  parent.focus();

  const modal = new BrowserWindow({
    parent,
    modal: true,
    show: false,
    width: 460,
    height: 220,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: process.platform !== "darwin",
    title: app.getName(),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });

  try {
    await modal.loadURL(promptDataUrl(message, placeholder));
    modal.show();
    modal.focus();

    const result = await new Promise<string | null>((resolve) => {
      let settled = false;
      const finish = (value: string | null) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      // Closing the window (title-bar close) counts as a cancel.
      modal.once("closed", () => finish(null));
      // The page wires its own buttons on load and exposes the outcome as a
      // promise; awaiting it here avoids any handler-attachment race.
      modal.webContents
        .executeJavaScript("window.__piPromptResult", true)
        .then((value) => finish(typeof value === "string" ? value : null))
        .catch(() => finish(null));
    });

    if (result === null) {
      throw new Error("Login cancelled.");
    }
    const trimmedResult = result.trim();
    if (!allowEmpty && trimmedResult.length === 0) {
      throw new Error("Login cancelled.");
    }
    return trimmedResult;
  } finally {
    if (!modal.isDestroyed()) {
      modal.destroy();
    }
  }
}

function promptDataUrl(message: string, placeholder: string): string {
  const html = `<!doctype html><html><head><meta charset="utf-8" />
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 18px 20px; font: 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: #f4f5f7; color: #1b1d22; display: flex; flex-direction: column; gap: 14px; height: 100vh; }
  @media (prefers-color-scheme: dark) { body { background: #23262d; color: #e7e9ee; } input { background: #171a1f; color: #e7e9ee; border-color: #3a3f4a; } }
  .msg { line-height: 1.4; white-space: pre-wrap; }
  input { width: 100%; padding: 8px 10px; font-size: 13px; border: 1px solid #c3c8d0; border-radius: 6px;
    background: #fff; color: inherit; }
  input:focus { outline: 2px solid #4a8cff; outline-offset: 0; border-color: #4a8cff; }
  .row { margin-top: auto; display: flex; justify-content: flex-end; gap: 8px; }
  button { padding: 6px 16px; font-size: 13px; border-radius: 6px; border: 1px solid transparent; cursor: pointer; }
  #pi-prompt-cancel { background: transparent; border-color: #b7bdc7; color: inherit; }
  #pi-prompt-ok { background: #2f6ae0; color: #fff; }
</style></head>
<body>
  <div class="msg">${escapeHtml(message)}</div>
  <input id="pi-prompt-input" type="text" placeholder="${escapeHtml(placeholder)}" autofocus />
  <div class="row">
    <button id="pi-prompt-cancel" type="button">Cancel</button>
    <button id="pi-prompt-ok" type="button">OK</button>
  </div>
  <script>
    (function () {
      var resolveResult;
      window.__piPromptResult = new Promise(function (resolve) { resolveResult = resolve; });
      function wire() {
        var input = document.getElementById('pi-prompt-input');
        var ok = document.getElementById('pi-prompt-ok');
        var cancel = document.getElementById('pi-prompt-cancel');
        if (!input || !ok || !cancel) { resolveResult(null); return; }
        ok.addEventListener('click', function () { resolveResult(input.value); });
        cancel.addEventListener('click', function () { resolveResult(null); });
        input.addEventListener('keydown', function (event) {
          if (event.key === 'Enter') { event.preventDefault(); resolveResult(input.value); }
          else if (event.key === 'Escape') { event.preventDefault(); resolveResult(null); }
        });
        input.focus();
        document.body.dataset.piReady = '1';
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wire);
      } else {
        wire();
      }
    })();
  </script>
</body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function probeCustomProviderModels(
  input: CustomProviderProbeInput,
): Promise<CustomProviderProbeResult> {
  const baseUrl = input.baseUrl?.trim();
  if (!baseUrl || !isValidHttpBaseUrl(baseUrl)) {
    return { ok: false, error: "Base URL must start with http:// or https://" };
  }
  const target = `${baseUrl.replace(/\/+$/, "")}/models`;
  const apiKey = input.apiKey?.trim();
  try {
    const response = await net.fetch(target, {
      method: "GET",
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return { ok: false, error: `${response.status} ${response.statusText} from ${target}` };
    }
    const payload = (await response.json()) as unknown;
    const data = (payload as { data?: unknown }).data;
    if (!Array.isArray(data)) {
      return { ok: false, error: `Response from ${target} is missing a "data" array` };
    }
    const models = data
      .map((entry) => {
        if (
          entry &&
          typeof entry === "object" &&
          typeof (entry as { id?: unknown }).id === "string"
        ) {
          return (entry as { id: string }).id;
        }
        return undefined;
      })
      .filter((id): id is string => Boolean(id && id.length > 0));
    return { ok: true, models };
  } catch (error) {
    return { ok: false, error: describeProbeError(error, target) };
  }
}

function describeProbeError(error: unknown, target: string): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `Timed out after 5s contacting ${target}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
