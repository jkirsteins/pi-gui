import type { DesktopSubmitOptions } from "../contracts/ipc";
import type { BillingType } from "@pi-gui/session-driver/billing";
import type { PickerKind } from "../contracts/extension-flags";
import type {
  ExtensionViewOpenFile,
  DesktopExtensionViewInfo,
  OpenExtensionViewInput,
  ExtensionViewConnection,
  ExtensionViewMessage,
  ExtensionViewCatalogChange,
} from "../contracts/extension-views";
import type {
  BacklogChange,
  BacklogRepository,
  BacklogResult,
  BacklogTaskFull,
  BacklogTaskList,
} from "../contracts/backlog";
import type {
  ProjectScriptCatalog,
  ScriptRunOutputChunk,
  ScriptRunOutputSnapshot,
} from "../contracts/project-runs";
import { contextBridge, ipcRenderer, webUtils } from "electron";

const composerSendPage = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
let composerSendOrder = 0;
const composerSendStamp = () => ({ page: composerSendPage, order: ++composerSendOrder });
import { PRELOAD_DEV_RELOAD_MARKER } from "./dev-reload-preload-probe";
import { installPreloadLagProbe } from "./diagnostics/lag-probe-preload";
import { RENDER_COUNTS_ARGUMENT } from "../contracts/render-counts";
import {
  createDesktopCommandSubscription,
  desktopIpc,
  drawWindowControlsArgument,
  type PiDesktopApi,
  type CustomProviderConfig,
  type CustomProviderProbeInput,
  type CustomProviderProbeResult,
  type ClaudeCodeStatus,
  type McpCardActionRequest,
  type McpRefreshMode,
  type McpServerScope,
  type McpServersSnapshot,
  type McpWorkspaceStatus,
  type NewMcpServerInput,
  type PupSkillsStatus,
  type ChangedFilesResult,
  type DesktopNotificationPermissionStatus,
  type WorkspaceFilePreview,
  type PiDesktopCommand,
  type PiDesktopStateListener,
  type PiDesktopStatePush,
  type PiDesktopSelectedTranscriptListener,
  type BaseSyncStatus,
  type TerminalDataEvent,
  type TerminalErrorEvent,
  type TerminalExitEvent,
  type TerminalPanelSnapshot,
  type TerminalSize,
} from "../contracts/ipc";
import type { ExtensionActionEffect, ExtensionActionRequest } from "../contracts/extension-actions";
import type { ClipboardImageRead } from "../contracts/composer-attachments";
import type { DesktopEditorList } from "../contracts/editors";
import type { PromptRefineResult } from "../contracts/prompt-refine";
import type { IntentOfThread } from "../contracts/thread-intent";
import type { SaveTaskWorkbenchTemplateInput, TaskWorkbenchTemplate } from "../contracts/workbench";
import type {
  TurnChangesInput,
  TurnChangesResult,
  GetReviewInput,
  TaskChangesInput,
  TaskChangesResult,
  ReviewResult,
  ReviewFileInput,
  ReviewFileResult,
  SetReviewFileReviewedInput,
  SetReviewFileReviewedResult,
  ChangeReviewFileStageInput,
  ChangeReviewFileStageResult,
} from "../contracts/review";
import type { SessionRef } from "@pi-gui/session-driver/types";
import type {
  LeadDecisionPick,
  LeadDecisionType,
  LeadDecisionValue,
} from "../contracts/lead-decisions";
import type {
  NavigateSessionTreeOptions,
  NavigateSessionTreeResult,
  SessionTreeSnapshot,
} from "@pi-gui/session-driver/types";
import type { HostUiResponse } from "@pi-gui/session-driver";
import type { RuntimeSettingsSnapshot } from "@pi-gui/session-driver/runtime-types";
import type {
  AppView,
  ComposerAttachment,
  CreateSessionInput,
  DesktopAppState,
  PhonePairingCode,
  ForkThreadInput,
  NotificationPreferences,
  TurnSlotSettings,
  RemoveWorktreeInput,
  SendChildThreadFollowUpInput,
  SetChildSupervisionLoopInput,
  SelectedTranscriptRecord,
  SessionExtensionUiUpdate,
  StartThreadInput,
  NewProjectTarget,
  CreateProjectInput,
  ThemePresetId,
  ThreadGrouping,
  WorkspaceSessionTarget,
  CreateScheduledTaskInput,
  UpdateScheduledTaskInput,
} from "../contracts/desktop-state";

const devReloadMarkersEnabled = process.env.PI_APP_DEV_RELOAD_MARKERS === "1";

function resolveDevReloadMarkers() {
  if (!devReloadMarkersEnabled) {
    return undefined;
  }

  return {
    preload: PRELOAD_DEV_RELOAD_MARKER,
  };
}

const devReloadMarkers = resolveDevReloadMarkers();

if (devReloadMarkers) {
  contextBridge.exposeInMainWorld("__piDevReloadHost", devReloadMarkers);
}

const lagProbe = installPreloadLagProbe(ipcRenderer, process.argv, {
  batch: desktopIpc.lagProbeBatch,
  stateRequest: desktopIpc.stateRequest,
  stateChanged: desktopIpc.stateChanged,
  selectedTranscriptRequest: desktopIpc.selectedTranscriptRequest,
  selectedTranscriptChanged: desktopIpc.selectedTranscriptChanged,
});

