import { getActiveLagProbe } from "../diagnostics/lag-probe-active";
import { ingestRendererBatch } from "../diagnostics/lag-probe";
import { ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import os from "node:os";
import path from "node:path";
import { inspectNewProjectTarget } from "../workspace/new-project";
import type { SessionRef } from "@pi-gui/session-driver";
import type { PromptRefineResult } from "../../contracts/prompt-refine";
import type {
  ComposerAttachment,
  DesktopAppState,
  PhonePairingCode,
  WorkspaceSessionTarget,
} from "../../contracts/desktop-state";
import { ComposerAttachmentLimitError } from "../../contracts/composer-attachments";
import {
  desktopIpc,
  type BaseSyncStatus,
  type ChangedFilesResult,
  type CustomProviderProbeInput,
  type CustomProviderProbeResult,
  type PupSkillsStatus,
} from "../../contracts/ipc";
import { withActionErrorScope } from "../application/action-error-scope";
import type { DesktopAppStore } from "../application/app-store";
import type { ClaudeCodeCheck } from "../claude-code/claude-code-check";
import type { McpStatusOwner } from "../mcp/mcp-status-owner";
import type { NotificationPermissionService } from "../platform/notification-permission";
import type { EditorService } from "../platform/editors/editor-service";
import type { TerminalService } from "../platform/terminal-service";
import type { ThemeManager } from "../platform/theme-manager";
import type { WindowOwner } from "../windows/window-owner";
import type { PendingComposerDraftFlusher } from "../windows/pending-draft-flush";
import { WorkbenchRequests, type WorkbenchOwner } from "./workbench-requests";
import { ComposerSendOrder, expectOptionalComposerSendStamp } from "./composer-send-order";
import { sessionKey } from "@pi-gui/session-driver";
import type { DesktopExtensionViewOwner } from "../extensions/extension-view-owner";
import { registerExtensionViewRequests } from "./extension-view-requests";
import { registerBacklogRequests, type BacklogRequestsOwner } from "./backlog-requests";
import { registerReviewRequests, type ReviewRequestsOwner } from "./review-requests";
import { mainFrameHandler } from "./main-frame-ipc";
import { assertComposerAttachmentPixels } from "./composer-attachment-pixels";
import {
  expectAppView,
  expectBoolean,
  expectComposerAttachments,
  expectCreateSessionInput,
  expectCustomProviderConfig,
  expectCustomProviderProbeInput,
  expectForkThreadInput,
  expectCardAnswer,
  expectHostUiResponse,
  expectMcpCardActionRequest,
  expectMcpRefreshMode,
  expectMcpServerName,
  expectMcpServerScope,
  expectModelSettingsScopeMode,
  expectNewMcpServerInput,
  expectNavigateSessionTreeOptions,
  expectNonEmptyString,
  expectNotificationPreferences,
  expectPhoneAccessEnabled,
  expectPairingId,
  expectPhoneKey,
  expectRemoteRelayUrl,
  expectTurnSlotSettings,
  expectOptionalDeliverOptions,
  expectOptionalNonEmptyString,
  expectOptionalString,
  expectOptionalThinkingLevel,
  expectRemoveWorktreeInput,
  expectSendChildThreadFollowUpInput,
  expectSaveTaskWorkbenchTemplateInput,
  expectSentDraft,
  expectSessionTarget,
  expectRecord,
  expectSetChildSupervisionLoopInput,
  expectOptionalBilling,
  expectStartThreadInput,
  expectCreateProjectInput,
  expectNewProjectTargetRequest,
  expectCreateScheduledTaskInput,
  expectUpdateScheduledTaskInput,
  expectString,
  expectStringArray,
  expectTerminalSize,
  expectThemeMode,
  expectThemePresetId,
  expectThreadGrouping,
  expectThinkingLevel,
  expectWorkspaceFileListOptions,
  expectExtensionActionRequest,
  expectDecisionPick,
  expectDecisionType,
  expectDecisionValue,
} from "./request-validation";
import { runExtensionAction, type AppOperationHost } from "../extensions/app-operations";

type StateOwner = Pick<
  DesktopAppStore,
  | "getStateForView"
  | "getSelectedTranscriptForView"
  | "setActiveView"
  | "setSidebarCollapsed"
  | "setThreadGrouping"
  | "setWorkspaceCollapsed"
  | "setThemeMode"
  | "setThemePresetId"
>;

type WorkspaceOwner = Pick<
  DesktopAppStore,
  | "addWorkspace"
  | "selectWorkspace"
  | "renameWorkspace"
  | "removeWorkspace"
  | "hideWorkspaceIcon"
  | "detectWorkspaceIcon"
  | "reorderWorkspaces"
  | "removeWorktree"
  | "selectThreadStart"
  | "dismissThreadStart"
  | "getWorkspacePath"
  | "getWorkspaceRecords"
>;

type ConversationOwner = Pick<
  DesktopAppStore,
  | "reorderPinnedSessions"
  | "resumeThreadTurn"
  | "pauseThread"
  | "stopPausingThread"
  | "resumeThread"
  | "pauseAllThreads"
  | "resumeAllThreads"
  | "leaveMergeQueue"
  | "resumeMergeLane"
  | "selectSession"
  | "renameSession"
  | "archiveSession"
  | "unarchiveSession"
  | "markSessionRead"
  | "setSessionPinned"
  | "createSession"
  | "startThread"
  | "createProject"
  | "getNewProjectDefaultBaseFolder"
  | "forkThread"
  | "cancelCurrentRun"
  | "restartRuntime"
  | "addComposerAttachments"
  | "removeComposerAttachment"
  | "editQueuedComposerMessage"
  | "editFailedMessage"
  | "cancelQueuedComposerEdit"
  | "removeQueuedComposerMessage"
  | "steerQueuedComposerMessage"
  | "updateComposerDraft"
  | "clearAnsweredComposerDraft"
  | "submitComposer"
  | "composerSubmitNeedsSenderView"
  | "runExtensionCommand"
  | "reportExtensionActionFailure"
  | "getSessionTree"
  | "navigateSessionTree"
  | "respondToHostUiRequest"
  | "answerQuestionCard"
  | "setSessionModel"
  | "setSessionThinkingLevel"
  | "setSessionDefault"
  | "withError"
>;

type OrchestrationOwner = Pick<
  DesktopAppStore,
  "sendChildThreadFollowUp" | "setChildSupervisionLoop"
>;

type ScriptRunsOwner = Pick<
  DesktopAppStore,
  | "listProjectScripts"
  | "startScriptRun"
  | "stopScriptRun"
  | "setScriptRunArchived"
  | "selectScriptRun"
  | "setProjectScriptPinned"
  | "getScriptRunOutput"
>;

type ScheduledTaskOwner = Pick<
  DesktopAppStore,
  | "createScheduledTask"
  | "updateScheduledTask"
  | "deleteScheduledTask"
  | "beginScheduledTaskInterview"
>;

type SettingsOwner = Pick<
  DesktopAppStore,
  | "refreshRuntime"
  | "loadWorkspaceRuntime"
  | "setModelSettingsScopeMode"
  | "setDefaultModel"
  | "finishModelSetup"
  | "setDefaultThinkingLevel"
  | "loginProvider"
  | "logoutProvider"
  | "setProviderApiKey"
  | "removeProviderApiKey"
  | "setEnableSkillCommands"
  | "listCustomProviders"
  | "setCustomProvider"
  | "deleteCustomProvider"
  | "setScopedModelPatterns"
  | "setSkillEnabled"
  | "setExtensionEnabled"
  | "listMcpServers"
  | "addMcpServer"
  | "removeMcpServer"
  | "setMcpServerEnabled"
  | "setBundledMcpServerEnabled"
  | "setCodemodeAlwaysOn"
  | "setNotificationPreferences"
  | "setTurnSlotSettings"
  | "setIntegratedTerminalShell"
  | "setEnableTransparency"
  | "setQuickAnswers"
  | "setLeadDecisionDefault"
  | "setThreadLeadDecision"
  | "setPhoneAccessEnabled"
  | "setRemoteRelayUrl"
  | "getSkillFilePath"
  | "getExtensionFilePath"
>;

type PhonePairingOwner = {
  createPairing(): Promise<{ payload: string; expiresInMs: number; phoneId: string }>;
  cancelPairing(phoneId: string): void;
  confirmPhone(key: string): void;
  revokePhone(key: string): void;
};

type McpOwner = Pick<McpStatusOwner, "get" | "refresh" | "signIn" | "cancelSignIn" | "signOut">;
type ClaudeCodeOwner = Pick<ClaudeCodeCheck, "get" | "check">;
type McpCardOwner = Pick<DesktopAppStore, "runMcpCardAction">;

import type { IntentOfThread } from "../../contracts/thread-intent";

export interface DesktopIpcOwners {
  readonly state: StateOwner;
  readonly workbench: WorkbenchOwner;
  readonly threadIntent: { read(ref: SessionRef): Promise<IntentOfThread> };
  readonly review: ReviewRequestsOwner;
  readonly backlog: BacklogRequestsOwner;
  readonly extensionViews: DesktopExtensionViewOwner;
  readonly workspace: WorkspaceOwner;
  readonly conversation: ConversationOwner;
  readonly orchestration: OrchestrationOwner;
  readonly scheduledTasks: ScheduledTaskOwner;
  readonly scriptRuns: ScriptRunsOwner;
  readonly settings: SettingsOwner;
  readonly phonePairing: PhonePairingOwner;
  readonly mcp: McpOwner;
  readonly mcpCards: McpCardOwner;
  readonly claudeCode: ClaudeCodeOwner;
  readonly composerDraftFlush: Pick<PendingComposerDraftFlusher, "acknowledge" | "flush">;
}

export interface DesktopIpcCapabilities {
  readonly ping: () => string;
  /** The result of taking the Datadog skills from pup at startup. */
  readonly pupSkillsStatus: () => PupSkillsStatus;
  readonly theme: ThemeManager;
  readonly editors: EditorService;
  readonly openExternal: (url: string) => Promise<void>;
  readonly getBaseSync: (workspacePath: string, fetch: boolean) => Promise<BaseSyncStatus | null>;
  readonly refinePrompt: (draft: string) => Promise<PromptRefineResult>;
  readonly pickWorkspace: (window: BrowserWindow) => Promise<DesktopAppState>;
  readonly createLoginCallbacks: (
    window: BrowserWindow,
  ) => Parameters<DesktopAppStore["loginProvider"]>[2];
  readonly probeCustomProviderModels: (
    input: CustomProviderProbeInput,
  ) => Promise<CustomProviderProbeResult>;
  readonly notificationPermission: () => NotificationPermissionService | undefined;
  readonly terminal: () => TerminalService;
  readonly optionalTerminal: () => TerminalService | undefined;
  readonly setTerminalFocused: (webContentsId: number, focused: boolean) => void;
  readonly setSidePanelFocused: (webContentsId: number, focused: boolean) => void;
  readonly setTransparency: (enabled: boolean) => void;
  readonly pickNewProjectBaseFolder: (window: BrowserWindow) => Promise<string | undefined>;
  readonly pickComposerAttachments: (
    window: BrowserWindow,
    existing?: readonly ComposerAttachment[],
  ) => Promise<readonly ComposerAttachment[] | undefined>;
  readonly validateComposerAttachments: (
    attachments: readonly ComposerAttachment[],
  ) => readonly ComposerAttachment[];
  readonly listWorkspaceFiles: (
    workspacePath: string,
    options?: { readonly force?: boolean },
  ) => Promise<readonly unknown[]>;
  readonly readWorkspaceFile: (workspacePath: string, filePath: string) => Promise<unknown>;
  readonly revealWorkspaceFile: (workspacePath: string, filePath: string) => Promise<void>;
  readonly getChangedFiles: (workspacePath: string) => Promise<ChangedFilesResult>;
  readonly getFileDiff: (workspacePath: string, filePath: string) => Promise<string>;
  readonly stageFile: (
    workspacePath: string,
    filePath: string,
    options: { readonly sourcePath?: string },
  ) => Promise<void>;
  readonly relaunchApplication: () => void;
  readonly quitNow: () => void;
}

export interface RegisterDesktopIpcOptions {
  readonly windows: WindowOwner;
  readonly owners: DesktopIpcOwners;
  readonly capabilities: DesktopIpcCapabilities;
}

function senderWindow(windows: WindowOwner, event: IpcMainInvokeEvent): BrowserWindow {
  return windows.windowForSender(event.sender);
}

export function registerDesktopIpc({
  windows,
  owners,
  capabilities,
}: RegisterDesktopIpcOptions): void {
  const handleMainFrame = mainFrameHandler(windows);
  registerReviewRequests(handleMainFrame, owners.review);
  registerBacklogRequests(handleMainFrame, owners.backlog);
  registerExtensionViewRequests(handleMainFrame, windows, owners.extensionViews);
  const workbench = new WorkbenchRequests(owners.workbench);
  const workbenchSenders = new WeakSet<Electron.WebContents>();
  const trackWorkbenchSender = (sender: Electron.WebContents) => {
    if (!workbenchSenders.has(sender)) {
      workbenchSenders.add(sender);
      sender.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => {
        if (isMainFrame && !isInPlace) workbench.resetRenderer(sender);
      });
      sender.once("destroyed", () => workbench.resetRenderer(sender));
    }
    return sender;
  };
  handleMainFrame(desktopIpc.getTaskWorkbenchTemplate, expectSessionTarget, (target, request) => {
    trackWorkbenchSender(request.contents);
    return workbench.get(target);
  });
  handleMainFrame(
    desktopIpc.saveTaskWorkbenchTemplate,
    expectSaveTaskWorkbenchTemplateInput,
    (input, request) => workbench.save(trackWorkbenchSender(request.contents), input),
  );
  handleMainFrame(desktopIpc.getThreadIntent, expectSessionTarget, (target) =>
    owners.threadIntent.read(target),
  );
  const run = (event: IpcMainInvokeEvent, action: () => Promise<DesktopAppState>) =>
    withActionErrorScope(
      () => windows.runStateAction(senderWindow(windows, event), action),
      windows.rendererId(event.sender),
    );
  const immediate = (event: IpcMainInvokeEvent, action: () => Promise<DesktopAppState>) =>
    withActionErrorScope(
      () => windows.runImmediateStateAction(senderWindow(windows, event), action),
      windows.rendererId(event.sender),
    );
  const requireWorkspacePath = (event: IpcMainInvokeEvent, rawWorkspaceId: unknown): string => {
    windows.windowForSender(event.sender);
    const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
    const workspacePath = owners.workspace.getWorkspacePath(workspaceId);
    if (!workspacePath) {
      throw new Error(`Unknown workspace: ${workspaceId}`);
    }
    return workspacePath;
  };
  const reportLimit = (event: IpcMainInvokeEvent, error: ComposerAttachmentLimitError) =>
    run(event, () => owners.conversation.withError(error));
  const runCatchingLimits = async (
    event: IpcMainInvokeEvent,
    action: () => Promise<DesktopAppState>,
  ): Promise<DesktopAppState> => {
    try {
      return await action();
    } catch (error) {
      if (error instanceof ComposerAttachmentLimitError) {
        return reportLimit(event, error);
      }
      throw error;
    }
  };

  if (getActiveLagProbe()) {
    ipcMain.on(desktopIpc.lagProbeBatch, (event, raw: unknown) => {
      ingestRendererBatch(windows.windowForSender(event.sender).webContents.id, raw);
    });
  }

  ipcMain.handle(desktopIpc.ping, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.ping();
  });
  ipcMain.handle(desktopIpc.getPupSkillsStatus, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.pupSkillsStatus();
  });
  ipcMain.handle(desktopIpc.getThemeMode, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.theme.getMode();
  });
  ipcMain.handle(desktopIpc.getResolvedTheme, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.theme.getResolvedTheme();
  });
  ipcMain.handle(desktopIpc.setThemeMode, (event, rawMode: unknown) => {
    windows.windowForSender(event.sender);
    const mode = expectThemeMode(rawMode);
    capabilities.theme.setMode(mode);
    return run(event, () => owners.state.setThemeMode(mode));
  });
  ipcMain.handle(desktopIpc.setThemePresetId, (event, rawPresetId: unknown) => {
    const presetId = expectThemePresetId(rawPresetId);
    return run(event, () => owners.state.setThemePresetId(presetId));
  });
  ipcMain.handle(desktopIpc.openExternal, (event, rawUrl: unknown) => {
    windows.windowForSender(event.sender);
    return capabilities.openExternal(expectString(rawUrl, "url"));
  });
  ipcMain.handle(desktopIpc.quitNow, (event) => {
    windows.windowForSender(event.sender);
    capabilities.quitNow();
  });
  ipcMain.handle(desktopIpc.relaunchApplication, (event) => {
    windows.windowForSender(event.sender);
    capabilities.relaunchApplication();
  });
  ipcMain.handle(desktopIpc.stateRequest, (event) =>
    windows.stateForWindow(windows.windowForSender(event.sender)),
  );
  ipcMain.handle(desktopIpc.selectedTranscriptRequest, (event) =>
    owners.state.getSelectedTranscriptForView(windows.viewForSender(event.sender)),
  );
  ipcMain.on(desktopIpc.stateResend, (event, afterSeq: unknown) => {
    if (typeof afterSeq !== "number" || !Number.isSafeInteger(afterSeq) || afterSeq < 1) {
      return;
    }
    windows.resendState(event.sender, afterSeq);
  });
  ipcMain.on(desktopIpc.selectedTranscriptResend, (event) => {
    windows.resendSelectedTranscript(event.sender);
  });

  ipcMain.handle(desktopIpc.addWorkspacePath, (event, rawPath: unknown) =>
    run(event, () => owners.workspace.addWorkspace(expectNonEmptyString(rawPath, "workspacePath"))),
  );
  ipcMain.handle(desktopIpc.pickWorkspace, (event) =>
    withActionErrorScope(
      () => capabilities.pickWorkspace(senderWindow(windows, event)),
      windows.rendererId(event.sender),
    ),
  );
  ipcMain.handle(desktopIpc.selectWorkspace, (event, rawWorkspaceId: unknown) =>
    run(event, () =>
      owners.workspace.selectWorkspace(expectNonEmptyString(rawWorkspaceId, "workspaceId")),
    ),
  );
  ipcMain.handle(
    desktopIpc.renameWorkspace,
    (event, rawWorkspaceId: unknown, rawDisplayName: unknown) =>
      run(event, () =>
        owners.workspace.renameWorkspace(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectString(rawDisplayName, "displayName"),
        ),
      ),
  );
  ipcMain.handle(desktopIpc.removeWorkspace, (event, rawWorkspaceId: unknown) =>
    run(event, () =>
      owners.workspace.removeWorkspace(expectNonEmptyString(rawWorkspaceId, "workspaceId")),
    ),
  );
  ipcMain.handle(desktopIpc.hideWorkspaceIcon, (event, rawWorkspaceId: unknown) =>
    run(event, () =>
      owners.workspace.hideWorkspaceIcon(expectNonEmptyString(rawWorkspaceId, "workspaceId")),
    ),
  );
  ipcMain.handle(desktopIpc.detectWorkspaceIcon, (event, rawWorkspaceId: unknown) =>
    run(event, () =>
      owners.workspace.detectWorkspaceIcon(expectNonEmptyString(rawWorkspaceId, "workspaceId")),
    ),
  );
  ipcMain.handle(desktopIpc.reorderWorkspaces, (event, rawOrder: unknown) =>
    run(event, () => owners.workspace.reorderWorkspaces(expectStringArray(rawOrder, "order"))),
  );
  ipcMain.handle(desktopIpc.reorderPinnedSessions, (event, rawOrder: unknown) =>
    run(event, () =>
      owners.conversation.reorderPinnedSessions(expectStringArray(rawOrder, "order")),
    ),
  );
  ipcMain.handle(desktopIpc.refinePrompt, (event, rawDraft: unknown) => {
    windows.windowForSender(event.sender);
    const draft = expectString(rawDraft, "draft");
    if (!draft.trim()) throw new TypeError("draft must not be empty");
    return capabilities.refinePrompt(draft);
  });
  ipcMain.handle(desktopIpc.openWorkspaceInFinder, async (event, rawWorkspaceId: unknown) => {
    await shell.openPath(requireWorkspacePath(event, rawWorkspaceId));
  });
  ipcMain.handle(desktopIpc.listEditors, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.editors.list();
  });
  ipcMain.handle(desktopIpc.setPreferredEditor, (event, rawEditorId: unknown) => {
    windows.windowForSender(event.sender);
    return capabilities.editors.select(expectNonEmptyString(rawEditorId, "editorId"));
  });
  ipcMain.handle(
    desktopIpc.openWorkspaceInEditor,
    async (event, rawWorkspaceId: unknown, rawEditorId: unknown) => {
      const workspacePath = requireWorkspacePath(event, rawWorkspaceId);
      const editorId = expectNonEmptyString(rawEditorId, "editorId");
      return capabilities.editors.open(workspacePath, editorId);
    },
  );
  ipcMain.handle(
    desktopIpc.getBaseSync,
    async (event, rawWorkspaceId: unknown, rawFetch: unknown) => {
      windows.windowForSender(event.sender);
      const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
      const fetch = expectBoolean(rawFetch, "fetch");
      const workspacePath = owners.workspace.getWorkspacePath(workspaceId);
      return workspacePath ? capabilities.getBaseSync(workspacePath, fetch) : null;
    },
  );
  ipcMain.handle(desktopIpc.removeWorktree, (event, rawInput: unknown) =>
    run(event, () => owners.workspace.removeWorktree(expectRemoveWorktreeInput(rawInput))),
  );

  ipcMain.handle(desktopIpc.selectSession, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.selectSession(target));
  });
  ipcMain.handle(desktopIpc.renameSession, (event, rawTarget: unknown, rawTitle: unknown) => {
    const target = expectSessionTarget(rawTarget);
    const title = expectString(rawTitle, "title");
    return run(event, () => owners.conversation.renameSession(target, title));
  });
  ipcMain.handle(desktopIpc.archiveSession, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.archiveSession(target));
  });
  ipcMain.handle(desktopIpc.unarchiveSession, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.unarchiveSession(target));
  });
  ipcMain.handle(desktopIpc.markSessionRead, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.markSessionRead(target));
  });
  ipcMain.handle(desktopIpc.setSessionPinned, (event, rawTarget: unknown, rawPinned: unknown) => {
    const target = expectSessionTarget(rawTarget);
    const pinned = expectBoolean(rawPinned, "pinned");
    // Pin metadata has an explicit target and must not wait for an active prompt to finish.
    return immediate(event, () => owners.conversation.setSessionPinned(target, pinned));
  });
  ipcMain.handle(desktopIpc.listProjectScripts, (event, rawWorkspaceId: unknown) => {
    windows.windowForSender(event.sender);
    return owners.scriptRuns.listProjectScripts(
      expectNonEmptyString(rawWorkspaceId, "workspaceId"),
    );
  });
  ipcMain.handle(
    desktopIpc.startScriptRun,
    (event, rawWorkspaceId: unknown, rawScriptId: unknown) => {
      const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
      const scriptId = expectNonEmptyString(rawScriptId, "scriptId");
      return immediate(event, () => owners.scriptRuns.startScriptRun(workspaceId, scriptId));
    },
  );
  ipcMain.handle(desktopIpc.stopScriptRun, (event, rawRunId: unknown) => {
    const runId = expectNonEmptyString(rawRunId, "runId");
    return immediate(event, () => owners.scriptRuns.stopScriptRun(runId));
  });
  ipcMain.handle(
    desktopIpc.setScriptRunArchived,
    (event, rawRunId: unknown, rawArchived: unknown) => {
      const runId = expectNonEmptyString(rawRunId, "runId");
      const archived = expectBoolean(rawArchived, "archived");
      return immediate(event, () => owners.scriptRuns.setScriptRunArchived(runId, archived));
    },
  );
  ipcMain.handle(desktopIpc.selectScriptRun, (event, rawRunId: unknown) => {
    const runId = expectNonEmptyString(rawRunId, "runId");
    return run(event, () => owners.scriptRuns.selectScriptRun(runId));
  });
  ipcMain.handle(desktopIpc.selectThreadStart, (event, rawStartId: unknown) => {
    const startId = expectNonEmptyString(rawStartId, "startId");
    return run(event, () => owners.workspace.selectThreadStart(startId));
  });
  ipcMain.handle(desktopIpc.dismissThreadStart, (event, rawStartId: unknown) => {
    const startId = expectNonEmptyString(rawStartId, "startId");
    return run(event, () => owners.workspace.dismissThreadStart(startId));
  });
  ipcMain.handle(
    desktopIpc.setProjectScriptPinned,
    (event, rawWorkspaceId: unknown, rawScriptId: unknown, rawPinned: unknown) => {
      windows.windowForSender(event.sender);
      return owners.scriptRuns.setProjectScriptPinned(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
        expectNonEmptyString(rawScriptId, "scriptId"),
        expectBoolean(rawPinned, "pinned"),
      );
    },
  );
  ipcMain.handle(desktopIpc.getScriptRunOutput, (event, rawRunId: unknown) => {
    windows.windowForSender(event.sender);
    return owners.scriptRuns.getScriptRunOutput(expectNonEmptyString(rawRunId, "runId"));
  });
  ipcMain.handle(desktopIpc.setActiveView, (event, rawView: unknown) => {
    const view = expectAppView(rawView);
    return run(event, () => owners.state.setActiveView(view));
  });
  ipcMain.handle(desktopIpc.setSidebarCollapsed, (event, rawCollapsed: unknown) =>
    run(event, () => owners.state.setSidebarCollapsed(expectBoolean(rawCollapsed, "collapsed"))),
  );
  ipcMain.handle(desktopIpc.setThreadGrouping, (event, rawGrouping: unknown) =>
    run(event, () => owners.state.setThreadGrouping(expectThreadGrouping(rawGrouping))),
  );
  ipcMain.handle(
    desktopIpc.setWorkspaceCollapsed,
    (event, rawWorkspaceId: unknown, rawCollapsed: unknown) => {
      const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
      const collapsed = expectBoolean(rawCollapsed, "collapsed");
      return run(event, () => owners.state.setWorkspaceCollapsed(workspaceId, collapsed));
    },
  );

  ipcMain.handle(desktopIpc.refreshRuntime, (event, rawWorkspaceId: unknown) =>
    run(event, () =>
      owners.settings.refreshRuntime(expectOptionalString(rawWorkspaceId, "workspaceId")),
    ),
  );
  ipcMain.handle(desktopIpc.loadWorkspaceRuntime, (event, rawWorkspaceId: unknown) => {
    requireWorkspacePath(event, rawWorkspaceId);
    return owners.settings.loadWorkspaceRuntime(
      expectNonEmptyString(rawWorkspaceId, "workspaceId"),
    );
  });
  ipcMain.handle(desktopIpc.setModelSettingsScopeMode, (event, rawMode: unknown) => {
    const mode = expectModelSettingsScopeMode(rawMode);
    return run(event, () => owners.settings.setModelSettingsScopeMode(mode));
  });
  ipcMain.handle(
    desktopIpc.setSessionModel,
    (
      event,
      rawWorkspaceId: unknown,
      rawSessionId: unknown,
      rawProvider: unknown,
      rawModel: unknown,
      rawBilling: unknown,
    ) =>
      immediate(event, () =>
        owners.conversation.setSessionModel(
          {
            workspaceId: expectNonEmptyString(rawWorkspaceId, "workspaceId"),
            sessionId: expectNonEmptyString(rawSessionId, "sessionId"),
          },
          expectNonEmptyString(rawProvider, "provider"),
          expectNonEmptyString(rawModel, "modelId"),
          expectOptionalBilling(rawBilling, "billing"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setDefaultModel,
    (
      event,
      rawWorkspaceId: unknown,
      rawProvider: unknown,
      rawModel: unknown,
      rawBilling: unknown,
    ) =>
      run(event, () =>
        owners.settings.setDefaultModel(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawProvider, "provider"),
          expectNonEmptyString(rawModel, "modelId"),
          expectOptionalBilling(rawBilling, "billing"),
        ),
      ),
  );
  ipcMain.handle(desktopIpc.finishModelSetup, (event) =>
    run(event, () => owners.settings.finishModelSetup()),
  );
  ipcMain.handle(
    desktopIpc.setDefaultThinkingLevel,
    (event, rawWorkspaceId: unknown, thinkingLevel: unknown) =>
      run(event, () =>
        owners.settings.setDefaultThinkingLevel(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectOptionalThinkingLevel(thinkingLevel),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setSessionThinkingLevel,
    (event, rawWorkspaceId: unknown, rawSessionId: unknown, thinkingLevel: unknown) =>
      immediate(event, () =>
        owners.conversation.setSessionThinkingLevel(
          {
            workspaceId: expectNonEmptyString(rawWorkspaceId, "workspaceId"),
            sessionId: expectNonEmptyString(rawSessionId, "sessionId"),
          },
          expectThinkingLevel(thinkingLevel),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setSessionDefault,
    (event, rawWorkspaceId: unknown, rawSessionId: unknown, picker: unknown) =>
      immediate(event, () => {
        if (picker !== "model" && picker !== "effort") throw new Error("Unknown picker");
        return owners.conversation.setSessionDefault(
          {
            workspaceId: expectNonEmptyString(rawWorkspaceId, "workspaceId"),
            sessionId: expectNonEmptyString(rawSessionId, "sessionId"),
          },
          picker,
        );
      }),
  );
  ipcMain.handle(
    desktopIpc.loginProvider,
    (event, rawWorkspaceId: unknown, rawProviderId: unknown) => {
      const window = senderWindow(windows, event);
      return windows.runUnscopedStateAction(window, () =>
        owners.settings.loginProvider(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawProviderId, "providerId"),
          capabilities.createLoginCallbacks(window),
        ),
      );
    },
  );
  ipcMain.handle(
    desktopIpc.logoutProvider,
    (event, rawWorkspaceId: unknown, rawProviderId: unknown) =>
      run(event, () =>
        owners.settings.logoutProvider(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawProviderId, "providerId"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setProviderApiKey,
    (event, rawWorkspaceId: unknown, rawProviderId: unknown, rawApiKey: unknown) =>
      run(event, () =>
        owners.settings.setProviderApiKey(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawProviderId, "providerId"),
          expectString(rawApiKey, "apiKey"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.removeProviderApiKey,
    (event, rawWorkspaceId: unknown, rawProviderId: unknown) =>
      run(event, () =>
        owners.settings.removeProviderApiKey(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawProviderId, "providerId"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setEnableSkillCommands,
    (event, rawWorkspaceId: unknown, rawEnabled: unknown) =>
      run(event, () =>
        owners.settings.setEnableSkillCommands(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectBoolean(rawEnabled, "enabled"),
        ),
      ),
  );
  ipcMain.handle(desktopIpc.listCustomProviders, (event) => {
    windows.windowForSender(event.sender);
    return owners.settings.listCustomProviders();
  });
  ipcMain.handle(
    desktopIpc.setCustomProvider,
    (event, rawWorkspaceId: unknown, rawConfig: unknown) =>
      run(event, () =>
        owners.settings.setCustomProvider(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectCustomProviderConfig(rawConfig),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.deleteCustomProvider,
    (event, rawWorkspaceId: unknown, rawProviderId: unknown) =>
      run(event, () =>
        owners.settings.deleteCustomProvider(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawProviderId, "providerId"),
        ),
      ),
  );
  ipcMain.handle(desktopIpc.probeCustomProviderModels, (event, rawInput: unknown) => {
    windows.windowForSender(event.sender);
    return capabilities.probeCustomProviderModels(expectCustomProviderProbeInput(rawInput));
  });
  ipcMain.handle(
    desktopIpc.setScopedModelPatterns,
    (event, rawWorkspaceId: unknown, rawPatterns: unknown) =>
      run(event, () =>
        owners.settings.setScopedModelPatterns(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectStringArray(rawPatterns, "patterns"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setSkillEnabled,
    (event, rawWorkspaceId: unknown, rawFilePath: unknown, rawEnabled: unknown) =>
      run(event, () =>
        owners.settings.setSkillEnabled(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawFilePath, "filePath"),
          expectBoolean(rawEnabled, "enabled"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setExtensionEnabled,
    (event, rawWorkspaceId: unknown, rawFilePath: unknown, rawEnabled: unknown) =>
      run(event, () =>
        owners.settings.setExtensionEnabled(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawFilePath, "filePath"),
          expectBoolean(rawEnabled, "enabled"),
        ),
      ),
  );
  ipcMain.handle(desktopIpc.listMcpServers, (event, rawWorkspaceId: unknown) => {
    windows.windowForSender(event.sender);
    return owners.settings.listMcpServers(expectNonEmptyString(rawWorkspaceId, "workspaceId"));
  });
  ipcMain.handle(desktopIpc.addMcpServer, (event, rawWorkspaceId: unknown, rawServer: unknown) =>
    run(event, () =>
      owners.settings.addMcpServer(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
        expectNewMcpServerInput(rawServer),
      ),
    ),
  );
  ipcMain.handle(desktopIpc.removeMcpServer, (event, rawWorkspaceId: unknown, rawName: unknown) =>
    run(event, () =>
      owners.settings.removeMcpServer(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
        expectNonEmptyString(rawName, "name"),
      ),
    ),
  );
  ipcMain.handle(
    desktopIpc.setMcpServerEnabled,
    (event, rawWorkspaceId: unknown, rawScope: unknown, rawName: unknown, rawEnabled: unknown) =>
      run(event, () =>
        owners.settings.setMcpServerEnabled(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectMcpServerScope(rawScope),
          expectNonEmptyString(rawName, "name"),
          expectBoolean(rawEnabled, "enabled"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.setBundledMcpServerEnabled,
    (event, rawWorkspaceId: unknown, rawName: unknown, rawEnabled: unknown) =>
      run(event, () =>
        owners.settings.setBundledMcpServerEnabled(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectMcpServerName(rawName, "name"),
          expectBoolean(rawEnabled, "enabled"),
        ),
      ),
  );
  ipcMain.handle(desktopIpc.getClaudeCodeStatus, (event) => {
    windows.windowForSender(event.sender);
    return owners.claudeCode.get();
  });
  ipcMain.handle(desktopIpc.checkClaudeCode, (event) => {
    windows.windowForSender(event.sender);
    return owners.claudeCode.check();
  });
  ipcMain.handle(desktopIpc.getMcpStatus, (event, rawWorkspaceId: unknown) => {
    requireWorkspacePath(event, rawWorkspaceId);
    return owners.mcp.get(expectNonEmptyString(rawWorkspaceId, "workspaceId"));
  });
  ipcMain.handle(
    desktopIpc.refreshMcpStatus,
    (event, rawWorkspaceId: unknown, rawMode: unknown) => {
      requireWorkspacePath(event, rawWorkspaceId);
      return owners.mcp.refresh(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
        expectMcpRefreshMode(rawMode),
      );
    },
  );
  ipcMain.handle(
    desktopIpc.signInMcpServer,
    (event, rawWorkspaceId: unknown, rawScope: unknown, rawName: unknown) => {
      requireWorkspacePath(event, rawWorkspaceId);
      return owners.mcp.signIn(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
        expectMcpServerScope(rawScope),
        expectMcpServerName(rawName, "name"),
      );
    },
  );
  ipcMain.handle(desktopIpc.cancelMcpSignIn, (event, rawWorkspaceId: unknown, rawName: unknown) => {
    requireWorkspacePath(event, rawWorkspaceId);
    return owners.mcp.cancelSignIn(
      expectNonEmptyString(rawWorkspaceId, "workspaceId"),
      expectMcpServerName(rawName, "name"),
    );
  });
  ipcMain.handle(
    desktopIpc.signOutMcpServer,
    (event, rawWorkspaceId: unknown, rawScope: unknown, rawName: unknown) => {
      requireWorkspacePath(event, rawWorkspaceId);
      return owners.mcp.signOut(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
        expectMcpServerScope(rawScope),
        expectMcpServerName(rawName, "name"),
      );
    },
  );
  // Sign-in and reconnect are the app's own buttons, so extension frames cannot press them.
  handleMainFrame(desktopIpc.runMcpCardAction, expectMcpCardActionRequest, (request) =>
    owners.mcpCards.runMcpCardAction(request.target, request.server, request.action),
  );
  ipcMain.handle(
    desktopIpc.setCodemodeAlwaysOn,
    (event, rawWorkspaceId: unknown, rawAlwaysOn: unknown) =>
      run(event, () =>
        owners.settings.setCodemodeAlwaysOn(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectBoolean(rawAlwaysOn, "alwaysOn"),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.respondToHostUiRequest,
    (event, rawWorkspaceId: unknown, rawSessionId: unknown, rawResponse: unknown) =>
      immediate(event, () =>
        owners.conversation.respondToHostUiRequest(
          {
            workspaceId: expectNonEmptyString(rawWorkspaceId, "workspaceId"),
            sessionId: expectNonEmptyString(rawSessionId, "sessionId"),
          },
          expectHostUiResponse(rawResponse),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.answerQuestionCard,
    (event, rawWorkspaceId: unknown, rawSessionId: unknown, rawAnswer: unknown) =>
      immediate(event, () => {
        const answer = expectCardAnswer(rawAnswer);
        return owners.conversation.answerQuestionCard(
          {
            workspaceId: expectNonEmptyString(rawWorkspaceId, "workspaceId"),
            sessionId: expectNonEmptyString(rawSessionId, "sessionId"),
          },
          answer,
          answer.withAttachments ? windows.targetForSender(event.sender) : undefined,
        );
      }),
  );
  ipcMain.handle(desktopIpc.setNotificationPreferences, (event, rawPreferences: unknown) =>
    run(event, () =>
      owners.settings.setNotificationPreferences(expectNotificationPreferences(rawPreferences)),
    ),
  );
  ipcMain.handle(desktopIpc.setTurnSlotSettings, (event, rawSettings: unknown) =>
    run(event, () => owners.settings.setTurnSlotSettings(expectTurnSlotSettings(rawSettings))),
  );
  ipcMain.handle(desktopIpc.resumeThreadTurn, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.resumeThreadTurn(target));
  });
  ipcMain.handle(desktopIpc.pauseThread, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.pauseThread(target));
  });
  ipcMain.handle(desktopIpc.stopPausingThread, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.stopPausingThread(target));
  });
  ipcMain.handle(desktopIpc.resumeThread, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.resumeThread(target));
  });
  ipcMain.handle(desktopIpc.pauseAllThreads, (event) =>
    run(event, () => owners.conversation.pauseAllThreads()),
  );
  ipcMain.handle(desktopIpc.resumeAllThreads, (event) =>
    run(event, () => owners.conversation.resumeAllThreads()),
  );
  ipcMain.handle(desktopIpc.leaveMergeQueue, (event, rawTarget: unknown) => {
    const target = expectSessionTarget(rawTarget);
    return run(event, () => owners.conversation.leaveMergeQueue(target));
  });
  ipcMain.handle(desktopIpc.resumeMergeLane, (event, rawLane: unknown) => {
    if (typeof rawLane !== "string" || !rawLane) throw new Error("Invalid merge lane");
    return run(event, () => owners.conversation.resumeMergeLane(rawLane));
  });
  ipcMain.handle(desktopIpc.setIntegratedTerminalShell, (event, rawShellPath: unknown) =>
    run(event, () =>
      owners.settings.setIntegratedTerminalShell(expectString(rawShellPath, "shellPath")),
    ),
  );
  ipcMain.handle(desktopIpc.setEnableTransparency, async (event, rawEnabled: unknown) => {
    const window = senderWindow(windows, event);
    const enabled = expectBoolean(rawEnabled, "enabled");
    return windows.runUnscopedStateAction(window, async () => {
      const state = await owners.settings.setEnableTransparency(enabled);
      capabilities.setTransparency(enabled);
      return state;
    });
  });

  ipcMain.handle(desktopIpc.setQuickAnswers, (event, rawOn: unknown) => {
    const on = expectBoolean(rawOn, "on");
    return run(event, () => owners.settings.setQuickAnswers(on));
  });

  ipcMain.handle(
    desktopIpc.setLeadDecisionDefault,
    (event, rawWorkspaceId: unknown, rawType: unknown, rawValue: unknown) => {
      const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
      const type = expectDecisionType(rawType);
      const value = expectDecisionValue(rawValue);
      return run(event, () => owners.settings.setLeadDecisionDefault(workspaceId, type, value));
    },
  );

  ipcMain.handle(
    desktopIpc.setThreadLeadDecision,
    (event, rawTarget: unknown, rawType: unknown, rawPick: unknown) => {
      const target = expectSessionTarget(rawTarget);
      const type = expectDecisionType(rawType);
      const pick = expectDecisionPick(rawPick);
      return run(event, () => owners.settings.setThreadLeadDecision(target, type, pick));
    },
  );

  ipcMain.handle(desktopIpc.setPhoneAccessEnabled, (event, rawEnabled: unknown) => {
    const enabled = expectPhoneAccessEnabled(rawEnabled);
    return run(event, () => owners.settings.setPhoneAccessEnabled(enabled));
  });

  ipcMain.handle(desktopIpc.setRemoteRelayUrl, (event, rawUrl: unknown) => {
    const url = expectRemoteRelayUrl(rawUrl);
    return run(event, () => owners.settings.setRemoteRelayUrl(url));
  });
  const pairingWindows = new Map<Electron.WebContents, { ids: Set<string>; epoch: number }>();
  const cancelWindowCodes = (sender: Electron.WebContents) => {
    const entry = pairingWindows.get(sender);
    if (!entry) return;
    entry.epoch += 1;
    for (const id of entry.ids) owners.phonePairing.cancelPairing(id);
    entry.ids.clear();
  };
  const pairingWindow = (sender: Electron.WebContents) => {
    let entry = pairingWindows.get(sender);
    if (!entry) {
      entry = { ids: new Set(), epoch: 0 };
      pairingWindows.set(sender, entry);
      sender.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => {
        if (isMainFrame && !isInPlace) cancelWindowCodes(sender);
      });
      sender.once("destroyed", () => {
        cancelWindowCodes(sender);
        pairingWindows.delete(sender);
      });
    }
    return entry;
  };
  ipcMain.handle(desktopIpc.createPhonePairing, async (event): Promise<PhonePairingCode> => {
    windows.windowForSender(event.sender);
    const sender = event.sender;
    const entry = pairingWindow(sender);
    const epoch = entry.epoch;
    const { payload, expiresInMs, phoneId } = await owners.phonePairing.createPairing();
    if (entry.epoch !== epoch || sender.isDestroyed()) {
      owners.phonePairing.cancelPairing(phoneId);
      throw new Error("The window closed or reloaded");
    }
    entry.ids.add(phoneId);
    return { payload, expiresAt: Date.now() + expiresInMs, id: phoneId };
  });
  ipcMain.handle(desktopIpc.cancelPhonePairing, (event, rawId: unknown) => {
    windows.windowForSender(event.sender);
    const id = expectPairingId(rawId);
    pairingWindows.get(event.sender)?.ids.delete(id);
    owners.phonePairing.cancelPairing(id);
  });
  ipcMain.handle(desktopIpc.confirmPhone, (event, rawKey: unknown) => {
    windows.windowForSender(event.sender);
    owners.phonePairing.confirmPhone(expectPhoneKey(rawKey));
  });
  ipcMain.handle(desktopIpc.revokePhone, (event, rawKey: unknown) => {
    windows.windowForSender(event.sender);
    owners.phonePairing.revokePhone(expectPhoneKey(rawKey));
  });

  registerTerminalIpc(windows, capabilities);

  ipcMain.handle(desktopIpc.getNotificationPermissionStatus, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.notificationPermission()?.getCurrentStatus() ?? Promise.resolve("unknown");
  });
  ipcMain.handle(desktopIpc.requestNotificationPermission, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.notificationPermission()?.requestPermission() ?? Promise.resolve("unknown");
  });
  ipcMain.handle(desktopIpc.openSystemNotificationSettings, (event) => {
    windows.windowForSender(event.sender);
    return capabilities.notificationPermission()?.openSystemSettings() ?? Promise.resolve();
  });

  ipcMain.handle(desktopIpc.createSession, (event, rawInput: unknown) =>
    run(event, () => owners.conversation.createSession(expectCreateSessionInput(rawInput))),
  );
  ipcMain.handle(desktopIpc.startThread, (event, rawInput: unknown) => {
    const input = expectStartThreadInput(rawInput);
    if (input.attachments?.length) {
      assertComposerAttachmentPixels(input.attachments);
    }
    return run(event, () => owners.conversation.startThread(input));
  });
  ipcMain.handle(desktopIpc.getNewProjectDefaults, async (event) => {
    windows.windowForSender(event.sender);
    return { baseFolder: await owners.conversation.getNewProjectDefaultBaseFolder(os.homedir()) };
  });
  ipcMain.handle(desktopIpc.inspectNewProjectTarget, (event, raw: unknown) => {
    windows.windowForSender(event.sender);
    const { baseFolder, name } = expectNewProjectTargetRequest(raw);
    return inspectNewProjectTarget(baseFolder, name);
  });
  ipcMain.handle(desktopIpc.pickNewProjectBaseFolder, (event) =>
    capabilities.pickNewProjectBaseFolder(senderWindow(windows, event)),
  );
  ipcMain.handle(desktopIpc.createProject, (event, rawInput: unknown) =>
    run(event, () => owners.conversation.createProject(expectCreateProjectInput(rawInput))),
  );
  ipcMain.handle(desktopIpc.forkThread, (event, rawInput: unknown) =>
    run(event, () => owners.conversation.forkThread(expectForkThreadInput(rawInput))),
  );
  ipcMain.handle(desktopIpc.sendChildThreadFollowUp, (event, rawInput: unknown) =>
    run(event, () =>
      owners.orchestration.sendChildThreadFollowUp(expectSendChildThreadFollowUpInput(rawInput)),
    ),
  );
  ipcMain.handle(desktopIpc.setChildSupervisionLoop, (event, rawInput: unknown) =>
    run(event, () =>
      owners.orchestration.setChildSupervisionLoop(expectSetChildSupervisionLoopInput(rawInput)),
    ),
  );
  ipcMain.handle(desktopIpc.createScheduledTask, (event, rawInput: unknown) =>
    run(event, () =>
      owners.scheduledTasks.createScheduledTask(expectCreateScheduledTaskInput(rawInput)),
    ),
  );
  ipcMain.handle(desktopIpc.updateScheduledTask, (event, rawId: unknown, rawPatch: unknown) =>
    run(event, () =>
      owners.scheduledTasks.updateScheduledTask(
        expectNonEmptyString(rawId, "id"),
        expectUpdateScheduledTaskInput(rawPatch),
      ),
    ),
  );
  ipcMain.handle(desktopIpc.deleteScheduledTask, (event, rawId: unknown) =>
    run(event, () => owners.scheduledTasks.deleteScheduledTask(expectNonEmptyString(rawId, "id"))),
  );
  ipcMain.handle(desktopIpc.beginScheduledTaskInterview, (event) =>
    run(event, () => owners.scheduledTasks.beginScheduledTaskInterview()),
  );
  ipcMain.handle(
    desktopIpc.openSkillInFinder,
    (event, rawWorkspaceId: unknown, rawFilePath: unknown) => {
      windows.windowForSender(event.sender);
      return openOwnedFileInFinder(
        owners.settings.getSkillFilePath(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawFilePath, "filePath"),
        ),
        expectString(rawFilePath, "filePath"),
        "skill",
      );
    },
  );
  ipcMain.handle(
    desktopIpc.openExtensionInFinder,
    (event, rawWorkspaceId: unknown, rawFilePath: unknown) => {
      windows.windowForSender(event.sender);
      return openOwnedFileInFinder(
        owners.settings.getExtensionFilePath(
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawFilePath, "filePath"),
        ),
        expectString(rawFilePath, "filePath"),
        "extension",
      );
    },
  );

  ipcMain.handle(desktopIpc.restartRuntime, (event, rawTarget: unknown) => {
    windows.windowForSender(event.sender);
    owners.conversation.restartRuntime(expectSessionTarget(rawTarget));
  });
  ipcMain.handle(desktopIpc.cancelCurrentRun, (event) => {
    const target = windows.targetForSender(event.sender);
    // A long slash command can still own the serialized action queue.
    // Stop must bypass that queue and cancel the captured target immediately.
    return immediate(event, () => owners.conversation.cancelCurrentRun(target));
  });
  ipcMain.handle(desktopIpc.pickComposerAttachments, (event) =>
    runCatchingLimits(event, async () => {
      const window = senderWindow(windows, event);
      const target = windows.targetForSender(event.sender);
      const existing = (await windows.stateForWindow(window)).composerAttachments ?? [];
      const attachments = await capabilities.pickComposerAttachments(window, existing);
      if (!attachments?.length) {
        return windows.stateForWindow(window);
      }
      assertComposerAttachmentPixels(attachments);
      return windows.runStateAction(window, () =>
        owners.conversation.addComposerAttachments(target, attachments),
      );
    }),
  );
  ipcMain.handle(desktopIpc.addComposerAttachments, (event, rawAttachments: unknown) =>
    runCatchingLimits(event, () => {
      const target = windows.targetForSender(event.sender);
      const attachments = capabilities.validateComposerAttachments(
        expectComposerAttachments(rawAttachments),
      );
      assertComposerAttachmentPixels(attachments);
      return run(event, () => owners.conversation.addComposerAttachments(target, attachments));
    }),
  );
  ipcMain.handle(desktopIpc.removeComposerAttachment, (event, rawAttachmentId: unknown) => {
    const target = windows.targetForSender(event.sender);
    return run(event, () =>
      owners.conversation.removeComposerAttachment(
        target,
        expectNonEmptyString(rawAttachmentId, "attachmentId"),
      ),
    );
  });
  ipcMain.handle(
    desktopIpc.editQueuedComposerMessage,
    (event, rawMessageId: unknown, rawCurrentDraft: unknown) => {
      const target = windows.targetForSender(event.sender);
      return run(event, () =>
        owners.conversation.editQueuedComposerMessage(
          target,
          expectNonEmptyString(rawMessageId, "messageId"),
          expectOptionalString(rawCurrentDraft, "currentDraft"),
        ),
      );
    },
  );
  ipcMain.handle(desktopIpc.cancelQueuedComposerEdit, (event) => {
    const target = windows.targetForSender(event.sender);
    return run(event, () => owners.conversation.cancelQueuedComposerEdit(target));
  });
  ipcMain.handle(desktopIpc.removeQueuedComposerMessage, (event, rawMessageId: unknown) => {
    const target = windows.targetForSender(event.sender);
    return run(event, () =>
      owners.conversation.removeQueuedComposerMessage(
        target,
        expectNonEmptyString(rawMessageId, "messageId"),
      ),
    );
  });
  ipcMain.handle(desktopIpc.steerQueuedComposerMessage, (event, rawMessageId: unknown) => {
    const target = windows.targetForSender(event.sender);
    return run(event, () =>
      owners.conversation.steerQueuedComposerMessage(
        target,
        expectNonEmptyString(rawMessageId, "messageId"),
      ),
    );
  });
  handleMainFrame(
    desktopIpc.persistComposerDraft,
    (raw) => {
      const input = expectRecord(raw, "composer draft");
      return {
        target: expectSessionTarget(input.target),
        draft: expectString(input.draft, "draft"),
      };
    },
    async ({ target, draft }, { event, window }) => {
      const state = await owners.state.getStateForView(
        windows.viewForWindow(window),
        windows.rendererId(window.webContents),
      );
      if (
        !state.workspaces.some(
          (workspace) =>
            workspace.id === target.workspaceId &&
            workspace.sessions.some((session) => session.id === target.sessionId),
        )
      ) {
        throw new Error("The draft's task is unavailable");
      }
      await windows.withComposerDraftPersistOrigin(event.sender, () =>
        owners.conversation.updateComposerDraft(target, draft),
      );
    },
  );
  handleMainFrame(
    desktopIpc.pendingComposerDraftFlushed,
    (raw) => {
      if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 1)
        throw new TypeError("requestId must be a positive integer");
      return raw;
    },
    (requestId, { contents }) => owners.composerDraftFlush.acknowledge(contents, requestId),
  );
  const composerSendOrder = new ComposerSendOrder();
  ipcMain.handle(
    desktopIpc.updateComposerDraft,
    (event, rawDraft: unknown, rawTarget: unknown, rawStamp: unknown, rawEdited: unknown) => {
      // A debounced write can arrive after the window selected another task, so it names its own.
      const target = expectSessionTarget(rawTarget);
      const stamp = expectOptionalComposerSendStamp(rawStamp);
      return run(event, () =>
        composerSendOrder.sentBeforeSend(event.sender, stamp, sessionKey(target))
          ? owners.state.getStateForView(
              windows.viewForSender(event.sender),
              windows.rendererId(event.sender),
            )
          : windows.withComposerDraftPersistOrigin(event.sender, () =>
              owners.conversation.updateComposerDraft(
                target,
                expectString(rawDraft, "composerDraft"),
                expectOptionalNonEmptyString(rawEdited, "editedMessageId"),
              ),
            ),
      );
    },
  );
  ipcMain.handle(
    desktopIpc.clearAnsweredComposerDraft,
    (event, rawTarget: unknown, rawSent: unknown) =>
      run(event, () =>
        owners.conversation.clearAnsweredComposerDraft(
          expectSessionTarget(rawTarget),
          expectSentDraft(rawSent),
        ),
      ),
  );
  ipcMain.handle(
    desktopIpc.submitComposer,
    (event, rawText: unknown, rawOptions: unknown, rawStamp: unknown) => {
      const target = windows.targetForSender(event.sender);
      const text = expectString(rawText, "text");
      const options = expectOptionalDeliverOptions(rawOptions);
      if (target)
        composerSendOrder.noteSend(
          event.sender,
          expectOptionalComposerSendStamp(rawStamp),
          sessionKey(target),
        );
      // Ordinary prompts, skills and prompt templates target a captured session and may await
      // the entire turn. Keep that wait outside the window queue so selection and other windows
      // stay usable. Local and extension commands can change selection (for example an
      // extension creating a child session), so retain their serialized sender-view context.
      const dispatch = owners.conversation.composerSubmitNeedsSenderView(target, text)
        ? run
        : immediate;
      return owners.conversation.submitComposer(target, text, options, (send) =>
        dispatch(event, send),
      );
    },
  );
  ipcMain.handle(
    desktopIpc.editFailedMessage,
    (event, rawMessageId: unknown, rawDraft: unknown) => {
      const target = windows.targetForSender(event.sender);
      return run(event, () =>
        owners.conversation.editFailedMessage(
          target,
          expectNonEmptyString(rawMessageId, "messageId"),
          expectString(rawDraft, "draft"),
        ),
      );
    },
  );
  // Card buttons carry extension-authored data, so only the app's own frame may send them.
  handleMainFrame(
    desktopIpc.runExtensionAction,
    expectExtensionActionRequest,
    async ({ target, action }, { event }) => {
      // Main may have switched threads before the renderer redrew; never act on another one.
      const requireCardThread = () => {
        const selected = windows.targetForSender(event.sender);
        if (
          selected?.workspaceId !== target.workspaceId ||
          selected.sessionId !== target.sessionId
        ) {
          throw new Error("Return to the card's thread to use its buttons");
        }
      };
      requireCardThread();
      // A switch drops the composer's debounced draft, so save it first. Outside the queue:
      // the save itself goes through it.
      const saveDraftBeforeSwitch = () =>
        owners.composerDraftFlush.flush([senderWindow(windows, event)]);
      const host: AppOperationHost = {
        workspacePath: (workspaceId) => owners.workspace.getWorkspacePath(workspaceId),
        openExternal: capabilities.openExternal,
        // Like a typed extension command, it may change selection, so it keeps the window's queue,
        // and checks the thread again once its turn in that queue comes.
        runExtensionCommand: async (sessionRef, command) => {
          await saveDraftBeforeSwitch();
          await run(event, async () => {
            requireCardThread();
            return owners.conversation.runExtensionCommand(sessionRef, command);
          });
        },
        workspaces: () => owners.workspace.getWorkspaceRecords(),
        selectThread: async (resolve) => {
          await saveDraftBeforeSwitch();
          const state = await run(event, async () => {
            requireCardThread();
            return owners.conversation.selectSession(resolve());
          });
          if (state.lastError) throw new Error(state.lastError);
        },
      };
      try {
        return (await runExtensionAction(host, target, action)) ?? null;
      } catch (error) {
        await run(event, async () =>
          owners.conversation.reportExtensionActionFailure(target, error),
        );
        return null;
      }
    },
  );

  ipcMain.handle(desktopIpc.getSessionTree, (event, rawTarget: unknown) => {
    windows.windowForSender(event.sender);
    return owners.conversation.getSessionTree(expectSessionTarget(rawTarget));
  });
  ipcMain.handle(
    desktopIpc.navigateSessionTree,
    (event, rawTarget: unknown, rawTargetId: unknown, rawOptions: unknown) => {
      const window = senderWindow(windows, event);
      const target = expectSessionTarget(rawTarget);
      const targetId = expectNonEmptyString(rawTargetId, "targetId");
      const options = expectNavigateSessionTreeOptions(rawOptions);
      return windows.runStateResultAction(window, () =>
        owners.conversation.navigateSessionTree(target, targetId, options),
      );
    },
  );

  registerWorkspaceFileIpc(windows, owners.workspace, capabilities);
  ipcMain.handle(desktopIpc.toggleWindowMaximize, (event) => {
    const window = senderWindow(windows, event);
    if (window.isMaximized()) {
      window.unmaximize();
    } else {
      window.maximize();
    }
  });
  ipcMain.on(desktopIpc.minimizeWindow, (event) => {
    senderWindow(windows, event).minimize();
  });
  ipcMain.on(desktopIpc.closeWindow, (event) => {
    senderWindow(windows, event).close();
  });
}

function registerTerminalIpc(windows: WindowOwner, capabilities: DesktopIpcCapabilities): void {
  ipcMain.handle(
    desktopIpc.terminalEnsurePanel,
    (event, rawWorkspaceId: unknown, rawScopeId: unknown, rawSize: unknown) =>
      capabilities
        .terminal()
        .ensurePanel(
          windows.windowForSender(event.sender).webContents,
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawScopeId, "terminalScopeId"),
          expectTerminalSize(rawSize),
        ),
  );
  ipcMain.handle(
    desktopIpc.terminalCreateSession,
    (event, rawWorkspaceId: unknown, rawScopeId: unknown, rawSize: unknown) =>
      capabilities
        .terminal()
        .createSession(
          windows.windowForSender(event.sender).webContents,
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawScopeId, "terminalScopeId"),
          expectTerminalSize(rawSize),
        ),
  );
  ipcMain.handle(
    desktopIpc.terminalSetActiveSession,
    (event, rawWorkspaceId: unknown, rawScopeId: unknown, rawTerminalId: unknown) =>
      capabilities
        .terminal()
        .setActiveSession(
          windows.windowForSender(event.sender).webContents,
          expectNonEmptyString(rawWorkspaceId, "workspaceId"),
          expectNonEmptyString(rawScopeId, "terminalScopeId"),
          expectNonEmptyString(rawTerminalId, "terminalId"),
        ),
  );
  ipcMain.handle(desktopIpc.terminalWrite, (event, rawTerminalId: unknown, rawData: unknown) => {
    capabilities
      .optionalTerminal()
      ?.write(
        windows.windowForSender(event.sender).webContents,
        expectNonEmptyString(rawTerminalId, "terminalId"),
        expectString(rawData, "data"),
      );
  });
  ipcMain.handle(desktopIpc.terminalResize, (event, rawTerminalId: unknown, rawSize: unknown) => {
    capabilities
      .optionalTerminal()
      ?.resize(
        windows.windowForSender(event.sender).webContents,
        expectNonEmptyString(rawTerminalId, "terminalId"),
        expectTerminalSize(rawSize),
      );
  });
  ipcMain.handle(
    desktopIpc.terminalRestartSession,
    (event, rawTerminalId: unknown, rawSize: unknown) =>
      capabilities
        .terminal()
        .restart(
          windows.windowForSender(event.sender).webContents,
          expectNonEmptyString(rawTerminalId, "terminalId"),
          expectTerminalSize(rawSize),
        ),
  );
  ipcMain.handle(desktopIpc.terminalCloseSession, (event, rawTerminalId: unknown) =>
    capabilities
      .terminal()
      .close(
        windows.windowForSender(event.sender).webContents,
        expectNonEmptyString(rawTerminalId, "terminalId"),
      ),
  );
  ipcMain.handle(
    desktopIpc.terminalSetTitle,
    (event, rawTerminalId: unknown, rawTitle: unknown) => {
      capabilities
        .optionalTerminal()
        ?.setTitle(
          windows.windowForSender(event.sender).webContents,
          expectNonEmptyString(rawTerminalId, "terminalId"),
          expectString(rawTitle, "title"),
        );
    },
  );
  ipcMain.on(desktopIpc.terminalSetFocused, (event, rawFocused: unknown) => {
    const window = windows.windowForSender(event.sender);
    capabilities.setTerminalFocused(window.webContents.id, expectBoolean(rawFocused, "focused"));
  });
  ipcMain.on(desktopIpc.sidePanelSetFocused, (event, rawFocused: unknown) => {
    const window = windows.windowForSender(event.sender);
    capabilities.setSidePanelFocused(window.webContents.id, expectBoolean(rawFocused, "focused"));
  });
}

function registerWorkspaceFileIpc(
  windows: WindowOwner,
  workspace: WorkspaceOwner,
  capabilities: DesktopIpcCapabilities,
): void {
  ipcMain.handle(
    desktopIpc.listWorkspaceFiles,
    async (event, rawWorkspaceId: unknown, rawOptions: unknown) => {
      windows.windowForSender(event.sender);
      const workspacePath = workspace.getWorkspacePath(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
      );
      if (!workspacePath) {
        return [];
      }
      const options = expectWorkspaceFileListOptions(rawOptions);
      return capabilities.listWorkspaceFiles(workspacePath, options);
    },
  );
  ipcMain.handle(
    desktopIpc.readWorkspaceFile,
    async (event, rawWorkspaceId: unknown, rawFilePath: unknown) => {
      windows.windowForSender(event.sender);
      const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
      const workspacePath = workspace.getWorkspacePath(workspaceId);
      if (!workspacePath) {
        throw new Error(`Unknown workspace: ${workspaceId}`);
      }
      return capabilities.readWorkspaceFile(workspacePath, expectString(rawFilePath, "filePath"));
    },
  );
  ipcMain.handle(
    desktopIpc.revealWorkspaceFile,
    async (event, rawWorkspaceId: unknown, rawFilePath: unknown) => {
      windows.windowForSender(event.sender);
      const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
      const workspacePath = workspace.getWorkspacePath(workspaceId);
      if (!workspacePath) {
        throw new Error(`Unknown workspace: ${workspaceId}`);
      }
      await capabilities.revealWorkspaceFile(workspacePath, expectString(rawFilePath, "filePath"));
    },
  );
  ipcMain.handle(desktopIpc.getChangedFiles, async (event, rawWorkspaceId: unknown) => {
    windows.windowForSender(event.sender);
    const workspacePath = workspace.getWorkspacePath(
      expectNonEmptyString(rawWorkspaceId, "workspaceId"),
    );
    if (!workspacePath) {
      return {
        state: "unavailable",
        error: {
          code: "workspace-unavailable",
          message: "Changed files are unavailable because this workspace could not be found.",
        },
      } satisfies ChangedFilesResult;
    }
    return capabilities.getChangedFiles(workspacePath);
  });
  ipcMain.handle(
    desktopIpc.getFileDiff,
    async (event, rawWorkspaceId: unknown, rawFilePath: unknown) => {
      windows.windowForSender(event.sender);
      const workspacePath = workspace.getWorkspacePath(
        expectNonEmptyString(rawWorkspaceId, "workspaceId"),
      );
      return workspacePath
        ? capabilities.getFileDiff(workspacePath, expectString(rawFilePath, "filePath"))
        : "";
    },
  );
  ipcMain.handle(
    desktopIpc.stageFile,
    async (event, rawWorkspaceId: unknown, rawFilePath: unknown, rawStagingSourcePath: unknown) => {
      windows.windowForSender(event.sender);
      const workspaceId = expectNonEmptyString(rawWorkspaceId, "workspaceId");
      const workspacePath = workspace.getWorkspacePath(workspaceId);
      if (!workspacePath) {
        throw new Error(`Unknown workspace: ${workspaceId}`);
      }
      await capabilities.stageFile(workspacePath, expectString(rawFilePath, "filePath"), {
        sourcePath: expectOptionalString(rawStagingSourcePath, "stagingSourcePath"),
      });
    },
  );
}

async function openOwnedFileInFinder(
  resolvedPath: string | undefined,
  requestedPath: string,
  kind: "skill" | "extension",
): Promise<void> {
  if (!resolvedPath) {
    throw new Error(`Unknown ${kind}: ${requestedPath}`);
  }
  await shell.openPath(path.dirname(resolvedPath));
}