function subscribeIpc<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const pendingDraftFlushHandlers = new Set<() => Promise<void>>();
ipcRenderer.on(desktopIpc.flushPendingComposerDraft, (_event, requestId: number) => {
  // Always acknowledge, even with no handler, so main never waits out its bound needlessly.
  void Promise.allSettled([...pendingDraftFlushHandlers].map((handler) => handler()))
    .then(() => ipcRenderer.invoke(desktopIpc.pendingComposerDraftFlushed, requestId))
    .catch((error: unknown) => {
      console.error("[preload] pending draft flush acknowledgement failed", error);
    });
});

const appCommands = createDesktopCommandSubscription();
ipcRenderer.on(desktopIpc.appCommand, (_event, command: PiDesktopCommand) => {
  appCommands.deliver(command);
});

contextBridge.exposeInMainWorld("piApp", {
  ...(lagProbe ? { lagProbe } : {}),
  platform: process.platform,
  drawsWindowControls: process.argv.includes(drawWindowControlsArgument),
  ...(process.argv.includes(RENDER_COUNTS_ARGUMENT) ? { renderCounts: true } : {}),
  versions: process.versions,
  ping: () => ipcRenderer.invoke(desktopIpc.ping) as Promise<string>,
  getPupSkillsStatus: () =>
    ipcRenderer.invoke(desktopIpc.getPupSkillsStatus) as Promise<PupSkillsStatus>,
  getState: () => ipcRenderer.invoke(desktopIpc.stateRequest) as Promise<DesktopAppState>,
  getTaskWorkbenchTemplate: (target: SessionRef) =>
    ipcRenderer.invoke(
      desktopIpc.getTaskWorkbenchTemplate,
      target,
    ) as Promise<TaskWorkbenchTemplate | null>,
  saveTaskWorkbenchTemplate: (input: SaveTaskWorkbenchTemplateInput) =>
    ipcRenderer.invoke(desktopIpc.saveTaskWorkbenchTemplate, input) as Promise<void>,
  getThreadIntent: (target: SessionRef) =>
    ipcRenderer.invoke(desktopIpc.getThreadIntent, target) as Promise<IntentOfThread>,
  listExtensionViews: (target: SessionRef) =>
    ipcRenderer.invoke(desktopIpc.listExtensionViews, target) as Promise<
      readonly DesktopExtensionViewInfo[]
    >,
  openExtensionView: (input: OpenExtensionViewInput) =>
    ipcRenderer.invoke(desktopIpc.openExtensionView, input) as Promise<ExtensionViewConnection>,
  sendExtensionViewMessage: (input: ExtensionViewMessage) =>
    ipcRenderer.invoke(desktopIpc.sendExtensionViewMessage, input) as Promise<void>,
  closeExtensionView: (connectionId: string) =>
    ipcRenderer.invoke(desktopIpc.closeExtensionView, connectionId) as Promise<void>,
  onExtensionViewMessage: (listener: (event: ExtensionViewMessage) => void) =>
    subscribeIpc(desktopIpc.extensionViewMessage, listener),
  onExtensionViewCatalogChanged: (listener: (event: ExtensionViewCatalogChange) => void) =>
    subscribeIpc(desktopIpc.extensionViewCatalogChanged, listener),
  onExtensionViewOpenFile: (listener: (event: ExtensionViewOpenFile) => void) =>
    subscribeIpc(desktopIpc.extensionViewOpenFile, listener),
  runExtensionAction: (request: ExtensionActionRequest) =>
    ipcRenderer.invoke(
      desktopIpc.runExtensionAction,
      request,
    ) as Promise<ExtensionActionEffect | null>,
  getTurnChanges: (input: TurnChangesInput) =>
    ipcRenderer.invoke(desktopIpc.getTurnChanges, input) as Promise<TurnChangesResult>,
  listBacklogRepositories: (input: { readonly counts: boolean }) =>
    ipcRenderer.invoke(desktopIpc.listBacklogRepositories, input) as Promise<BacklogRepository[]>,
  getBacklogTasks: (input: { readonly repositoryId: string }) =>
    ipcRenderer.invoke(desktopIpc.getBacklogTasks, input) as Promise<
      BacklogResult<BacklogTaskList>
    >,
  getBacklogTask: (input: { readonly repositoryId: string; readonly taskId: string }) =>
    ipcRenderer.invoke(desktopIpc.getBacklogTask, input) as Promise<BacklogResult<BacklogTaskFull>>,
  watchBacklog: (input: { readonly repositoryId: string | null }) =>
    ipcRenderer.invoke(desktopIpc.watchBacklog, input) as Promise<void>,
  onBacklogChanged: (listener: (event: BacklogChange) => void) =>
    subscribeIpc(desktopIpc.backlogChanged, listener),
  getTaskChanges: (input: TaskChangesInput) =>
    ipcRenderer.invoke(desktopIpc.getTaskChanges, input) as Promise<TaskChangesResult>,
  getReview: (input: GetReviewInput) =>
    ipcRenderer.invoke(desktopIpc.getReview, input) as Promise<ReviewResult>,
  getReviewFile: (input: ReviewFileInput) =>
    ipcRenderer.invoke(desktopIpc.getReviewFile, input) as Promise<ReviewFileResult>,
  setReviewFileReviewed: (input: SetReviewFileReviewedInput) =>
    ipcRenderer.invoke(
      desktopIpc.setReviewFileReviewed,
      input,
    ) as Promise<SetReviewFileReviewedResult>,
  changeReviewFileStage: (input: ChangeReviewFileStageInput) =>
    ipcRenderer.invoke(
      desktopIpc.changeReviewFileStage,
      input,
    ) as Promise<ChangeReviewFileStageResult>,
  onStateChanged: (listener: PiDesktopStateListener) => {
    const handle = (_event: Electron.IpcRendererEvent, push: PiDesktopStatePush) => {
      listener(push);
    };
    ipcRenderer.on(desktopIpc.stateChanged, handle);
    return () => {
      ipcRenderer.removeListener(desktopIpc.stateChanged, handle);
    };
  },
  resendState: (afterSeq: number) => ipcRenderer.send(desktopIpc.stateResend, afterSeq),
  getSelectedTranscript: () =>
    ipcRenderer.invoke(
      desktopIpc.selectedTranscriptRequest,
    ) as Promise<SelectedTranscriptRecord | null>,
  onSelectedTranscriptChanged: (listener: PiDesktopSelectedTranscriptListener) => {
    const handle = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<PiDesktopSelectedTranscriptListener>[0],
    ) => {
      listener(payload);
    };
    ipcRenderer.on(desktopIpc.selectedTranscriptChanged, handle);
    return () => {
      ipcRenderer.removeListener(desktopIpc.selectedTranscriptChanged, handle);
    };
  },
  resendSelectedTranscript: () => ipcRenderer.send(desktopIpc.selectedTranscriptResend),
  onExtensionUiChanged: (listener: (update: SessionExtensionUiUpdate) => void) => {
    const handle = (_event: Electron.IpcRendererEvent, update: SessionExtensionUiUpdate) => {
      listener(update);
    };
    ipcRenderer.on(desktopIpc.extensionUiChanged, handle);
    return () => {
      ipcRenderer.removeListener(desktopIpc.extensionUiChanged, handle);
    };
  },
  onCommand: (listener: (command: PiDesktopCommand) => void) => appCommands.subscribe(listener),
  onWorkspacePicked: (listener: (workspaceId: string) => void) => {
    const handle = (_event: Electron.IpcRendererEvent, workspaceId: string) => {
      listener(workspaceId);
    };
    ipcRenderer.on(desktopIpc.workspacePicked, handle);
    return () => {
      ipcRenderer.removeListener(desktopIpc.workspacePicked, handle);
    };
  },
  onClipboardImagePasted: (listener: (result: ClipboardImageRead) => void) => {
    const handle = (_event: Electron.IpcRendererEvent, result: ClipboardImageRead) => {
      listener(result);
    };
    ipcRenderer.on(desktopIpc.clipboardImagePasted, handle);
    return () => {
      ipcRenderer.removeListener(desktopIpc.clipboardImagePasted, handle);
    };
  },
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  addWorkspacePath: (workspacePath: string) =>
    ipcRenderer.invoke(desktopIpc.addWorkspacePath, workspacePath) as Promise<DesktopAppState>,
  pickWorkspace: () => ipcRenderer.invoke(desktopIpc.pickWorkspace) as Promise<DesktopAppState>,
  selectWorkspace: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.selectWorkspace, workspaceId) as Promise<DesktopAppState>,
  renameWorkspace: (workspaceId: string, displayName: string) =>
    ipcRenderer.invoke(
      desktopIpc.renameWorkspace,
      workspaceId,
      displayName,
    ) as Promise<DesktopAppState>,
  removeWorkspace: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.removeWorkspace, workspaceId) as Promise<DesktopAppState>,
  hideWorkspaceIcon: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.hideWorkspaceIcon, workspaceId) as Promise<DesktopAppState>,
  detectWorkspaceIcon: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.detectWorkspaceIcon, workspaceId) as Promise<DesktopAppState>,
  refinePrompt: (draft: string) =>
    ipcRenderer.invoke(desktopIpc.refinePrompt, draft) as Promise<PromptRefineResult>,
  reorderWorkspaces: (workspaceOrder: readonly string[]) =>
    ipcRenderer.invoke(desktopIpc.reorderWorkspaces, workspaceOrder) as Promise<DesktopAppState>,
  reorderPinnedSessions: (pinnedSessionOrder: readonly string[]) =>
    ipcRenderer.invoke(
      desktopIpc.reorderPinnedSessions,
      pinnedSessionOrder,
    ) as Promise<DesktopAppState>,
  openWorkspaceInFinder: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.openWorkspaceInFinder, workspaceId) as Promise<void>,
  listEditors: () => ipcRenderer.invoke(desktopIpc.listEditors) as Promise<DesktopEditorList>,
  setPreferredEditor: (editorId: string) =>
    ipcRenderer.invoke(desktopIpc.setPreferredEditor, editorId) as Promise<DesktopEditorList>,
  openWorkspaceInEditor: (workspaceId: string, editorId: string) =>
    ipcRenderer.invoke(
      desktopIpc.openWorkspaceInEditor,
      workspaceId,
      editorId,
    ) as Promise<DesktopEditorList>,
  removeWorktree: (input: RemoveWorktreeInput) =>
    ipcRenderer.invoke(desktopIpc.removeWorktree, input) as Promise<DesktopAppState>,
  openSkillInFinder: (workspaceId: string, filePath: string) =>
    ipcRenderer.invoke(desktopIpc.openSkillInFinder, workspaceId, filePath) as Promise<void>,
  openExtensionInFinder: (workspaceId: string, filePath: string) =>
    ipcRenderer.invoke(desktopIpc.openExtensionInFinder, workspaceId, filePath) as Promise<void>,
  selectSession: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.selectSession, target) as Promise<DesktopAppState>,
  renameSession: (target: WorkspaceSessionTarget, title: string) =>
    ipcRenderer.invoke(desktopIpc.renameSession, target, title) as Promise<DesktopAppState>,
  archiveSession: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.archiveSession, target) as Promise<DesktopAppState>,
  unarchiveSession: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.unarchiveSession, target) as Promise<DesktopAppState>,
  markSessionRead: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.markSessionRead, target) as Promise<DesktopAppState>,
  setSessionPinned: (target: WorkspaceSessionTarget, pinned: boolean) =>
    ipcRenderer.invoke(desktopIpc.setSessionPinned, target, pinned) as Promise<DesktopAppState>,
  createSession: (input: CreateSessionInput) =>
    ipcRenderer.invoke(desktopIpc.createSession, input) as Promise<DesktopAppState>,
  startThread: (input: StartThreadInput) =>
    ipcRenderer.invoke(desktopIpc.startThread, input) as Promise<DesktopAppState>,
  getNewProjectDefaults: () =>
    ipcRenderer.invoke(desktopIpc.getNewProjectDefaults) as Promise<{
      readonly baseFolder: string;
    }>,
  inspectNewProjectTarget: (baseFolder: string, name: string) =>
    ipcRenderer.invoke(desktopIpc.inspectNewProjectTarget, {
      baseFolder,
      name,
    }) as Promise<NewProjectTarget>,
  pickNewProjectBaseFolder: () =>
    ipcRenderer.invoke(desktopIpc.pickNewProjectBaseFolder) as Promise<string | undefined>,
  createProject: (input: CreateProjectInput) =>
    ipcRenderer.invoke(desktopIpc.createProject, input) as Promise<DesktopAppState>,
  forkThread: (input: ForkThreadInput) =>
    ipcRenderer.invoke(desktopIpc.forkThread, input) as Promise<DesktopAppState>,
  sendChildThreadFollowUp: (input: SendChildThreadFollowUpInput) =>
    ipcRenderer.invoke(desktopIpc.sendChildThreadFollowUp, input) as Promise<DesktopAppState>,
  setChildSupervisionLoop: (input: SetChildSupervisionLoopInput) =>
    ipcRenderer.invoke(desktopIpc.setChildSupervisionLoop, input) as Promise<DesktopAppState>,
  createScheduledTask: (input: CreateScheduledTaskInput) =>
    ipcRenderer.invoke(desktopIpc.createScheduledTask, input) as Promise<DesktopAppState>,
  updateScheduledTask: (id: string, patch: UpdateScheduledTaskInput) =>
    ipcRenderer.invoke(desktopIpc.updateScheduledTask, id, patch) as Promise<DesktopAppState>,
  deleteScheduledTask: (id: string) =>
    ipcRenderer.invoke(desktopIpc.deleteScheduledTask, id) as Promise<DesktopAppState>,
  beginScheduledTaskInterview: () =>
    ipcRenderer.invoke(desktopIpc.beginScheduledTaskInterview) as Promise<DesktopAppState>,
  listProjectScripts: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.listProjectScripts, workspaceId) as Promise<ProjectScriptCatalog>,
  startScriptRun: (workspaceId: string, scriptId: string) =>
    ipcRenderer.invoke(
      desktopIpc.startScriptRun,
      workspaceId,
      scriptId,
    ) as Promise<DesktopAppState>,
  stopScriptRun: (runId: string) =>
    ipcRenderer.invoke(desktopIpc.stopScriptRun, runId) as Promise<DesktopAppState>,
  setScriptRunArchived: (runId: string, archived: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setScriptRunArchived,
      runId,
      archived,
    ) as Promise<DesktopAppState>,
  selectScriptRun: (runId: string) =>
    ipcRenderer.invoke(desktopIpc.selectScriptRun, runId) as Promise<DesktopAppState>,
  selectThreadStart: (startId: string) =>
    ipcRenderer.invoke(desktopIpc.selectThreadStart, startId) as Promise<DesktopAppState>,
  dismissThreadStart: (startId: string) =>
    ipcRenderer.invoke(desktopIpc.dismissThreadStart, startId) as Promise<DesktopAppState>,
  setProjectScriptPinned: (workspaceId: string, scriptId: string, pinned: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setProjectScriptPinned,
      workspaceId,
      scriptId,
      pinned,
    ) as Promise<ProjectScriptCatalog>,
  getScriptRunOutput: (runId: string) =>
    ipcRenderer.invoke(desktopIpc.getScriptRunOutput, runId) as Promise<ScriptRunOutputSnapshot>,
  onScriptRunOutput: (listener: (chunk: ScriptRunOutputChunk) => void) =>
    subscribeIpc(desktopIpc.scriptRunOutput, listener),
  cancelCurrentRun: () =>
    ipcRenderer.invoke(desktopIpc.cancelCurrentRun) as Promise<DesktopAppState>,
  restartRuntime: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.restartRuntime, target) as Promise<void>,
  setActiveView: (view: AppView) =>
    ipcRenderer.invoke(desktopIpc.setActiveView, view) as Promise<DesktopAppState>,
  setSidebarCollapsed: (collapsed: boolean) =>
    ipcRenderer.invoke(desktopIpc.setSidebarCollapsed, collapsed) as Promise<DesktopAppState>,
  setThreadGrouping: (grouping: ThreadGrouping) =>
    ipcRenderer.invoke(desktopIpc.setThreadGrouping, grouping) as Promise<DesktopAppState>,
  setWorkspaceCollapsed: (workspaceId: string, collapsed: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setWorkspaceCollapsed,
      workspaceId,
      collapsed,
    ) as Promise<DesktopAppState>,
  refreshRuntime: (workspaceId?: string) =>
    ipcRenderer.invoke(desktopIpc.refreshRuntime, workspaceId) as Promise<DesktopAppState>,
  loadWorkspaceRuntime: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.loadWorkspaceRuntime, workspaceId) as Promise<void>,
  setModelSettingsScopeMode: (mode: "app-global" | "per-repo") =>
    ipcRenderer.invoke(desktopIpc.setModelSettingsScopeMode, mode) as Promise<DesktopAppState>,
  setDefaultModel: (workspaceId: string, provider: string, modelId: string) =>
    ipcRenderer.invoke(
      desktopIpc.setDefaultModel,
      workspaceId,
      provider,
      modelId,
    ) as Promise<DesktopAppState>,
  setDefaultThinkingLevel: (
    workspaceId: string,
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ) =>
    ipcRenderer.invoke(
      desktopIpc.setDefaultThinkingLevel,
      workspaceId,
      thinkingLevel,
    ) as Promise<DesktopAppState>,
  setSessionModel: (
    workspaceId: string,
    sessionId: string,
    provider: string,
    modelId: string,
    billing?: BillingType,
  ) =>
    ipcRenderer.invoke(
      desktopIpc.setSessionModel,
      workspaceId,
      sessionId,
      provider,
      modelId,
      billing,
    ) as Promise<DesktopAppState>,
  setSessionThinkingLevel: (
    workspaceId: string,
    sessionId: string,
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ) =>
    ipcRenderer.invoke(
      desktopIpc.setSessionThinkingLevel,
      workspaceId,
      sessionId,
      thinkingLevel,
    ) as Promise<DesktopAppState>,
  setSessionDefault: (workspaceId: string, sessionId: string, picker: PickerKind) =>
    ipcRenderer.invoke(
      desktopIpc.setSessionDefault,
      workspaceId,
      sessionId,
      picker,
    ) as Promise<DesktopAppState>,
  loginProvider: (workspaceId: string, providerId: string) =>
    ipcRenderer.invoke(
      desktopIpc.loginProvider,
      workspaceId,
      providerId,
    ) as Promise<DesktopAppState>,
  logoutProvider: (workspaceId: string, providerId: string) =>
    ipcRenderer.invoke(
      desktopIpc.logoutProvider,
      workspaceId,
      providerId,
    ) as Promise<DesktopAppState>,
  setProviderApiKey: (workspaceId: string, providerId: string, apiKey: string) =>
    ipcRenderer.invoke(
      desktopIpc.setProviderApiKey,
      workspaceId,
      providerId,
      apiKey,
    ) as Promise<DesktopAppState>,
  removeProviderApiKey: (workspaceId: string, providerId: string) =>
    ipcRenderer.invoke(
      desktopIpc.removeProviderApiKey,
      workspaceId,
      providerId,
    ) as Promise<DesktopAppState>,
  listCustomProviders: () =>
    ipcRenderer.invoke(desktopIpc.listCustomProviders) as Promise<readonly CustomProviderConfig[]>,
  setCustomProvider: (workspaceId: string, config: CustomProviderConfig) =>
    ipcRenderer.invoke(
      desktopIpc.setCustomProvider,
      workspaceId,
      config,
    ) as Promise<DesktopAppState>,
  deleteCustomProvider: (workspaceId: string, providerId: string) =>
    ipcRenderer.invoke(
      desktopIpc.deleteCustomProvider,
      workspaceId,
      providerId,
    ) as Promise<DesktopAppState>,
  probeCustomProviderModels: (input: CustomProviderProbeInput) =>
    ipcRenderer.invoke(
      desktopIpc.probeCustomProviderModels,
      input,
    ) as Promise<CustomProviderProbeResult>,
  setEnableSkillCommands: (workspaceId: string, enabled: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setEnableSkillCommands,
      workspaceId,
      enabled,
    ) as Promise<DesktopAppState>,
  setScopedModelPatterns: (workspaceId: string, patterns: readonly string[]) =>
    ipcRenderer.invoke(
      desktopIpc.setScopedModelPatterns,
      workspaceId,
      patterns,
    ) as Promise<DesktopAppState>,
  setSkillEnabled: (workspaceId: string, filePath: string, enabled: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setSkillEnabled,
      workspaceId,
      filePath,
      enabled,
    ) as Promise<DesktopAppState>,
  setExtensionEnabled: (workspaceId: string, filePath: string, enabled: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setExtensionEnabled,
      workspaceId,
      filePath,
      enabled,
    ) as Promise<DesktopAppState>,
  listMcpServers: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.listMcpServers, workspaceId) as Promise<McpServersSnapshot>,
  addMcpServer: (workspaceId: string, server: NewMcpServerInput) =>
    ipcRenderer.invoke(desktopIpc.addMcpServer, workspaceId, server) as Promise<DesktopAppState>,
  removeMcpServer: (workspaceId: string, name: string) =>
    ipcRenderer.invoke(desktopIpc.removeMcpServer, workspaceId, name) as Promise<DesktopAppState>,
  setMcpServerEnabled: (
    workspaceId: string,
    scope: McpServerScope,
    name: string,
    enabled: boolean,
  ) =>
    ipcRenderer.invoke(
      desktopIpc.setMcpServerEnabled,
      workspaceId,
      scope,
      name,
      enabled,
    ) as Promise<DesktopAppState>,
  setBundledMcpServerEnabled: (workspaceId: string, name: string, enabled: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setBundledMcpServerEnabled,
      workspaceId,
      name,
      enabled,
    ) as Promise<DesktopAppState>,
  getMcpStatus: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.getMcpStatus, workspaceId) as Promise<McpWorkspaceStatus>,
  refreshMcpStatus: (workspaceId: string, mode: McpRefreshMode) =>
    ipcRenderer.invoke(
      desktopIpc.refreshMcpStatus,
      workspaceId,
      mode,
    ) as Promise<McpWorkspaceStatus>,
  signInMcpServer: (workspaceId: string, scope: McpServerScope, name: string) =>
    ipcRenderer.invoke(
      desktopIpc.signInMcpServer,
      workspaceId,
      scope,
      name,
    ) as Promise<McpWorkspaceStatus>,
  cancelMcpSignIn: (workspaceId: string, name: string) =>
    ipcRenderer.invoke(
      desktopIpc.cancelMcpSignIn,
      workspaceId,
      name,
    ) as Promise<McpWorkspaceStatus>,
  signOutMcpServer: (workspaceId: string, scope: McpServerScope, name: string) =>
    ipcRenderer.invoke(
      desktopIpc.signOutMcpServer,
      workspaceId,
      scope,
      name,
    ) as Promise<McpWorkspaceStatus>,
  onMcpStatusChanged: (listener: (status: McpWorkspaceStatus) => void) =>
    subscribeIpc(desktopIpc.mcpStatusChanged, listener),
  getClaudeCodeStatus: () =>
    ipcRenderer.invoke(desktopIpc.getClaudeCodeStatus) as Promise<ClaudeCodeStatus>,
  checkClaudeCode: () =>
    ipcRenderer.invoke(desktopIpc.checkClaudeCode) as Promise<ClaudeCodeStatus>,
  onClaudeCodeStatusChanged: (listener: (status: ClaudeCodeStatus) => void) =>
    subscribeIpc(desktopIpc.claudeCodeStatusChanged, listener),
  runMcpCardAction: (request: McpCardActionRequest) =>
    ipcRenderer.invoke(desktopIpc.runMcpCardAction, request) as Promise<void>,
  setCodemodeAlwaysOn: (workspaceId: string, alwaysOn: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.setCodemodeAlwaysOn,
      workspaceId,
      alwaysOn,
    ) as Promise<DesktopAppState>,
  respondToHostUiRequest: (workspaceId: string, sessionId: string, response: HostUiResponse) =>
    ipcRenderer.invoke(
      desktopIpc.respondToHostUiRequest,
      workspaceId,
      sessionId,
      response,
    ) as Promise<DesktopAppState>,
  answerQuestionCard: (
    workspaceId: string,
    sessionId: string,
    answer: {
      readonly requestId: string;
      readonly option?: string;
      readonly text?: string;
      readonly withAttachments?: boolean;
      readonly untilOutcome?: boolean;
      readonly messageId?: string;
    },
  ) =>
    ipcRenderer.invoke(
      desktopIpc.answerQuestionCard,
      workspaceId,
      sessionId,
      answer,
    ) as Promise<DesktopAppState>,
  setNotificationPreferences: (preferences: Partial<NotificationPreferences>) =>
    ipcRenderer.invoke(
      desktopIpc.setNotificationPreferences,
      preferences,
    ) as Promise<DesktopAppState>,
  setTurnSlotSettings: (settings: Partial<TurnSlotSettings>) =>
    ipcRenderer.invoke(desktopIpc.setTurnSlotSettings, settings) as Promise<DesktopAppState>,
  resumeThreadTurn: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.resumeThreadTurn, target) as Promise<DesktopAppState>,
  pauseThread: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.pauseThread, target) as Promise<DesktopAppState>,
  stopPausingThread: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.stopPausingThread, target) as Promise<DesktopAppState>,
  resumeThread: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.resumeThread, target) as Promise<DesktopAppState>,
  pauseAllThreads: () => ipcRenderer.invoke(desktopIpc.pauseAllThreads) as Promise<DesktopAppState>,
  resumeAllThreads: () =>
    ipcRenderer.invoke(desktopIpc.resumeAllThreads) as Promise<DesktopAppState>,
  leaveMergeQueue: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.leaveMergeQueue, target) as Promise<DesktopAppState>,
  resumeMergeLane: (laneId: string) =>
    ipcRenderer.invoke(desktopIpc.resumeMergeLane, laneId) as Promise<DesktopAppState>,
  quitNow: () => ipcRenderer.invoke(desktopIpc.quitNow) as Promise<void>,
  setIntegratedTerminalShell: (shellPath: string) =>
    ipcRenderer.invoke(
      desktopIpc.setIntegratedTerminalShell,
      shellPath,
    ) as Promise<DesktopAppState>,
  setEnableTransparency: (enabled: boolean) =>
    ipcRenderer.invoke(desktopIpc.setEnableTransparency, enabled) as Promise<DesktopAppState>,
  setQuickAnswers: (on: boolean) =>
    ipcRenderer.invoke(desktopIpc.setQuickAnswers, on) as Promise<DesktopAppState>,
  setLeadDecisionDefault: (workspaceId: string, type: LeadDecisionType, value: LeadDecisionValue) =>
    ipcRenderer.invoke(
      desktopIpc.setLeadDecisionDefault,
      workspaceId,
      type,
      value,
    ) as Promise<DesktopAppState>,
  setThreadLeadDecision: (target: SessionRef, type: LeadDecisionType, pick: LeadDecisionPick) =>
    ipcRenderer.invoke(
      desktopIpc.setThreadLeadDecision,
      target,
      type,
      pick,
    ) as Promise<DesktopAppState>,
  setPhoneAccessEnabled: (enabled: boolean) =>
    ipcRenderer.invoke(desktopIpc.setPhoneAccessEnabled, enabled) as Promise<DesktopAppState>,
  setRemoteRelayUrl: (url: string) =>
    ipcRenderer.invoke(desktopIpc.setRemoteRelayUrl, url) as Promise<DesktopAppState>,
  createPhonePairing: () =>
    ipcRenderer.invoke(desktopIpc.createPhonePairing) as Promise<PhonePairingCode>,
  cancelPhonePairing: (id: string) =>
    ipcRenderer.invoke(desktopIpc.cancelPhonePairing, id) as Promise<void>,
  confirmPhone: (key: string) => ipcRenderer.invoke(desktopIpc.confirmPhone, key) as Promise<void>,
  revokePhone: (key: string) => ipcRenderer.invoke(desktopIpc.revokePhone, key) as Promise<void>,
  setThemePresetId: (presetId: ThemePresetId) =>
    ipcRenderer.invoke(desktopIpc.setThemePresetId, presetId) as Promise<DesktopAppState>,
  ensureTerminalPanel: (
    workspaceId: string,
    terminalScopeId: string,
    size?: Partial<TerminalSize>,
  ) =>
    ipcRenderer.invoke(
      desktopIpc.terminalEnsurePanel,
      workspaceId,
      terminalScopeId,
      size,
    ) as Promise<TerminalPanelSnapshot>,
  createTerminalSession: (
    workspaceId: string,
    terminalScopeId: string,
    size?: Partial<TerminalSize>,
  ) =>
    ipcRenderer.invoke(
      desktopIpc.terminalCreateSession,
      workspaceId,
      terminalScopeId,
      size,
    ) as Promise<TerminalPanelSnapshot>,
  setActiveTerminalSession: (workspaceId: string, terminalScopeId: string, terminalId: string) =>
    ipcRenderer.invoke(
      desktopIpc.terminalSetActiveSession,
      workspaceId,
      terminalScopeId,
      terminalId,
    ) as Promise<TerminalPanelSnapshot>,
  writeTerminal: (terminalId: string, data: string) =>
    ipcRenderer.invoke(desktopIpc.terminalWrite, terminalId, data) as Promise<void>,
  resizeTerminal: (terminalId: string, size: TerminalSize) =>
    ipcRenderer.invoke(desktopIpc.terminalResize, terminalId, size) as Promise<void>,
  restartTerminalSession: (terminalId: string, size?: Partial<TerminalSize>) =>
    ipcRenderer.invoke(
      desktopIpc.terminalRestartSession,
      terminalId,
      size,
    ) as Promise<TerminalPanelSnapshot>,
  closeTerminalSession: (terminalId: string) =>
    ipcRenderer.invoke(
      desktopIpc.terminalCloseSession,
      terminalId,
    ) as Promise<TerminalPanelSnapshot | null>,
  setTerminalTitle: (terminalId: string, title: string) =>
    ipcRenderer.invoke(desktopIpc.terminalSetTitle, terminalId, title) as Promise<void>,
  setTerminalFocused: (focused: boolean) => {
    ipcRenderer.send(desktopIpc.terminalSetFocused, focused);
    return Promise.resolve();
  },
  setSidePanelFocused: (focused: boolean) => {
    ipcRenderer.send(desktopIpc.sidePanelSetFocused, focused);
    return Promise.resolve();
  },
  onTerminalData: (listener: (event: TerminalDataEvent) => void) =>
    subscribeIpc(desktopIpc.terminalData, listener),
  onTerminalExit: (listener: (event: TerminalExitEvent) => void) =>
    subscribeIpc(desktopIpc.terminalExit, listener),
  onTerminalError: (listener: (event: TerminalErrorEvent) => void) =>
    subscribeIpc(desktopIpc.terminalError, listener),
  getNotificationPermissionStatus: () =>
    ipcRenderer.invoke(
      desktopIpc.getNotificationPermissionStatus,
    ) as Promise<DesktopNotificationPermissionStatus>,
  requestNotificationPermission: () =>
    ipcRenderer.invoke(
      desktopIpc.requestNotificationPermission,
    ) as Promise<DesktopNotificationPermissionStatus>,
  openSystemNotificationSettings: () =>
    ipcRenderer.invoke(desktopIpc.openSystemNotificationSettings) as Promise<void>,
  onNotificationPermissionStatusChanged: (
    callback: (status: DesktopNotificationPermissionStatus) => void,
  ) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      status: DesktopNotificationPermissionStatus,
    ) => callback(status);
    ipcRenderer.on(desktopIpc.notificationPermissionStatusChanged, handler);
    return () => {
      ipcRenderer.removeListener(desktopIpc.notificationPermissionStatusChanged, handler);
    };
  },
  pickComposerAttachments: () =>
    ipcRenderer.invoke(desktopIpc.pickComposerAttachments) as Promise<DesktopAppState>,
  addComposerAttachments: (attachments: readonly ComposerAttachment[]) =>
    ipcRenderer.invoke(desktopIpc.addComposerAttachments, attachments) as Promise<DesktopAppState>,
  removeComposerAttachment: (attachmentId: string) =>
    ipcRenderer.invoke(
      desktopIpc.removeComposerAttachment,
      attachmentId,
    ) as Promise<DesktopAppState>,
  editQueuedComposerMessage: (messageId: string, currentDraft?: string) =>
    ipcRenderer.invoke(
      desktopIpc.editQueuedComposerMessage,
      messageId,
      currentDraft,
    ) as Promise<DesktopAppState>,
  cancelQueuedComposerEdit: () =>
    ipcRenderer.invoke(desktopIpc.cancelQueuedComposerEdit) as Promise<DesktopAppState>,
  removeQueuedComposerMessage: (messageId: string) =>
    ipcRenderer.invoke(
      desktopIpc.removeQueuedComposerMessage,
      messageId,
    ) as Promise<DesktopAppState>,
  steerQueuedComposerMessage: (messageId: string) =>
    ipcRenderer.invoke(
      desktopIpc.steerQueuedComposerMessage,
      messageId,
    ) as Promise<DesktopAppState>,
  persistComposerDraft: (input: { readonly target: SessionRef; readonly draft: string }) =>
    ipcRenderer.invoke(desktopIpc.persistComposerDraft, input) as Promise<void>,
  updateComposerDraft: (composerDraft: string, target: SessionRef, editedMessageId?: string) =>
    ipcRenderer.invoke(
      desktopIpc.updateComposerDraft,
      composerDraft,
      target,
      composerSendStamp(),
      editedMessageId,
    ) as Promise<DesktopAppState>,
  clearAnsweredComposerDraft: (target: SessionRef, sentDraft: string) =>
    ipcRenderer.invoke(
      desktopIpc.clearAnsweredComposerDraft,
      target,
      sentDraft,
    ) as Promise<DesktopAppState>,
  returnComposerDraft: (target: SessionRef, draft: string) =>
    ipcRenderer.invoke(desktopIpc.returnComposerDraft, target, draft) as Promise<DesktopAppState>,
  onPendingComposerDraftFlush: (handler: () => Promise<void>) => {
    pendingDraftFlushHandlers.add(handler);
    return () => {
      pendingDraftFlushHandlers.delete(handler);
    };
  },
  editFailedMessage: (messageId: string, draft: string) =>
    ipcRenderer.invoke(desktopIpc.editFailedMessage, messageId, draft) as Promise<DesktopAppState>,
  submitComposer: (text: string, options?: DesktopSubmitOptions) =>
    ipcRenderer.invoke(
      desktopIpc.submitComposer,
      text,
      options,
      composerSendStamp(),
    ) as Promise<DesktopAppState>,
  getSessionTree: (target: WorkspaceSessionTarget) =>
    ipcRenderer.invoke(desktopIpc.getSessionTree, target) as Promise<SessionTreeSnapshot>,
  navigateSessionTree: (
    target: WorkspaceSessionTarget,
    targetId: string,
    options?: NavigateSessionTreeOptions,
  ) =>
    ipcRenderer.invoke(desktopIpc.navigateSessionTree, target, targetId, options) as Promise<{
      readonly state: DesktopAppState;
      readonly result: NavigateSessionTreeResult;
    }>,
  getBaseSync: (workspaceId: string, fetch: boolean) =>
    ipcRenderer.invoke(
      desktopIpc.getBaseSync,
      workspaceId,
      fetch,
    ) as Promise<BaseSyncStatus | null>,
  listWorkspaceFiles: (workspaceId: string, options?: { readonly force?: boolean }) =>
    ipcRenderer.invoke(desktopIpc.listWorkspaceFiles, workspaceId, options) as Promise<string[]>,
  readWorkspaceFile: (workspaceId: string, filePath: string) =>
    ipcRenderer.invoke(
      desktopIpc.readWorkspaceFile,
      workspaceId,
      filePath,
    ) as Promise<WorkspaceFilePreview>,
  revealWorkspaceFile: (workspaceId: string, filePath: string) =>
    ipcRenderer.invoke(desktopIpc.revealWorkspaceFile, workspaceId, filePath) as Promise<void>,
  getChangedFiles: (workspaceId: string) =>
    ipcRenderer.invoke(desktopIpc.getChangedFiles, workspaceId) as Promise<ChangedFilesResult>,
  getFileDiff: (workspaceId: string, filePath: string) =>
    ipcRenderer.invoke(desktopIpc.getFileDiff, workspaceId, filePath) as Promise<string>,
  stageFile: (workspaceId: string, filePath: string, stagingSourcePath?: string) =>
    ipcRenderer.invoke(
      desktopIpc.stageFile,
      workspaceId,
      filePath,
      stagingSourcePath,
    ) as Promise<void>,
  toggleWindowMaximize: () => ipcRenderer.invoke(desktopIpc.toggleWindowMaximize) as Promise<void>,
  minimizeWindow: () => ipcRenderer.send(desktopIpc.minimizeWindow),
  closeWindow: () => ipcRenderer.send(desktopIpc.closeWindow),
  openExternal: (url: string) => ipcRenderer.invoke(desktopIpc.openExternal, url) as Promise<void>,
  getThemeMode: () =>
    ipcRenderer.invoke(desktopIpc.getThemeMode) as Promise<"system" | "light" | "dark">,
  getResolvedTheme: () =>
    ipcRenderer.invoke(desktopIpc.getResolvedTheme) as Promise<"light" | "dark">,
  setThemeMode: (mode: "system" | "light" | "dark") =>
    ipcRenderer.invoke(desktopIpc.setThemeMode, mode) as Promise<DesktopAppState>,
  onWindowFocused: (listener: () => void) => subscribeIpc(desktopIpc.windowFocused, listener),
  onThemeChanged: (callback: (theme: "light" | "dark") => void) => {
    const handler = (_event: Electron.IpcRendererEvent, theme: "light" | "dark") => callback(theme);
    ipcRenderer.on(desktopIpc.themeChanged, handler);
    return () => {
      ipcRenderer.removeListener(desktopIpc.themeChanged, handler);
    };
  },
  relaunchApplication: () => ipcRenderer.invoke(desktopIpc.relaunchApplication) as Promise<void>,
} satisfies PiDesktopApi);
