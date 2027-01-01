import type { DesktopSubmitOptions } from "../../contracts/ipc";
import type { BillingType } from "@pi-gui/session-driver/billing";
import {
  SHARED_DEFAULT_KEY,
  savedDefaultBilling,
  withDefaultBilling,
  type DefaultModelBillingRecords,
} from "./default-model-billing";
import { nextModelSetup, type ModelSetup } from "./model-setup";
import { getEffectiveModelRuntime } from "../../contracts/model-runtime";
import type { ThreadProcess } from "../../contracts/new-thread";
import { JsonCatalogStore } from "@pi-gui/catalogs/node";
import type { ProviderApiKeyStore } from "../providers/provider-api-keys";
import type { ThreadStartRecord } from "../../contracts/thread-start";
import { parseBridgeLimitNotice } from "../conversation/bridge-limit-notice";
import { ProviderLimitTracker } from "../conversation/provider-limits";
import type { ProviderLimitStatus } from "../../contracts/limit-status";
import { shareEqualRuntimeParts } from "./runtime-sharing";
import { cutOffNotice } from "../conversation/cut-off-questions";
import { workingThreadRefs } from "./working-threads";
import {
  section,
  tagMethodGroupsWhenProbed,
  tagMethodsWhenProbed,
  tagOwnMethods,
  timed,
} from "../diagnostics/lag-probe-active";
import type { DecisionPolicy, HelperSettings } from "../orchestration/orchestration-runtime";
import {
  resolvedValues,
  withDecisionDefault,
  withThreadDecision,
  type LeadDecisionPick,
  type LeadDecisionType,
  type LeadDecisionValue,
  type LeadDecisionSettings,
} from "../../contracts/lead-decisions";
import { pinnedOrder } from "../../contracts/client-core";
import { SLOW_END_OF_RUN_STEP_MS, sessionKey } from "@pi-gui/session-driver";
import type { McpWaitAction } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type {
  ExtensionFlagValues,
  SessionSchemaInfo,
  SlowEndOfRunStep,
} from "@pi-gui/session-driver";
import type { BrowserWindow } from "electron";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { recordActionError } from "./action-error-scope";
import { readFile, realpath, stat, statfs } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import {
  applyHostUiRequestToExtensionUiState,
  type BundledMcpServer,
  type BundledMcpServerState,
  readBundledMcpStatus,
  signInBundledMcpServer,
  signOutBundledMcpServer,
  type GenerateThreadTitleOptions,
  type PickWorkspaceIconOptions,
  isExtensionUiDialogRequest,
  type McpCliResult,
  findBuiltinExtension,
  generateThreadTitle,
  pickWorkspaceIcon,
  refinePrompt,
  summarizeThreadActivity,
  SECURE_API_KEY_PROVIDER_IDS,
  type SharedMcpServer,
  type SharedMcpServerRequest,
  type SharedMcpServersLost,
  savedMessageIds,
} from "@pi-gui/pi-sdk-driver";
import { createCatalogHostHandlers, type HostHandler } from "@pi-gui/pi-sdk-driver/process";
import { builtinIdentities } from "../runtime/builtin-identities";
import { RuntimeDriver } from "../runtime/runtime-driver";
import { describeStoreError } from "./describe-store-error";
import {
  RuntimeRouter,
  type RuntimeProcessInfo,
  type RuntimeRouterOptions,
  type RouterClock,
} from "../runtime/runtime-families";
import type { SessionCatalogEntry } from "@pi-gui/catalogs";
import {
  resolveSelectedSessionIdFromCatalog,
  startupSelection,
} from "../workspace/startup-selection";
import type {
  NavigateSessionTreeOptions,
  NavigateSessionTreeResult,
  SessionTreeSnapshot,
} from "@pi-gui/session-driver/types";
import type {
  CreateSessionOptions,
  HostUiResponse,
  SessionConfig,
  SessionUsageSnapshot,
  SessionDriverEvent,
  SessionQueuedMessage,
  SessionRef,
  SessionSnapshot,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import type {
  ModelSettingsSnapshot,
  RuntimeCommandRecord,
  RuntimeLoginCallbacks,
  RuntimeSettingsSnapshot,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import {
  type AppView,
  childThreadLinksOf,
  type ComposerAttachment,
  type ComposerDraftSyncSource,
  type ExtensionCommandCompatibilityRecord,
  type ModelSettingsScopeMode,
  createEmptyDesktopAppState,
  type CreateProjectInput,
  type CreateSessionInput,
  type DesktopAppState,
  type DesktopAppViewState,
  type ForkThreadInput,
  type NotificationPreferences,
  type OrchestrationChildThread,
  type QueuedComposerMessage,
  type PhoneAccessState,
  type PhoneAccessStatus,
  type RemoveWorktreeInput,
  DEFAULT_REMOTE_RELAY_URL,
  type SendChildThreadFollowUpInput,
  type SetChildSupervisionLoopInput,
  type SelectedTranscriptRecord,
  type SessionExtensionDialogRecord,
  type SessionExtensionNoticeRecord,
  type SessionExtensionUiUpdate,
  type StartThreadInput,
  type StartupDiagnostic,
  type ThemeMode,
  type ThemePresetId,
  type ThreadGrouping,
  type TranscriptMessage,
  type TurnSlotSettings,
  type WorkspaceRecord,
  type WorkspaceSessionTarget,
  isThemeMode,
  isThemePresetId,
  validateTurnSlotSettings,
  type CreateScheduledTaskInput,
  type ScheduledTaskRecord,
  type UpdateScheduledTaskInput,
  type DesktopMcpWait,
} from "../../contracts/desktop-state";
import type { PromptRefineResult } from "../../contracts/prompt-refine";
import type { PullRequestRecord } from "../../contracts/pull-requests";
import {
  applyTimelineEvent,
  appendAssistantDelta,
  clearActiveAssistantMessage,
  timelineFromDriverTranscript,
} from "../conversation/app-store-timeline";
import {
  applySessionEventState,
  statusOfEvent,
  withLiveSessionStatus,
  updateSessionRecord,
  withArchivedSessions,
} from "../conversation/app-store-session-state";
import { StreamingUiPublisher } from "../conversation/streaming-ui-publisher";
import type { RefreshStateOptions } from "./refresh-state-options";
import type {
  LegacyPersistedUiState,
  PersistedUiState,
} from "../persistence/app-store-persistence";
import {
  attachmentsToSave,
  ATTACHMENTS_GONE_REASON,
  CLOSED_BEFORE_SENT_REASON,
  dropUnsent,
  failedMessagesOf,
  findUnsent,
  markTaken,
  toSavedUnsent,
} from "../conversation/unsent-messages";
import { AttachmentStore } from "../persistence/attachment-store";
import { UiStatePersistence } from "../persistence/ui-state-persistence";
import { decodeWithElectron } from "../workspace/workspace-icons/electron-raster";
import { PullRequestOwner } from "../pull-requests/pull-request-owner";
import { readBranchLabel } from "../project-runs/branch-label";
import { discoverProjectScripts } from "../project-runs/script-discovery";
import { ScriptRunOwner } from "../project-runs/script-run-owner";
import { resolveTerminalShell } from "../platform/terminal-service";
import type {
  ProjectScriptCatalog,
  ScriptRunOutputChunk,
  ScriptRunOutputSnapshot,
  ScriptRunRecord,
} from "../../contracts/project-runs";
import { pullRequestUnits } from "../pull-requests/units";
import { WorkspaceIconOwner } from "../workspace/workspace-icons/owner";
import { bundledMcpServerTarget, mcpNamespace } from "../mcp/bundled-mcp-servers";
import {
  type PendingRuntimeCommandExecution,
  getLearnedCommandCompatibility,
  pruneCompatibilityForRuntimeSnapshot,
  recordLearnedCommandCompatibility,
  restoreCompatibilityByWorkspace,
  serializeCompatibilityByWorkspace,
} from "../conversation/extension-command-compatibility";
import {
  buildWorktreeRecords,
  buildWorkspaceRecords,
  isHiddenRemovedWorktree,
  cloneComposerAttachment,
  cloneComposerAttachments,
  copyStateSharingChildren,
  latestSessionActivityAt,
  mergeQueuedComposerMessages,
  mapToRecord,
  orchestrationStateView,
  previewFromTranscript,
  toSessionQueuedMessages,
  toSessionRef,
  transcriptForWindow,
  transcriptImageResponse,
} from "./app-store-utils";
import type {
  CustomProviderConfig,
  McpCardAction,
  McpServerScope,
  McpWorkspaceStatus,
  McpServersSnapshot,
  NewMcpServerInput,
} from "../../contracts/ipc";
import {
  pendingQuestion,
  quickAnswerProgressText,
  splitDialogsOnLeave,
} from "../../contracts/question-dialogs";
import { resolveRepoWorkspaceId } from "../../contracts/workspace-roots";
import { decodeTaskWorkbenchTemplate, type TaskWorkbenchTemplate } from "../../contracts/workbench";
import { composerImageSavedSkipMessage } from "../../contracts/composer-attachments";
import { extensionToolLabels } from "../../contracts/tool-labels";
import { quarantinePersistedComposerAttachments } from "../ipc/composer-attachment-pixels";
import {
  SessionStateMap,
  type QueuedComposerEditState,
  type SessionError,
} from "../conversation/session-state-map";
import {
  createEmptyExtensionUiState,
  serializeExtensionUiState,
} from "../conversation/session-state-map";
import {
  EXTENSION_NOTICE_TIMEOUT_MS,
  appendExtensionNotice,
  extensionNoticeFromRequest,
  extensionNoticeTimerId,
  removeExtensionNotice,
} from "../extensions/extension-notices";
import { parseMcpAttentionWarning } from "../mcp/mcp-attention-warning";
import type {
  BundledMcpHost,
  McpSignInResult,
  McpStatusHost,
  McpStatusOwner,
} from "../mcp/mcp-status-owner";
import { McpThreadCards, type McpCardAnchor } from "../mcp/mcp-thread-cards";
import { appWorktreeRootMatcher } from "../platform/worktrees/app-worktree-roots";
import { GitWorktreeManager } from "../platform/worktrees/worktree-manager";
import { WorktreeTracker, type TrackedWorktree } from "../platform/worktrees/worktree-tracking";
import { defaultNewProjectBaseFolder } from "../workspace/new-project";
import { createWorkspaceOwner, type WorkspaceOwner } from "../workspace/app-store-workspace";
import { ClosingTurns, closingLimitMs } from "../workspace/closing-turn";
import { recordedStages, taskReportText, type TaskReport } from "../../contracts/task-report";
import { TaskReportStore } from "../platform/worktrees/task-reports";
import { ArchivePendingMarks } from "./archive-pending";
import {
  type ArchiveFamilyState,
  archiveOrderUnder,
  descendantThreads,
  selectionAfterArchive,
  workflowTreeOf,
} from "../../contracts/archive-family";
import { picksOf, withPick, type PickerKind } from "../../contracts/extension-flags";
import {
  roleOf,
  roleStartModel,
  threadDefault,
  type ThreadDefault,
} from "../orchestration/thread-default";
import { resolveExtensionFlags, type ResolvedExtensionFlags } from "../workspace/extension-flags";
import {
  createConversationOwner,
  type ConversationOwner,
} from "../conversation/app-store-composer";
import { CardClaims } from "../conversation/card-claims";
import { ThreadActivityOwner } from "../conversation/thread-activity-owner";
import { type CardAnswerResult, type PhoneCardAnswer } from "../remote/phone-commands";
import { createPhoneCreateHost, type PhoneCreateHost } from "../remote/phone-start";
import {
  flagsForOpening,
  LIFECYCLE_BUILTIN,
  startedByFlag,
  workflowLeadFlag,
} from "../orchestration/child-parent-flag";
import { splitStageTitle } from "../../contracts/stage-title";
import { nodeExec } from "../../../../plugins/lifecycle/src/exec";
import { PROGRESS_REFRESH_MS } from "../../../../plugins/lifecycle/src/progress";
import { taskLeadOf, workflowLeadOf } from "../../contracts/task-threads";
import { cardRoute, decidesPlanChanges } from "../../contracts/workflow-cards";
import * as orchestration from "../orchestration/app-store-orchestration";
import { workerRoleOfChild } from "../orchestration/worker-role";
import {
  createOrchestrationOwner,
  type OrchestrationOwner,
} from "../orchestration/app-store-orchestration";
import {
  createScheduledTaskOwner,
  isScheduledTaskInFlight,
  withoutTasksOfArchivedThreads,
  type ScheduledTaskOwner,
} from "../scheduled-tasks/app-store-scheduled-tasks";
import {
  type PlanChange,
  type PlanChangeResult,
  type WorkflowRecord,
  type WorkflowView,
} from "../../contracts/workflows";
import {
  createWorkflowOwner,
  type AnswerDecision,
  type AnswerResult,
  type PutResult,
  type UserQuestion,
} from "../workflows/app-store-workflows";
import { ThreadPauseOwner, type ThreadPauseView } from "../thread-pause/pause-owner";
import { isTopLevel, subThreadKeys, type PauseTopology } from "../thread-pause/pause-tree";
import { ThreadPauseStore } from "../thread-pause/pause-store";
import { TASK_PROGRESS_EXEC_TIMEOUT_MS, TaskProgressOwner } from "../workflows/task-progress-owner";
import { TaskStorageOwner } from "../platform/worktrees/task-storage-owner";
import { readFolderTotal } from "../platform/worktrees/folder-totals";
import { scratchDirOf } from "../../../../plugins/lifecycle/src/scratch";
import { formatDiskSize, HEAVY_TASK_BYTES } from "../../contracts/disk-size";
import {
  EMPTY_TASK_STORAGE,
  taskStorageView,
  type TaskStorageView,
} from "../../contracts/task-storage";
import { stopTree } from "../thread-pause/tree-stop";
import { readWorkflowsFile, writeWorkflowsFile } from "../workflows/workflow-store";
import { runGh } from "../merge-queue/gh-runner";
import { readState } from "../../../../plugins/lifecycle/src/state";
import { lastOwnWrite } from "../orchestration/last-own-write";
import { createSilenceWatch, type WatchedWork } from "../orchestration/silence-watch";
import { readSilenceFile, writeSilenceFile } from "../orchestration/silence-watch-store";
import { readCheckRetries } from "../../../../plugins/lifecycle/src/check-retries";
import { createMergeQueueOwner, type MergeQueueOwner } from "../merge-queue/merge-queue-owner";
import { readMergeQueueFile, writeMergeQueueFile } from "../merge-queue/merge-queue-store";
import { cpus, loadavg } from "node:os";
import { DiskMonitor, type DiskLevel } from "../turn-gate/disk-monitor";
import { LoadMonitor } from "../turn-gate/load-monitor";
import { isLowPriorityBrief, TurnGate, type TurnGateFacts } from "../turn-gate/turn-gate";
import { outsideActionQueue } from "./slow-step";
import { earliestScheduledWakeAt } from "../scheduled-tasks/scheduled-task-schedule";
import {
  readScheduledTasksFile,
  writeScheduledTasksFile,
} from "../scheduled-tasks/scheduled-task-store";
import {
  isSessionActivelyViewed,
  isSessionVisibleInWindow,
} from "../conversation/session-visibility";

type StateListener = (state: DesktopAppState) => void;
type SelectedTranscriptListener = (payload: SelectedTranscriptRecord | null) => void;
type SessionEventListener = (
  event: SessionDriverEvent,
  state: DesktopAppState,
) => void | Promise<void>;
type ExtensionUiDialogRequest = Extract<
  SessionDriverEvent,
  { type: "hostUiRequest" }
>["request"] & {
  readonly requestId: string;
  readonly timeoutMs?: number;
};
export interface DesktopRuntimeOptions {
  readonly spawn: RuntimeRouterOptions["spawn"];
  /** Main's answers to calls from the runtime, besides the catalog's. */
  readonly hostHandlers: Readonly<Record<string, HostHandler>>;
  readonly claudeBridgeBundled: boolean;
  readonly clock?: RouterClock;
  readonly onProcessLost?: (refs: readonly SessionRef[]) => void;
}

export interface DesktopAppStoreOptions {
  readonly userDataDir: string;
  /** The Anthropic and OpenAI API keys in secure storage, loaded before the store starts. */
  readonly providerApiKeys: ProviderApiKeyStore;
  readonly initialWorkspacePaths: readonly string[];
  readonly getWindow?: () => BrowserWindow | null;
  readonly shouldKeepSessionDialogs?: (sessionRef: SessionRef) => boolean;
  /** A built-in extension was switched on or off in Settings. */
  readonly onBuiltinExtensionToggled?: (name: string, enabled: boolean) => void;
  /** Tests hold the background startup refresh after it reads the session list. */
  readonly holdStartupRefresh?: () => Promise<void>;
  /** Called for a run end that reached the window late. */
  readonly recordEndOfRunStep?: (step: SlowEndOfRunStep) => void;
  /** How main reaches the runtime processes that run pi. */
  readonly runtime: DesktopRuntimeOptions;
  /** Milliseconds between machine load readings; undefined takes none (tests feed them). */
  readonly turnLoadSampleMs?: number;
  /** Tests answer the thread activity summary here instead of asking a model; undefined falls through. */
  readonly summarizeThreadActivityOverride?: (input: {
    title: string;
    excerpt: string;
  }) => Promise<string | null | undefined>;
  readonly diskSampleMs?: number;
  readonly generateThreadTitleOverride?: (
    workspace: WorkspaceRef,
    options: GenerateThreadTitleOptions,
  ) => Promise<string | null | undefined>;
  /** Tests answer the icon choice here instead of asking a model; undefined falls through. */
  readonly pickWorkspaceIconOverride?: (
    workspace: WorkspaceRef,
    options: PickWorkspaceIconOptions,
  ) => Promise<string | null | undefined>;
  /** Called when a workspace icon scan of this project folder starts. */
  readonly onWorkspaceIconScan?: (projectPath: string) => void;
  /** MCP servers pi-gui adds to every thread; each can be switched off in Settings. */
  readonly bundledMcpServers?: readonly BundledMcpServer[];
  /** The MCP hub's side of the bundled servers it runs once per scope. */
  readonly sharedMcp?: {
    /** The address of a server for a session, or of an offered one; see `SharedMcpServer`. */
    readonly sharedMcpServer: SharedMcpServer;
    /** Tells sessions when the hub exits, so they drop its addresses. */
    readonly onHubLost: SharedMcpServersLost;
    /** Where Settings reads a local server's saved answers; undefined when the hub does not run it. */
    readonly statusConfig: (name: string) => Promise<BundledMcpServer["config"] | undefined>;
    /** Stops every running copy of a server. */
    readonly stop: (name: string) => Promise<void>;
  };
}

/** The phones the remote bridge owner shows. Times are milliseconds since 1970. */
export interface PhoneAccessPhones {
  readonly phone?: {
    readonly key: string;
    readonly name?: string;
    readonly paired_at_ms: number;
    readonly last_seen_ms: number;
  };
  readonly awaiting?: { readonly key: string; readonly name?: string };
  readonly connected: boolean;
}

function phoneAccessPhoneState(
  phones: PhoneAccessPhones | undefined,
): Pick<PhoneAccessState, "phone" | "awaiting"> {
  if (!phones) return {};
  const { phone, awaiting } = phones;
  return {
    ...(phone
      ? {
          phone: {
            key: phone.key,
            ...(phone.name === undefined ? {} : { name: phone.name }),
            pairedAt: phone.paired_at_ms,
            lastSeen: phone.last_seen_ms,
            connected: phones.connected,
          },
        }
      : {}),
    ...(awaiting
      ? {
          awaiting: {
            key: awaiting.key,
            ...(awaiting.name === undefined ? {} : { name: awaiting.name }),
          },
        }
      : {}),
  };
}

const RELAY_URL_ERROR = "Use a wss:// relay URL. ws:// works only for this Mac.";

/** The scheme and host of a usable relay URL, or why it cannot be used. Only wss://, or ws:// for this Mac. */
function relayUrlOf(value: string): { readonly url: string } | { readonly error: string } {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { error: RELAY_URL_ERROR };
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (parsed.protocol !== "wss:" && !(parsed.protocol === "ws:" && local)) {
    return { error: RELAY_URL_ERROR };
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.pathname !== "/"
  ) {
    return { error: RELAY_URL_ERROR };
  }
  const url = `${parsed.protocol}//${parsed.host}`;
  // The pairing payload holds the URL in at most 200 bytes.
  if (Buffer.byteLength(url, "utf8") > 200) return { error: "The relay URL is too long." };
  return { url };
}

interface TestHold {
  readonly promise: Promise<void>;
  readonly release: () => void;
  waiting: number;
}

function createTestHold(): TestHold {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release, waiting: 0 };
}

/** A send goes on after this wait: a disk that never answers must not stop it. */
const SAVE_BEFORE_SEND_LIMIT_MS = 2_000;

async function waitOnTestHold(hold: TestHold | undefined): Promise<void> {
  if (!hold) return;
  hold.waiting += 1;
  await hold.promise;
}

type ProviderLimitStartListener = (status: ProviderLimitStatus, state: DesktopAppState) => void;

type StalledListener = (work: WatchedWork, silentMs: number, state: DesktopAppState) => void;

export class DesktopAppStore {
  private state = createEmptyDesktopAppState();
  private readonly listeners = new Set<StateListener>();
  /** Monotonic publish counter; emit() stamps every published state with it. */
  private publishRevision = 1;
  private publishHeld = false;
  private readonly taskStateRevisions = new Map<string, number>();
  /** Serialize full-state refreshes so stale async builders cannot publish over newer state. */
  private refreshStateQueue: Promise<void> = Promise.resolve();
  private readonly selectedTranscriptListeners = new Set<SelectedTranscriptListener>();
  private readonly extensionUiListeners = new Set<(update: SessionExtensionUiUpdate) => void>();
  private readonly sessionEventListeners = new Set<SessionEventListener>();
  private readonly providerLimitStartListeners = new Set<ProviderLimitStartListener>();
  private readonly providerLimits = new ProviderLimitTracker({
    changed: (providerLimits) => {
      this.state = { ...this.state, providerLimits, revision: this.state.revision + 1 };
      this.emit();
    },
    started: (status) => {
      for (const listener of this.providerLimitStartListeners) listener(status, this.state);
    },
  });
  private readonly sessionEventQueues = new Map<string, Promise<void>>();
  /**
   * Trailing-edge coalescers for per-session command refreshes, keyed by session
   * key. A refresh request that arrives while one is already in flight marks it
   * dirty instead of starting another driver round-trip; the runner then does one
   * trailing refresh so the final state is never dropped.
   */
  private readonly sessionCommandRefreshers = new Map<string, { dirty: boolean }>();
  /**
   * Coalesce token-level assistantDelta / redundant sessionUpdated publishes so
   * the renderer does not apply a full DesktopAppState snapshot per token.
   */
  private readonly streamingUiPublisher = new StreamingUiPublisher((sessionRefs) => {
    try {
      this.refreshOrchestrationForSessions(sessionRefs);
    } catch (error) {
      console.error("[app-store] failed to refresh orchestration children", error);
    }
    this.emit();
    if (sessionRefs.some((sessionRef) => this.isSelectedSession(sessionRef))) {
      this.publishSelectedTranscript();
    }
  });
  /** Per-workspace serial queue so focus reconciles never overlap or race. */
  private readonly externalChangeQueues = new Map<string, Promise<void>>();
  /**
   * Last-seen `mtimeMs` per watched settings file (global + per-workspace). Focus
   * reconcile reloads runtime only when a file's mtime moved since the last check,
   * and the app records its own settings writes here so a self-write is never
   * mistaken for an external edit (which would clobber the just-applied selection).
   */
  private readonly settingsFileMtimes = new Map<string, number>();
  /**
   * Last-seen `{ mtimeMs, size }` of the selected session's JSONL, keyed by session
   * key. Focus reconcile republishes the viewed transcript only when the on-disk
   * file actually changed, so an unchanged session never re-triggers scroll restore.
   */
  private readonly selectedTranscriptFileStats = new Map<
    string,
    { readonly mtimeMs: number; readonly size: number }
  >();
  /** Cached session schema info (version-skew flag) projected onto the transcript payload. */
  private readonly sessionSchemaInfoCache = new Map<string, SessionSchemaInfo>();
  private readonly sessionSchemaInfoInFlight = new Set<string>();
  private readonly driver: RuntimeDriver;
  /** The sidebar answers that wait for their outcome, one per session. */
  private readonly quickAnswerWaiters = new Map<
    string,
    { sawRunning: boolean; archiving: boolean; settle(error?: string): void }
  >();
  private readonly runtimeRouter: RuntimeRouter;
  private readonly providerApiKeys: ProviderApiKeyStore;
  /** False while the last Claude Code check found the bundled bridge cannot sign in. */
  private claudeCodeReady = true;
  private readonly builtinNames: readonly { name: string; extensionPath?: string }[];
  private projectedRuntimeStatus = false;
  private parentIndex:
    | {
        readonly children: DesktopAppState["orchestrationChildren"];
        readonly parents: ReadonlyMap<string, SessionRef>;
      }
    | undefined;
  private readonly catalogStore: JsonCatalogStore;
  private readonly worktreeManager: GitWorktreeManager;
  private readonly worktreeRoot: string;
  private readonly isAppWorktreePath: (path: string) => Promise<boolean>;
  private readonly scheduledTasksFilePath: string;
  private scheduledTasksWritable = false;
  private readonly workflowsFilePath: string;
  private readonly worktreeTracker: WorktreeTracker;
  private readonly closingTurns = new ClosingTurns(
    {
      taskFoldersOf: (ref) => {
        const key = sessionKey(ref);
        const owned = this.worktreeTracker.live().find((entry) => sessionKey(entry.owner) === key);
        const scratch = owned && scratchDirOf(owned.path);
        return owned ? [owned.path, ...(scratch ? [scratch] : [])] : [];
      },
      canStartTurn: (ref) =>
        !this.threadPauses.isPaused(ref) &&
        !this.isStoppedForBilling(ref) &&
        !this.hasRestoredCard(ref),
      isRunning: (ref) => this.sessionFromState(ref)?.status === "running",
      deliver: async (ref, text) => {
        // The archive is the user's own action, so the start is not held when the machine is busy.
        await this.conversationOwner.deliverBackgroundInstruction(ref, text, {
          startedBy: "user",
          threadMessage: { id: randomUUID(), kind: "message", appSender: { kind: "pi-gui" } },
        });
      },
      stopRun: async (ref) => {
        await this.stopThreadRunIfBusy(ref, { dropNotice: true });
      },
    },
    closingLimitMs(),
  );
  private readonly taskReports: TaskReportStore;
  /** The threads whose task report was written while the app runs. */
  private readonly reportedTasks = new Set<string>();
  private readonly archivingThreads = new Map<string, SessionRef>();
  /** Done and archive: threads hidden while the lead's run ends. Keyed by the lead's session key. */
  private readonly archivePending = new ArchivePendingMarks();
  private workflowRecords: readonly WorkflowRecord[] = [];
  private workflowTimer: NodeJS.Timeout | undefined;
  private progressTimer: NodeJS.Timeout | undefined;
  private readonly taskProgress: TaskProgressOwner;
  private readonly taskStorage: TaskStorageOwner;
  private taskStorageList: TaskStorageView = EMPTY_TASK_STORAGE;
  private readonly attachmentStore: AttachmentStore;
  /** The saves after pi took a message; the quit waits for them. */
  private readonly savesBeforeQuit = new Set<Promise<void>>();
  /** The threads whose composer attachments are in memory; the file is not read again. */
  private readonly composerAttachmentsRead = new Set<string>();
  private readonly uiStatePersistence: UiStatePersistence;
  private readonly workspaceIcons: WorkspaceIconOwner;
  private readonly pullRequests: PullRequestOwner;
  private readonly scriptRuns: ScriptRunOwner;
  private readonly scriptRunOutputListeners = new Set<(chunk: ScriptRunOutputChunk) => void>();
  private readonly scriptRunEndListeners = new Set<(run: ScriptRunRecord) => void>();
  private workspaceIconRefresh: Promise<unknown> = Promise.resolve();
  private readonly sessionState = new SessionStateMap();
  private readonly mcpCards: McpThreadCards;
  private mcpStatus:
    | Pick<McpStatusOwner, "get" | "refresh" | "signIn" | "cancelSignIn" | "finishSignIn">
    | undefined;
  private readonly taskWorkbenchTemplatesBySession = new Map<string, TaskWorkbenchTemplate>();
  private readonly runtimeByWorkspace = new Map<string, RuntimeSnapshot>();
  /** Raised by every change to all workspaces' runtimes, so a first load in flight reloads. */
  private runtimeGeneration = 0;
  /** Removals per workspace id, so a load that began before one fills nothing. */
  private readonly runtimeRemovals = new Map<string, number>();
  private readonly workspacesBeingRemoved = new Set<string>();
  private readonly extensionCommandCompatibilityByWorkspace = new Map<
    string,
    Map<string, ExtensionCommandCompatibilityRecord>
  >();
  private readonly pendingRuntimeCommandsBySession = new Map<
    string,
    PendingRuntimeCommandExecution
  >();
  private readonly reportedCompatibilityIssuesBySession = new Map<string, Set<string>>();
  private readonly initialWorkspacePaths: readonly string[];
  private readonly getWindow: () => BrowserWindow | null;
  private readonly shouldKeepSessionDialogs: (sessionRef: SessionRef) => boolean;
  private composerDraftSyncTarget: SessionRef | undefined;
  private composerDraftProjectionNonce = 0;
  private orchestrationSupervisionTimer: NodeJS.Timeout | undefined;
  private scheduledOrchestrationSupervisionRunAt: string | undefined;
  private scheduledTaskTimer: NodeJS.Timeout | undefined;
  private scheduledTaskWakeAt: string | undefined;
  private readonly extensionDialogTimeoutTimers = new Map<string, NodeJS.Timeout>();
  private readonly restoredSelectedSessionKeysAwaitingSelection = new Set<string>();
  private initPromise: Promise<void> | undefined;
  private selectionEpoch = 0;
  private refreshStateDepth = 0;
  private readonly conversationOwner: ConversationOwner;
  private readonly cardClaims = new CardClaims();
  private readonly workspaceOwner: WorkspaceOwner;
  private readonly orchestrationOwner: OrchestrationOwner;
  private readonly scheduledTaskOwner: ScheduledTaskOwner;
  private readonly workflowOwner: ReturnType<typeof createWorkflowOwner>;
  private readonly mergeQueueOwner: MergeQueueOwner;
  private readonly mergeQueueFilePath: string;
  private mergeQueueTimer: NodeJS.Timeout | undefined;
  /** Which top-level trees are pausing or paused; the turn gate holds every start in them. */
  private readonly threadPauses: ThreadPauseOwner;
  /** Set while quit waits for running threads to finish their step. */
  private quitWait: ReadonlySet<string> | undefined;
  private projectedThreadPause = false;
  private readonly silenceWatch: ReturnType<typeof createSilenceWatch>;
  private readonly stalledListeners = new Set<StalledListener>();
  private readonly lastOwnWrites = new Map<string, { stamp: string; time: number | undefined }>();
  /** Set by the test hook, which replaces the timed silence checks and their clock. */
  private silenceTestTime: number | undefined;
  /** App-wide: built-in pi-gui extensions the user switched off in Settings. */
  private readonly disabledBuiltinExtensions = new Set<string>();
  private readonly bundledMcpServers: readonly BundledMcpServer[];
  private readonly sharedMcp: DesktopAppStoreOptions["sharedMcp"];
  /** Bundled MCP servers by name -> switched on; a server missing from it is on. */
  private readonly bundledMcpServerSwitches = new Map<string, boolean>();
  private phoneAccessEnabled = false;
  private defaultModelBilling: DefaultModelBillingRecords = {};
  private defaultModelSave: Promise<unknown> = Promise.resolve();
  private modelSetup: ModelSetup | undefined;
  private remoteRelayUrl: string | undefined;
  private phoneAccessStatus: PhoneAccessStatus = "off";
  private phoneAccessPhones: PhoneAccessPhones | undefined;
  private readonly onBuiltinExtensionToggled: DesktopAppStoreOptions["onBuiltinExtensionToggled"];
  private readonly holdStartupRefresh: DesktopAppStoreOptions["holdStartupRefresh"];
  private readonly recordEndOfRunStep: DesktopAppStoreOptions["recordEndOfRunStep"];
  /** Flag values last chosen in New thread, by root workspace: the next thread's defaults. */
  private readonly extensionFlagsByWorkspace = new Map<string, ExtensionFlagValues>();
  /** Decides when an agent-started turn may begin; reads this store's state and never writes it. */
  private readonly turnGate: TurnGate;
  private readonly loadMonitor: LoadMonitor;
  private readonly diskMonitor: DiskMonitor;
  private readonly turnRefs = new Map<string, SessionRef>();
  private readonly finishedThreadStartIds = new Set<string>();
  private viewedThreads: () => ReadonlySet<string> = () => new Set();
  private threadStartHandOver: ((id: string, ref: SessionRef) => Promise<void>) | undefined;
  private projectedTurnWait = false;
  private projectedActivity = false;
  private readonly threadActivity: ThreadActivityOwner;
  private readonly activityRefs = new Map<string, SessionRef>();
  private projectedArchivePending = false;

  constructor(options: DesktopAppStoreOptions) {
    this.taskProgress = new TaskProgressOwner({
      now: () => Date.now(),
      exec: nodeExec,
      execTimeoutMs: TASK_PROGRESS_EXEC_TIMEOUT_MS,
      leads: () => this.taskProgressLeads(),
      changed: () => {
        this.emit();
      },
      warn: (message, error) => console.error(`[app-store] ${message}`, error),
      heavy: (path) => {
        const bytes = this.taskStorage.bytesFor(path);
        return bytes !== undefined && bytes >= HEAVY_TASK_BYTES ? formatDiskSize(bytes) : undefined;
      },
    });
    this.taskStorage = new TaskStorageOwner({
      tasks: () =>
        this.worktreeTracker
          .live()
          .filter((entry) => entry.totalsKept)
          .map(({ path }) => {
            const scratch = scratchDirOf(path);
            return { path, folders: scratch ? [path, scratch] : [path] };
          }),
      read: (folder) => readFolderTotal(folder),
      changed: () => this.updateTaskStorageList(),
    });
    this.providerApiKeys = options.providerApiKeys;
    this.turnGate = new TurnGate(this.turnGateFacts(), () => {
      this.emit();
    });
    this.loadMonitor = new LoadMonitor({
      readLoad: () => ({ loadAverage: loadavg()[0] ?? 0, cores: cpus().length }),
      now: () => performance.now(),
      timers: {
        setInterval: (callback, ms) => setInterval(callback, ms),
        clearInterval: (handle) => clearInterval(handle as NodeJS.Timeout),
      },
      sampleEveryMs: options.turnLoadSampleMs,
      onChange: (high) => this.turnGate.setLoadHigh(high),
    });
    this.diskMonitor = new DiskMonitor({
      paths: () => [
        options.userDataDir,
        join(options.userDataDir, "worktrees"),
        ...this.state.workspaces.filter((w) => !w.rootWorkspaceId).map((w) => w.path),
      ],
      freeBytes: (path) => statfs(path).then((s) => Number(s.bavail) * Number(s.bsize)),
      timers: {
        setInterval: (callback, ms) => setInterval(callback, ms),
        clearInterval: (handle) => clearInterval(handle as NodeJS.Timeout),
      },
      sampleEveryMs: options.diskSampleMs,
      onChange: ({ level }) => this.onDiskChange(level),
    });
    const catalogFilePath = join(options.userDataDir, "catalogs.json");
    this.bundledMcpServers = options.bundledMcpServers ?? [];
    this.sharedMcp = options.sharedMcp;
    this.catalogStore = tagMethodGroupsWhenProbed(
      new JsonCatalogStore({ catalogFilePath }),
      "catalog:",
    );
    const runtime = options.runtime;
    this.builtinNames = builtinIdentities({ claudeBridgeBundled: runtime.claudeBridgeBundled });
    this.runtimeRouter = new RuntimeRouter({
      spawn: runtime.spawn,
      ...(runtime.clock ? { clock: runtime.clock } : {}),
      hostHandlers: {
        ...createCatalogHostHandlers(this.catalogStore),
        ...runtime.hostHandlers,
        // A session's shared MCP server: the hub address main gives, or a refusal, after which
        // the session runs the server as its own command.
        "mcpUse.hint": ([sessionRef]) => this.mcpCards.hint(sessionRef as SessionRef),
        "mcpUse.request": ([request], { signal }) => {
          const { sessionRef, server } = request as { sessionRef: SessionRef; server: string };
          return this.mcpCards.holdForRequest(sessionRef, server, signal);
        },
        "mcpHub.server": async ([request]) => {
          const address = this.sharedMcp?.sharedMcpServer(request as SharedMcpServerRequest);
          if (!address) throw new Error("The app does not run this MCP server through its hub");
          return address;
        },
      },
      runtimeConfig: () => ({
        disabledBuiltins: [...this.disabledBuiltinExtensions],
        providerApiKeys: this.providerApiKeys.all(),
        claudeCodeReady: this.claudeCodeReady,
        bundledMcpServers: this.bundledMcpServers
          .filter((server) => this.isBundledMcpServerEnabled(server.name))
          .map(({ name, config, scope }) => ({ name, config, ...(scope ? { scope } : {}) })),
      }),
      sessionFlags: (sessionRef) =>
        flagsForOpening(
          sessionRef,
          this.sessionState.extensionFlagsBySession.get(sessionKey(sessionRef)),
          this.state.orchestrationChildren,
          (name) => !this.disabledBuiltinExtensions.has(name),
          (ref) => workflowLeadOf(this.state.workflows, ref)?.workflow.sessionId,
        ),
      parentOf: (sessionRef) => this.parentOfChild(sessionRef),
      threads: {
        isRunning: (sessionRef) => this.sessionFromState(sessionRef)?.status === "running",
      },
      hasUnarchivedThread: async (familyKey) => {
        const { sessions } = await this.catalogStore.sessions.listSessions();
        return sessions.some(
          (entry) =>
            !entry.archivedAt && this.runtimeRouter.familyKeyOf(entry.sessionRef) === familyKey,
        );
      },
      onEvent: async () => undefined,
      onStatusChanged: () => {
        this.emit();
      },
      onProcessLost: (refs, cause) => {
        for (const sessionRef of refs) this.turnGate.release(sessionKey(sessionRef));
        if (cause !== "stop") {
          for (const sessionRef of refs) this.keepHeldThreadMessagesQueued(sessionRef);
          this.threadPauses.processLost(refs);
        }
        if (cause !== "stop") {
          // Nobody can answer the dead process's questions, its turns are over, and its queue is
          // handed back to the user: nothing is ever sent again on its own.
          this.dropQuestionsOfExitedRuntime(refs);
          const wasRunning = refs.filter(
            (sessionRef) => this.sessionFromState(sessionRef)?.status === "running",
          );
          void this.markCatalogIdle(wasRunning)
            .then(() => this.emit())
            .catch((error: unknown) =>
              console.warn("[app-store] resetting running threads failed", error),
            );
          for (const sessionRef of refs) {
            // Read again on next use, with the interrupted note the new process saves first.
            this.transcriptsToReload.add(sessionKey(sessionRef));
            // A pausing or paused tree keeps its queue, saved, for Resume.
            if (!this.threadPauses.isPaused(sessionRef)) {
              void this.beforeQuit(this.handBackQueue(sessionRef)).catch((error: unknown) =>
                console.error("[app-store] handing back the queue failed", error),
              );
            }
            if (this.sessionFromState(sessionRef)?.status === "running") {
              this.interruptedRuns.add(sessionKey(sessionRef));
              this.markSessionInterrupted(sessionRef);
            }
          }
        }
        // The family's threads are closed; opening one again opens and watches it anew.
        for (const sessionRef of refs) {
          const key = sessionKey(sessionRef);
          this.sessionState.sessionSubscriptions.get(key)?.();
          this.sessionState.sessionSubscriptions.delete(key);
        }
        runtime.onProcessLost?.(refs);
      },
      log: (message, error) => console.warn(`[runtime] ${message}`, error),
    });
    // The hub exited: every runtime's sessions drop its addresses and ask for new ones.
    options.sharedMcp?.onHubLost(() => this.runtimeRouter.sharedMcpServersLost());
    this.driver = tagMethodsWhenProbed(
      new RuntimeDriver(this.runtimeRouter, {
        catalog: this.catalogStore,
        generateThreadTitle: async (workspace, titleOptions) => {
          const override = await options.generateThreadTitleOverride?.(workspace, titleOptions);
          return override !== undefined
            ? override
            : generateThreadTitle(workspace, titleOptions, {
                agentDir: dirname(resolveGlobalSettingsPath()),
                providerApiKey: (id) => this.providerApiKeys.get(id),
              });
        },
        pickWorkspaceIcon: async (workspace, iconOptions) => {
          const override = await options.pickWorkspaceIconOverride?.(workspace, iconOptions);
          return override !== undefined
            ? override
            : pickWorkspaceIcon(workspace, iconOptions, {
                agentDir: dirname(resolveGlobalSettingsPath()),
                providerApiKey: (id) => this.providerApiKeys.get(id),
              });
        },
      }),
      "driver:",
    );
    tagOwnMethods(this, {
      projectStateForView: "state.project",
      buildSelectedTranscriptRecord: "transcript.build",
    });
    this.worktreeRoot = join(options.userDataDir, "worktrees");
    this.isAppWorktreePath = appWorktreeRootMatcher(this.worktreeRoot);
    this.worktreeManager = new GitWorktreeManager({
      catalogStorage: this.catalogStore,
      isAppWorktreePath: this.isAppWorktreePath,
    });
    this.scheduledTasksFilePath = join(options.userDataDir, "scheduled-tasks.json");
    this.workflowsFilePath = join(options.userDataDir, "workflows.json");
    this.mergeQueueFilePath = join(options.userDataDir, "merge-queue.json");
    const silenceFilePath = join(options.userDataDir, "silence-watch.json");
    this.silenceWatch = createSilenceWatch({
      now: () => this.silenceTestTime ?? Date.now(),
      facts: () => ({
        state: this.state,
        hasOpenCard: (ref) =>
          Boolean(
            this.sessionState.extensionUiBySession.get(sessionKey(ref))?.pendingDialogs.length,
          ),
        isPaused: (ref) => this.threadPauses.isPaused(ref),
      }),
      lastOwnWrite: (ref) => this.lastOwnWriteOf(ref),
      read: () => readSilenceFile(silenceFilePath),
      save: (records) => writeSilenceFile(silenceFilePath, records),
      deliver: (ref, text) =>
        this.conversationOwner.deliverBackgroundInstruction(ref, text, {
          alwaysQueue: true,
          threadMessage: { id: randomUUID(), kind: "message", appSender: { kind: "pi-gui" } },
        }),
      notifyStalled: (work, silentMs) => {
        for (const listener of this.stalledListeners) listener(work, silentMs, this.state);
      },
      changed: () => this.emit(),
    });
    this.taskReports = new TaskReportStore(options.userDataDir);
    this.worktreeTracker = new WorktreeTracker(
      options.userDataDir,
      (worktree) => this.removeTrackedWorktree(worktree),
      () => {
        this.state = {
          ...this.state,
          worktreeTotals: this.worktreeTracker.getTotals(),
          revision: this.state.revision + 1,
        };
        this.emit();
      },
    );
    this.attachmentStore = new AttachmentStore(options.userDataDir);
    this.uiStatePersistence = new UiStatePersistence(options.userDataDir, () => ({
      uiState: this.uiStatePayload(),
      children:
        orchestration.toPersistedOrchestrationChildren(this.state.orchestrationChildren) ?? [],
    }));
    this.workspaceIcons = new WorkspaceIconOwner({
      userDataDir: options.userDataDir,
      pick: (workspace, request, signal) =>
        this.driver.pickWorkspaceIcon(
          { workspaceId: workspace.id, path: workspace.path, displayName: workspace.name },
          { projectName: request.projectName, candidates: request.candidatePaths, signal },
        ),
      onChanged: () => {
        this.workspaceIconRefresh = this.refreshState().catch((error: unknown) => {
          console.warn("[app-store] refresh after a workspace icon change failed", error);
        });
      },
      decodeRaster: decodeWithElectron,
      ...(options.onWorkspaceIconScan ? { onScan: options.onWorkspaceIconScan } : {}),
    });
    this.pullRequests = new PullRequestOwner({
      userDataDir: options.userDataDir,
      onChanged: () => {
        this.refreshState().catch((error: unknown) => {
          console.warn("[app-store] refresh after a pull request change failed", error);
        });
      },
    });
    this.scriptRuns = new ScriptRunOwner({
      userDataDir: options.userDataDir,
      getShell: () => resolveTerminalShell(this.state.integratedTerminalShell),
      onChanged: () => {
        this.state = {
          ...this.state,
          scriptRuns: [...this.scriptRuns.list()],
          revision: this.state.revision + 1,
        };
        this.emit();
      },
      onOutput: (chunk) => {
        for (const listener of this.scriptRunOutputListeners) listener(chunk);
      },
      onEndedByItself: (run) => {
        for (const listener of this.scriptRunEndListeners) listener(run);
      },
    });
    this.subscribeToSessionEvents((event, state) => {
      const path = state.workspaces.find((w) => w.id === event.sessionRef.workspaceId)?.path;
      if (path) this.pullRequests.observe(path, event);
    });
    this.initialWorkspacePaths = options.initialWorkspacePaths;
    this.getWindow = options.getWindow ?? (() => null);
    this.shouldKeepSessionDialogs = options.shouldKeepSessionDialogs ?? (() => false);
    this.onBuiltinExtensionToggled = options.onBuiltinExtensionToggled;
    this.holdStartupRefresh = options.holdStartupRefresh;
    this.recordEndOfRunStep = options.recordEndOfRunStep;

    this.mcpCards = new McpThreadCards(
      {
        status: (workspaceId) => this.mcpStatus?.get(workspaceId),
        refresh: async (workspaceId, mode) => this.mcpStatus?.refresh(workspaceId, mode),
        signIn: (workspaceId, scope, name, options) =>
          this.mcpStatus?.signIn(workspaceId, scope, name, options),
        finishSignIn: async (workspaceId, scope, name, redirected) =>
          this.mcpStatus?.finishSignIn(workspaceId, scope, name, redirected),
        cancelSignIn: (workspaceId, name, options) =>
          this.mcpStatus?.cancelSignIn(workspaceId, name, options),
        runCommand: async (sessionRef, command) => {
          await this.runExtensionCommand(sessionRef, command);
        },
        publish: (sessionRef) => this.publishSelectedTranscriptFor(sessionRef),
        descriptions: (workspaceId) => this.mcpServerDescriptions(workspaceId),
        now: () => new Date().toISOString(),
        waitsChanged: (sessionRef, waits) => this.setMcpWaits(sessionRef, waits),
        waitStarted: (sessionRef, servers) => {
          this.emitSessionEvent(
            { type: "mcpWaitStarted", sessionRef, timestamp: new Date().toISOString(), servers },
            this.state,
          ).catch((error: unknown) => {
            console.error("[app-store] MCP wait notice failed", error);
          });
        },
      },
      this.sessionState.mcpCardsBySession,
    );

    this.conversationOwner = createConversationOwner({
      driver: this.driver,
      conversationState: {
        activeAssistantMessageBySession: this.sessionState.activeAssistantMessageBySession,
        composerAttachmentsBySession: this.sessionState.composerAttachmentsBySession,
        composerDraftsBySession: this.sessionState.composerDraftsBySession,
        unsentMessagesBySession: this.sessionState.unsentMessagesBySession,
        endedComposerEditsBySession: this.sessionState.endedComposerEditsBySession,
        loadedTranscriptKeys: this.sessionState.loadedTranscriptKeys,
        sessionCommandsBySession: this.sessionState.sessionCommandsBySession,
        sessionConfigBySession: this.sessionState.sessionConfigBySession,
        sessionErrorsBySession: this.sessionState.sessionErrorsBySession,
        transcriptCache: this.sessionState.transcriptCache,
      },
      runtimeForWorkspace: (workspaceId) => this.runtimeByWorkspace.get(workspaceId),
      initialize: () => this.initialize(),
      hasPendingQuestion: (sessionRef) =>
        !this.isWorkflowLead(sessionRef) &&
        pendingQuestion(
          this.sessionState.extensionUiBySession.get(sessionKey(sessionRef))?.pendingDialogs,
        ) !== undefined,
      pendingDialog: (sessionRef, requestId) =>
        this.sessionState.extensionUiBySession
          .get(sessionKey(sessionRef))
          ?.pendingDialogs.find((dialog) => dialog.requestId === requestId),
      sendHostUiResponse: (sessionRef, response) => this.sendHostUiResponse(sessionRef, response),
      cardClaims: this.cardClaims,
      answerQuickQuestion: (sessionRef, response) => this.answerQuickQuestion(sessionRef, response),
      runtimeAcceptsCommands: (sessionRef) => this.runtimeRouter.acceptsCommands(sessionRef),
      closePendingQuestions: (sessionRef) =>
        this.isWorkflowLead(sessionRef)
          ? Promise.resolve()
          : this.cancelPendingDialogsForSession(sessionRef, { questions: true, reply: true }),
      closeQuestionsForStop: (sessionRef) =>
        this.cancelPendingDialogsForSession(sessionRef, { questions: true, stop: true }),
      picksOf: (sessionRef) =>
        picksOf(this.sessionState.extensionFlagsBySession.get(sessionKey(sessionRef))),
      recordPick: (sessionRef, picker, value) => this.recordPick(sessionRef, picker, value),
      threadDefault: (sessionRef) => this.threadDefaultOf(sessionRef),
      refreshState: (refreshOptions) => this.refreshState(refreshOptions),
      emit: () => this.emit(),
      withError: (error) => this.withError(error),
      withSessionError: (sessionRef, error) => this.withSessionError(sessionRef, error),
      withErrorHandling: (fn) => this.withErrorHandling(fn),
      sessionFromState: (sessionRef) => this.sessionFromState(sessionRef),
      isThreadPaused: (sessionRef) => this.threadPauses.isPaused(sessionRef),
      hasRestoredCard: (sessionRef) => this.hasRestoredCard(sessionRef),
      isStoppedForBilling: (sessionRef) => this.isStoppedForBilling(sessionRef),
      diskLevel: () => this.diskMonitor.level(),
      passTurnGate: (sessionRef, starter, onHeld) => {
        const key = sessionKey(sessionRef);
        this.turnRefs.set(key, sessionRef);
        const { held, ready } = this.turnGate.request(key, starter);
        if (held) onHeld?.();
        return ready;
      },
      waitForStartingPrompt: (sessionRef) => this.waitForStartingPrompt(sessionRef),
      releaseTurn: (sessionRef) => this.turnGate.release(sessionKey(sessionRef)),
      consumeInterruptedRun: (sessionRef) => this.interruptedRuns.delete(sessionKey(sessionRef)),
      noteQueuedTurn: (messageId, starter) => this.turnGate.noteQueued(messageId, starter),
      describeSession: (sessionRef) => {
        const workspaceEntry = this.state.workspaces.find(
          (entry) => entry.id === sessionRef.workspaceId,
        );
        const session = workspaceEntry?.sessions.find((entry) => entry.id === sessionRef.sessionId);
        return workspaceEntry && session
          ? { workspaceName: workspaceEntry.name, title: session.title, status: session.status }
          : undefined;
      },
      isSelectedSession: (sessionRef) =>
        this.state.selectedWorkspaceId === sessionRef.workspaceId &&
        this.state.selectedSessionId === sessionRef.sessionId,
      clearConversationError: () => {
        const selected = this.selectedSessionRef();
        if (selected) {
          this.sessionState.sessionErrorsBySession.delete(sessionKey(selected));
        }
        this.state = { ...this.state, lastError: undefined, revision: this.state.revision + 1 };
      },
      publishComposerAttachments: (sessionRef, attachments) => {
        this.state = {
          ...this.state,
          composerAttachments:
            this.state.selectedWorkspaceId === sessionRef.workspaceId &&
            this.state.selectedSessionId === sessionRef.sessionId
              ? cloneComposerAttachments(attachments)
              : this.state.composerAttachments,
          revision: this.state.revision + 1,
        };
      },
      applyLocalSessionUpdate: (sessionRef, update) => {
        this.state = {
          ...this.state,
          workspaces: this.state.workspaces.map((workspaceEntry) =>
            workspaceEntry.id === sessionRef.workspaceId
              ? {
                  ...workspaceEntry,
                  sessions: workspaceEntry.sessions.map((session) =>
                    session.id === sessionRef.sessionId
                      ? {
                          ...session,
                          title: update.title ?? session.title,
                          preview: update.preview ?? session.preview,
                          config: update.config,
                        }
                      : session,
                  ),
                }
              : workspaceEntry,
          ),
          lastError: undefined,
          revision: this.state.revision + 1,
        };
      },
      setComposerDraftForSession: (sessionRef, draft, source) =>
        this.setComposerDraftForSession(sessionRef, draft, source),
      ensureSessionReady: (sessionRef, readyOptions) =>
        this.ensureSessionReady(sessionRef, readyOptions),
      refreshSessionCommandsFor: (sessionRef) => this.refreshSessionCommandsFor(sessionRef),
      getLearnedRuntimeCommandCompatibility: (workspaceId, command) =>
        this.getLearnedRuntimeCommandCompatibility(workspaceId, command),
      beginRuntimeCommandExecution: (sessionRef, command) =>
        this.beginRuntimeCommandExecution(sessionRef, command),
      finishRuntimeCommandExecution: (sessionRef, timestamp) =>
        this.finishRuntimeCommandExecution(sessionRef, timestamp),
      clearExtensionUiForSession: (sessionRef) => this.clearExtensionUiForSession(sessionRef),
      persistComposerAttachments: (key, attachments) =>
        this.persistComposerAttachments(key, attachments),
      persistUiState: () => this.persistUiState(),
      saveUnsentBeforeSend: (key, withImages) => this.saveUnsentBeforeSend(key, withImages),
      unsentMessageTaken: (sessionRef, messageId) => this.unsentMessageTaken(sessionRef, messageId),
      schedulePersistUiState: () => this.schedulePersistUiState(),
      recordUserMessageRecency: (sessionRef) => this.recordUserMessageRecency(sessionRef),
      getQueuedComposerMessages: (sessionRef) => this.getQueuedComposerMessages(sessionRef),
      setQueuedComposerEditState: (sessionRef, editState) =>
        this.setQueuedComposerEditState(sessionRef, editState),
      getQueuedComposerEditState: (sessionRef) => this.getQueuedComposerEditState(sessionRef),
      reloadTranscriptFromDriver: (sessionRef) => this.reloadTranscriptFromDriver(sessionRef),
      publishSelectedTranscriptFor: (sessionRef) => this.publishSelectedTranscriptFor(sessionRef),
      clearPendingAutoTitle: (sessionRef) => this.clearPendingAutoTitle(sessionRef),
    });

    this.workspaceOwner = createWorkspaceOwner({
      whileRemovingWorkspace: (workspaceId, remove) =>
        this.whileRemovingWorkspace(workspaceId, remove),
      driver: this.driver,
      catalogStore: this.catalogStore,
      worktreeManager: this.worktreeManager,
      worktreeRoot: this.worktreeRoot,
      isAppWorktreePath: this.isAppWorktreePath,
      initialize: () => this.initialize(),
      workspaceState: () => ({
        selectedWorkspaceId: this.state.selectedWorkspaceId,
        selectedSessionId: this.state.selectedSessionId,
        activeView: this.state.activeView,
        selectedStartId: this.state.selectedStartId,
        workspaces: structuredClone(this.state.workspaces),
        childThreadLinks: structuredClone(this.state.childThreadLinks),
        workflows: this.state.workflows,
      }),
      seedComposerDraft: (sessionRef, draft) => {
        this.sessionState.composerDraftsBySession.set(sessionKey(sessionRef), draft);
      },
      setActiveSession: (sessionRef) => {
        this.state = {
          ...this.state,
          selectedWorkspaceId: sessionRef.workspaceId,
          selectedSessionId: sessionRef.sessionId,
        };
      },
      seedSession: (snapshot) => {
        this.noteSessionCreated(snapshot.ref);
        const key = sessionKey(snapshot.ref);
        this.sessionState.transcriptCache.set(key, []);
        this.sessionState.loadedTranscriptKeys.add(key);
        this.updateSessionConfig(snapshot.ref, snapshot.config);
        this.updateSessionUsage(snapshot.ref, snapshot.usage);
        this.updateLastRunOutcome(snapshot);
      },
      unpinSession: (sessionRef) => {
        const key = sessionKey(sessionRef);
        this.sessionState.pinnedAtBySession.delete(key);
        this.sessionState.pinnedSessionOrder = this.sessionState.pinnedSessionOrder.filter(
          (entry) => entry !== key,
        );
      },
      workspaceIcons: {
        detect: (workspaceId) => this.workspaceIcons.detect(this.iconWorkspace(workspaceId)),
        hide: (workspaceId) => this.workspaceIcons.hide(this.iconWorkspace(workspaceId).id),
      },
      refreshState: (refreshOptions) => this.refreshState(refreshOptions),
      setNewProjectBaseFolder: (path) => this.setNewProjectBaseFolder(path),
      emit: () => this.emit(),
      diskLevel: () => this.diskMonitor.level(),
      waitForDiskSpace: () => this.waitForDiskSpace(),
      putThreadStart: (record) => this.putThreadStart(record),
      removeThreadStart: (id) => this.removeThreadStart(id),
      handOverThreadStart: (id, ref) => this.handOverThreadStart(id, ref),
      showThreadStart: (id) => this.showThreadStart(id),
      ensureSessionSubscription: (ref) => this.ensureSessionSubscription(ref),
      recordWorktree: (entry) =>
        this.worktreeTracker.record({
          ...entry,
          ...(this.worktreeManager.keepsTotals(entry.path) ? { totalsKept: true as const } : {}),
        }),
      retireOwnedWorktree: (sessionRef) => this.worktreeTracker.retire(sessionRef),
      ownsTaskFolders: (sessionRef) => this.closingTurns.ownsTaskFolders(sessionRef),
      closeTask: async (sessionRef) => {
        await this.closingTurns.run(sessionRef);
        // The archive goes on without a report.
        await this.writeTaskReport(sessionRef).catch((error: unknown) =>
          console.warn("[app-store] the task report was not written", error),
        );
      },
      beginClosingTurn: (sessionRef) => this.closingTurns.begin(sessionRef),
      isInRemovedWorktree: (sessionRef) => this.inRemovedWorktree(sessionRef),
      runSlowStep: (lane, work) => this.runSlowStep(lane, work),
      beginArchiving: (sessionRef) =>
        void this.archivingThreads.set(sessionKey(sessionRef), sessionRef),
      endArchiving: (sessionRef) => void this.archivingThreads.delete(sessionKey(sessionRef)),
      markArchiving: (target, family) => this.markArchiving(target, family),
      clearArchivePending: (target) => this.clearArchivePending(target),
      noteArchived: (threads) => {
        this.state = {
          ...this.state,
          workspaces: withArchivedSessions(
            this.state.workspaces,
            threads,
            new Date().toISOString(),
          ),
        };
      },
      withError: (error) => this.withError(error),
      withErrorHandling: (fn) => this.withErrorHandling(fn),
      selectSessionFast: (target) => this.selectSessionFast(target),
      workspaceRefFromState: (workspaceId) => this.workspaceRefFromState(workspaceId),
      selectedSessionRef: () => this.selectedSessionRef(),
      sessionFromState: (sessionRef) => this.sessionFromState(sessionRef),
      ensureSessionReady: (sessionRef) => this.ensureSessionReady(sessionRef),
      cancelPendingDialogsForSession: (sessionRef, options) =>
        this.cancelPendingDialogsForSession(sessionRef, options),
      stopThreadRunIfBusy: async (sessionRef, stopOptions) => {
        await this.stopThreadRunIfBusy(sessionRef, stopOptions);
      },
      deleteScheduledTasksOfThreads: (threads) =>
        this.scheduledTaskOwner.deleteScheduledTasksOfThreads(threads),
      clearPendingAutoTitle: (sessionRef) => this.clearPendingAutoTitle(sessionRef),
      settleQuickAnswer: (sessionRef) => this.settleQuickAnswer(sessionRef),
      updateSessionConfig: (sessionRef, config) => this.updateSessionConfig(sessionRef, config),
      noteSessionCreated: (sessionRef) => this.noteSessionCreated(sessionRef),
      buildCreateSessionOptions: (workspaceId, folder) =>
        this.buildCreateSessionOptions(workspaceId, folder),
      roleStartModel: (workspaceId, workspace, folder) =>
        this.roleStartModelFor(workspaceId, workspace, undefined, folder),
      resolveExtensionFlags: (workspaceId, requested) =>
        this.resolveExtensionFlags(workspaceId, requested),
      isBuiltinExtensionEnabled: (name) => !this.disabledBuiltinExtensions.has(name),
      extensionFlagsForSession: (sessionRef) =>
        this.sessionState.extensionFlagsBySession.get(sessionKey(sessionRef)),
      recordExtensionFlags: (sessionRef, applied, workspaceDefaults) =>
        this.recordExtensionFlags(sessionRef, applied, workspaceDefaults),
      reloadTranscriptFromDriver: (sessionRef) => this.reloadTranscriptFromDriver(sessionRef),
      setPendingAutoTitle: (sessionRef, pending) => this.setPendingAutoTitle(sessionRef, pending),
      getPendingAutoTitle: (sessionRef) => this.getPendingAutoTitle(sessionRef),
      sendMessageToSession: (sessionRef, text, attachments, sendOptions) =>
        this.conversationOwner.sendMessageToSession(sessionRef, text, attachments, sendOptions),
      submitComposerToSession: (sessionRef, text, attachments, submitOptions) =>
        this.conversationOwner.submitComposerToSession(
          sessionRef,
          text,
          attachments,
          submitOptions,
        ),
    });

    this.orchestrationOwner = createOrchestrationOwner({
      driver: this.driver,
      initialize: () => this.initialize(),
      orchestrationState: () => orchestrationStateView(this.state),
      lastRunOutcome: (ref) => this.sessionState.lastRunOutcomeBySession.get(sessionKey(ref)),
      archiveIdleSession: async (ref) => {
        await this.workspaceOwner.archiveIdleSession(ref);
      },
      archiveOrderUnder: (ref) => archiveOrderUnder(this.state, ref),
      beginArchiving: (ref) => void this.archivingThreads.set(sessionKey(ref), ref),
      endArchiving: (ref) => void this.archivingThreads.delete(sessionKey(ref)),
      stopThreadRunIfBusy: (ref, stopOptions) => this.stopThreadRunIfBusy(ref, stopOptions),
      appendThreadNote: (ref, text) => this.appendStopNote(ref, text),
      isHeldByPause: (ref) => this.threadPauses.isListed(ref),
      isThreadPaused: (ref) => this.threadPauses.isPaused(ref),
      hasRestoredCard: (ref) => this.hasRestoredCard(ref),
      isStoppedForBilling: (ref) => this.isStoppedForBilling(ref),
      orchestrationChildren: () => this.state.orchestrationChildren,
      replaceOrchestrationChildren: (children) => {
        this.state = { ...this.state, ...this.orchestrationChildrenState([...children]) };
      },
      refreshState: (refreshOptions) => this.refreshState(refreshOptions),
      emit: () => this.emit(),
      withError: (error) => this.withError(error),
      schedulePersistUiState: () => this.schedulePersistUiState(),
      persistUiState: () => this.persistUiState(),
      workspaceRefFromState: (workspaceId) => this.workspaceRefFromState(workspaceId),
      sessionFromState: (sessionRef) => this.sessionFromState(sessionRef),
      ensureSessionReady: (sessionRef) => this.ensureSessionReady(sessionRef),
      ensureSessionSubscription: (sessionRef) => this.ensureSessionSubscription(sessionRef),
      subscribeToSessionEvents: (listener) => this.subscribeToSessionEvents(listener),
      updateSessionConfig: (sessionRef, config) => this.updateSessionConfig(sessionRef, config),
      buildCreateSessionOptions: (workspaceId, folder, childGoal) =>
        this.buildCreateSessionOptions(workspaceId, folder, childGoal),
      startThread: async (input) => {
        const enabled = (name: string) => !this.disabledBuiltinExtensions.has(name);
        const flags = startedByFlag(input.startedBy, enabled);
        let done!: () => void;
        const held = new Promise<void>((resolve) => (done = resolve));
        let key: string | undefined;
        const promptDelivered = () => {
          done();
          if (key !== undefined && this.startingPrompts.get(key) === held)
            this.startingPrompts.delete(key);
        };
        try {
          const started = await this.workspaceOwner.startWorktreeThread({
            rootWorkspaceId: input.rootWorkspaceId,
            environment: input.environment,
            title: input.title,
            ...(input.startPoint ? { startPoint: input.startPoint } : {}),
            ...(flags ? { appFlags: flags } : {}),
            ...(input.freeform ? { freeform: true } : {}),
            onCreated: (ref) => {
              key = sessionKey(ref);
              this.startingPrompts.set(key, held);
            },
          });
          return { ref: started.ref, promptDelivered };
        } catch (error) {
          promptDelivered();
          throw error;
        }
      },
      waitForStartingPrompt: (sessionRef) => this.waitForStartingPrompt(sessionRef),
      recordPick: (sessionRef, picker, value) => this.recordPick(sessionRef, picker, value),
      startThreadPromptGate: () => this.startThreadPromptHold?.promise ?? Promise.resolve(),
      isBuiltinExtensionEnabled: (name) => !this.disabledBuiltinExtensions.has(name),
      getQueuedComposerMessages: (sessionRef) => this.getQueuedComposerMessages(sessionRef),
      seedSession: (snapshot) => {
        this.noteSessionCreated(snapshot.ref);
        const key = sessionKey(snapshot.ref);
        this.sessionState.transcriptCache.set(key, []);
        this.sessionState.loadedTranscriptKeys.add(key);
        this.updateSessionConfig(snapshot.ref, snapshot.config);
        this.updateSessionUsage(snapshot.ref, snapshot.usage);
        this.updateLastRunOutcome(snapshot);
      },
      transcriptFor: (sessionRef) =>
        this.sessionState.transcriptCache.get(sessionKey(sessionRef)) ?? [],
      transcriptForKey: (key) => this.sessionState.transcriptCache.get(key) ?? [],
      replaceTranscript: (sessionRef, transcript) => {
        this.sessionState.transcriptCache.set(sessionKey(sessionRef), [...transcript]);
      },
      isTranscriptLoaded: (sessionRef) =>
        this.sessionState.loadedTranscriptKeys.has(sessionKey(sessionRef)),
      getSessionError: (sessionRef) =>
        this.sessionState.sessionErrorsBySession.get(sessionKey(sessionRef))?.message,
      setSessionError: (sessionRef, message) => {
        this.sessionState.sessionErrorsBySession.set(sessionKey(sessionRef), { message });
      },
      submitComposerToSession: (sessionRef, text, attachments, submitOptions) =>
        this.conversationOwner.submitComposerToSession(
          sessionRef,
          text,
          attachments,
          submitOptions,
        ),
      deliverBackgroundInstruction: (sessionRef, text, options) =>
        this.conversationOwner.deliverBackgroundInstruction(sessionRef, text, options),
      turnStartPending: (sessionRef) => this.turnStartPending(sessionRef),
      turnStartGranted: (sessionRef) => this.turnStartGranted(sessionRef),
      withdrawTurnStart: (sessionRef) => this.turnGate.withdraw(sessionKey(sessionRef)),
    });

    this.scheduledTaskOwner = createScheduledTaskOwner({
      driver: this.driver,
      initialize: () => this.initialize(),
      scheduledTasks: () => this.state.scheduledTasks,
      replaceScheduledTasks: (tasks) => {
        this.state = { ...this.state, scheduledTasks: [...tasks] };
      },
      persistScheduledTasks: () => this.persistScheduledTasks(),
      rescheduleScheduledTasks: () => this.scheduleScheduledTasks(),
      canWriteScheduledTasks: () => this.scheduledTasksWritable,
      emit: () => this.emit(),
      refreshState: (refreshOptions) => this.refreshState(refreshOptions),
      withError: (error) => this.withError(error),
      selectedWorkspaceId: () => this.state.selectedWorkspaceId,
      selectedSessionId: () => this.state.selectedSessionId,
      workspaces: () => this.state.workspaces,
      workspaceRefFromState: (workspaceId) => this.workspaceRefFromState(workspaceId),
      sessionFromState: (sessionRef) => this.sessionFromState(sessionRef),
      createForegroundSession: (input) => this.workspaceOwner.createSession(input),
      seedSession: (snapshot) => {
        this.noteSessionCreated(snapshot.ref);
        const key = sessionKey(snapshot.ref);
        this.sessionState.transcriptCache.set(key, []);
        this.sessionState.loadedTranscriptKeys.add(key);
        this.updateSessionConfig(snapshot.ref, snapshot.config);
      },
      ensureSessionSubscription: (sessionRef) => this.ensureSessionSubscription(sessionRef),
      ensureSessionReady: (sessionRef) => this.ensureSessionReady(sessionRef),
      buildCreateSessionOptions: (workspaceId) => this.buildCreateSessionOptions(workspaceId),
      updateComposerDraft: (sessionRef, draft) =>
        this.conversationOwner.updateComposerDraft(sessionRef, draft),
      deliverBackgroundInstruction: (sessionRef, text) =>
        this.conversationOwner.deliverBackgroundInstruction(sessionRef, text, {
          startedBy: "schedule",
        }),
      transcriptFor: (sessionRef) =>
        this.sessionState.transcriptCache.get(sessionKey(sessionRef)) ?? [],
    });

    this.workflowOwner = createWorkflowOwner({
      workflows: () => this.workflowRecords,
      saveWorkflows: (workflows) => this.saveWorkflows(workflows),
      workspacePath: (workspaceId) => this.workspaceRefFromState(workspaceId)?.path,
      isArchived: (ref) => {
        const session = this.sessionFromState(ref);
        return !session || Boolean(session.archivedAt);
      },
      isArchiving: (ref) => this.archivingThreads.has(sessionKey(ref)),
      isRunning: (ref) => this.sessionFromState(ref)?.status === "running",
      isPaused: (ref) => this.threadPauses.isPaused(ref),
      archiveLead: (ref, options) => this.workspaceOwner.archiveFinishedLead(ref, options),
      threadTitle: (ref) => this.sessionFromState(ref)?.title ?? "",
      publishWorkflows: () => {
        this.state = { ...this.state, workflows: this.workflowOwner.views() };
        this.emit();
      },
      pendingDialogs: (ref) =>
        this.sessionState.extensionUiBySession.get(sessionKey(ref))?.pendingDialogs ?? [],
      openDialogThreads: () =>
        this.state.workspaces.flatMap((workspace) =>
          workspace.sessions
            .map((session) => ({ workspaceId: workspace.id, sessionId: session.id }))
            .filter(
              (ref) =>
                (this.sessionState.extensionUiBySession.get(sessionKey(ref))?.pendingDialogs
                  .length ?? 0) > 0,
            ),
        ),
      decidesPlanChanges: (ref) => this.decidesPlanChanges(ref),
      cardRoute: (owner, dialog) =>
        cardRoute({ ...this.state, workflows: this.workflowOwner.views() }, owner, dialog),
      appendNote: (ref, note) => this.driver.appendThreadNote(ref, note),
      appendNoteOnce: async (ref, id, note) => {
        await this.ensureSessionReady(ref, { refreshCommands: false });
        return this.driver.appendThreadNoteOnce(ref, id, note);
      },
      respond: (ref, response) => this.answerDialog(ref, response),
      startLead: ({ projectWorkspaceId, title, startPoint, workflowSessionId }) => {
        const appFlags = workflowLeadFlag(
          workflowSessionId,
          (name) => !this.disabledBuiltinExtensions.has(name),
        );
        return this.workspaceOwner.startWorktreeThread({
          rootWorkspaceId: projectWorkspaceId,
          title,
          startPoint,
          ...(appFlags ? { appFlags } : {}),
        });
      },
      deliver: (ref, text, sender) =>
        this.conversationOwner.deliverBackgroundInstruction(ref, text, {
          alwaysQueue: true,
          threadMessage: {
            id: randomUUID(),
            kind: "message",
            appSender: sender.appSender,
            ...(sender.thread
              ? {
                  senderWorkspaceId: sender.thread.workspaceId,
                  senderSessionId: sender.thread.sessionId,
                }
              : {}),
          },
        }),
    });

    this.threadActivity = new ThreadActivityOwner({
      now: () => Date.now(),
      setInterval: (callback, ms) => {
        const handle = setInterval(callback, ms);
        handle.unref();
        return handle;
      },
      clearInterval: (handle) => clearInterval(handle as NodeJS.Timeout),
      isRunning: (key) => {
        const ref = this.activityRefs.get(key);
        return ref ? this.sessionFromState(ref)?.status === "running" : false;
      },
      transcriptFor: (key) => this.sessionState.transcriptCache.get(key) ?? [],
      titleFor: (key) => {
        const ref = this.activityRefs.get(key);
        return (ref ? this.sessionFromState(ref)?.title : undefined) ?? "";
      },
      summarize: async (input) => {
        const override = await options.summarizeThreadActivityOverride?.(input);
        return override !== undefined
          ? override
          : summarizeThreadActivity(input, {
              agentDir: dirname(resolveGlobalSettingsPath()),
              providerApiKey: (id) => this.providerApiKeys.get(id),
            });
      },
      changed: () => {
        this.emit();
      },
      warn: (message, error) => console.warn(message, error ?? ""),
    });

    this.mergeQueueOwner = createMergeQueueOwner(
      {
        load: () => readMergeQueueFile(this.mergeQueueFilePath),
        save: (file) => writeMergeQueueFile(this.mergeQueueFilePath, file),
        publish: (mergeQueue, mergeQueueMerged) => {
          this.state = { ...this.state, mergeQueue, mergeQueueMerged };
          this.emit();
        },
        threadTitle: (ref) => this.sessionFromState(ref)?.title ?? "",
        workspacePath: (workspaceId) => this.workspaceRefFromState(workspaceId)?.path,
        isArchived: (ref) => {
          const session = this.sessionFromState(ref);
          return !session || Boolean(session.archivedAt);
        },
        isArchiving: (ref) => this.archivingThreads.has(sessionKey(ref)),
        taskOf: (path) => {
          const state = readState(path);
          return { stage: state?.stage, approvedPr: state?.mergeApproval?.pr };
        },
        retriesOf: readCheckRetries,
        deliver: (ref, text) =>
          this.conversationOwner
            .deliverBackgroundInstruction(ref, text, {
              alwaysQueue: true,
              threadMessage: { id: randomUUID(), kind: "message", appSender: { kind: "pi-gui" } },
            })
            .then(() => undefined),
        runCommand: (ref, command) => this.runExtensionCommand(ref, command).then(() => undefined),
        notifyEject: (sessionRef, reason) => {
          this.emitSessionEvent(
            { type: "mergeQueueEjected", sessionRef, timestamp: new Date().toISOString(), reason },
            this.state,
          ).catch((error: unknown) => {
            console.error("[app-store] eject notice failed", error);
          });
        },
      },
      { gh: runGh },
    );

    this.threadPauses = new ThreadPauseOwner(
      {
        topology: () => this.pauseTopology(),
        runningThreads: () =>
          this.state.workspaces.flatMap((workspace) =>
            workspace.sessions
              .filter((session) => session.status === "running")
              .map((session) => ({ workspaceId: workspace.id, sessionId: session.id })),
          ),
        isRunning: (ref) => this.sessionFromState(ref)?.status === "running",
        isStoppedForBilling: (ref) => this.isStoppedForBilling(ref),
        queueOf: (ref) => this.getQueuedComposerMessages(ref),
        heldThreadMessagesOf: (ref) =>
          this.sessionState.heldThreadMessagesBySession.get(sessionKey(ref)) ?? [],
        requestPause: (ref) => this.driver.requestPause(ref),
        stopRun: async (ref) => {
          // A tool waiting on a question would keep the step alive, so Stop now answers it "no".
          if (!this.isWorkflowLead(ref)) {
            await this.cancelPendingDialogsForSession(ref, { questions: true, stop: true });
          }
          await this.driver.cancelCurrentRun(ref, { keepQueue: true });
        },
        prepareSession: (ref) => this.ensureSessionReady(ref).then(() => undefined),
        resumeAfterPause: (ref, note) => this.driver.resumeAfterPause(ref, note),
        changed: () => {
          this.emit();
          this.tickWorkflowsInBackground();
        },
      },
      new ThreadPauseStore(options.userDataDir),
    );
  }

  /* ── Lifecycle ──────────────────────────────────────────── */

  async initialize(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initializeInternal().then(() => this.startStartupSync());
    }
    return this.initPromise;
  }

  private startupSyncTargets: [string, string | undefined][] = [];
  /** The saved selection, for threads the catalog lists only after the startup scan. */
  private startupSelection: { workspaceId?: string; sessionId?: string } = {};

  /** Syncs the startup workspaces in the background, then refreshes the state. */
  private startStartupSync(): void {
    const targets = this.startupSyncTargets.splice(0);
    if (targets.length === 0) return;
    void (async () => {
      const diagnostics = await Promise.all(
        targets.map(([workspacePath, displayName]) =>
          this.syncStartupWorkspace(workspacePath, displayName),
        ),
      );
      await this.refreshState({
        startupSelection: this.startupSelection,
        refreshWorktrees: true,
        hydrateSelectedSession: false,
        markSelectedSessionViewed: false,
      });
      this.publishStartupDiagnostics([
        ...this.state.startupDiagnostics,
        ...diagnostics.filter((diagnostic): diagnostic is StartupDiagnostic => Boolean(diagnostic)),
      ]);
    })().catch((error: unknown) => {
      console.error("[app-store] startup workspace sync failed", error);
    });
  }

  refinePrompt(draft: string): Promise<PromptRefineResult> {
    return refinePrompt(
      { draft },
      {
        agentDir: dirname(resolveGlobalSettingsPath()),
        providerApiKey: (id) => this.providerApiKeys.get(id),
      },
    );
  }

  async getState(): Promise<DesktopAppState> {
    await this.initialize();
    return copyStateSharingChildren(this.state);
  }

  async getTaskWorkbenchTemplate(target: SessionRef): Promise<TaskWorkbenchTemplate | null> {
    await this.initialize();
    this.requireWorkbenchTask(target);
    return structuredClone(this.taskWorkbenchTemplatesBySession.get(sessionKey(target)) ?? null);
  }

  async saveTaskWorkbenchTemplate(
    target: SessionRef,
    template: TaskWorkbenchTemplate,
  ): Promise<void> {
    await this.initialize();
    this.requireWorkbenchTask(target);
    const key = sessionKey(target);
    const validated = decodeTaskWorkbenchTemplate(template);
    const previous = this.taskWorkbenchTemplatesBySession.get(key);
    this.taskWorkbenchTemplatesBySession.set(key, validated);
    try {
      // No emit: a save must not rearrange another window showing this task.
      await this.uiStatePersistence.flushNow({ uiStateOnly: true });
    } catch (error) {
      if (this.taskWorkbenchTemplatesBySession.get(key) === validated) {
        if (previous) this.taskWorkbenchTemplatesBySession.set(key, previous);
        else this.taskWorkbenchTemplatesBySession.delete(key);
      }
      throw error;
    }
  }

  private requireWorkbenchTask(target: SessionRef): void {
    if (!this.uiStatePersistence.ready)
      throw new Error("Saved UI state is unavailable; repair or restore it before saving layouts.");
    if (!this.sessionFromState(target))
      throw new Error("Workbench task does not exist in this workspace.");
  }

  /** The only way to set children: it keeps the window's slim links in step with them. */
  private orchestrationChildrenState(
    children: readonly OrchestrationChildThread[],
    workspaces: DesktopAppState["workspaces"] = this.state.workspaces,
  ): Pick<DesktopAppState, "orchestrationChildren" | "childThreadLinks"> {
    return {
      orchestrationChildren: children,
      childThreadLinks: childThreadLinksOf(
        children,
        this.state.childThreadLinks,
        workerRoleOfChild(workspaces),
      ),
    };
  }

  snapshot(): DesktopAppState {
    return copyStateSharingChildren(this.state);
  }

  applyView(view: DesktopAppViewState): DesktopAppState {
    this.state = this.projectStateForView(view, undefined);
    return copyStateSharingChildren(this.state);
  }

  findSessionRefByCwdAndSessionId(cwd: string, sessionId: string): SessionRef | undefined {
    const workspace = this.state.workspaces.find((entry) => resolve(entry.path) === resolve(cwd));
    return workspace?.sessions.some((session) => session.id === sessionId)
      ? { workspaceId: workspace.id, sessionId }
      : undefined;
  }

  /** Serves a tool-output image the window shows, by the URL its transcript row carries. */
  transcriptImageResponse(requestUrl: string): Response {
    return transcriptImageResponse(requestUrl, (key) => this.sessionState.transcriptCache.get(key));
  }

  async getStateForView(
    view: DesktopAppViewState,
    viewerRendererId: number | undefined,
  ): Promise<DesktopAppState> {
    await this.initialize();
    return this.projectStateForView(view, viewerRendererId);
  }

  async getSelectedTranscript(): Promise<SelectedTranscriptRecord | null> {
    await this.initialize();
    const sessionRef = this.selectedSessionRef();
    if (!sessionRef) {
      return null;
    }
    await this.ensureTranscriptLoaded(sessionRef);
    return this.buildSelectedTranscriptRecord(sessionRef);
  }

  async getSelectedTranscriptForView(
    view: DesktopAppViewState,
  ): Promise<SelectedTranscriptRecord | null> {
    await this.initialize();
    const sessionRef = this.selectedSessionRefForView(view);
    if (!sessionRef) {
      return null;
    }
    await this.ensureTranscriptLoaded(sessionRef);
    return this.buildSelectedTranscriptRecord(sessionRef);
  }

  projectStateForView(
    shownView: DesktopAppViewState,
    viewerRendererId: number | undefined,
    state: DesktopAppState = this.state,
    previousView?: DesktopAppViewState,
  ): DesktopAppState {
    const view = this.viewAfterEndedStart(shownView, state);
    const selectedWorkspaceId = this.resolveViewWorkspaceId(view.selectedWorkspaceId, state);
    const selectedSessionId = this.resolveViewSessionId(
      selectedWorkspaceId,
      view.selectedSessionId,
      state,
    );
    const sessionError = this.resolveSelectedSessionError(
      selectedWorkspaceId,
      selectedSessionId,
      false,
    );
    const previousWorkspaceId = previousView
      ? this.resolveViewWorkspaceId(previousView.selectedWorkspaceId, state)
      : selectedWorkspaceId;
    const previousSessionId = previousView
      ? this.resolveViewSessionId(previousWorkspaceId, previousView.selectedSessionId, state)
      : selectedSessionId;
    const selectionChanged =
      selectedWorkspaceId !== previousWorkspaceId || selectedSessionId !== previousSessionId;
    const matchesStateSelection =
      selectedWorkspaceId === state.selectedWorkspaceId &&
      selectedSessionId === state.selectedSessionId;
    const syncTargetsProjectedSession =
      (state.composerDraftSyncSource === "extension-editor-text" ||
        state.composerDraftSyncSource === "persist" ||
        state.composerDraftSyncSource === "command" ||
        state.composerDraftSyncSource === "queued-message-edit") &&
      this.composerDraftSyncTarget?.workspaceId === selectedWorkspaceId &&
      this.composerDraftSyncTarget?.sessionId === selectedSessionId;
    const activeView = view.activeView ?? state.activeView;
    const selectedRunId = view.selectedRunId ?? state.selectedRunId;
    const requestedStartId = view.selectedStartId ?? state.selectedStartId;
    const startShown =
      activeView !== "thread-start" ||
      state.threadStarts.some((start) => start.id === requestedStartId);
    const selectedStartId = startShown ? requestedStartId : "";
    const sidebarCollapsed = view.sidebarCollapsed ?? state.sidebarCollapsed;

    // No structuredClone: state is written immutably everywhere (every mutation
    // path rebuilds the objects it touches), so a shallow spread is already a
    // stable snapshot, and every consumer either only reads it or ships it over
    // IPC, which structured-clones the payload itself. Deep-cloning here ran
    // twice per publish and dominated main-process CPU while a thread streamed.
    return {
      ...state,
      selectedWorkspaceId,
      selectedSessionId,
      activeView: startShown ? activeView : "new-thread",
      selectedRunId,
      selectedStartId,
      sidebarCollapsed,
      composerDraft: this.resolveComposerDraft(selectedWorkspaceId, selectedSessionId),
      composerDraftSyncSource: selectionChanged
        ? "selection"
        : syncTargetsProjectedSession ||
            (matchesStateSelection &&
              state.composerDraftSyncSource !== "extension-editor-text" &&
              state.composerDraftSyncSource !== "persist" &&
              state.composerDraftSyncSource !== "command" &&
              state.composerDraftSyncSource !== "queued-message-edit")
          ? state.composerDraftSyncSource
          : "state",
      // A switch already carries its own selection sync. Reuse its nonce so the
      // push during the switch and the switch's IPC reply agree; a second nonce
      // made the reply re-apply the empty draft over text typed in between.
      // Reuse is safe: the renderer re-hydrates the draft whenever the thread changes.
      composerDraftSyncNonce:
        selectionChanged &&
        !(matchesStateSelection && state.composerDraftSyncSource === "selection")
          ? this.allocateComposerDraftSyncNonce(state.composerDraftSyncNonce)
          : state.composerDraftSyncNonce,
      composerAttachments: this.resolveComposerAttachments(selectedWorkspaceId, selectedSessionId),
      queuedComposerMessages: this.resolveQueuedComposerMessages(
        selectedWorkspaceId,
        selectedSessionId,
      ),
      failedMessages: this.resolveFailedMessages(selectedWorkspaceId, selectedSessionId),
      editingQueuedMessageId: this.resolveEditingQueuedMessageId(
        selectedWorkspaceId,
        selectedSessionId,
      ),
      overtakenQueuedEdit: this.resolveOvertakenQueuedEdit(selectedWorkspaceId, selectedSessionId),
      lastError: sessionError?.message ?? (selectedSessionId ? undefined : state.lastError),
      lastErrorShownInline:
        sessionError?.ownerRendererId !== undefined &&
        sessionError.ownerRendererId === viewerRendererId
          ? true
          : undefined,
    };
  }

  async flushPersistence(): Promise<void> {
    this.streamingUiPublisher.clear();
    await this.initialize();
    await Promise.allSettled(this.savesBeforeQuit);
    await this.persistUiState();
    await this.persistScheduledTasks();
    await this.scriptRuns.flush();
    await this.threadPauses.flush();
  }

  private scheduleOrchestrationSupervision(): void {
    const nextRunAt = orchestration.nextSupervisionRunAt(this.state.orchestrationChildren);
    if (
      nextRunAt &&
      nextRunAt === this.scheduledOrchestrationSupervisionRunAt &&
      this.orchestrationSupervisionTimer
    ) {
      return;
    }
    if (this.orchestrationSupervisionTimer) {
      clearTimeout(this.orchestrationSupervisionTimer);
      this.orchestrationSupervisionTimer = undefined;
    }
    this.scheduledOrchestrationSupervisionRunAt = nextRunAt;
    if (!nextRunAt) {
      return;
    }
    const delayMs = Math.max(0, Date.parse(nextRunAt) - Date.now());
    this.orchestrationSupervisionTimer = setTimeout(() => {
      this.orchestrationSupervisionTimer = undefined;
      this.scheduledOrchestrationSupervisionRunAt = undefined;
      void this.runOrchestrationSupervisionTick().catch((error: unknown) => {
        console.error("[app-store] runOrchestrationSupervisionTick failed", error);
      });
    }, delayMs);
    this.orchestrationSupervisionTimer.unref?.();
  }

  private scheduleScheduledTasks(): void {
    if (!this.scheduledTasksWritable) {
      if (this.scheduledTaskTimer) {
        clearTimeout(this.scheduledTaskTimer);
        this.scheduledTaskTimer = undefined;
      }
      this.scheduledTaskWakeAt = undefined;
      return;
    }
    // A task whose run is still in flight re-arms the timer when that run settles.
    const nextRunAt = earliestScheduledWakeAt(
      this.state.scheduledTasks.filter((task) => !isScheduledTaskInFlight(task.id)),
    );
    if (nextRunAt && nextRunAt === this.scheduledTaskWakeAt && this.scheduledTaskTimer) {
      return;
    }
    if (this.scheduledTaskTimer) {
      clearTimeout(this.scheduledTaskTimer);
      this.scheduledTaskTimer = undefined;
    }
    this.scheduledTaskWakeAt = nextRunAt;
    if (!nextRunAt) {
      return;
    }
    const delayMs = Math.min(Math.max(0, Date.parse(nextRunAt) - Date.now()), 2_147_483_647);
    this.scheduledTaskTimer = setTimeout(() => {
      this.scheduledTaskTimer = undefined;
      this.scheduledTaskWakeAt = undefined;
      void this.fireDueScheduledTasks().catch((error: unknown) => {
        console.error("[app-store] fireDueScheduledTasks failed", error);
        this.scheduleScheduledTasks();
      });
    }, delayMs);
    this.scheduledTaskTimer.unref?.();
  }

  // Runs inside initializeInternal, so it cannot go through the scheduled-task owner, whose
  // methods wait for initialization.
  private async sweepScheduledTasksOfArchivedThreads(): Promise<void> {
    if (!this.scheduledTasksWritable) {
      return;
    }
    const kept = withoutTasksOfArchivedThreads(this.state.scheduledTasks, this.state.workspaces);
    if (kept.length === this.state.scheduledTasks.length) {
      return;
    }
    this.state = { ...this.state, scheduledTasks: kept };
    try {
      await this.persistScheduledTasks();
    } catch (error) {
      console.error("[app-store] saving swept scheduled tasks failed", error);
    }
  }

  private async persistScheduledTasks(): Promise<void> {
    if (!this.scheduledTasksWritable) {
      return;
    }
    await writeScheduledTasksFile(this.scheduledTasksFilePath, this.state.scheduledTasks);
  }

  private async runOrchestrationSupervisionTick(): Promise<void> {
    await this.initialize();
    const result = this.orchestrationOwner.reconcileDueSupervisionLoops();
    if (result.changed) {
      this.schedulePersistUiState();
      this.emit();
    }
    this.scheduleOrchestrationSupervision();
  }

  async emitTestSessionEvent(event: SessionDriverEvent): Promise<void> {
    await this.initialize();
    await this.handleSessionEvent(event);
  }

  async emitTestSessionEvents(events: readonly SessionDriverEvent[]): Promise<void> {
    await this.initialize();
    this.publishHeld = true;
    try {
      for (const event of events) await this.handleSessionEvent(event);
    } finally {
      this.publishHeld = false;
    }
    this.emit();
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    void this.getState()
      .then(listener)
      .catch(() => undefined);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeToSelectedTranscript(listener: SelectedTranscriptListener): () => void {
    this.selectedTranscriptListeners.add(listener);
    void this.getSelectedTranscript()
      .then(listener)
      .catch(() => undefined);
    return () => {
      this.selectedTranscriptListeners.delete(listener);
    };
  }

  subscribeToExtensionUi(listener: (update: SessionExtensionUiUpdate) => void): () => void {
    this.extensionUiListeners.add(listener);
    return () => {
      this.extensionUiListeners.delete(listener);
    };
  }

  subscribeToProviderLimitStarts(listener: ProviderLimitStartListener): () => void {
    this.providerLimitStartListeners.add(listener);
    return () => {
      this.providerLimitStartListeners.delete(listener);
    };
  }

  subscribeToStalledTasks(listener: StalledListener): () => void {
    this.stalledListeners.add(listener);
    return () => {
      this.stalledListeners.delete(listener);
    };
  }

  /** Test hook: runs the silence check as of `at`; the app's own timed checks stop. */
  async checkSilence(at: number): Promise<void> {
    this.silenceTestTime = at;
    await this.silenceWatch.check();
  }

  private checkSilenceInBackground(): void {
    this.silenceWatch.check().catch((error: unknown) => {
      console.error("[app-store] the silence check failed", error);
    });
  }

  /** The time of the thread's own newest entry; its file is read again only after it changed. */
  private async lastOwnWriteOf(ref: SessionRef): Promise<number | undefined> {
    // The catalog of this process, not the runtime: a hung runtime must not stop the watch.
    const entry = await this.catalogStore.sessions.getSession(ref);
    const path = entry?.sessionFilePath ?? (await this.catalogStore.getSessionFile(ref));
    const file = path ? await stat(path).catch(() => undefined) : undefined;
    if (!path || !file) return undefined;
    const stamp = `${file.size}:${file.mtimeMs}`;
    const known = this.lastOwnWrites.get(path);
    if (known?.stamp === stamp) return known.time;
    const time = await lastOwnWrite(path);
    this.lastOwnWrites.set(path, { stamp, time });
    return time;
  }

  subscribeToSessionEvents(listener: SessionEventListener): () => void {
    this.sessionEventListeners.add(listener);
    return () => {
      this.sessionEventListeners.delete(listener);
    };
  }

  /* ── Workspace methods (delegated) ─────────────────────── */

  /** Serves `pi-workspace-icon:` requests from the stored icons. */
  workspaceIconResponse(url: string): Promise<Response> {
    return this.workspaceIcons.iconResponse(url);
  }

  /** A project's stored icon, as the phone's icon pages read it. */
  async readWorkspaceIcon(workspaceId: string) {
    return this.workspaceIcons.readIcon(workspaceId);
  }

  /** Resolves when pending icon detections and the state refreshes they caused are done. */
  async workspaceIconsSettled(): Promise<void> {
    await this.workspaceIcons.idle();
    await this.workspaceIconRefresh;
  }

  async hideWorkspaceIcon(workspaceId: string): Promise<DesktopAppState> {
    return this.workspaceOwner.hideWorkspaceIcon(workspaceId);
  }

  async detectWorkspaceIcon(workspaceId: string): Promise<DesktopAppState> {
    return this.workspaceOwner.detectWorkspaceIcon(workspaceId);
  }

  /** The project a workspace shows its icon for: a worktree uses its root project. */
  private iconWorkspace(workspaceId: string): { id: string; path: string; name: string } {
    const record = this.state.workspaces.find((entry) => entry.id === workspaceId);
    const root = record?.rootWorkspaceId
      ? this.state.workspaces.find((entry) => entry.id === record.rootWorkspaceId)
      : record;
    if (!root) throw new Error(`Unknown workspace: ${workspaceId}`);
    return { id: root.id, path: root.path, name: root.name };
  }

  async addWorkspace(path: string): Promise<DesktopAppState> {
    return this.workspaceOwner.addWorkspace(path);
  }

  getWorkspacePath(workspaceId: string): string | undefined {
    return this.state.workspaces.find((w) => w.id === workspaceId)?.path;
  }

  /** The current folders and their threads, for checks that must not wait on a state copy. */
  getWorkspaceRecords(): readonly WorkspaceRecord[] {
    return this.state.workspaces;
  }

  getSkillFilePath(workspaceId: string, filePath: string): string | undefined {
    return this.runtimeByWorkspace.get(workspaceId)?.skills.find((s) => s.filePath === filePath)
      ?.filePath;
  }

  getExtensionFilePath(workspaceId: string, filePath: string): string | undefined {
    return this.runtimeByWorkspace
      .get(workspaceId)
      ?.extensions.find((entry) => entry.path === filePath)?.path;
  }

  async renameWorkspace(workspaceId: string, displayName: string): Promise<DesktopAppState> {
    return this.workspaceOwner.renameWorkspace(workspaceId, displayName);
  }

  async removeWorkspace(workspaceId: string): Promise<DesktopAppState> {
    return this.workspaceOwner.removeWorkspace(workspaceId);
  }

  async reorderWorkspaces(order: readonly string[]): Promise<DesktopAppState> {
    await this.initialize();
    const primaryIds = new Set(
      this.state.workspaces.filter((w) => w.kind === "primary").map((w) => w.id),
    );
    const sanitized = [...new Set(order)].filter((id) => primaryIds.has(id));
    this.state = {
      ...this.state,
      workspaceOrder: sanitized,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async reorderPinnedSessions(order: readonly string[]): Promise<DesktopAppState> {
    await this.initialize();
    const pinnedSessionOrder = reconcilePinnedSessionOrder(
      this.sessionState.pinnedAtBySession,
      order,
    );
    this.sessionState.pinnedSessionOrder = [...pinnedSessionOrder];
    this.state = {
      ...this.state,
      pinnedSessionOrder,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async selectWorkspace(workspaceId: string): Promise<DesktopAppState> {
    return this.workspaceOwner.selectWorkspace(workspaceId);
  }

  async selectSession(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    return this.workspaceOwner.selectSession(target);
  }

  async selectSessionFast(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    await this.initialize();
    const sessionRef = toSessionRef(target);
    if (!this.sessionFromState(sessionRef)) {
      return this.withErrorHandling(async () =>
        this.refreshState({
          selectedWorkspaceId: target.workspaceId,
          selectedSessionId: target.sessionId,
          clearLastError: true,
          activeView: "threads",
        }),
      );
    }

    return this.withErrorHandling(async () => {
      this.applyFastSessionSelection(sessionRef);
      // Not awaited: the load waits for the thread's pi, and the caller holds the window's action queue.
      this.startSelectedSessionHydration(sessionRef);
      return copyStateSharingChildren(this.state);
    });
  }

  async renameSession(target: WorkspaceSessionTarget, title: string): Promise<DesktopAppState> {
    return this.workspaceOwner.renameSession(target, title);
  }

  async archiveSession(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    return this.workspaceOwner.archiveSession(target);
  }

  async unarchiveSession(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    return this.workspaceOwner.unarchiveSession(target);
  }

  async markSessionRead(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    await this.initialize();
    const sessionRef = toSessionRef(target);
    if (!this.sessionFromState(sessionRef)) {
      return this.withError(`Unknown session: ${target.workspaceId}:${target.sessionId}`);
    }
    if (!this.markSessionViewed(sessionRef)) {
      return copyStateSharingChildren(this.state);
    }
    this.state = {
      ...this.state,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async setSessionPinned(
    target: WorkspaceSessionTarget,
    pinned: boolean,
  ): Promise<DesktopAppState> {
    await this.initialize();
    const sessionRef = toSessionRef(target);
    const session = this.sessionFromState(sessionRef);
    if (!session) {
      return this.withError(`Unknown session: ${target.workspaceId}:${target.sessionId}`);
    }
    if (pinned && session.archivedAt) {
      return this.withError(
        `Cannot pin archived session: ${target.workspaceId}:${target.sessionId}`,
      );
    }

    const key = sessionKey(sessionRef);
    const currentPinnedAt = this.sessionState.pinnedAtBySession.get(key);
    const nextPinnedAt = pinned ? (currentPinnedAt ?? new Date().toISOString()) : undefined;
    if (currentPinnedAt === nextPinnedAt && session.pinnedAt === nextPinnedAt) {
      return copyStateSharingChildren(this.state);
    }

    if (nextPinnedAt) {
      this.sessionState.pinnedAtBySession.set(key, nextPinnedAt);
    } else {
      this.sessionState.pinnedAtBySession.delete(key);
    }
    this.sessionState.pinnedSessionOrder = pinnedOrder(
      this.sessionState.pinnedSessionOrder,
      key,
      nextPinnedAt !== undefined,
    );

    const pinnedSessionOrder = reconcilePinnedSessionOrder(
      this.sessionState.pinnedAtBySession,
      this.sessionState.pinnedSessionOrder,
    );
    this.sessionState.pinnedSessionOrder = [...pinnedSessionOrder];
    this.state = {
      ...this.state,
      workspaces: this.state.workspaces.map((workspaceEntry) =>
        workspaceEntry.id === target.workspaceId
          ? {
              ...workspaceEntry,
              sessions: workspaceEntry.sessions.map((entry) =>
                entry.id === target.sessionId
                  ? {
                      ...entry,
                      pinnedAt: nextPinnedAt,
                    }
                  : entry,
              ),
            }
          : workspaceEntry,
      ),
      pinnedAtBySession: mapToRecord(this.sessionState.pinnedAtBySession),
      pinnedSessionOrder,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  /* ── Worktree methods (delegated) ──────────────────────── */

  async forkThread(input: ForkThreadInput): Promise<DesktopAppState> {
    return this.workspaceOwner.forkThread(input);
  }

  async removeWorktree(input: RemoveWorktreeInput): Promise<DesktopAppState> {
    return this.workspaceOwner.removeWorktree(input);
  }

  /* ── Composer methods (delegated) ──────────────────────── */

  async updateComposerDraft(
    sessionRef: SessionRef | undefined,
    composerDraft: string,
    editedMessageId?: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.updateComposerDraft(sessionRef, composerDraft, editedMessageId);
  }

  async clearAnsweredComposerDraft(
    sessionRef: SessionRef,
    sentDraft: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.clearAnsweredComposerDraft(sessionRef, sentDraft);
  }

  async addComposerAttachments(
    sessionRef: SessionRef | undefined,
    attachments: readonly ComposerAttachment[],
  ): Promise<DesktopAppState> {
    return this.conversationOwner.addComposerAttachments(sessionRef, attachments);
  }

  async removeComposerAttachment(
    sessionRef: SessionRef | undefined,
    attachmentId: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.removeComposerAttachment(sessionRef, attachmentId);
  }

  async submitComposer(
    sessionRef: SessionRef | undefined,
    textInput: string,
    options?: DesktopSubmitOptions,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.submitComposer(sessionRef, textInput, options);
  }

  async editFailedMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
    draft: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.editFailedMessage(sessionRef, messageId, draft);
  }

  /** The text from the paired phone, sent like a user message that leaves the composer alone. */
  async submitPhoneMessage(
    sessionRef: SessionRef,
    text: string,
    deliverAs: "steer" | "followUp" | undefined,
    attachments: readonly ComposerAttachment[],
    messageId?: string,
  ): Promise<void> {
    return this.conversationOwner.submitPhoneMessage(
      sessionRef,
      text,
      deliverAs,
      attachments,
      messageId,
    );
  }

  hasPhoneMessage(sessionRef: SessionRef, messageId: string): Promise<boolean> {
    return this.conversationOwner.hasMessage(sessionRef, messageId);
  }

  /** The thread's cached transcript for the phone. It selects nothing and marks nothing viewed. */
  async getThreadTranscript(
    sessionRef: SessionRef,
  ): Promise<readonly TranscriptMessage[] | undefined> {
    await this.initialize();
    if (!this.sessionFromState(sessionRef)) {
      return undefined;
    }
    const key = sessionKey(sessionRef);
    if (this.transcriptsToReload.delete(key)) {
      this.sessionState.loadedTranscriptKeys.delete(key);
    }
    await this.ensureTranscriptLoaded(sessionRef);
    return this.sessionState.transcriptCache.get(key) ?? [];
  }

  composerSubmitNeedsSenderView(sessionRef: SessionRef | undefined, textInput: string): boolean {
    return this.conversationOwner.composerSubmitNeedsSenderView(sessionRef, textInput);
  }

  async runExtensionCommand(sessionRef: SessionRef, command: string): Promise<DesktopAppState> {
    return this.conversationOwner.runExtensionCommand(sessionRef, command);
  }

  async answerQuestionCard(
    sessionRef: SessionRef,
    answer: {
      readonly requestId: string;
      readonly option?: string;
      readonly text?: string;
      readonly withAttachments?: boolean;
      readonly untilOutcome?: boolean;
    },
    attachmentsFrom?: SessionRef,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.answerQuestionCard(sessionRef, answer, attachmentsFrom);
  }

  /** Shows why a card button did nothing, as the same toast an extension's notify uses. */
  reportExtensionActionFailure(sessionRef: SessionRef, error: unknown): DesktopAppState {
    const message = error instanceof Error ? error.message : String(error);
    this.addExtensionNotice(sessionRef, {
      id: `action-failure:${randomUUID()}`,
      level: "error",
      message: `Couldn't run that button: ${message}`,
      createdAt: new Date().toISOString(),
    });
    this.state = this.syncDerivedSessionState(
      { ...this.state, revision: this.state.revision + 1 },
      sessionRef,
    );
    return this.emit();
  }

  async editQueuedComposerMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
    currentDraft?: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.editQueuedComposerMessage(sessionRef, messageId, currentDraft);
  }

  async cancelQueuedComposerEdit(sessionRef: SessionRef | undefined): Promise<DesktopAppState> {
    return this.conversationOwner.cancelQueuedComposerEdit(sessionRef);
  }

  async removeQueuedComposerMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.removeQueuedComposerMessage(sessionRef, messageId);
  }

  async steerQueuedComposerMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.steerQueuedComposerMessage(sessionRef, messageId);
  }

  async replaceQueuedMessageTextFromPhone(
    sessionRef: SessionRef,
    messageId: string,
    text: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.replaceQueuedMessageText(sessionRef, messageId, text);
  }

  /**
   * The Stop button's steps (close questions, end the run, drop the queue) for a thread that
   * is running or has queued messages. Returns whether there was anything to stop.
   * `dropNotice` forgets the completion notice its parent would get for the stopped run.
   */
  private async stopThreadRunIfBusy(
    sessionRef: SessionRef,
    options: { readonly dropNotice?: boolean } = {},
  ): Promise<boolean> {
    if (options.dropNotice) {
      await this.orchestrationOwner.dropChildNotice(sessionRef);
    }
    // A start still waiting at the turn gate is dropped, so it never reaches the thread.
    const withdrew = this.turnGate.withdraw(sessionKey(sessionRef));
    const session = this.sessionFromState(sessionRef);
    if (
      !session ||
      (session.status !== "running" && this.getQueuedComposerMessages(sessionRef).length === 0)
    ) {
      return withdrew;
    }
    await this.conversationOwner.cancelCurrentRun(sessionRef);
    return true;
  }

  isSubThread(sessionRef: SessionRef): boolean {
    return !isTopLevel(this.pauseTopology(), sessionRef);
  }

  /** The parent of a thread that another thread started. Indexed, because the runtime status asks for every thread on every state change. */
  private parentOfChild(sessionRef: SessionRef): SessionRef | undefined {
    const children = this.state.orchestrationChildren;
    if (this.parentIndex?.children !== children) {
      const parents = new Map<string, SessionRef>();
      for (const child of children) {
        const key = sessionKey({
          workspaceId: child.childWorkspaceId,
          sessionId: child.childSessionId,
        });
        // The first link of a child decides, as a search from the start of the list would.
        if (parents.has(key)) continue;
        parents.set(key, {
          workspaceId: child.parentWorkspaceId,
          sessionId: child.parentSessionId,
        });
      }
      this.parentIndex = { children, parents };
    }
    return this.parentIndex.parents.get(sessionKey(sessionRef));
  }

  private pauseTopology(): PauseTopology {
    return { childLinks: this.state.orchestrationChildren, workflows: this.state.workflows };
  }

  async cancelCurrentRun(sessionRef: SessionRef | undefined): Promise<DesktopAppState> {
    await this.initialize();
    if (!sessionRef || !this.sessionFromState(sessionRef)) {
      return this.emit();
    }
    await stopTree(
      {
        topology: () => this.pauseTopology(),
        stopTop: async (ref) => {
          this.turnGate.withdraw(sessionKey(ref));
          await this.conversationOwner.cancelCurrentRun(ref);
        },
        stopBelow: async (ref) => {
          await this.stopThreadRunIfBusy(ref, { dropNotice: true });
        },
      },
      sessionRef,
    );
    return this.emit();
  }

  async getSessionTree(target: WorkspaceSessionTarget): Promise<SessionTreeSnapshot> {
    await this.initialize();
    const sessionRef = toSessionRef(target);
    await this.ensureSessionReady(sessionRef);
    return this.driver.getSessionTree(sessionRef);
  }

  async navigateSessionTree(
    target: WorkspaceSessionTarget,
    targetId: string,
    options?: NavigateSessionTreeOptions,
  ): Promise<{ readonly state: DesktopAppState; readonly result: NavigateSessionTreeResult }> {
    await this.initialize();
    const sessionRef = toSessionRef(target);
    await this.ensureSessionReady(sessionRef);

    const result = await this.driver.navigateSessionTree(sessionRef, targetId, options);
    if (!result.cancelled && !result.aborted) {
      await this.reloadTranscriptFromDriver(sessionRef);
      await this.refreshSessionCommandsFor(sessionRef);
      const state = await this.refreshState({
        selectedWorkspaceId: target.workspaceId,
        selectedSessionId: target.sessionId,
        clearLastError: true,
        markSelectedSessionViewed: false,
      });
      return { state, result };
    }

    return {
      state: copyStateSharingChildren(this.state),
      result,
    };
  }

  /* ── Session / thread methods (delegated) ───────────────── */

  async startThread(input: StartThreadInput): Promise<DesktopAppState> {
    return this.workspaceOwner.startThread(input);
  }

  /** The phone's New project host, over this store's workspace owner. */
  phoneCreateHost(): PhoneCreateHost {
    return createPhoneCreateHost(this.workspaceOwner);
  }

  async startThreadFromPhone(input: StartThreadInput): Promise<SessionRef> {
    return this.workspaceOwner.startThreadFromPhone(input);
  }

  async createSession(input: CreateSessionInput): Promise<DesktopAppState> {
    return this.workspaceOwner.createSession(input);
  }

  async sendChildThreadFollowUp(input: SendChildThreadFollowUpInput): Promise<DesktopAppState> {
    const state = await this.orchestrationOwner.sendChildThreadFollowUp(input);
    this.scheduleOrchestrationSupervision();
    return state;
  }

  async createChildThreadToolResult(
    parentRef: SessionRef,
    input: {
      readonly prompt: string;
      readonly toolCallId: string;
      readonly settings?: HelperSettings;
    },
  ) {
    await this.initialize();
    return this.orchestrationOwner.createChildThreadToolResult(parentRef, input);
  }

  async startThreadToolResult(
    callerRef: SessionRef,
    input: { readonly title: string; readonly prompt: string; readonly process?: ThreadProcess },
  ) {
    await this.initialize();
    return this.orchestrationOwner.startThreadToolResult(callerRef, input);
  }

  listThreadsToolResult(parentRef: SessionRef, workspace?: string) {
    return this.orchestrationOwner.listThreadsToolResult(parentRef, workspace);
  }

  async archiveChildThreadsToolResult(parentRef: SessionRef, threadIds: readonly string[]) {
    await this.initialize();
    return this.orchestrationOwner.archiveChildThreadsToolResult(parentRef, threadIds);
  }

  async readThreadToolResult(parentRef: SessionRef, threadId: string) {
    await this.initialize();
    return this.orchestrationOwner.readThreadToolResult(parentRef, threadId);
  }

  async sendMessageToThreadToolResult(
    parentRef: SessionRef,
    input: { readonly threadId: string; readonly message: string },
  ) {
    await this.initialize();
    return this.orchestrationOwner.sendMessageToThreadToolResult(parentRef, input);
  }

  /**
   * A lead's task entered done: every thread it started, directly or further down, stops with
   * a note, and the scheduled tasks created by or targeting the lead or those threads complete.
   * The lead's own run goes on; it is the one that moved the task to done.
   */
  /** A note in a stopped thread's transcript saying who stopped it and why; it starts no turn. */
  private appendStopNote(sessionRef: SessionRef, text: string): Promise<void> {
    return this.driver.appendThreadNote(sessionRef, { customType: "pi-gui-thread-stopped", text });
  }

  /** The pull requests main knows for the thread's folder; undefined when it knows none yet. */
  pullRequestsForSession(ref: SessionRef): readonly PullRequestRecord[] | undefined {
    const workspace = this.state.workspaces.find((entry) => entry.id === ref.workspaceId);
    return workspace ? this.pullRequests.pullRequestsFor(workspace.path) : undefined;
  }

  async standDownTask(leadRef: SessionRef): Promise<void> {
    await this.initialize();
    const descendants = descendantThreads(this.state.childThreadLinks, leadRef);
    for (const thread of descendants) {
      // The lead is done with them, so it is owed no notice that their runs ended.
      if (await this.stopThreadRunIfBusy(thread, { dropNotice: true })) {
        await this.appendStopNote(thread, "Stopped: the task is done.").catch((error: unknown) => {
          console.warn("[app-store] stand-down note failed:", error);
        });
      }
    }
    await this.scheduledTaskOwner.completeScheduledTasksOfThreads([leadRef, ...descendants]);
    await this.workspaceOwner.archiveDescendants(leadRef);
    await this.refreshState({ markSelectedSessionViewed: false });
  }

  async runParentCommand(childRef: SessionRef, command: string): Promise<void> {
    const link = this.state.orchestrationChildren.find(
      (child) =>
        child.childWorkspaceId === childRef.workspaceId &&
        child.childSessionId === childRef.sessionId,
    );
    if (!link) return;
    await this.runExtensionCommand(
      { workspaceId: link.parentWorkspaceId, sessionId: link.parentSessionId },
      command,
    );
  }

  async stopChildThreadToolResult(
    parentRef: SessionRef,
    input: { readonly threadId: string; readonly reason: string },
  ) {
    await this.initialize();
    return this.orchestrationOwner.stopChildThreadToolResult(parentRef, input);
  }

  async setChildSupervisionLoop(input: SetChildSupervisionLoopInput): Promise<DesktopAppState> {
    const state = await this.orchestrationOwner.setChildSupervisionLoopGate(input);
    this.scheduleOrchestrationSupervision();
    return state;
  }

  async createScheduledTask(input: CreateScheduledTaskInput): Promise<DesktopAppState> {
    const state = await this.scheduledTaskOwner.createScheduledTask(input);
    this.scheduleScheduledTasks();
    return state;
  }

  async updateScheduledTask(id: string, patch: UpdateScheduledTaskInput): Promise<DesktopAppState> {
    const state = await this.scheduledTaskOwner.updateScheduledTask(id, patch);
    this.scheduleScheduledTasks();
    return state;
  }

  async deleteScheduledTask(id: string): Promise<DesktopAppState> {
    const state = await this.scheduledTaskOwner.deleteScheduledTask(id);
    this.scheduleScheduledTasks();
    return state;
  }

  async beginScheduledTaskInterview(): Promise<DesktopAppState> {
    return this.scheduledTaskOwner.beginScheduledTaskInterview();
  }

  workflowOf(ref: SessionRef): WorkflowView | null {
    return (
      this.state.workflows.find(
        (entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId,
      ) ?? null
    );
  }

  async changeWorkflow(ref: SessionRef, change: PlanChange): Promise<PlanChangeResult> {
    await this.initialize();
    const result = await this.workflowOwner.changeWorkflow(ref, change);
    if (result.saved) this.tickWorkflowsInBackground();
    return result;
  }

  /** The project a thread's workspace belongs to: a worktree maps to its primary checkout. */
  projectWorkspaceIdOf(workspaceId: string): string {
    return (
      this.state.workspaces.find((workspace) => workspace.id === workspaceId)?.rootWorkspaceId ??
      workspaceId
    );
  }

  /** The thread becomes the workflow thread and the first pass starts the leads. False when it already has one. */
  async addWorkflow(
    ref: SessionRef,
    workflow: Omit<WorkflowRecord, "workspaceId" | "sessionId" | "projectWorkspaceId">,
  ): Promise<boolean> {
    await this.initialize();
    const added = await this.workflowOwner.addWorkflow({
      ...workflow,
      ...ref,
      projectWorkspaceId: this.projectWorkspaceIdOf(ref.workspaceId),
    });
    if (added) this.tickWorkflowsInBackground();
    return added;
  }

  async answerWorkflowQuestion(
    caller: SessionRef,
    questionId: string,
    answer: string,
    decision?: AnswerDecision,
  ): Promise<AnswerResult> {
    await this.initialize();
    return this.workflowOwner.answerQuestion(caller, questionId, answer, decision);
  }

  async putWorkflowQuestion(caller: SessionRef, input: UserQuestion): Promise<PutResult> {
    await this.initialize();
    return this.workflowOwner.putQuestion(caller, input);
  }

  tickWorkflows(): Promise<void> {
    return this.workflowOwner.tick();
  }

  async tickTaskProgress(): Promise<void> {
    await this.tickTaskStorage();
    return this.taskProgress.refresh();
  }

  /** Reads the sizes, then rebuilds the list: a title or the set of tasks may have changed too. */
  private async tickTaskStorage(): Promise<void> {
    await this.taskStorage.tick();
    this.updateTaskStorageList();
  }

  private tickTaskProgressInBackground(): void {
    // Sizes first: the progress pass puts a heavy task's size on its row.
    this.tickTaskStorage()
      .then(() => this.taskProgress.tick())
      .catch((error: unknown) => {
        console.error("[app-store] tickTaskProgress failed", error);
      });
  }

  private taskProgressLeads(): { key: string; path: string }[] {
    const leads = new Map<string, string>();
    const ended: readonly string[] = ["Done", "Merged", "Closed"];
    for (const workspace of this.state.workspaces)
      for (const session of workspace.sessions) {
        const { stage } = splitStageTitle(session.title);
        if (stage && !ended.includes(stage))
          leads.set(
            sessionKey({ workspaceId: workspace.id, sessionId: session.id }),
            workspace.path,
          );
      }
    for (const record of this.workflowRecords)
      for (const node of record.nodes)
        if (node.status === "running" && node.lead)
          leads.set(sessionKey(node.lead), node.lead.path);
    // The owner of a worktree with a known size, so that a heavy task shows it at any stage.
    for (const entry of this.worktreeTracker.live())
      if (entry.totalsKept && !leads.has(sessionKey(entry.owner)))
        leads.set(sessionKey(entry.owner), entry.path);
    return [...leads].map(([key, path]) => ({ key, path }));
  }

  private tickWorkflowsInBackground(): void {
    this.tickWorkflows().catch((error: unknown) => {
      console.error("[app-store] tickWorkflows failed", error);
    });
  }

  private async saveWorkflows(workflows: readonly WorkflowRecord[]): Promise<void> {
    this.workflowRecords = workflows;
    this.state = { ...this.state, workflows: this.workflowOwner.views() };
    await writeWorkflowsFile(this.workflowsFilePath, workflows);
    this.emit();
  }

  /** The lifecycle plugin reported a merge approval: the task joins the back of its lane. */
  async joinMergeQueue(
    ref: SessionRef,
    input: { readonly pr: number; readonly url: string; readonly base: string },
  ): Promise<void> {
    await this.initialize();
    // A Merge answer from the sidebar starts no run: the join is its outcome, so it does not wait for the queue file to be saved.
    this.settleQuickAnswer(ref);
    await this.mergeQueueOwner.join(ref, input);
    this.tickMergeQueueInBackground();
  }

  /** The user removes a task from the merge queue; its lead clears the approval. */
  async leaveMergeQueue(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    await this.initialize();
    const result = await this.mergeQueueOwner.leave(toSessionRef(target));
    if (!result.ok) throw new Error(result.reason);
    this.tickMergeQueueInBackground();
    return this.emit();
  }

  /** The user resumes a paused lane. */
  async resumeMergeLane(laneId: string): Promise<DesktopAppState> {
    await this.initialize();
    const result = await this.mergeQueueOwner.resume(laneId);
    if (!result.ok) throw new Error(result.reason);
    this.tickMergeQueueInBackground();
    return this.emit();
  }

  tickMergeQueue(): Promise<void> {
    return this.mergeQueueOwner.tick();
  }

  private tickMergeQueueInBackground(): void {
    this.tickMergeQueue().catch((error: unknown) => {
      console.error("[app-store] tickMergeQueue failed", error);
    });
  }

  private startMergeQueueTimer(): void {
    if (this.mergeQueueTimer) return;
    this.tickMergeQueueInBackground();
    this.mergeQueueTimer = setInterval(() => this.tickMergeQueueInBackground(), 30_000);
    this.mergeQueueTimer.unref();
  }

  async fireDueScheduledTasks(now?: Date): Promise<DesktopAppState> {
    const state = await this.scheduledTaskOwner.fireDueScheduledTasks(now);
    this.scheduleScheduledTasks();
    return state;
  }

  async createScheduledTaskToolResult(parentRef: SessionRef, input: CreateScheduledTaskInput) {
    const result = await this.scheduledTaskOwner.createScheduledTaskToolResult(parentRef, input);
    this.scheduleScheduledTasks();
    return result;
  }

  async listScheduledTasksToolResult() {
    await this.initialize();
    return this.scheduledTaskOwner.listScheduledTasksToolResult();
  }

  async updateScheduledTaskToolResult(input: {
    readonly taskId: string;
    readonly patch: UpdateScheduledTaskInput;
  }) {
    const result = await this.scheduledTaskOwner.updateScheduledTaskToolResult(input);
    this.scheduleScheduledTasks();
    return result;
  }

  /* ── Script runs ───────────────────────────────────────── */

  subscribeToScriptRunOutput(listener: (chunk: ScriptRunOutputChunk) => void): () => void {
    this.scriptRunOutputListeners.add(listener);
    return () => {
      this.scriptRunOutputListeners.delete(listener);
    };
  }

  subscribeToScriptRunEnds(listener: (run: ScriptRunRecord) => void): () => void {
    this.scriptRunEndListeners.add(listener);
    return () => {
      this.scriptRunEndListeners.delete(listener);
    };
  }

  scriptRunGroupsStopping(): boolean {
    return this.scriptRuns.hasStoppingGroups();
  }

  activeScriptRunCount(): number {
    return this.scriptRuns.activeCount();
  }

  async stopScriptRunsForQuit(): Promise<void> {
    await this.scriptRuns.stopAllForQuit();
  }

  private primaryWorkspace(workspaceId: string): WorkspaceRecord {
    const workspace = this.state.workspaces.find((entry) => entry.id === workspaceId);
    if (!workspace || workspace.kind !== "primary") {
      throw new Error(`Scripts can only run in a project folder: ${workspaceId}`);
    }
    return workspace;
  }

  async listProjectScripts(workspaceId: string): Promise<ProjectScriptCatalog> {
    await this.initialize();
    const workspace = this.primaryWorkspace(workspaceId);
    const [groups, branchLabel] = await Promise.all([
      discoverProjectScripts(workspace.path),
      readBranchLabel(workspace.path),
    ]);
    return {
      workspaceId,
      folderName: basename(workspace.path),
      ...(branchLabel ? { branchLabel } : {}),
      groups,
      pinnedScriptIds: this.scriptRuns.pinnedScriptIds(workspaceId),
    };
  }

  async startScriptRun(workspaceId: string, scriptId: string): Promise<DesktopAppState> {
    await this.launchScriptRun(workspaceId, scriptId);
    return copyStateSharingChildren(this.state);
  }

  async startScriptRunFromPhone(workspaceId: string, scriptId: string): Promise<string> {
    return (await this.launchScriptRun(workspaceId, scriptId)).id;
  }

  private async launchScriptRun(workspaceId: string, scriptId: string): Promise<ScriptRunRecord> {
    await this.initialize();
    const workspace = this.primaryWorkspace(workspaceId);
    const groups = await discoverProjectScripts(workspace.path);
    const script = groups.flatMap((group) => group.scripts).find((entry) => entry.id === scriptId);
    if (!script) {
      throw new Error(`Unknown script: ${scriptId}`);
    }
    return this.scriptRuns.start(workspaceId, workspace.path, script);
  }

  async stopScriptRun(runId: string): Promise<DesktopAppState> {
    await this.initialize();
    this.scriptRuns.stop(runId);
    return copyStateSharingChildren(this.state);
  }

  async setScriptRunArchived(runId: string, archived: boolean): Promise<DesktopAppState> {
    await this.initialize();
    this.scriptRuns.setArchived(runId, archived);
    return copyStateSharingChildren(this.state);
  }

  async setProjectScriptPinned(
    workspaceId: string,
    scriptId: string,
    pinned: boolean,
  ): Promise<ProjectScriptCatalog> {
    await this.initialize();
    this.primaryWorkspace(workspaceId);
    this.scriptRuns.setPinned(workspaceId, scriptId, pinned);
    return this.listProjectScripts(workspaceId);
  }

  async getScriptRunOutput(runId: string): Promise<ScriptRunOutputSnapshot> {
    await this.initialize();
    return this.scriptRuns.output(runId);
  }

  async selectScriptRun(runId: string): Promise<DesktopAppState> {
    await this.initialize();
    if (!this.state.scriptRuns.some((run) => run.id === runId)) {
      throw new Error(`Unknown run: ${runId}`);
    }
    this.state = {
      ...this.state,
      activeView: "run",
      selectedRunId: runId,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    return this.emit();
  }

  /**
   * A window still on a start that ended (the hand-over did not list it yet) shows the thread
   * the start became: a start's id is its thread's id.
   */
  private viewAfterEndedStart(
    view: DesktopAppViewState,
    state: DesktopAppState,
  ): DesktopAppViewState {
    if ((view.activeView ?? state.activeView) !== "thread-start") return view;
    const startId = view.selectedStartId ?? state.selectedStartId;
    if (state.threadStarts.some((start) => start.id === startId)) return view;
    if (!this.finishedThreadStartIds.has(startId)) return view;
    for (const workspace of state.workspaces) {
      for (const session of workspace.sessions) {
        if (`${workspace.id}:${session.id}` === startId) {
          return {
            ...view,
            activeView: "threads",
            selectedWorkspaceId: workspace.id,
            selectedSessionId: session.id,
            selectedStartId: "",
          };
        }
      }
    }
    return view;
  }

  /** Adds or replaces a starting thread, newest first. */
  putThreadStart(record: ThreadStartRecord): void {
    const others = this.state.threadStarts.filter((start) => start.id !== record.id);
    const known = others.length !== this.state.threadStarts.length;
    this.state = {
      ...this.state,
      threadStarts: known
        ? this.state.threadStarts.map((start) => (start.id === record.id ? record : start))
        : [record, ...others],
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  removeThreadStart(id: string): void {
    this.finishedThreadStartIds.add(id);
    if (!this.state.threadStarts.some((start) => start.id === id)) return;
    this.state = {
      ...this.state,
      threadStarts: this.state.threadStarts.filter((start) => start.id !== id),
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  async showThreadStart(id: string): Promise<DesktopAppState> {
    this.state = {
      ...this.state,
      activeView: "thread-start",
      selectedStartId: id,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    return this.emit();
  }

  async selectThreadStart(id: string): Promise<DesktopAppState> {
    await this.initialize();
    if (!this.state.threadStarts.some((start) => start.id === id)) {
      throw new Error(`Unknown thread start: ${id}`);
    }
    return this.showThreadStart(id);
  }

  async dismissThreadStart(id: string): Promise<DesktopAppState> {
    await this.initialize();
    const start = this.state.threadStarts.find((entry) => entry.id === id);
    if (!start) throw new Error(`Unknown thread start: ${id}`);
    if (start.status === "running") {
      throw new Error("A thread that is still being set up cannot be dismissed");
    }
    const shown = this.state.activeView === "thread-start" && this.state.selectedStartId === id;
    this.state = {
      ...this.state,
      threadStarts: this.state.threadStarts.filter((entry) => entry.id !== id),
      ...(shown ? { activeView: "new-thread" as const, selectedStartId: "" } : {}),
      revision: this.state.revision + 1,
    };
    return this.emit();
  }

  /** Shows the real thread in the calling window, as a finished start does. */
  async openStartedThread(id: string, ref: SessionRef): Promise<DesktopAppState> {
    await this.initialize();
    // The window's view is applied before its action runs, so this is the view as it is now.
    if (
      this.state.activeView !== "thread-start" ||
      this.state.selectedStartId !== id ||
      !this.sessionFromState(ref)
    ) {
      return copyStateSharingChildren(this.state);
    }
    this.applyFastSessionSelection(ref);
    this.startSelectedSessionHydration(ref);
    return copyStateSharingChildren(this.state);
  }

  setThreadStartHandOver(handOver: (id: string, ref: SessionRef) => Promise<void>): void {
    this.threadStartHandOver = handOver;
  }

  private async handOverThreadStart(id: string, ref: SessionRef): Promise<void> {
    await this.threadStartHandOver?.(id, ref);
  }

  /* ── View / UI state ───────────────────────────────────── */

  async setActiveView(activeView: AppView): Promise<DesktopAppState> {
    await this.initialize();
    if (this.state.activeView === "threads" && activeView !== "threads") {
      const sessionRef = this.selectedSessionRef();
      if (sessionRef) {
        await this.cancelPendingDialogsForSession(sessionRef);
      }
    }
    this.state = {
      ...this.state,
      activeView,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    if (activeView === "threads") {
      this.markSelectedSessionViewedIfVisible();
    }
    this.schedulePersistUiState();
    return this.emit();
  }

  async setSidebarCollapsed(sidebarCollapsed: boolean): Promise<DesktopAppState> {
    await this.initialize();
    if (this.state.sidebarCollapsed === sidebarCollapsed) {
      return copyStateSharingChildren(this.state);
    }
    this.state = {
      ...this.state,
      sidebarCollapsed,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async setThreadGrouping(threadGrouping: ThreadGrouping): Promise<DesktopAppState> {
    await this.initialize();
    if (this.state.threadGrouping === threadGrouping) {
      return copyStateSharingChildren(this.state);
    }
    this.state = {
      ...this.state,
      threadGrouping,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async setWorkspaceCollapsed(workspaceId: string, collapsed: boolean): Promise<DesktopAppState> {
    await this.initialize();
    const collapsedWorkspaceIds = new Set(this.state.collapsedWorkspaceIds);
    if (collapsedWorkspaceIds.has(workspaceId) === collapsed) {
      return copyStateSharingChildren(this.state);
    }
    if (collapsed) collapsedWorkspaceIds.add(workspaceId);
    else collapsedWorkspaceIds.delete(workspaceId);
    this.state = {
      ...this.state,
      collapsedWorkspaceIds: [...collapsedWorkspaceIds],
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async setNotificationPreferences(
    preferences: Partial<NotificationPreferences>,
  ): Promise<DesktopAppState> {
    await this.initialize();
    const previous = this.state.notificationPreferences;
    const next = { ...previous, ...preferences };
    this.state = {
      ...this.state,
      notificationPreferences: next,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      if (this.state.notificationPreferences === next) {
        this.state = { ...this.state, notificationPreferences: previous };
      }
    });
    return this.emit();
  }

  /** The driver's question: may this queued message start a turn? */
  acquireTurnSlot(
    request: { readonly sessionRef: SessionRef; readonly messageId: string },
    signal: AbortSignal,
  ): Promise<void> {
    const key = sessionKey(request.sessionRef);
    this.turnRefs.set(key, request.sessionRef);
    return this.turnGate.acquire(key, request.messageId, signal);
  }

  releaseTurnSlot(sessionRef: SessionRef, messageId: string): void {
    this.turnGate.release(sessionKey(sessionRef), messageId);
  }

  /** True while an agent start for the thread waits at the turn gate. */
  turnStartPending(sessionRef: SessionRef): boolean {
    return this.turnGate.pending(sessionKey(sessionRef));
  }

  /** True between a granted turn start and the thread's turn running. */
  turnStartGranted(sessionRef: SessionRef): boolean {
    return this.turnGate.granted(sessionKey(sessionRef));
  }

  setViewedThreads(viewed: () => ReadonlySet<string>): void {
    this.viewedThreads = viewed;
  }

  /** Test hook: one machine load reading, per CPU core, at a time in milliseconds. */
  feedTurnLoad(perCore: number, atMs: number): void {
    this.loadMonitor.feed(perCore, atMs);
  }

  /** Test hook: one free-space reading in bytes. */
  feedDiskFree(freeBytes: number): void {
    this.diskMonitor.feed(freeBytes);
  }

  diskLevel(): DiskLevel {
    return this.diskMonitor.level();
  }

  private readonly diskWaiters: (() => void)[] = [];

  waitForDiskSpace(): Promise<void> {
    if (this.diskMonitor.level() !== "critical") return Promise.resolve();
    return new Promise((resolve) => this.diskWaiters.push(resolve));
  }

  private onDiskChange(level: DiskLevel): void {
    if (level !== "critical") {
      for (const resolve of this.diskWaiters.splice(0)) resolve();
    }
    this.turnGate.setDiskLevel(level);
    this.threadPauses.setDiskCritical(level === "critical").catch((error: unknown) => {
      console.warn("[disk-space] stopping or continuing threads failed", error);
    });
    this.emit();
  }

  /** The banner state, read from the monitor at every publish so it never goes stale. */
  private withDiskSpace(input: DesktopAppState): DesktopAppState {
    const level = this.diskMonitor.level();
    const freeBytes = this.diskMonitor.freeBytes();
    if (level === "normal" || freeBytes === undefined) {
      if (input.diskSpace === undefined) return input;
      const { diskSpace: _removed, ...rest } = input;
      return rest;
    }
    const settings = input.turnSlotSettings;
    const resumeAtGb = (level === "low" ? settings.diskLowGb : settings.diskCriticalGb) + 2;
    const previous = input.diskSpace;
    if (
      previous?.level === level &&
      previous.freeBytes === freeBytes &&
      previous.resumeAtGb === resumeAtGb
    ) {
      return input;
    }
    return { ...input, diskSpace: { level, freeBytes, resumeAtGb } };
  }

  /** Merges the given fields onto the current settings, so concurrent edits of other fields survive. */
  async setTurnSlotSettings(patch: Partial<TurnSlotSettings>): Promise<DesktopAppState> {
    await this.initialize();
    const settings = { ...this.state.turnSlotSettings, ...patch };
    const problem = validateTurnSlotSettings(settings);
    if (problem) {
      throw new Error(problem);
    }
    const previous = this.state.turnSlotSettings;
    this.state = {
      ...this.state,
      turnSlotSettings: settings,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      if (this.state.turnSlotSettings === settings) {
        this.state = { ...this.state, turnSlotSettings: previous };
      }
    });
    this.applyTurnSlotSettings();
    return this.emit();
  }

  private applyTurnSlotSettings(notify = true): void {
    this.loadMonitor.configure(this.state.turnSlotSettings);
    this.diskMonitor.configure(this.state.turnSlotSettings);
    this.turnGate.setSettings(this.state.turnSlotSettings, notify);
  }

  async pauseThread(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    await this.initialize();
    await this.threadPauses.pause(toSessionRef(target));
    return this.emit();
  }

  async stopPausingThread(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    await this.initialize();
    await this.threadPauses.stopNow(toSessionRef(target));
    return this.emit();
  }

  async resumeThread(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    await this.initialize();
    await this.threadPauses.resume(toSessionRef(target));
    return this.emit();
  }

  async pauseAllThreads(): Promise<DesktopAppState> {
    await this.initialize();
    await this.threadPauses.pauseAll();
    return this.emit();
  }

  async resumeAllThreads(): Promise<DesktopAppState> {
    await this.initialize();
    await this.threadPauses.resumeAll();
    return this.emit();
  }

  /** Threads that are working: running with no open dialog. */
  workingThreadRefs(): SessionRef[] {
    return workingThreadRefs(
      this.state.workspaces,
      (key) => this.sessionState.extensionUiBySession.get(key)?.pendingDialogs ?? [],
    );
  }

  /** Working threads, for the quit prompt. */
  workingThreadCount(): number {
    return this.workingThreadRefs().length;
  }

  /** True while a card shown again after the app stopped is open in the thread. */
  private hasRestoredCard(sessionRef: SessionRef): boolean {
    return (
      this.sessionState.extensionUiBySession.get(sessionKey(sessionRef))?.pendingDialogs ?? []
    ).some((dialog) => "restored" in dialog && dialog.restored === true);
  }

  /** Pause and quit: pauses every tree with a working thread and shows the wait notice. */
  async pauseForQuit(): Promise<void> {
    // Taken before any await: these are the threads working when the user chose. A tree that
    // starts later is neither paused nor waited for.
    const working = this.workingThreadRefs();
    this.quitWait = new Set(working.map(sessionKey));
    const pausing = this.threadPauses.pauseAll(working);
    this.emit();
    try {
      await pausing;
    } catch (error) {
      this.quitWait = undefined;
      this.emit();
      throw error;
    }
    this.emit();
  }

  private quitWaitRemaining(): number {
    const waiting = this.quitWait;
    if (!waiting) return 0;
    return this.state.workspaces.reduce(
      (count, workspace) =>
        count +
        workspace.sessions.filter(
          (session) =>
            session.status === "running" &&
            waiting.has(sessionKey({ workspaceId: workspace.id, sessionId: session.id })),
        ).length,
      0,
    );
  }

  /** True while quit has paused trees whose threads still finish their step. */
  quitWaitDone(): boolean {
    return this.quitWait !== undefined && this.quitWaitRemaining() === 0;
  }

  clearQuitWait(): void {
    if (!this.quitWait) return;
    this.quitWait = undefined;
    this.emit();
  }

  async resumeThreadTurn(target: WorkspaceSessionTarget): Promise<DesktopAppState> {
    await this.initialize();
    this.turnGate.resume(sessionKey(toSessionRef(target)));
    return this.emit();
  }

  async setIntegratedTerminalShell(integratedTerminalShell: string): Promise<DesktopAppState> {
    await this.initialize();
    const normalizedShell = integratedTerminalShell.trim();
    if (this.state.integratedTerminalShell === normalizedShell) {
      return copyStateSharingChildren(this.state);
    }
    const previous = this.state.integratedTerminalShell;
    this.state = {
      ...this.state,
      integratedTerminalShell: normalizedShell,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      if (this.state.integratedTerminalShell === normalizedShell)
        this.state = { ...this.state, integratedTerminalShell: previous };
    });
    return this.emit();
  }

  setNewProjectBaseFolder(path: string): void {
    if (this.state.newProjectBaseFolder === path) return;
    this.state = {
      ...this.state,
      newProjectBaseFolder: path,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
  }

  async createProject(input: CreateProjectInput): Promise<DesktopAppState> {
    return this.withErrorHandling(async () => {
      const ref = await this.workspaceOwner.createProject(input);
      return this.showThreadStart(sessionKey(ref));
    });
  }

  async getNewProjectDefaultBaseFolder(homeDir: string): Promise<string> {
    await this.initialize();
    return (
      this.state.newProjectBaseFolder ||
      defaultNewProjectBaseFolder(
        this.state.workspaces.filter((w) => w.kind === "primary").map((w) => w.path),
        homeDir,
      )
    );
  }

  // The IPC handler runs outside the window queue and applies native vibrancy after this returns, so a change must not see another change's unsaved value.
  async setEnableTransparency(enabled: boolean): Promise<DesktopAppState> {
    const change = this.transparencyChange.then(() => this.applyEnableTransparency(enabled));
    this.transparencyChange = change.catch(() => undefined);
    return change;
  }

  private async applyEnableTransparency(enabled: boolean): Promise<DesktopAppState> {
    await this.initialize();
    if (this.state.enableTransparency === enabled) {
      return copyStateSharingChildren(this.state);
    }
    const previous = this.state.enableTransparency;
    this.state = {
      ...this.state,
      enableTransparency: enabled,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      if (this.state.enableTransparency === enabled)
        this.state = { ...this.state, enableTransparency: previous };
    });
    return this.emit();
  }

  decidesPlanChanges(ref: SessionRef): boolean {
    return decidesPlanChanges({ ...this.state, workflows: this.workflowOwner.views() }, ref);
  }

  /** What the lifecycle plugin of a thread decides by: its resolved settings, and whether it runs a workflow. */
  decisionPolicyOf(ref: SessionRef): DecisionPolicy {
    return {
      values: resolvedValues(this.state.leadDecisions, {
        rootWorkspaceId: this.projectWorkspaceIdOf(ref.workspaceId),
        sessionKey: sessionKey(ref),
      }),
      workflowThread: this.workflowOf(ref) !== null,
      queued:
        (this.sessionState.queuedComposerMessagesBySession.get(sessionKey(ref))?.length ?? 0) > 0,
      picks: picksOf(this.sessionState.extensionFlagsBySession.get(sessionKey(ref))),
    };
  }

  /** Sets a project's default for one decision type; `workspaceId` may be a worktree. */
  async setLeadDecisionDefault(
    workspaceId: string,
    type: LeadDecisionType,
    value: LeadDecisionValue,
  ): Promise<DesktopAppState> {
    await this.initialize();
    return this.updateLeadDecisions(
      withDecisionDefault(
        this.state.leadDecisions,
        this.projectWorkspaceIdOf(workspaceId),
        type,
        value,
      ),
    );
  }

  /** Pins one decision type of a thread, or removes the pin with "default". */
  async setThreadLeadDecision(
    sessionRef: SessionRef,
    type: LeadDecisionType,
    pick: LeadDecisionPick,
  ): Promise<DesktopAppState> {
    await this.initialize();
    return this.updateLeadDecisions(
      withThreadDecision(this.state.leadDecisions, sessionKey(sessionRef), type, pick),
    );
  }

  private updateLeadDecisions(leadDecisions: LeadDecisionSettings): DesktopAppState {
    this.state = {
      ...this.state,
      leadDecisions,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async setQuickAnswers(on: boolean): Promise<DesktopAppState> {
    await this.initialize();
    if (this.state.quickAnswers === on) {
      return copyStateSharingChildren(this.state);
    }
    this.state = {
      ...this.state,
      quickAnswers: on,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  /** Phone access runs only while its switch can be saved. */
  private phoneAccessEffective(): boolean {
    return this.phoneAccessEnabled && this.uiStatePersistence.ready;
  }

  /** What the remote bridge owner follows. */
  phoneAccessSettings(): { readonly enabled: boolean; readonly relayUrl: string } {
    return {
      enabled: this.phoneAccessEffective(),
      relayUrl: this.usableRelayUrl(),
    };
  }

  /** The saved relay URL when the bridge can use it, else the hosted relay. */
  private usableRelayUrl(): string {
    const check = relayUrlOf(this.remoteRelayUrl ?? DEFAULT_REMOTE_RELAY_URL);
    return "url" in check ? check.url : DEFAULT_REMOTE_RELAY_URL;
  }

  /** Turns phone access on or off and saves the switch before the bridge follows it. */
  async setPhoneAccessEnabled(enabled: boolean): Promise<DesktopAppState> {
    await this.initialize();
    if (process.platform !== "darwin" || this.phoneAccessEffective() === enabled) {
      return copyStateSharingChildren(this.state);
    }
    const previous = this.phoneAccessEnabled;
    this.phoneAccessEnabled = enabled;
    try {
      await this.uiStatePersistence.flushNow({ uiStateOnly: true });
    } catch (error) {
      this.phoneAccessEnabled = previous;
      return this.withError(error);
    }
    this.phoneAccessStatus = enabled ? "connecting" : "off";
    this.state = { ...this.state, lastError: undefined, revision: this.state.revision + 1 };
    return this.emit();
  }

  /** Saves the relay URL phone access uses. The bridge owner restarts a running bridge on it. */
  async setRemoteRelayUrl(url: string): Promise<DesktopAppState> {
    await this.initialize();
    if (process.platform !== "darwin") return copyStateSharingChildren(this.state);
    const check = relayUrlOf(url);
    if ("error" in check) return this.withError(check.error);
    const previous = this.remoteRelayUrl;
    this.remoteRelayUrl = check.url;
    try {
      await this.uiStatePersistence.flushNow({ uiStateOnly: true });
    } catch (error) {
      this.remoteRelayUrl = previous;
      return this.withError(error);
    }
    this.state = { ...this.state, lastError: undefined, revision: this.state.revision + 1 };
    return this.emit();
  }

  /** The remote bridge owner reports the saved phones it has written, or undefined while no bridge runs. */
  setPhoneAccessPhones(phones: PhoneAccessPhones | undefined): void {
    if (JSON.stringify(this.phoneAccessPhones) === JSON.stringify(phones)) return;
    this.phoneAccessPhones = phones;
    this.state = { ...this.state, revision: this.state.revision + 1 };
    this.emit();
  }

  /** The remote bridge owner reports how the bridge is doing. */
  setPhoneAccessStatus(status: PhoneAccessStatus): void {
    if (this.phoneAccessStatus === status) return;
    this.phoneAccessStatus = status;
    this.state = { ...this.state, revision: this.state.revision + 1 };
    this.emit();
  }

  private transparencyChange: Promise<unknown> = Promise.resolve();

  /** Saves a setting already applied; when the save fails, `restore` puts the old value back and the error is rethrown. */
  private async saveSetting(restore: () => void): Promise<void> {
    try {
      await this.uiStatePersistence.flushNow({ uiStateOnly: true });
    } catch (error) {
      restore();
      this.state = { ...this.state, revision: this.state.revision + 1 };
      this.emit();
      throw error;
    }
  }

  async setThemeMode(themeMode: ThemeMode): Promise<DesktopAppState> {
    await this.initialize();
    if (!isThemeMode(themeMode)) {
      throw new Error(`Unsupported theme mode: ${String(themeMode)}`);
    }
    if (this.state.themeMode === themeMode) {
      return copyStateSharingChildren(this.state);
    }
    const previous = this.state.themeMode;
    this.state = {
      ...this.state,
      themeMode,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      if (this.state.themeMode === themeMode) this.state = { ...this.state, themeMode: previous };
    });
    return this.emit();
  }

  async setThemePresetId(themePresetId: ThemePresetId): Promise<DesktopAppState> {
    await this.initialize();
    if (!isThemePresetId(themePresetId)) {
      throw new Error(`Unsupported theme preset: ${String(themePresetId)}`);
    }
    if (this.state.themePresetId === themePresetId) {
      return copyStateSharingChildren(this.state);
    }
    const previous = this.state.themePresetId;
    this.state = {
      ...this.state,
      themePresetId,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      if (this.state.themePresetId === themePresetId)
        this.state = { ...this.state, themePresetId: previous };
    });
    return this.emit();
  }

  async setModelSettingsScopeMode(
    modelSettingsScopeMode: ModelSettingsScopeMode,
  ): Promise<DesktopAppState> {
    await this.initialize();
    if (this.state.modelSettingsScopeMode === modelSettingsScopeMode) {
      return this.emit();
    }
    if (modelSettingsScopeMode === "app-global") {
      await this.restoreGlobalModelSettings(this.state.globalModelSettings);
    }
    const previous = this.state.modelSettingsScopeMode;
    this.state = {
      ...this.state,
      modelSettingsScopeMode,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      if (this.state.modelSettingsScopeMode === modelSettingsScopeMode)
        this.state = { ...this.state, modelSettingsScopeMode: previous };
    });
    return this.refreshState({ clearLastError: true });
  }

  /* ── Runtime / model / provider settings ───────────────── */

  async loadWorkspaceRuntime(workspaceId: string): Promise<void> {
    await this.initialize();
    await this.ensureRuntimeLoaded(workspaceId);
    if (!this.runtimeByWorkspace.has(workspaceId)) return;
    let published: DesktopAppState["runtimeByWorkspace"];
    let runtimeByWorkspace: DesktopAppState["runtimeByWorkspace"];
    // A publish made while this waited holds newer settings, so serialize again.
    do {
      published = this.state.runtimeByWorkspace;
      runtimeByWorkspace = await this.serializeRuntimeStateForCurrentWorkspaces();
    } while (this.state.runtimeByWorkspace !== published);
    this.state = { ...this.state, runtimeByWorkspace, revision: this.state.revision + 1 };
    this.emit();
  }

  /** Offers or withdraws the Claude bridge's models in every loaded runtime. */
  async setClaudeCodeReady(ready: boolean): Promise<void> {
    if (ready === this.claudeCodeReady) return;
    this.claudeCodeReady = ready;
    await this.initialize();
    this.runtimeRouter.configChanged();
    this.runtimeGeneration += 1;
    await Promise.allSettled(
      [...this.runtimeByWorkspace.values()].map(async ({ workspace }) => {
        const snapshot = await this.driver.runtimeSupervisor.refreshRuntime(workspace);
        this.runtimeByWorkspace.set(workspace.workspaceId, snapshot);
      }),
    );
    await this.refreshState();
  }

  async refreshRuntime(workspaceId?: string): Promise<DesktopAppState> {
    await this.initialize();
    const resolvedWorkspaceId = workspaceId || this.state.selectedWorkspaceId;
    const ws = this.workspaceRefFromState(resolvedWorkspaceId);
    if (!ws) {
      return this.emit();
    }

    return this.withErrorHandling(async () => {
      const reloaded = await this.runSlowStep(ws.workspaceId, async () => {
        const snapshot = await this.driver.runtimeSupervisor.refreshRuntime(ws);
        this.runtimeByWorkspace.set(ws.workspaceId, snapshot);
        const reloadedSessions = await this.reloadOpenSessions([ws.workspaceId]);
        await this.refreshSessionCommandsForWorkspace(ws.workspaceId);
        return reloadedSessions;
      });
      const state = await this.refreshState({ clearLastError: true });
      return reloaded
        ? state
        : this.withError(
            "Some open threads could not reload; they pick up the change when reopened.",
          );
    });
  }

  async setSessionModel(
    target: WorkspaceSessionTarget,
    provider: string,
    modelId: string,
    billing?: BillingType,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.setSessionModel(target, provider, modelId, billing);
  }

  async setDefaultModel(
    workspaceId: string,
    provider: string,
    modelId: string,
    billing?: BillingType,
  ): Promise<DesktopAppState> {
    await this.initialize();
    const targetWorkspaceId = this.resolveModelSettingsWorkspaceId(workspaceId);
    const ownerKey = this.defaultBillingKey(targetWorkspaceId);
    const model = { provider, modelId };
    // The billing type is on disk before pi's default changes, and one save ends before the next.
    const saving = (call: () => Promise<RuntimeSnapshot>): Promise<RuntimeSnapshot> => {
      const run = this.defaultModelSave.then(async () => {
        const previous = this.defaultModelBilling;
        this.defaultModelBilling = withDefaultBilling(
          this.defaultModelBilling,
          ownerKey,
          model,
          billing,
        );
        const restore = () => {
          this.defaultModelBilling = previous;
        };
        await this.saveSetting(restore);
        try {
          return await call();
        } catch (error) {
          restore();
          this.schedulePersistUiState();
          throw error;
        }
      });
      this.defaultModelSave = run.catch(() => undefined);
      return run;
    };
    if (this.state.modelSettingsScopeMode !== "per-repo") {
      return this.withRuntimeUpdate(targetWorkspaceId, (ws) =>
        saving(() => this.driver.runtimeSupervisor.setDefaultModel(ws, { provider, modelId })),
      );
    }
    const ws = this.workspaceRefFromState(targetWorkspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${targetWorkspaceId}`);
    }
    return this.withErrorHandling(async () => {
      const snapshot = await saving(() =>
        this.driver.runtimeSupervisor.setProjectDefaultModel(ws, { provider, modelId }),
      );
      await this.recordSettingsSelfWrite();
      this.runtimeByWorkspace.set(ws.workspaceId, snapshot);
      return this.refreshState({ clearLastError: true });
    });
  }

  async setDefaultThinkingLevel(
    workspaceId: string,
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ): Promise<DesktopAppState> {
    const targetWorkspaceId = this.resolveModelSettingsWorkspaceId(workspaceId);
    if (this.state.modelSettingsScopeMode !== "per-repo") {
      return this.withRuntimeUpdate(targetWorkspaceId, (ws) =>
        this.driver.runtimeSupervisor.setDefaultThinkingLevel(ws, thinkingLevel),
      );
    }
    await this.initialize();
    const ws = this.workspaceRefFromState(targetWorkspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${targetWorkspaceId}`);
    }
    return this.withErrorHandling(async () => {
      const snapshot = await this.driver.runtimeSupervisor.setProjectDefaultThinkingLevel(
        ws,
        thinkingLevel,
      );
      await this.recordSettingsSelfWrite();
      this.runtimeByWorkspace.set(ws.workspaceId, snapshot);
      return this.refreshState({ clearLastError: true });
    });
  }

  async setSessionThinkingLevel(
    sessionRef: SessionRef,
    thinkingLevel: NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.setSessionThinkingLevel(sessionRef, thinkingLevel);
  }

  async loginProvider(
    workspaceId: string,
    providerId: string,
    callbacks: RuntimeLoginCallbacks,
  ): Promise<DesktopAppState> {
    await this.initialize();
    const targetWorkspaceId = this.resolveModelSettingsWorkspaceId(workspaceId);
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${workspaceId}`);
    }

    return this.withErrorHandling(async () => {
      const snapshot = await this.driver.runtimeSupervisor.login(ws, providerId, callbacks);
      this.runtimeByWorkspace.set(workspaceId, snapshot);
      await this.autoEnableModelsForConnectedProvider(targetWorkspaceId, providerId, snapshot);
      await this.refreshSessionCommandsForWorkspace(workspaceId);
      return this.refreshState({ clearLastError: true });
    });
  }

  async logoutProvider(workspaceId: string, providerId: string): Promise<DesktopAppState> {
    return this.withRuntimeUpdate(workspaceId, (ws) =>
      this.driver.runtimeSupervisor.logout(ws, providerId),
    );
  }

  async setProviderApiKey(
    workspaceId: string,
    providerId: string,
    apiKey: string,
  ): Promise<DesktopAppState> {
    if (SECURE_API_KEY_PROVIDER_IDS.has(providerId)) {
      return this.withRuntimeUpdate(workspaceId, async (ws) => {
        const key = apiKey.trim();
        if (!key) throw new Error("API key is required.");
        await this.providerApiKeys.set(providerId, key);
        return this.applyProviderApiKeys(ws);
      });
    }
    return this.withRuntimeUpdate(workspaceId, (ws) =>
      this.driver.runtimeSupervisor.setProviderApiKey(ws, providerId, apiKey),
    );
  }

  async removeProviderApiKey(workspaceId: string, providerId: string): Promise<DesktopAppState> {
    if (!SECURE_API_KEY_PROVIDER_IDS.has(providerId)) {
      return this.logoutProvider(workspaceId, providerId);
    }
    return this.withRuntimeUpdate(workspaceId, async (ws) => {
      await this.providerApiKeys.delete(providerId);
      return this.applyProviderApiKeys(ws);
    });
  }

  /** Sends the saved keys to the runtime processes, then rereads the provider rows. */
  private applyProviderApiKeys(ws: WorkspaceRef): Promise<RuntimeSnapshot> {
    this.runtimeRouter.configChanged();
    return this.driver.runtimeSupervisor.refreshRuntime(ws);
  }

  async listCustomProviders(): Promise<readonly CustomProviderConfig[]> {
    await this.initialize();
    const entries = await this.driver.runtimeSupervisor.listCustomProviders();
    return entries.map((entry) => ({
      providerId: entry.providerId,
      baseUrl: entry.baseUrl,
      ...(entry.apiKey !== undefined ? { apiKey: entry.apiKey } : {}),
      models: entry.models.map((model) => ({
        id: model.id,
        ...(model.contextWindow !== undefined ? { contextWindow: model.contextWindow } : {}),
      })),
    }));
  }

  async setCustomProvider(
    workspaceId: string,
    config: CustomProviderConfig,
  ): Promise<DesktopAppState> {
    return this.withRuntimeUpdate(
      workspaceId,
      (ws) =>
        this.driver.runtimeSupervisor.setCustomProvider(ws, {
          providerId: config.providerId,
          baseUrl: config.baseUrl,
          ...(config.apiKey !== undefined ? { apiKey: config.apiKey } : {}),
          models: config.models.map((model) => ({
            id: model.id,
            ...(model.contextWindow !== undefined ? { contextWindow: model.contextWindow } : {}),
          })),
        }),
      { refreshAllWorkspaces: true },
    );
  }

  async deleteCustomProvider(workspaceId: string, providerId: string): Promise<DesktopAppState> {
    return this.withRuntimeUpdate(
      workspaceId,
      (ws) => this.driver.runtimeSupervisor.deleteCustomProvider(ws, providerId),
      { refreshAllWorkspaces: true },
    );
  }

  async setEnableSkillCommands(workspaceId: string, enabled: boolean): Promise<DesktopAppState> {
    return this.withRuntimeUpdate(
      workspaceId,
      (ws) => this.driver.runtimeSupervisor.setEnableSkillCommands(ws, enabled),
      { reloadSessions: true },
    );
  }

  async setScopedModelPatterns(
    workspaceId: string,
    patterns: readonly string[],
  ): Promise<DesktopAppState> {
    const targetWorkspaceId = this.resolveModelSettingsWorkspaceId(workspaceId);
    if (this.state.modelSettingsScopeMode !== "per-repo") {
      return this.withRuntimeUpdate(targetWorkspaceId, (ws) =>
        this.driver.runtimeSupervisor.setScopedModelPatterns(ws, patterns),
      );
    }
    await this.initialize();
    const ws = this.workspaceRefFromState(targetWorkspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${targetWorkspaceId}`);
    }
    return this.withErrorHandling(async () => {
      const snapshot = await this.driver.runtimeSupervisor.setProjectScopedModelPatterns(
        ws,
        patterns,
      );
      await this.recordSettingsSelfWrite();
      this.runtimeByWorkspace.set(ws.workspaceId, snapshot);
      return this.refreshState({ clearLastError: true });
    });
  }

  private async autoEnableModelsForConnectedProvider(
    workspaceId: string,
    providerId: string,
    snapshot: RuntimeSnapshot,
  ): Promise<void> {
    const providerModelPatterns = [
      ...new Set(
        snapshot.models
          .filter((model) => model.available && model.providerId === providerId)
          .map((model) => `${model.providerId}/${model.modelId}`),
      ),
    ];
    if (providerModelPatterns.length === 0) {
      return;
    }

    const currentPatterns = snapshot.settings.enabledModelPatterns;
    if (currentPatterns.length === 0) {
      return;
    }

    const nextPatterns = mergeEnabledModelPatterns(currentPatterns, providerModelPatterns);
    if (nextPatterns.length === currentPatterns.length) {
      return;
    }

    if (this.state.modelSettingsScopeMode !== "per-repo") {
      const ownerWorkspace = this.workspaceRefFromState(workspaceId);
      if (!ownerWorkspace) {
        return;
      }
      const updatedSnapshot = await this.driver.runtimeSupervisor.setScopedModelPatterns(
        ownerWorkspace,
        nextPatterns,
      );
      this.runtimeByWorkspace.set(workspaceId, updatedSnapshot);
      return;
    }

    const ownerWorkspace = this.workspaceRefFromState(workspaceId);
    if (!ownerWorkspace) {
      return;
    }
    const updatedSnapshot = await this.driver.runtimeSupervisor.setProjectScopedModelPatterns(
      ownerWorkspace,
      nextPatterns,
    );
    this.runtimeByWorkspace.set(workspaceId, updatedSnapshot);
  }

  async setSkillEnabled(
    workspaceId: string,
    filePath: string,
    enabled: boolean,
  ): Promise<DesktopAppState> {
    return this.withRuntimeUpdate(
      workspaceId,
      (ws) => this.driver.runtimeSupervisor.setSkillEnabled(ws, filePath, enabled),
      { reloadSessions: true },
    );
  }

  async setExtensionEnabled(
    workspaceId: string,
    filePath: string,
    enabled: boolean,
  ): Promise<DesktopAppState> {
    const builtinName = findBuiltinExtension(this.builtinNames as never, filePath)?.name;
    if (builtinName) {
      return this.setBuiltinExtensionEnabled(workspaceId, builtinName, enabled);
    }
    // pi's own add-ons (`builtin:mcp` …) are switched in pi's global settings, so every
    // workspace's runtime and threads pick the change up.
    const global = filePath.startsWith("builtin:");
    return this.withRuntimeUpdate(
      workspaceId,
      (ws) => this.driver.runtimeSupervisor.setExtensionEnabled(ws, filePath, enabled),
      { reloadSessions: true, refreshAllWorkspaces: global },
    );
  }

  isBuiltinExtensionEnabled(name: string): boolean {
    return !this.disabledBuiltinExtensions.has(name);
  }

  /** pi-gui owns built-in extensions, so their switch is app-wide rather than in pi's settings. */
  private async setBuiltinExtensionEnabled(
    workspaceId: string,
    name: string,
    enabled: boolean,
  ): Promise<DesktopAppState> {
    await this.initialize();
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${workspaceId}`);
    }
    const wasDisabled = this.disabledBuiltinExtensions.has(name);
    const setDisabled = (disabled: boolean) =>
      disabled
        ? this.disabledBuiltinExtensions.add(name)
        : this.disabledBuiltinExtensions.delete(name);
    setDisabled(!enabled);
    try {
      await this.uiStatePersistence.flushNow({ uiStateOnly: true });
    } catch (error) {
      // New sessions read the set directly, so an unsaved change must not stay in effect.
      setDisabled(wasDisabled);
      return this.withError(error);
    }
    this.onBuiltinExtensionToggled?.(name, enabled);

    return this.withErrorHandling(async () => {
      const snapshot = await this.driver.runtimeSupervisor.refreshRuntime(ws);
      await this.refreshRuntimeForAllWorkspaces(workspaceId, snapshot);
      const reloaded = await this.reloadOpenSessions(
        this.state.workspaces.map((workspace) => workspace.id),
      );
      await this.refreshSessionCommandsForAllWorkspaces();
      const state = await this.refreshState({ clearLastError: true });
      return reloaded
        ? state
        : this.withError(
            "Some open threads could not reload; they pick up the built-in tools change when reopened.",
          );
    });
  }

  /**
   * Reloads open threads so they re-read their config; one failing does not stop the others. A
   * thread in the middle of a turn or compaction reloads when that ends, so its tools and MCP
   * connections are not torn down under it.
   */
  private async reloadOpenSessions(workspaceIds: readonly string[]): Promise<boolean> {
    const reloads = await Promise.allSettled(
      workspaceIds
        .flatMap((workspaceId) => this.sessionRefsForWorkspace(workspaceId))
        // The driver resets the thread's extension UI as it reloads (a "reset" host UI
        // request, before the extensions start again), whether now or after the turn.
        .map((sessionRef) => this.driver.reloadSessionWhenIdle(sessionRef)),
    );
    const failed = reloads.filter((result) => result.status === "rejected");
    for (const result of failed) {
      console.error("[app-store] reloading open threads failed", result.reason);
    }
    return failed.length === 0;
  }

  /* ── MCP servers (pi's mcp.json) and code mode ─────────── */

  /** The MCP servers pi-gui ships, whether switched on or off. */
  listBundledMcpServers(): readonly BundledMcpServer[] {
    return this.bundledMcpServers;
  }

  isBundledMcpServerEnabled(name: string): boolean {
    return this.bundledMcpServerSwitches.get(name) ?? true;
  }

  /**
   * The switch is pi-gui's own (saved in ui-state), so it reaches every folder. Open threads reload
   * so they register only the servers that are on; a thread mid-turn reloads when the turn ends.
   */
  async setBundledMcpServerEnabled(
    workspaceId: string,
    name: string,
    enabled: boolean,
  ): Promise<DesktopAppState> {
    await this.initialize();
    if (!this.workspaceRefFromState(workspaceId)) {
      return this.withError(`Unknown workspace: ${workspaceId}`);
    }
    this.requireBundledMcpServer(name);
    const previous = this.bundledMcpServerSwitches.get(name);
    const restore = () =>
      previous === undefined
        ? this.bundledMcpServerSwitches.delete(name)
        : this.bundledMcpServerSwitches.set(name, previous);
    if (enabled) {
      this.bundledMcpServerSwitches.delete(name);
    } else {
      this.bundledMcpServerSwitches.set(name, false);
    }
    try {
      await this.uiStatePersistence.flushNow({ uiStateOnly: true });
    } catch (error) {
      // New threads read the switch directly, so an unsaved change must not stay in effect.
      restore();
      return this.withError(error);
    }
    return this.withErrorHandling(async () => {
      const workspaceIds = this.state.workspaces.map((workspace) => workspace.id);
      const reloaded = await this.reloadOpenSessions(workspaceIds);
      if (!enabled) await this.sharedMcp?.stop(name);
      await Promise.all(workspaceIds.map((id) => this.refreshSessionCommandsForWorkspace(id)));
      const state = await this.refreshState({ clearLastError: true });
      return reloaded
        ? state
        : this.withError(
            "Some open threads could not reload; they pick up the MCP change when reopened.",
          );
    });
  }

  async listMcpServers(workspaceId: string): Promise<McpServersSnapshot> {
    await this.initialize();
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) {
      throw new Error(`Unknown workspace: ${workspaceId}`);
    }
    const listing = await this.driver.runtimeSupervisor.listMcpServers(ws);
    const configured = new Set(listing.servers.map((server) => mcpNamespace(server.name)));
    return {
      globalConfigPath: withHomeAsTilde(listing.globalConfigPath),
      servers: listing.servers.map((server) => ({ ...server })),
      bundledServers: this.bundledMcpServers
        .filter((server) => !configured.has(mcpNamespace(server.name)))
        .map((server) => ({
          name: server.name,
          ...(server.config.description ? { description: server.config.description } : {}),
          target: bundledMcpServerTarget(server),
          enabled: this.isBundledMcpServerEnabled(server.name),
        })),
      errors: [...listing.errors],
      codemodeAlwaysOn: await this.driver.runtimeSupervisor.getCodemodeAlwaysOn(ws),
    };
  }

  /** Runs one `pi mcp` subcommand of the bundled pi in the folder, for the MCP status owner. */
  async runMcpCli(
    workspaceId: string,
    args: readonly string[],
    options: Parameters<McpStatusHost["runMcp"]>[2],
  ): Promise<McpCliResult> {
    await this.initialize();
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) {
      throw new Error(`Unknown workspace: ${workspaceId}`);
    }
    return this.driver.runtimeSupervisor.runMcpCli(ws, args, options);
  }

  /** Every server name the folder's `mcp.json` files define, switched on or off. */
  async listMcpServerNames(workspaceId: string): Promise<readonly string[]> {
    const ws = this.workspaceRefFromState(workspaceId);
    return ws
      ? (await this.driver.runtimeSupervisor.listMcpServers(ws)).servers.map(
          (server) => server.name,
        )
      : [];
  }

  /** The folder's MCP server descriptions; an `mcp.json` server replaces a bundled one of its namespace. */
  private async mcpServerDescriptions(workspaceId: string): Promise<ReadonlyMap<string, string>> {
    const descriptions = new Map<string, string>();
    for (const server of this.bundledMcpServers) {
      const description = (server.config as { description?: unknown }).description;
      if (typeof description === "string" && description.trim()) {
        descriptions.set(server.name, description.trim());
      }
    }
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) return descriptions;
    for (const server of (await this.driver.runtimeSupervisor.listMcpServers(ws)).servers) {
      for (const name of [...descriptions.keys()]) {
        if (mcpNamespace(name) === mcpNamespace(server.name)) descriptions.delete(name);
      }
      if (server.description) descriptions.set(server.name, server.description);
    }
    return descriptions;
  }

  /** Connects to the named bundled servers once from the folder, with pi's own MCP classes. */
  async readBundledMcpStatus(
    workspaceId: string,
    names: readonly string[],
  ): Promise<readonly BundledMcpServerState[]> {
    const ws = this.requireWorkspaceRef(workspaceId);
    const prepared = await Promise.all(
      this.bundledMcpServers
        .filter((server) => names.includes(server.name))
        .map(
          async (
            server,
          ): Promise<{ server: BundledMcpServer } | { failed: BundledMcpServerState }> => {
            try {
              // A server the hub runs is read from its saved answers, so this starts no copy.
              const config = await this.sharedMcp?.statusConfig(server.name);
              return { server: config ? { ...server, config } : server };
            } catch (error) {
              return {
                failed: {
                  name: server.name,
                  state: "failed",
                  toolCount: 0,
                  error: error instanceof Error ? error.message : String(error),
                  usesOAuth: false,
                },
              };
            }
          },
        ),
    );
    const read = await readBundledMcpStatus(
      prepared.flatMap((entry) => ("server" in entry ? [entry.server] : [])),
      { cwd: ws.path },
    );
    return prepared.flatMap((entry) =>
      "failed" in entry ? [entry.failed] : read.filter((state) => state.name === entry.server.name),
    );
  }

  /** Signs in to a bundled server through the browser; open threads use it on their next turn. */
  async signInBundledMcpServer(
    workspaceId: string,
    name: string,
    options: Parameters<BundledMcpHost["signIn"]>[2],
  ): Promise<void> {
    const ws = this.requireWorkspaceRef(workspaceId);
    await signInBundledMcpServer(this.requireBundledMcpServer(name), {
      cwd: ws.path,
      signal: options.signal,
      onAuthorizationUrl: options.onUrl,
      openBrowser: options.openBrowser,
    });
  }

  async signOutBundledMcpServer(workspaceId: string, name: string): Promise<void> {
    const ws = this.requireWorkspaceRef(workspaceId);
    await signOutBundledMcpServer(this.requireBundledMcpServer(name), { cwd: ws.path });
  }

  private requireBundledMcpServer(name: string): BundledMcpServer {
    const server = this.bundledMcpServers.find((candidate) => candidate.name === name);
    if (!server) throw new Error(`The app ships no MCP server named "${name}"`);
    return server;
  }

  private requireWorkspaceRef(workspaceId: string): WorkspaceRef {
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) throw new Error(`Unknown workspace: ${workspaceId}`);
    return ws;
  }

  /** Whether the folder's `mcp.json` files hold a server that is switched on. */
  async hasEnabledMcpServers(workspaceId: string): Promise<boolean> {
    const ws = this.workspaceRefFromState(workspaceId);
    return ws
      ? (await this.driver.runtimeSupervisor.listMcpServers(ws)).servers.some(
          (server) => server.enabled,
        )
      : false;
  }

  /** The folder's servers that sign in with OAuth, by name and scope. */
  async listMcpOAuthServers(workspaceId: string): Promise<
    readonly {
      readonly name: string;
      readonly scope: McpServerScope;
    }[]
  > {
    const ws = this.workspaceRefFromState(workspaceId);
    return ws ? this.driver.runtimeSupervisor.listMcpOAuthServers(ws) : [];
  }

  /** The MCP status owner the threads' MCP cards read from and sign in through. */
  attachMcpStatus(
    owner: Pick<McpStatusOwner, "get" | "refresh" | "signIn" | "cancelSignIn" | "finishSignIn">,
  ): void {
    this.mcpStatus = owner;
  }

  /** The MCP status of a folder changed: its threads' cards may read differently. */
  mcpStatusChanged(status: McpWorkspaceStatus): void {
    this.mcpCards.statusChanged(status);
  }

  mcpSignInFinished(result: McpSignInResult): void {
    this.mcpCards.signInFinished(result);
  }

  /** A button on a thread's MCP card. Failures show on the card's row, so this does not throw. */
  async runMcpCardAction(
    sessionRef: SessionRef,
    server: string,
    action: McpCardAction,
  ): Promise<void> {
    await this.initialize();
    if (!this.sessionFromState(sessionRef)) {
      throw new Error("Unknown thread");
    }
    await this.mcpCards.run(sessionRef, server, action);
  }

  /** A button of the phone's card for a run that waits for an MCP server. */
  async runMcpWaitAction(
    sessionRef: SessionRef,
    server: string,
    action: McpWaitAction,
  ): Promise<void> {
    await this.initialize();
    switch (action.type) {
      case "sign_in":
        await this.mcpCards.run(sessionRef, server, "sign-in", { onPhone: true });
        return;
      case "finish_sign_in":
        await this.mcpCards.finishSignIn(sessionRef, server, action.content.redirect);
        return;
      case "cancel_sign_in":
        await this.mcpCards.run(sessionRef, server, "cancel-sign-in", { onPhone: true });
        return;
      case "check_again":
        await this.mcpCards.run(sessionRef, server, "check-again");
        return;
      case "skip":
        await this.mcpCards.run(sessionRef, server, "skip");
        return;
    }
  }

  private setMcpWaits(sessionRef: SessionRef, waits: readonly DesktopMcpWait[]): void {
    const key = sessionKey(sessionRef);
    if (isDeepStrictEqual(this.state.mcpWaitsBySession[key] ?? [], waits)) return;
    this.state = {
      ...this.state,
      mcpWaitsBySession: updateRecordValue(
        this.state.mcpWaitsBySession,
        key,
        waits.length > 0 ? waits : undefined,
      ),
    };
    this.emit();
  }

  /** Where a card made by a warning that arrives now follows the thread's transcript. */
  private mcpCardAnchor(sessionRef: SessionRef): McpCardAnchor {
    const key = sessionKey(sessionRef);
    if (!this.sessionState.loadedTranscriptKeys.has(key)) {
      return "pending";
    }
    // A reply that is streaming is saved when it ends, so a card that arrives mid-reply goes
    // before it, as the session file would order them.
    const transcript = this.sessionState.transcriptCache.get(key) ?? [];
    const streamingId = this.sessionState.activeAssistantMessageBySession.get(key);
    const streamingIndex = streamingId
      ? transcript.findIndex((item) => item.id === streamingId)
      : -1;
    const previous = transcript[streamingIndex >= 0 ? streamingIndex - 1 : transcript.length - 1];
    return previous ? { after: previous.id } : "start";
  }

  async addMcpServer(workspaceId: string, server: NewMcpServerInput): Promise<DesktopAppState> {
    // The global file reaches every folder, so a clash with any folder's project file counts.
    return this.withMcpConfigChange(workspaceId, "global", (ws) =>
      this.driver.runtimeSupervisor.addMcpServer(
        ws,
        server,
        this.state.workspaces.flatMap((workspace) => {
          const ref = this.workspaceRefFromState(workspace.id);
          return ref && ref.workspaceId !== ws.workspaceId ? [ref] : [];
        }),
      ),
    );
  }

  async removeMcpServer(workspaceId: string, name: string): Promise<DesktopAppState> {
    return this.withMcpConfigChange(workspaceId, "global", () =>
      this.driver.runtimeSupervisor.removeMcpServer(name),
    );
  }

  async setMcpServerEnabled(
    workspaceId: string,
    scope: McpServerScope,
    name: string,
    enabled: boolean,
  ): Promise<DesktopAppState> {
    return this.withMcpConfigChange(workspaceId, scope, (ws) =>
      this.driver.runtimeSupervisor.setMcpServerEnabled(ws, scope, name, enabled),
    );
  }

  /**
   * Writes `+codemode` in pi's `defaultTools`. Switching it on also reloads open threads in every
   * workspace, since pi's reload turns on newly added default tools; switching it off reaches new
   * threads only.
   */
  async setCodemodeAlwaysOn(workspaceId: string, alwaysOn: boolean): Promise<DesktopAppState> {
    await this.initialize();
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${workspaceId}`);
    }
    return this.withErrorHandling(async () => {
      await this.driver.runtimeSupervisor.setCodemodeAlwaysOn(ws, alwaysOn);
      await this.recordSettingsSelfWrite();
      // pi's reload turns on tools newly added to defaultTools but leaves removed ones on, so
      // only switching on reaches open threads (a thread mid-turn picks it up when it ends).
      const reloaded = alwaysOn
        ? await this.reloadOpenSessions(this.state.workspaces.map((workspace) => workspace.id))
        : true;
      const state = await this.refreshState({ clearLastError: true });
      return reloaded
        ? state
        : this.withError("Some open threads could not reload; they get code mode when reopened.");
    });
  }

  /**
   * pi reads mcp.json when a thread starts, so open threads reload to pick up a change
   * (restarting their MCP servers): every workspace's for the global file, else only the
   * workspace whose `.pi/mcp.json` changed. Threads mid-turn reload when the turn ends.
   */
  private async withMcpConfigChange(
    workspaceId: string,
    scope: McpServerScope,
    change: (ws: WorkspaceRef) => void | Promise<void>,
  ): Promise<DesktopAppState> {
    await this.initialize();
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${workspaceId}`);
    }
    return this.withErrorHandling(async () => {
      await change(ws);
      const workspaceIds =
        scope === "global" ? this.state.workspaces.map((workspace) => workspace.id) : [workspaceId];
      const reloaded = await this.reloadOpenSessions(workspaceIds);
      await Promise.all(workspaceIds.map((id) => this.refreshSessionCommandsForWorkspace(id)));
      const state = await this.refreshState({ clearLastError: true });
      return reloaded
        ? state
        : this.withError(
            "Some open threads could not reload; they pick up the MCP change when reopened.",
          );
    });
  }

  private async withRuntimeUpdate(
    workspaceId: string,
    action: (ws: WorkspaceRef) => Promise<RuntimeSnapshot>,
    options?: {
      readonly reloadSessions?: boolean;
      readonly refreshAllWorkspaces?: boolean;
    },
  ): Promise<DesktopAppState> {
    await this.initialize();
    const ws = this.workspaceRefFromState(workspaceId);
    if (!ws) {
      return this.withError(`Unknown workspace: ${workspaceId}`);
    }

    return this.withErrorHandling(async () => {
      const reloaded = await this.runSlowStep(workspaceId, async () => {
        const snapshot = await action(ws);
        // The action just flushed settings files that focus reconcile watches by mtime; record the
        // new mtimes so this self-write is not mistaken for an external edit on the next focus.
        await this.recordSettingsSelfWrite();
        if (options?.refreshAllWorkspaces) {
          await this.refreshRuntimeForAllWorkspaces(workspaceId, snapshot);
        } else {
          this.runtimeByWorkspace.set(workspaceId, snapshot);
        }
        const reloadedSessions = options?.reloadSessions
          ? await this.reloadOpenSessions(
              options.refreshAllWorkspaces
                ? this.state.workspaces.map((workspace) => workspace.id)
                : [workspaceId],
            )
          : true;
        if (options?.refreshAllWorkspaces) {
          await this.refreshSessionCommandsForAllWorkspaces();
        } else {
          await this.refreshSessionCommandsForWorkspace(workspaceId);
        }
        return reloadedSessions;
      });
      const state = await this.refreshState({ clearLastError: true });
      return reloaded
        ? state
        : this.withError(
            "Some open threads could not reload; they pick up the change when reopened.",
          );
    });
  }

  private async refreshRuntimeForAllWorkspaces(
    updatedWorkspaceId: string,
    updatedSnapshot: RuntimeSnapshot,
  ): Promise<void> {
    this.runtimeGeneration += 1;
    this.runtimeByWorkspace.set(updatedWorkspaceId, updatedSnapshot);
    const workspacesToRefresh = [...this.runtimeByWorkspace.values()]
      .map((runtime) => runtime.workspace)
      .filter((workspace) => workspace.workspaceId !== updatedWorkspaceId);
    const snapshots = await Promise.allSettled(
      workspacesToRefresh.map((workspace) =>
        this.driver.runtimeSupervisor.refreshRuntime(workspace),
      ),
    );
    snapshots.forEach((result, index) => {
      const workspace = workspacesToRefresh[index]!;
      if (result.status === "fulfilled") {
        this.runtimeByWorkspace.set(workspace.workspaceId, result.value);
        return;
      }
      console.warn(
        `[pi-gui] Failed to refresh runtime for ${workspace.path} after custom provider update: ${
          result.reason instanceof Error ? result.reason.message : String(result.reason)
        }`,
      );
    });
  }

  private async refreshSessionCommandsForAllWorkspaces(): Promise<void> {
    const results = await Promise.allSettled(
      this.state.workspaces.map((workspace) =>
        this.refreshSessionCommandsForWorkspace(workspace.id),
      ),
    );
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        return;
      }
      const workspace = this.state.workspaces[index];
      console.warn(
        `[pi-gui] Failed to refresh session commands for ${workspace?.path ?? "unknown workspace"} after custom provider update: ${
          result.reason instanceof Error ? result.reason.message : String(result.reason)
        }`,
      );
    });
  }

  /* ── Internal application infrastructure ──────────────── */

  private async initializeInternal(): Promise<void> {
    const startupDiagnostics: StartupDiagnostic[] = [];
    let persisted: LegacyPersistedUiState;
    let storedChildren: OrchestrationChildThread[];
    try {
      ({ persisted, storedChildren } = await this.uiStatePersistence.load());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[app-store] persisted UI state is invalid; startup stopped", error);
      this.blockPersistence();
      startupDiagnostics.push({
        scope: "application",
        message,
      });
      this.state = {
        ...this.state,
        startupDiagnostics,
        lastError: message,
        revision: this.state.revision + 1,
      };
      this.emit();
      return;
    }
    try {
      this.restorePersistedUiState({
        ...persisted,
        orchestrationChildren: mergeOrchestrationChildren(
          storedChildren,
          persisted.orchestrationChildren,
        ),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[app-store] persisted UI state restoration failed; startup stopped", error);
      this.blockPersistence();
      startupDiagnostics.push({
        scope: "application",
        message: `Persisted UI state could not be fully restored: ${message}`,
      });
      this.state = {
        ...this.state,
        startupDiagnostics,
        lastError: message,
        revision: this.state.revision + 1,
      };
      this.emit();
      return;
    }
    let droppedUnsent: readonly string[] = [];
    try {
      droppedUnsent = await this.restoreUnsentMessages(persisted.unsentMessagesBySession ?? {});
      const skippedSavedAttachments = await this.validatePersistedAttachments();
      if (skippedSavedAttachments > 0) {
        startupDiagnostics.push({
          scope: "application",
          message: composerImageSavedSkipMessage(skippedSavedAttachments),
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[app-store] saved attachment validation failed; startup stopped", error);
      this.blockPersistence();
      startupDiagnostics.push({
        scope: "application",
        message: `Saved attachments could not be validated: ${message}`,
      });
      this.state = {
        ...this.state,
        startupDiagnostics,
        lastError: message,
        revision: this.state.revision + 1,
      };
      this.emit();
      return;
    }
    try {
      const skippedLegacyAttachments = await this.migrateLegacyPersistence(persisted);
      if (persisted.orchestrationChildren !== undefined) {
        // The children are durable in their own files before ui-state.json loses them.
        await this.uiStatePersistence.migrateLegacyChildren();
      }
      if (skippedLegacyAttachments > 0) {
        startupDiagnostics.push({
          scope: "application",
          message: composerImageSavedSkipMessage(skippedLegacyAttachments),
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[app-store] legacy UI state migration failed; startup stopped", error);
      this.blockPersistence();
      startupDiagnostics.push({
        scope: "application",
        message: `Legacy UI state could not be fully migrated: ${message}`,
      });
      this.state = {
        ...this.state,
        startupDiagnostics,
        lastError: message,
        revision: this.state.revision + 1,
      };
      this.emit();
      return;
    }
    this.uiStatePersistence.markReady();
    await this.saveWithoutSentMessages(droppedUnsent);
    await this.workspaceIcons.initialize();
    await this.pullRequests.initialize();
    await this.scriptRuns.initialize();
    this.state = { ...this.state, scriptRuns: [...this.scriptRuns.list()] };

    try {
      const loadedTasks = await readScheduledTasksFile(this.scheduledTasksFilePath);
      this.state = {
        ...this.state,
        scheduledTasks: [...loadedTasks.tasks],
      };
      this.scheduledTasksWritable = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[app-store] scheduled-tasks.json is invalid; runner disabled", error);
      this.scheduledTasksWritable = false;
      this.state = { ...this.state, scheduledTasks: [] };
      startupDiagnostics.push({
        scope: "application",
        message: `Scheduled tasks could not be loaded: ${message}`,
      });
    }

    try {
      await this.worktreeTracker.load();
      await this.taskReports
        .load()
        .catch((error: unknown) => console.warn("[app-store] task reports were not read", error));
      this.state = { ...this.state, worktreeTotals: this.worktreeTracker.getTotals() };
    } catch (error) {
      console.error(
        "[app-store] the tracked worktrees file is invalid; worktree tracking off",
        error,
      );
    }

    await this.silenceWatch.load();
    await this.mergeQueueOwner.initialize();

    try {
      this.workflowRecords = await readWorkflowsFile(this.workflowsFilePath);
      this.state = { ...this.state, workflows: this.workflowOwner.views() };
    } catch (error) {
      console.error("[app-store] workflows.json is invalid; workflows disabled", error);
    }

    try {
      const loaded = await this.threadPauses.load();
      for (const [queueKey, messages] of loaded.queues) {
        this.sessionState.queuedComposerMessagesBySession.set(queueKey, [...messages]);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[app-store] saved pauses could not be loaded", error);
      startupDiagnostics.push({ scope: "application", message });
    }

    try {
      const initialWorkspacePaths = this.initialWorkspacePaths
        .map((path) => path.trim())
        .filter(Boolean);
      await this.workspaceOwner.tieLeftoverWorktreeEntries().catch((error: unknown) => {
        console.warn("[app-store] tying leftover worktree entries failed", error);
      });
      const knownWorkspaces = await this.driver.listWorkspaces();
      const workspacesToSync = new Map<string, string | undefined>();

      for (const workspacePath of initialWorkspacePaths) {
        workspacesToSync.set(workspacePath, undefined);
      }

      for (const ws of knownWorkspaces.workspaces) {
        workspacesToSync.set(ws.path, ws.displayName);
      }

      // Scanning session files runs in the workspace runtime; the window must not wait for it.
      // A folder new to the catalog is listed at once, as the scan would list it.
      const known = new Set(knownWorkspaces.workspaces.map((entry) => entry.path));
      for (const workspacePath of initialWorkspacePaths) {
        const canonical = await realpath(resolve(workspacePath)).catch(() => undefined);
        if (!canonical || known.has(canonical)) continue;
        known.add(canonical);
        await this.catalogStore.workspaces.upsertWorkspace({
          workspaceId: canonical,
          path: canonical,
          displayName: basename(canonical) || canonical,
          lastOpenedAt: new Date().toISOString(),
          sortOrder: known.size - 1,
          pinned: false,
        });
      }
      // An unavailable folder is reported at once. Only folders given at launch are scanned;
      // the saved catalog is the thread list for the rest.
      const givenAtLaunch = new Set(initialWorkspacePaths);
      this.startupSyncTargets = [];
      const removedWorktreePaths = new Set(
        (await this.catalogStore.workspaces.listWorkspaces()).workspaces
          .filter((entry) => entry.removedWorktreeOf)
          .map((entry) => entry.path),
      );
      for (const [workspacePath, displayName] of workspacesToSync) {
        if (this.worktreeTracker.retiredWorktrees().has(workspacePath)) continue;
        if (removedWorktreePaths.has(workspacePath)) continue;
        const unavailable = await this.unavailableStartupWorkspace(workspacePath);
        if (unavailable) startupDiagnostics.push(unavailable);
        else if (givenAtLaunch.has(workspacePath)) {
          this.startupSyncTargets.push([workspacePath, displayName]);
        }
      }
      this.startupSelection = {
        workspaceId: persisted.selectedWorkspaceId,
        sessionId: persisted.selectedSessionId,
      };
      // No runtime runs at launch, so a thread the catalog lists as running was interrupted.
      const { sessions: savedSessions } = await this.catalogStore.sessions.listSessions();
      const wasRunning = savedSessions
        .filter((entry) => entry.status === "running")
        .map((entry) => entry.sessionRef);
      await this.markCatalogIdle(wasRunning);
      const marks = await this.catalogStore.sessions.listOpenQuestions().catch((error: unknown) => {
        console.error("[app-store] reading the open question marks failed", error);
        return [];
      });

      await this.refreshState({
        selectedWorkspaceId: persisted.selectedWorkspaceId,
        selectedSessionId: persisted.selectedSessionId,
        composerDraft: persisted.composerDraft,
        clearLastError: true,
        refreshWorktrees: true,
        hydrateSelectedSession: false,
        markSelectedSessionViewed: false,
        loadRuntimes: false,
      });
      const startup = startupSelection(this.state, this.state.workspaces);
      if (startup.activeView) {
        await this.refreshState({
          ...startup,
          selectNoSession: true,
          hydrateSelectedSession: false,
          markSelectedSessionViewed: false,
          loadRuntimes: false,
        });
      }
      // Startup GC of leaked pi/* worktrees and branches; self-contained and
      // error-swallowing, so fire-and-forget without blocking initialization.
      void this.workspaceOwner.reconcileWorktrees().catch((error: unknown) => {
        console.error("[app-store] reconcileWorktrees failed", error);
      });
      const restoredSessionRef = this.selectedSessionRef();
      if (
        restoredSessionRef &&
        persisted.selectedWorkspaceId &&
        persisted.selectedSessionId &&
        !startup.activeView
      ) {
        this.restoredSelectedSessionKeysAwaitingSelection.add(sessionKey(restoredSessionRef));
      }
      this.startSelectedSessionHydration(restoredSessionRef, { markViewed: false });
      this.scheduleOrchestrationSupervision();
      await this.sweepScheduledTasksOfArchivedThreads();
      this.scheduleScheduledTasks();
      this.workflowTimer ??= setInterval(() => {
        this.tickWorkflowsInBackground();
        if (this.silenceTestTime === undefined) this.checkSilenceInBackground();
      }, 60_000);
      this.workflowTimer.unref?.();
      this.tickWorkflowsInBackground();
      this.progressTimer ??= setInterval(
        () => this.tickTaskProgressInBackground(),
        PROGRESS_REFRESH_MS,
      );
      this.progressTimer.unref?.();
      this.tickTaskProgressInBackground();
      this.startMergeQueueTimer();
      const cutOffLeads = wasRunning.filter((ref) => {
        const lead = taskLeadOf(this.state, ref);
        return lead !== undefined && sessionKey(lead) === sessionKey(ref);
      });
      void this.restoreCardsAndTellCutOff(marks, cutOffLeads).catch((error: unknown) => {
        console.error("[app-store] restoring cards and telling cut-off threads failed", error);
      });
      this.publishStartupDiagnostics(startupDiagnostics);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[app-store] startup recovery failed", error);
      startupDiagnostics.push({
        scope: "application",
        message,
      });
      this.state = {
        ...this.state,
        startupDiagnostics,
        lastError: message,
        revision: this.state.revision + 1,
      };
      this.emit();
    }
  }

  private restorePersistedUiState(persisted: LegacyPersistedUiState): void {
    this.disabledBuiltinExtensions.clear();
    for (const name of persisted.disabledBuiltinExtensions ?? []) {
      this.disabledBuiltinExtensions.add(name);
    }
    this.phoneAccessEnabled = persisted.phoneAccessEnabled ?? false;
    this.defaultModelBilling = persisted.defaultModelBilling ?? {};
    this.modelSetup = persisted.modelSetup;
    this.state = { ...this.state, modelSetupOpen: this.modelSetup === "open" };
    this.remoteRelayUrl = persisted.remoteRelayUrl;
    this.phoneAccessStatus = this.phoneAccessEnabled ? "connecting" : "off";
    this.bundledMcpServerSwitches.clear();
    for (const [name, enabled] of Object.entries(persisted.bundledMcpServerSwitches ?? {})) {
      this.bundledMcpServerSwitches.set(name, enabled);
    }
    this.taskWorkbenchTemplatesBySession.clear();
    for (const [key, template] of Object.entries(persisted.taskWorkbenchTemplatesBySession ?? {})) {
      this.taskWorkbenchTemplatesBySession.set(key, template);
    }
    this.state = {
      ...this.state,
      selectedWorkspaceId: persisted.selectedWorkspaceId ?? this.state.selectedWorkspaceId,
      selectedSessionId: persisted.selectedSessionId ?? this.state.selectedSessionId,
      activeView: persisted.activeView ?? this.state.activeView,
      composerDraft: persisted.composerDraft ?? this.state.composerDraft,
      modelSettingsScopeMode: persisted.modelSettingsScopeMode ?? this.state.modelSettingsScopeMode,
      globalModelSettings: persisted.appGlobalModelSettings ?? this.state.globalModelSettings,
      notificationPreferences: {
        ...this.state.notificationPreferences,
        ...persisted.notificationPreferences,
      },
      turnSlotSettings: persisted.turnSlots ?? this.state.turnSlotSettings,
      integratedTerminalShell:
        persisted.integratedTerminalShell ?? this.state.integratedTerminalShell,
      newProjectBaseFolder: persisted.newProjectBaseFolder ?? this.state.newProjectBaseFolder,
      lastViewedAtBySession: persisted.lastViewedAtBySession ?? {},
      lastInteractedAtBySession: persisted.lastInteractedAtBySession ?? {},
      pinnedAtBySession: persisted.pinnedAtBySession ?? {},
      pinnedSessionOrder: persisted.pinnedSessionOrder ?? [],
      workspaceOrder: persisted.workspaceOrder ?? [],
      themeMode: persisted.themeMode ?? this.state.themeMode,
      themePresetId: persisted.themePresetId ?? this.state.themePresetId,
      sidebarCollapsed: persisted.sidebarCollapsed ?? this.state.sidebarCollapsed,
      threadGrouping: persisted.threadGrouping ?? "time",
      collapsedWorkspaceIds: persisted.collapsedWorkspaceIds ?? [],
      enableTransparency: persisted.enableTransparency ?? this.state.enableTransparency,
      quickAnswers: persisted.quickAnswers ?? this.state.quickAnswers,
      leadDecisions: {
        defaultsByWorkspace: persisted.leadDecisionDefaultsByWorkspace ?? {},
        pinsBySession: persisted.leadDecisionPinsBySession ?? {},
      },
      ...this.orchestrationChildrenState(persisted.orchestrationChildren ?? []),
    };
    this.applyTurnSlotSettings(false);

    this.sessionState.lastViewedAtBySession.clear();
    for (const [key, viewedAt] of Object.entries(persisted.lastViewedAtBySession ?? {})) {
      if (viewedAt) {
        this.sessionState.lastViewedAtBySession.set(key, viewedAt);
      }
    }
    this.sessionState.lastInteractedAtBySession.clear();
    for (const [key, interactedAt] of Object.entries(persisted.lastInteractedAtBySession ?? {})) {
      if (interactedAt) {
        this.sessionState.lastInteractedAtBySession.set(key, interactedAt);
      }
    }
    this.sessionState.pinnedAtBySession.clear();
    for (const [key, pinnedAt] of Object.entries(persisted.pinnedAtBySession ?? {})) {
      if (pinnedAt) {
        this.sessionState.pinnedAtBySession.set(key, pinnedAt);
      }
    }
    this.sessionState.pinnedSessionOrder = reconcilePinnedSessionOrder(
      this.sessionState.pinnedAtBySession,
      persisted.pinnedSessionOrder ?? [],
    ).slice();
    this.sessionState.composerDraftsBySession.clear();
    for (const [key, draft] of Object.entries(persisted.composerDraftsBySession ?? {})) {
      if (draft) {
        this.sessionState.composerDraftsBySession.set(key, draft);
      }
    }
    this.sessionState.extensionFlagsBySession.clear();
    for (const [key, flags] of Object.entries(persisted.extensionFlagsBySession ?? {})) {
      this.sessionState.extensionFlagsBySession.set(key, flags);
    }
    this.extensionFlagsByWorkspace.clear();
    for (const [workspaceId, flags] of Object.entries(persisted.extensionFlagsByWorkspace ?? {})) {
      this.extensionFlagsByWorkspace.set(workspaceId, flags);
    }
    this.extensionCommandCompatibilityByWorkspace.clear();
    for (const [workspaceId, records] of restoreCompatibilityByWorkspace(
      persisted.extensionCommandCompatibilityByWorkspace,
    )) {
      this.extensionCommandCompatibilityByWorkspace.set(workspaceId, records);
    }
  }

  private async unavailableStartupWorkspace(
    workspacePath: string,
  ): Promise<StartupDiagnostic | undefined> {
    try {
      if (!(await stat(workspacePath)).isDirectory()) {
        throw new Error("Path is not a directory.");
      }
      return undefined;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(
        `[app-store] workspace unavailable during startup: ${workspacePath}: ${message}`,
      );
      return { scope: "workspace", workspacePath, message };
    }
  }

  private async syncStartupWorkspace(
    workspacePath: string,
    displayName: string | undefined,
  ): Promise<StartupDiagnostic | undefined> {
    try {
      await this.driver.syncWorkspace(workspacePath, displayName);
      return undefined;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(
        `[app-store] workspace unavailable during startup: ${workspacePath}: ${message}`,
      );
      return {
        scope: "workspace",
        workspacePath,
        message,
      };
    }
  }

  private publishStartupDiagnostics(diagnostics: readonly StartupDiagnostic[]): void {
    if (diagnostics.length === 0) {
      return;
    }
    this.state = {
      ...this.state,
      startupDiagnostics: [...diagnostics],
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  private async migrateLegacyPersistence(persisted: LegacyPersistedUiState): Promise<number> {
    const attachmentEntries = Object.entries(persisted.composerAttachmentsBySession ?? {});
    const skippedCounts = await Promise.all(
      attachmentEntries.map(async ([key, attachments]) => {
        const cloned = cloneComposerAttachments(attachments as readonly ComposerAttachment[]);
        const quarantined = quarantinePersistedComposerAttachments(cloned);
        if (quarantined.kept.length > 0) {
          this.sessionState.composerAttachmentsBySession.set(key, quarantined.kept);
          await this.attachmentStore.write(key, quarantined.kept);
        }
        return quarantined.skipped;
      }),
    );
    return skippedCounts.reduce((total, count) => total + count, 0);
  }

  /**
   * A message the session file has was sent; every other one failed. Gives the threads that
   * lost one, whose saved files still have it.
   */
  private async restoreUnsentMessages(
    saved: NonNullable<PersistedUiState["unsentMessagesBySession"]>,
  ): Promise<string[]> {
    await this.attachmentStore.removeUnfinishedWrites();
    const { sessions } = await this.catalogStore.sessions.listSessions();
    const refs = new Map(sessions.map((entry) => [sessionKey(entry.sessionRef), entry.sessionRef]));
    const dropped: string[] = [];
    for (const [key, messages] of Object.entries(saved)) {
      let sent: ReadonlySet<string> = new Set();
      try {
        const ref = refs.get(key);
        const file = ref && (await this.catalogStore.getSessionFile(ref));
        if (file) sent = await savedMessageIds(file);
      } catch (error) {
        console.warn("[app-store] reading the saved messages failed", error);
      }
      const attachments = quarantinePersistedComposerAttachments(
        cloneComposerAttachments((await this.attachmentStore.read(key)) ?? []),
      ).kept;
      const byId = new Map(attachments.map((attachment) => [attachment.id, attachment]));
      const unsent = this.sessionState.unsentMessagesBySession;
      unsent.set(
        key,
        messages.map(({ id, text, reason = CLOSED_BEFORE_SENT_REASON, attachmentIds, lost }) => {
          const attachments = attachmentIds.flatMap((held) => byId.get(held) ?? []);
          return attachments.length < attachmentIds.length
            ? { id, text, reason: `${reason} ${ATTACHMENTS_GONE_REASON}`, attachments, lost: true }
            : { id, text, reason, attachments, lost };
        }),
      );
      const taken = messages.filter((message) => message.taken || sent.has(message.id));
      for (const message of taken) markTaken(unsent, key, message.id);
      if (taken.length > 0) dropped.push(key);
      const held = new Set(messages.flatMap((message) => message.attachmentIds));
      this.sessionState.composerAttachmentsBySession.set(
        key,
        attachments.filter((attachment) => !held.has(attachment.id)),
      );
      this.composerAttachmentsRead.add(key);
    }
    return dropped;
  }

  private async saveWithoutSentMessages(keys: readonly string[]): Promise<void> {
    try {
      // Also writes the reasons the start gave to the messages that were on their way.
      if (this.sessionState.unsentMessagesBySession.size > 0 || keys.length > 0) {
        await this.persistUiState();
      }
      // Also when the file has no such image: its backup can still have one.
      for (const key of keys) await this.dropTakenImages(key, true);
    } catch (error) {
      console.error("[app-store] saving the unsent messages failed", error);
    }
  }

  /** The quit waits for these saves. */
  private unsentMessageTaken(sessionRef: SessionRef, messageId: string): Promise<void> {
    return this.beforeQuit(this.saveTakenMessage(sessionRef, messageId));
  }

  private beforeQuit(work: Promise<void>): Promise<void> {
    this.savesBeforeQuit.add(work);
    const done = () => void this.savesBeforeQuit.delete(work);
    void work.then(done, done);
    return work;
  }

  private async saveTakenMessage(sessionRef: SessionRef, messageId: string): Promise<void> {
    const key = sessionKey(sessionRef);
    const unsent = this.sessionState.unsentMessagesBySession;
    if (!findUnsent(unsent, key, messageId)) return;
    if (!this.composerAttachmentsRead.has(key)) {
      await this.ensureComposerAttachmentsLoaded(sessionRef);
    }
    if (!markTaken(unsent, key, messageId)) return;
    await this.persistUiState();
    await this.dropTakenImages(key);
  }

  /** Until the images are gone, the saved entries of the taken messages say whose they were. */
  private async dropTakenImages(key: string, always = false): Promise<void> {
    const unsent = this.sessionState.unsentMessagesBySession;
    const taken = (unsent.get(key) ?? []).filter((message) => message.taken);
    if (always || taken.some((message) => message.attachments.length > 0)) {
      await this.persistComposerAttachments(
        key,
        this.sessionState.composerAttachmentsBySession.get(key) ?? [],
      );
    }
    for (const message of taken) dropUnsent(unsent, key, message.id);
    this.schedulePersistUiState();
  }

  /** Resolves once the thread's unsent messages can be read after a kill, or after the wait limit. */
  private async saveUnsentBeforeSend(key: string, withImages: boolean): Promise<void> {
    const saves = Promise.allSettled([
      this.uiStatePersistence.flushNow({ uiStateOnly: true }),
      withImages
        ? this.persistComposerAttachments(
            key,
            this.sessionState.composerAttachmentsBySession.get(key) ?? [],
          )
        : undefined,
    ]).then((results) => {
      for (const result of results) {
        if (result.status === "rejected") {
          console.error("[app-store] saving the message being sent failed", result.reason);
        }
      }
    });
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SAVE_BEFORE_SEND_LIMIT_MS);
    });
    await Promise.race([saves, limit]);
    clearTimeout(timer);
  }

  private async validatePersistedAttachments(): Promise<number> {
    const keys = await this.attachmentStore.listKeys();
    const skippedCounts = await Promise.all(
      keys.map(async (key) => {
        const attachments = await this.attachmentStore.read(key);
        if (!attachments) {
          return 0;
        }
        return quarantinePersistedComposerAttachments(attachments).skipped;
      }),
    );
    return skippedCounts.reduce((total, count) => total + count, 0);
  }

  async refreshState(options: RefreshStateOptions = {}): Promise<DesktopAppState> {
    const previousRefresh = this.refreshStateQueue;
    const refresh = previousRefresh
      .catch(() => undefined)
      .then(() => this.refreshStateNow(options));
    this.refreshStateQueue = refresh.then(
      () => undefined,
      () => undefined,
    );
    return refresh;
  }

  private async refreshStateNow(options: RefreshStateOptions): Promise<DesktopAppState> {
    this.refreshStateDepth += 1;
    try {
      // Decided as the refresh runs, so a thread the user chose meanwhile is kept.
      const saved = options.startupSelection;
      if (
        saved?.sessionId &&
        !this.state.selectedSessionId &&
        this.state.activeView === "threads" &&
        (!this.state.selectedWorkspaceId || this.state.selectedWorkspaceId === saved.workspaceId)
      ) {
        options = {
          ...options,
          selectedWorkspaceId: saved.workspaceId,
          selectedSessionId: saved.sessionId,
        };
      } else if (saved && !this.state.selectedSessionId && this.state.activeView !== "threads") {
        // Launch chose New thread (the saved thread is archived): the scan selects nothing.
        options = { ...options, selectNoSession: true };
      }
      const previousSelectedKey = this.currentSelectedSessionKey();
      const selectionAtStart = {
        workspaceId: this.state.selectedWorkspaceId,
        sessionId: this.state.selectedSessionId,
      };
      const catalogRead = ++this.catalogReadCount;
      const [listedWorkspaces, sessionsSnapshot] = await Promise.all([
        this.driver.listWorkspaces(),
        this.driver.listSessions(),
      ]);
      if (options.startupSelection) await this.holdStartupRefresh?.();
      const worktreeEntries = options.refreshWorktrees
        ? await this.workspaceOwner.syncAndListWorktrees(listedWorkspaces.workspaces)
        : (await this.catalogStore.worktrees.listWorktrees()).worktrees;
      const tied = await this.workspaceOwner
        .tieUnlistedWorktreeEntries(listedWorkspaces.workspaces, worktreeEntries)
        .catch((error: unknown) => {
          console.warn("[app-store] tying unlisted worktree entries failed", error);
          return false;
        });
      const workspacesSnapshot = tied ? await this.driver.listWorkspaces() : listedWorkspaces;

      await this.pruneStaleSessionSubscriptions(sessionsSnapshot.sessions, catalogRead);

      const selectedWorkspaceId = resolveSelectedWorkspaceIdFromCatalog(
        options.selectedWorkspaceId ?? this.state.selectedWorkspaceId,
        workspacesSnapshot.workspaces.filter(
          (entry) =>
            !isHiddenRemovedWorktree(
              entry,
              workspacesSnapshot.workspaces,
              this.worktreeTracker.retiredWorktrees(),
            ),
        ),
      );
      const selectedSessionId = options.selectNoSession
        ? ""
        : resolveSelectedSessionIdFromCatalog(
            selectedWorkspaceId,
            options.selectedSessionId ?? this.state.selectedSessionId,
            sessionsSnapshot.sessions,
            (sessionId) =>
              this.archivePending.isMarked(
                sessionKey({ workspaceId: selectedWorkspaceId, sessionId }),
              ),
          );

      if (selectedWorkspaceId && selectedSessionId && options.hydrateSelectedSession !== false) {
        const sessionRef = {
          workspaceId: selectedWorkspaceId,
          sessionId: selectedSessionId,
        };
        await this.ensureSessionReady(sessionRef);
        await this.ensureComposerAttachmentsLoaded(sessionRef);
      }

      this.pullRequests.setUnits(
        await pullRequestUnits(
          workspacesSnapshot.workspaces.map((workspace) => ({
            path: workspace.path,
            hasUnarchivedThread: sessionsSnapshot.sessions.some(
              (session) => session.workspaceId === workspace.workspaceId && !session.archivedAt,
            ),
          })),
        ),
      );
      const workspaces = timed("state.refresh", buildWorkspaceRecords)(
        workspacesSnapshot.workspaces,
        worktreeEntries,
        sessionsSnapshot.sessions,
        this.sessionState.transcriptCache,
        this.sessionState.runningSinceBySession,
        this.sessionState.sessionConfigBySession,
        this.sessionState.lastViewedAtBySession,
        this.sessionState.lastInteractedAtBySession,
        this.sessionState.pinnedAtBySession,
        (workspaceId) => this.workspaceIcons.iconUrlFor(workspaceId),
        (path) => this.pullRequests.pullRequestsFor(path),
        this.isBuiltinExtensionEnabled(LIFECYCLE_BUILTIN),
        this.worktreeTracker.retiredWorktrees(),
      );
      this.workspaceIcons.ensureDetected(
        workspaces
          .filter((workspace) => workspace.kind === "primary")
          .map((workspace) => ({ id: workspace.id, path: workspace.path, name: workspace.name })),
      );
      const worktreesByWorkspace = buildWorktreeRecords(
        workspacesSnapshot.workspaces,
        worktreeEntries,
      );
      const liveWorkspaceIds = new Set(workspaces.map((w) => w.id));
      for (const wsId of this.runtimeByWorkspace.keys()) {
        if (!liveWorkspaceIds.has(wsId)) {
          this.runtimeByWorkspace.delete(wsId);
        }
      }
      for (const workspaceId of this.extensionCommandCompatibilityByWorkspace.keys()) {
        if (!liveWorkspaceIds.has(workspaceId)) {
          this.extensionCommandCompatibilityByWorkspace.delete(workspaceId);
        }
      }
      for (const workspaceId of this.extensionFlagsByWorkspace.keys()) {
        if (!liveWorkspaceIds.has(workspaceId)) this.extensionFlagsByWorkspace.delete(workspaceId);
      }

      const loadRuntimes = options.loadRuntimes !== false;
      if (
        loadRuntimes &&
        selectedWorkspaceId &&
        !this.runtimeByWorkspace.has(selectedWorkspaceId)
      ) {
        await this.ensureRuntimeLoaded(selectedWorkspaceId, workspacesSnapshot.workspaces);
      }
      for (const runtime of this.runtimeByWorkspace.values()) {
        pruneCompatibilityForRuntimeSnapshot(
          this.extensionCommandCompatibilityByWorkspace,
          runtime,
        );
      }
      const liveGlobalModelSettings = loadRuntimes
        ? await this.loadLiveGlobalModelSettings(
            workspacesSnapshot.workspaces,
            selectedWorkspaceId || workspacesSnapshot.workspaces[0]?.workspaceId,
          )
        : this.state.globalModelSettings;
      const globalModelSettings =
        this.state.modelSettingsScopeMode === "per-repo" &&
        hasStoredModelSettings(this.state.globalModelSettings)
          ? this.state.globalModelSettings
          : liveGlobalModelSettings;
      if (
        this.state.modelSettingsScopeMode === "per-repo" &&
        hasStoredModelSettings(globalModelSettings) &&
        !modelSettingsEqual(globalModelSettings, liveGlobalModelSettings)
      ) {
        await this.restoreGlobalModelSettings(
          globalModelSettings,
          workspacesSnapshot.workspaces,
          selectedWorkspaceId,
        );
      }
      const scopedModelSettingsByWorkspace =
        this.state.modelSettingsScopeMode === "per-repo"
          ? await this.loadScopedModelSettingsByWorkspace(
              workspaces,
              workspacesSnapshot.workspaces,
              globalModelSettings,
            )
          : undefined;
      const runtimeByWorkspace = await this.serializeEffectiveRuntimeState(
        workspaces,
        scopedModelSettingsByWorkspace,
        globalModelSettings,
      );
      const pinnedSessionOrder = reconcilePinnedSessionOrder(
        this.sessionState.pinnedAtBySession,
        this.sessionState.pinnedSessionOrder,
      );
      this.sessionState.pinnedSessionOrder = [...pinnedSessionOrder];

      // Refreshes run outside the window action queue (a send refreshes when its
      // turn ends), so a thread switch can land while this one awaits. That
      // switch is newer than the selection resolved above: keep it, its view
      // and its draft. The switch hydrates its own thread.
      const selectionMoved =
        this.state.selectedWorkspaceId !== selectionAtStart.workspaceId ||
        this.state.selectedSessionId !== selectionAtStart.sessionId;
      const selection = selectionMoved
        ? { workspaceId: this.state.selectedWorkspaceId, sessionId: this.state.selectedSessionId }
        : { workspaceId: selectedWorkspaceId, sessionId: selectedSessionId };
      const draftOptions: RefreshStateOptions = selectionMoved
        ? { ...options, composerDraft: undefined, composerDraftSyncSource: undefined }
        : options;
      const activeView = selectionMoved
        ? this.state.activeView
        : (options.activeView ?? this.state.activeView);
      const composerDraftSync = this.resolveComposerDraftSync(
        selection.workspaceId,
        selection.sessionId,
        draftOptions,
      );
      await waitOnTestHold(this.stateRefreshHold);
      const liveWorkspaces = withLiveSessionStatus(workspaces, {
        liveStatusOf: (key) => this.sessionState.liveStatusOf(key),
        runningSinceBySession: this.sessionState.runningSinceBySession,
        transcriptCache: this.sessionState.transcriptCache,
        lastViewedAtBySession: this.sessionState.lastViewedAtBySession,
      });
      this.state = {
        ...this.state,
        workspaces: liveWorkspaces,
        worktreesByWorkspace,
        worktreeTotals: this.worktreeTracker.getTotals(),
        selectedWorkspaceId: selection.workspaceId,
        selectedSessionId: selection.sessionId,
        activeView,
        runtimeByWorkspace,
        sessionCommandsBySession: mapToRecord(this.sessionState.sessionCommandsBySession),
        sessionUsageBySession: mapToRecord(this.sessionState.sessionUsageBySession),
        sessionExtensionUiBySession: this.serializeSessionExtensionUiState(),
        extensionCommandCompatibilityByWorkspace: serializeCompatibilityByWorkspace(
          this.extensionCommandCompatibilityByWorkspace,
        ),
        extensionFlagsByWorkspace: mapToRecord(this.extensionFlagsByWorkspace),
        extensionFlagsBySession: mapToRecord(this.sessionState.extensionFlagsBySession),
        lastViewedAtBySession: mapToRecord(this.sessionState.lastViewedAtBySession),
        lastInteractedAtBySession: mapToRecord(this.sessionState.lastInteractedAtBySession),
        pinnedAtBySession: mapToRecord(this.sessionState.pinnedAtBySession),
        pinnedSessionOrder,
        workspaceOrder: this.state.workspaceOrder,
        collapsedWorkspaceIds: this.state.collapsedWorkspaceIds.filter((id) =>
          liveWorkspaceIds.has(id),
        ),
        modelSettingsScopeMode: this.state.modelSettingsScopeMode,
        globalModelSettings,
        composerDraft: this.resolveComposerDraft(
          selection.workspaceId,
          selection.sessionId,
          draftOptions.composerDraft,
        ),
        composerDraftSyncSource: composerDraftSync.source,
        composerDraftSyncNonce: composerDraftSync.nonce,
        composerAttachments: this.resolveComposerAttachments(
          selection.workspaceId,
          selection.sessionId,
        ),
        queuedComposerMessages: this.resolveQueuedComposerMessages(
          selection.workspaceId,
          selection.sessionId,
        ),
        failedMessages: this.resolveFailedMessages(selection.workspaceId, selection.sessionId),
        editingQueuedMessageId: this.resolveEditingQueuedMessageId(
          selection.workspaceId,
          selection.sessionId,
        ),
        overtakenQueuedEdit: this.resolveOvertakenQueuedEdit(
          selection.workspaceId,
          selection.sessionId,
        ),
        lastError: this.resolveSelectedSessionError(
          selection.workspaceId,
          selection.sessionId,
          options.clearLastError,
        )?.message,
        revision: this.state.revision + 1,
      };
      await this.orchestrationOwner.hydrateOrchestrationChildren();
      this.state = {
        ...this.state,
        ...this.orchestrationChildrenState(this.orchestrationOwner.projectOrchestrationChildren()),
      };
      this.scheduleOrchestrationSupervision();

      if (options.markSelectedSessionViewed ?? true) {
        this.markSelectedSessionViewedIfVisible();
      }

      if (options.persistState ?? true) {
        this.schedulePersistUiState();
      }
      const snapshot =
        options.emitState === false ? copyStateSharingChildren(this.state) : this.emit();
      if (
        (options.publishSelectedTranscript ?? true) &&
        this.currentSelectedSessionKey() !== previousSelectedKey
      ) {
        this.publishSelectedTranscript();
      }
      return snapshot;
    } finally {
      this.refreshStateDepth = Math.max(0, this.refreshStateDepth - 1);
    }
  }

  private catalogReadCount = 0;
  private readonly sessionCreatedAtRead = new Map<string, number>();

  private noteSessionCreated(sessionRef: SessionRef): void {
    this.sessionCreatedAtRead.set(sessionKey(sessionRef), this.catalogReadCount);
  }

  private async pruneStaleSessionSubscriptions(
    sessions: readonly SessionCatalogEntry[],
    catalogRead: number,
  ): Promise<void> {
    const activeKeys = new Set(sessions.map((session) => sessionKey(session.sessionRef)));
    // A session created after this list was read is not in it, but it is not gone.
    for (const [key, createdAt] of this.sessionCreatedAtRead) {
      if (createdAt >= catalogRead) activeKeys.add(key);
      else this.sessionCreatedAtRead.delete(key);
    }
    for (const key of [...this.activityRefs.keys()]) {
      if (!activeKeys.has(key)) {
        this.threadActivity.forget(key);
        this.activityRefs.delete(key);
      }
    }
    const persistedUiChanged = this.sessionState.prune(activeKeys);
    for (const key of this.sessionSchemaInfoCache.keys()) {
      if (!activeKeys.has(key)) {
        this.sessionSchemaInfoCache.delete(key);
      }
    }
    this.pruneOrphanedUiState(activeKeys, persistedUiChanged);
    await this.pruneOrphanedAttachmentFiles(activeKeys);
  }

  /** Drop ui-state entries for sessions that no longer exist in the catalog. */
  private pruneOrphanedUiState(activeKeys: Set<string>, alreadyChanged = false): void {
    let changed = this.sessionState.prunePersistedUiState(activeKeys) || alreadyChanged;
    for (const key of this.taskWorkbenchTemplatesBySession.keys()) {
      if (!activeKeys.has(key)) {
        this.taskWorkbenchTemplatesBySession.delete(key);
        changed = true;
      }
    }
    if (changed) {
      this.schedulePersistUiState();
    }
  }

  private async pruneOrphanedAttachmentFiles(activeKeys: Set<string>): Promise<void> {
    const keys = await this.attachmentStore.listKeys();
    await Promise.all(
      keys.filter((key) => !activeKeys.has(key)).map((key) => this.attachmentStore.remove(key)),
    );
  }

  /**
   * Catalog status `running` is written only by a live runtime: main resets it to idle when no
   * runtime can be running the thread (at launch, and after its process was lost).
   */
  /**
   * After a launch: shows again each card that was open when the app stopped, with no run, then
   * reports cut-off children (leaving out those that show a card) and tells each cut-off lead that
   * shows no card to continue. The running status was cleared before this runs, so a kill loses a
   * lead's message instead of sending it twice.
   */
  private async restoreCardsAndTellCutOff(
    marks: readonly { sessionRef: SessionRef; requestIds: readonly string[] }[],
    leads: readonly SessionRef[],
  ): Promise<void> {
    const showing = new Set<string>();
    await Promise.all(
      marks.map(async ({ sessionRef, requestIds }) => {
        try {
          await this.ensureSessionReady(sessionRef);
          const restored = await this.driver.restoreQuestions(sessionRef, requestIds);
          if (restored.length === 0) return;
          showing.add(sessionKey(sessionRef));
          this.threadPauses.forget(sessionRef);
        } catch (error) {
          console.error("[app-store] showing a card again failed", error);
        }
      }),
    );
    void this.workflowOwner.restoredCardsShown().catch((error: unknown) => {
      console.error("[app-store] relaying the cards shown again failed", error);
    });
    void this.orchestrationOwner.reportInterruptedChildRuns(showing).catch((error: unknown) => {
      console.error("[app-store] reporting interrupted child runs failed", error);
    });
    await Promise.all(
      leads.map(async (sessionRef) => {
        const notice = cutOffNotice(true, showing.has(sessionKey(sessionRef)));
        if (!notice) return;
        try {
          await this.ensureSessionReady(sessionRef);
          await this.conversationOwner.deliverBackgroundInstruction(sessionRef, notice, {
            alwaysQueue: true,
            threadMessage: {
              id: randomUUID(),
              kind: "message",
              appSender: { kind: "pi-gui" },
            },
          });
        } catch (error) {
          console.error("[app-store] telling a cut-off thread failed", error);
        }
      }),
    );
  }

  private async markCatalogIdle(refs: readonly SessionRef[]): Promise<void> {
    if (refs.length === 0) return;
    const keys = new Set(refs.map(sessionKey));
    const { sessions } = await this.catalogStore.sessions.listSessions();
    for (const entry of sessions) {
      if (entry.status !== "running" || !keys.has(sessionKey(entry.sessionRef))) continue;
      await this.catalogStore.sessions.upsertSession({ ...entry, status: "idle" });
    }
  }

  /** Threads whose run a lost process cut off; the send that started it must not hand its text back. */
  private readonly interruptedRuns = new Set<string>();

  /** Threads of a lost process: their next use reloads the transcript the new process wrote. */
  private readonly transcriptsToReload = new Set<string>();

  private async removeTrackedWorktree(worktree: TrackedWorktree): Promise<void> {
    await this.worktreeManager.removeAppWorktree({
      projectPath: worktree.projectPath,
      path: worktree.path,
      branchName: worktree.branchName,
      force: true,
    });
    const project = this.state.workspaces.find((entry) => entry.path === worktree.projectPath);
    const projectRef = project ? this.workspaceRefFromState(project.id) : undefined;
    if (projectRef) await this.worktreeManager.refreshWorktrees(projectRef).catch(() => undefined);
    await this.refreshState().catch((error: unknown) => {
      console.warn("[app-store] refresh after a worktree removal failed", error);
    });
  }

  /** The thread's worktree was removed: only its saved transcript can open. */
  private inRemovedWorktree(sessionRef: SessionRef): boolean {
    const workspace = this.state.workspaces.find((entry) => entry.id === sessionRef.workspaceId);
    // The published state learns of a retirement only when a refresh ends, and a refresh asks
    // this for the selected thread before it ends.
    return (
      workspace?.worktreeRemoved === true ||
      this.worktreeTracker.retiredWorktrees().has(workspace?.path ?? sessionRef.workspaceId)
    );
  }

  /** `refreshCommands: false` asks the runtime for the commands only when it opens the session. */
  async ensureSessionReady(
    sessionRef: SessionRef,
    options: { readonly refreshCommands?: boolean } = {},
  ): Promise<SessionSnapshot | undefined> {
    const opening = !this.sessionState.sessionSubscriptions.has(sessionKey(sessionRef));
    if (
      this.transcriptsToReload.delete(sessionKey(sessionRef)) ||
      (opening && !this.inRemovedWorktree(sessionRef))
    ) {
      this.sessionState.loadedTranscriptKeys.delete(sessionKey(sessionRef));
    }
    await this.ensureTranscriptLoaded(sessionRef);
    if (this.inRemovedWorktree(sessionRef)) return undefined;
    let snapshot: SessionSnapshot | undefined;
    if (opening) {
      snapshot = await this.driver.openSession(sessionRef);
      this.updateSessionConfig(sessionRef, snapshot.config);
      this.updateLastRunOutcome(snapshot);
      await this.handSavedQueueToDriver(sessionRef);
    }
    await this.ensureSessionSubscribed(sessionRef);
    if (options.refreshCommands !== false || opening) await this.refreshSessionCommands(sessionRef);
    return snapshot;
  }

  /** A paused or stopped thread's saved queue goes to the driver once its session is open. */
  private async handSavedQueueToDriver(sessionRef: SessionRef): Promise<void> {
    if (!this.threadPauses.holdsSavedQueue(sessionRef)) return;
    if (!this.threadPauses.isPaused(sessionRef) && !this.isStoppedForBilling(sessionRef)) {
      // Left from a stop that has since been cleared: neither shown nor sent.
      this.sessionState.queuedComposerMessagesBySession.delete(sessionKey(sessionRef));
      this.threadPauses.queueHandedOver(sessionRef);
      this.threadPauses.stopChanged(sessionRef);
      return;
    }
    const saved = this.getQueuedComposerMessages(sessionRef);
    if (saved.length > 0) {
      await this.driver.replaceQueuedMessages(sessionRef, toSessionQueuedMessages(saved));
    }
    this.threadPauses.queueHandedOver(sessionRef);
  }

  async ensureSessionSubscription(sessionRef: SessionRef): Promise<void> {
    if (this.inRemovedWorktree(sessionRef)) return;
    if (!this.sessionState.sessionSubscriptions.has(sessionKey(sessionRef))) {
      const snapshot = await this.driver.openSession(sessionRef);
      this.updateSessionConfig(sessionRef, snapshot.config);
      this.updateLastRunOutcome(snapshot);
      this.updateQueuedComposerMessages(sessionRef, snapshot.queuedMessages);
      this.updateHeldThreadMessages(sessionRef, snapshot.heldThreadMessages);
      await this.handSavedQueueToDriver(sessionRef);
    }
    await this.ensureSessionSubscribed(sessionRef);
  }

  private async ensureTranscriptLoaded(sessionRef: SessionRef): Promise<void> {
    const key = sessionKey(sessionRef);
    if (this.sessionState.loadedTranscriptKeys.has(key)) {
      return;
    }

    const transcript = timelineFromDriverTranscript(
      await this.driver.getTranscript(sessionRef),
      extensionToolLabels(this.runtimeByWorkspace.get(sessionRef.workspaceId)),
    );
    this.sessionState.loadedTranscriptKeys.add(key);
    this.sessionState.transcriptCache.set(key, transcript);
    await this.recordSelectedTranscriptFileStat(sessionRef);
  }

  async reloadTranscriptFromDriver(sessionRef: SessionRef): Promise<void> {
    const key = sessionKey(sessionRef);
    const transcript = timelineFromDriverTranscript(
      await this.driver.getTranscript(sessionRef),
      extensionToolLabels(this.runtimeByWorkspace.get(sessionRef.workspaceId)),
    );
    this.sessionState.loadedTranscriptKeys.add(key);
    this.sessionState.transcriptCache.set(key, transcript);
    await this.recordSelectedTranscriptFileStat(sessionRef);
    this.publishSelectedTranscriptFor(sessionRef);
  }

  /* ── Window focus: settings edits and the selected transcript ─────── */

  /**
   * Reconcile the active workspace against pi's on-disk state when the window
   * gains focus (the Codex-style sync model — no live filesystem watcher). Runs
   * through a per-workspace serial queue so focus bursts never overlap or race.
   * A rejection is logged and swallowed so it can't wedge the queue.
   */
  private reconcileWorkspaceOnFocus(workspaceId: string): void {
    this.enqueueWorkspaceReconcile(workspaceId, () => this.reconcileWorkspaceFromDisk(workspaceId));
  }

  private enqueueWorkspaceReconcile(workspaceId: string, work: () => Promise<void>): void {
    const previous = this.externalChangeQueues.get(workspaceId) ?? Promise.resolve();
    const next = previous.then(work).catch((error) => {
      console.error(`[app-store] workspace reconcile failed for ${workspaceId}`, error);
    });
    this.externalChangeQueues.set(workspaceId, next);
    void next
      .finally(() => {
        if (this.externalChangeQueues.get(workspaceId) === next) {
          this.externalChangeQueues.delete(workspaceId);
        }
      })
      .catch((error: unknown) => {
        console.error("[app-store] workspace reconcile cleanup failed", error);
      });
  }

  private async reconcileWorkspaceFromDisk(workspaceId: string): Promise<void> {
    // An out-of-band file replacement can change the schema version, so drop
    // cached schema info for this workspace; it is re-read on the next publish.
    this.invalidateSessionSchemaInfoForWorkspace(workspaceId);

    // Pick up external settings edits without a restart, before the refreshState
    // below so a single emit carries the reloaded runtime.
    await this.reloadSettingsIfChangedOnFocus(workspaceId);

    await this.refreshState({ persistState: false });

    await this.reloadSelectedTranscriptIfChangedOnFocus(workspaceId);
  }

  /**
   * Stat the global and per-workspace settings files and reload the runtime only
   * when one changed since the last check. Cheap (a couple of stats per focus)
   * and reload-storm-free: the first check just seeds the baseline, and the app's
   * own settings writes update the baseline (see {@link recordSettingsSelfWrite})
   * so a self-write never triggers a refresh that would clobber the selection.
   */
  private async reloadSettingsIfChangedOnFocus(workspaceId: string): Promise<void> {
    const workspacePath = this.state.workspaces.find((entry) => entry.id === workspaceId)?.path;
    if (!workspacePath) {
      return;
    }
    const files = [resolveGlobalSettingsPath(), join(workspacePath, ".pi", "settings.json")];
    let changed = false;
    for (const file of files) {
      const mtimeMs = await statMtimeMs(file);
      if (mtimeMs === undefined) {
        continue;
      }
      const previous = this.settingsFileMtimes.get(file);
      if (previous !== undefined && previous !== mtimeMs) {
        changed = true;
      }
      this.settingsFileMtimes.set(file, mtimeMs);
    }
    if (!changed) {
      return;
    }
    const ws = this.workspaceRefFromState(workspaceId);
    if (ws) {
      this.runtimeByWorkspace.set(
        workspaceId,
        await this.driver.runtimeSupervisor.refreshRuntime(ws),
      );
    }
  }

  /**
   * Republish the viewed transcript only when its on-disk JSONL actually changed
   * (an external CLI append). Comparing mtime/size against the baseline recorded
   * when the transcript was last loaded means an unchanged session never
   * re-triggers scroll restore. A streaming session is skipped: its live events
   * already drive the transcript and the file churns continuously.
   */
  private async reloadSelectedTranscriptIfChangedOnFocus(workspaceId: string): Promise<void> {
    const selected = this.selectedSessionRef();
    if (
      !selected ||
      selected.workspaceId !== workspaceId ||
      this.sessionState.runningSinceBySession.has(sessionKey(selected))
    ) {
      return;
    }
    const previous = this.selectedTranscriptFileStats.get(sessionKey(selected));
    const current = await this.statSelectedTranscriptFile(selected);
    if (!current) {
      return;
    }
    if (previous && previous.mtimeMs === current.mtimeMs && previous.size === current.size) {
      return;
    }
    // reloadTranscriptFromDriver re-records the baseline, so a later unchanged
    // focus is a no-op.
    await this.reloadTranscriptFromDriver(selected);
  }

  private async statSelectedTranscriptFile(
    sessionRef: SessionRef,
  ): Promise<{ readonly mtimeMs: number; readonly size: number } | undefined> {
    let path: string | undefined;
    try {
      path = await this.driver.getSessionFilePath(sessionRef);
    } catch {
      path = undefined;
    }
    if (!path) {
      return undefined;
    }
    try {
      const stats = await stat(path);
      return { mtimeMs: stats.mtimeMs, size: stats.size };
    } catch {
      return undefined;
    }
  }

  private async recordSelectedTranscriptFileStat(sessionRef: SessionRef): Promise<void> {
    const stats = await this.statSelectedTranscriptFile(sessionRef);
    const key = sessionKey(sessionRef);
    if (stats) {
      this.selectedTranscriptFileStats.set(key, stats);
    } else {
      this.selectedTranscriptFileStats.delete(key);
    }
  }

  /**
   * Record the current mtime of every tracked settings file after the app writes
   * settings itself, so the write is not mistaken for an external edit on the
   * next focus (which would refresh the runtime and resurrect models the user
   * just narrowed away).
   */
  private async recordSettingsSelfWrite(): Promise<void> {
    for (const file of this.settingsFileMtimes.keys()) {
      const mtimeMs = await statMtimeMs(file);
      if (mtimeMs !== undefined) {
        this.settingsFileMtimes.set(file, mtimeMs);
      }
    }
  }

  private invalidateSessionSchemaInfoForWorkspace(workspaceId: string): void {
    const prefix = `${workspaceId}:`;
    for (const key of this.sessionSchemaInfoCache.keys()) {
      if (key.startsWith(prefix)) {
        this.sessionSchemaInfoCache.delete(key);
      }
    }
  }

  private async ensureComposerAttachmentsLoaded(sessionRef: SessionRef): Promise<void> {
    const key = sessionKey(sessionRef);
    if (
      this.composerAttachmentsRead.has(key) ||
      this.sessionState.composerAttachmentsBySession.has(key)
    ) {
      return;
    }

    const attachments = await this.attachmentStore.read(key);
    if (attachments === undefined || this.sessionState.composerAttachmentsBySession.has(key)) {
      return;
    }
    const quarantined = quarantinePersistedComposerAttachments(
      cloneComposerAttachments(attachments),
    );
    const held = new Set(
      (this.sessionState.unsentMessagesBySession.get(key) ?? []).flatMap((message) =>
        message.attachments.map((attachment) => attachment.id),
      ),
    );
    this.sessionState.composerAttachmentsBySession.set(
      key,
      quarantined.kept.filter((attachment) => !held.has(attachment.id)),
    );
    this.composerAttachmentsRead.add(key);
  }

  private async whileRemovingWorkspace<T>(
    workspaceId: string,
    remove: () => Promise<T>,
  ): Promise<T> {
    this.runtimeRemovals.set(workspaceId, (this.runtimeRemovals.get(workspaceId) ?? 0) + 1);
    this.workspacesBeingRemoved.add(workspaceId);
    try {
      return await remove();
    } finally {
      this.workspacesBeingRemoved.delete(workspaceId);
    }
  }

  private async ensureRuntimeLoaded(
    workspaceId: string,
    workspaces?: readonly { workspaceId: string; path: string; displayName: string }[],
  ): Promise<void> {
    if (this.runtimeByWorkspace.has(workspaceId) || this.workspacesBeingRemoved.has(workspaceId)) {
      return;
    }

    const ws =
      this.workspaceRefFromState(workspaceId) ??
      workspaces?.find((entry) => entry.workspaceId === workspaceId);
    if (!ws) {
      return;
    }

    const ref = { workspaceId: ws.workspaceId, path: ws.path, displayName: ws.displayName };
    const removals = this.runtimeRemovals.get(workspaceId);
    const removed = () => this.runtimeRemovals.get(workspaceId) !== removals;
    let generation = this.runtimeGeneration;
    let snapshot = await this.driver.runtimeSupervisor.getRuntimeSnapshot(ref);
    while (!removed() && generation !== this.runtimeGeneration) {
      generation = this.runtimeGeneration;
      snapshot = await this.driver.runtimeSupervisor.refreshRuntime(ref);
    }
    if (removed()) return;
    this.runtimeByWorkspace.set(workspaceId, snapshot);
    // Seed the settings-file baseline so an external edit made before the first
    // focus is still detected as changed rather than swallowed by that first check.
    await this.seedSettingsMtimeBaseline(ws.path);
  }

  private async seedSettingsMtimeBaseline(workspacePath: string): Promise<void> {
    for (const file of [resolveGlobalSettingsPath(), join(workspacePath, ".pi", "settings.json")]) {
      if (this.settingsFileMtimes.has(file)) {
        continue;
      }
      const mtimeMs = await statMtimeMs(file);
      if (mtimeMs !== undefined) {
        this.settingsFileMtimes.set(file, mtimeMs);
      }
    }
  }

  async ensureSessionSubscribed(sessionRef: SessionRef): Promise<void> {
    const key = sessionKey(sessionRef);
    if (this.sessionState.sessionSubscriptions.has(key)) {
      return;
    }

    this.sessionState.liveStatusBySession.delete(key);
    const unsubscribe = this.driver.subscribe(sessionRef, (event) => {
      this.sessionEventsReceived.set(key, (this.sessionEventsReceived.get(key) ?? 0) + 1);
      // Returned, so the runtime sends this thread's next event only once main has handled it.
      return this.enqueueSessionEvent(event, key);
    });
    this.sessionState.sessionSubscriptions.set(key, unsubscribe);
  }

  /**
   * Serialize event handling per subscription key. The driver delivers events
   * synchronously but `handleSessionEvent` is async (it awaits refreshes,
   * persistence, listeners); firing each one with `void` let them interleave and
   * race the shared session state. A per-key FIFO queue runs them one at a time.
   * The chained promise is error-recovering — mirroring the driver's
   * `chainRecoveringEventQueue` shape — so a rejection is logged and swallowed
   * rather than leaving the tail rejected and freezing the queue for that session.
   */
  private enqueueSessionEvent(event: SessionDriverEvent, subscriptionKey: string): Promise<void> {
    const previous = this.sessionEventQueues.get(subscriptionKey) ?? Promise.resolve();
    const next = previous
      .then(() => this.sessionEventHold)
      .then(() => this.handleSessionEvent(event, subscriptionKey))
      .catch((error) => {
        console.error(`[app-store] session event queue error for ${subscriptionKey}`, error);
      });
    this.sessionEventQueues.set(subscriptionKey, next);
    void next
      .finally(() => {
        if (this.sessionEventQueues.get(subscriptionKey) === next) {
          this.sessionEventQueues.delete(subscriptionKey);
        }
      })
      .catch((error: unknown) => {
        console.error("[app-store] session event queue cleanup failed", error);
      });
    return next;
  }

  private migrateSessionSubscriptionKey(sourceKey: string, targetKey: string): void {
    if (sourceKey === targetKey) {
      return;
    }

    const unsubscribe = this.sessionState.sessionSubscriptions.get(sourceKey);
    if (!unsubscribe) {
      return;
    }

    // An extension's newSession/fork switches the same pi runtime, and with it the
    // flags it loaded with, to a new session. A session that already has flags
    // (switchSession to an existing thread) keeps its own for its next reopen.
    const flags = this.sessionState.extensionFlagsBySession.get(sourceKey);
    if (flags && !this.sessionState.extensionFlagsBySession.has(targetKey)) {
      this.sessionState.extensionFlagsBySession.set(targetKey, flags);
      this.state = {
        ...this.state,
        extensionFlagsBySession: mapToRecord(this.sessionState.extensionFlagsBySession),
      };
      this.schedulePersistUiState();
    }

    if (this.sessionState.sessionSubscriptions.has(targetKey)) {
      unsubscribe();
      this.sessionState.sessionSubscriptions.delete(sourceKey);
      return;
    }

    this.sessionState.sessionSubscriptions.delete(sourceKey);
    this.sessionState.sessionSubscriptions.set(targetKey, unsubscribe);
  }

  private isWorkflowLead(sessionRef: SessionRef): boolean {
    return workflowLeadOf(this.state.workflows, sessionRef) !== undefined;
  }

  async cancelPendingDialogsForSession(
    sessionRef: SessionRef,
    options: {
      readonly force?: boolean;
      readonly questions?: boolean;
      /** With `questions`: the user's typed reply closes them, which their records say. */
      readonly reply?: boolean;
      /**
       * With `questions`: a stop of the run. A card the thread's agent wrote about a card of a
       * thread under it belongs to no run, so it stays open.
       */
      readonly stop?: boolean;
    } = {},
  ): Promise<void> {
    if (!options.force && !options.questions && this.shouldKeepSessionDialogs(sessionRef)) {
      return;
    }
    // A lead's prompts are shown in its workflow thread, so leaving the lead's own thread closes none.
    if (!options.force && !options.questions && this.isWorkflowLead(sessionRef)) {
      return;
    }
    const key = sessionKey(sessionRef);
    const uiState = this.sessionState.extensionUiBySession.get(key);
    if (!uiState || uiState.pendingDialogs.length === 0) {
      return;
    }

    // Leaving a thread closes its text prompts only. Questions wait for an answer; `questions`
    // closes those instead, for a reply typed in the composer.
    const { kept, cancelled } = splitDialogsOnLeave(uiState.pendingDialogs);
    const staysOpen = (dialog: SessionExtensionDialogRecord) =>
      options.stop === true && dialog.kind === "select" && dialog.passOn !== undefined;
    const pendingDialogs = options.questions
      ? kept.filter((dialog) => !staysOpen(dialog))
      : cancelled;
    if (pendingDialogs.length === 0) {
      return;
    }
    uiState.pendingDialogs = options.questions ? [...cancelled, ...kept.filter(staysOpen)] : kept;
    for (const dialog of pendingDialogs) {
      this.clearExtensionDialogTimeout(sessionRef, dialog.requestId);
    }
    this.state = this.syncDerivedSessionState(
      {
        ...this.state,
        revision: this.state.revision + 1,
      },
      sessionRef,
    );
    this.emit();
    this.closeStaleUserCardsInBackground();
    await Promise.all(
      pendingDialogs.map((dialog) =>
        this.respondToCard(sessionRef, {
          requestId: dialog.requestId,
          cancelled: true,
          ...(options.reply ? { replied: true as const } : {}),
        } satisfies HostUiResponse),
      ),
    );
    // A reply the user typed closed these cards with no pick: a lead is told about its own. The
    // cards left the state above, so the answer path does not see them.
    if (options.reply) {
      for (const dialog of pendingDialogs) this.settlePutCard(sessionRef, dialog, undefined);
    }
  }

  async cancelPendingDialogsWithoutVisibleWindow(
    isSessionVisible: (sessionRef: SessionRef) => boolean,
  ): Promise<void> {
    await this.initialize();
    const pendingSessionRefs: SessionRef[] = [];
    for (const workspace of this.state.workspaces) {
      for (const session of workspace.sessions) {
        const sessionRef = { workspaceId: workspace.id, sessionId: session.id };
        const uiState = this.sessionState.extensionUiBySession.get(sessionKey(sessionRef));
        if (uiState && uiState.pendingDialogs.length > 0 && !isSessionVisible(sessionRef)) {
          pendingSessionRefs.push(sessionRef);
        }
      }
    }

    await Promise.all(
      pendingSessionRefs.map((sessionRef) =>
        this.cancelPendingDialogsForSession(sessionRef, { force: true }),
      ),
    );
  }

  /** Answers an open card for the workflow owner. A rejected runtime call reaches the caller and the card stays open. */
  private async answerDialog(sessionRef: SessionRef, response: HostUiResponse): Promise<void> {
    await this.respondToCard(sessionRef, response);
  }

  /**
   * Every card answer goes through here: it takes the card down and answers it in the runtime.
   * The runtime itself sends the answer to a card shown again to its thread.
   */
  private async respondToCard(sessionRef: SessionRef, response: HostUiResponse): Promise<void> {
    const dialog = this.sessionState.extensionUiBySession
      .get(sessionKey(sessionRef))
      ?.pendingDialogs.find((entry) => entry.requestId === response.requestId);
    this.removePendingExtensionDialog(sessionRef, response.requestId);
    this.clearExtensionDialogTimeout(sessionRef, response.requestId);
    await this.driver.respondToHostUiRequest(sessionRef, response);
    this.settlePutCard(sessionRef, dialog, "value" in response ? response.value : undefined);
  }

  /** A card a lead wrote about a card of a thread under it: its pick goes on to that card. */
  private settlePutCard(
    sessionRef: SessionRef,
    dialog: SessionExtensionDialogRecord | undefined,
    pick: string | undefined,
  ): void {
    if (dialog?.kind !== "select" || !dialog.passOn) return;
    const { requestId, options, passOn } = dialog;
    this.workflowOwner
      .settleUserCard(sessionRef, { requestId, options, passOn }, pick)
      .catch((error: unknown) => {
        console.error("[app-store] settling a card put to the user failed", error);
      });
  }

  /**
   * Answers a sidebar quick answer. The runtime takes the answer first, so a failure keeps the
   * card. When the option has progress text, this returns only when the outcome lands: the
   * thread's next run ends, it is archived, or its task archive fails.
   */
  async answerQuickQuestion(
    sessionRef: SessionRef,
    response: HostUiResponse,
  ): Promise<DesktopAppState> {
    const key = sessionKey(sessionRef);
    const dialog = this.sessionState.extensionUiBySession
      .get(key)
      ?.pendingDialogs.find((entry) => entry.requestId === response.requestId);
    const option = "value" in response ? response.value : undefined;
    const waits =
      dialog?.kind === "select" &&
      option !== undefined &&
      quickAnswerProgressText(dialog, option) !== undefined;
    let outcome: Promise<string | undefined> | undefined;
    let waiter:
      { sawRunning: boolean; archiving: boolean; settle(error?: string): void } | undefined;
    if (waits) {
      this.quickAnswerWaiters.get(key)?.settle();
      outcome = new Promise<string | undefined>((resolve) => {
        waiter = {
          sawRunning: false,
          archiving: false,
          settle: (error) => {
            if (this.quickAnswerWaiters.get(key) === waiter) this.quickAnswerWaiters.delete(key);
            resolve(error);
          },
        };
      });
      this.quickAnswerWaiters.set(key, waiter!);
    }
    try {
      await this.answerDialog(sessionRef, response);
    } catch (error) {
      waiter?.settle();
      return this.withError(error);
    }
    const failure = await outcome;
    return failure === undefined
      ? this.refreshState({ clearLastError: true })
      : this.withError(failure);
  }

  /** Ends the wait of a sidebar answer: with its error, or as done when `error` is unset. */
  settleQuickAnswer(sessionRef: SessionRef, error?: string): void {
    this.quickAnswerWaiters.get(sessionKey(sessionRef))?.settle(error);
  }

  /** The thread's task archive was requested: its sidebar answer now waits for the archive, not the run's end. */
  noteTaskArchiveRequested(sessionRef: SessionRef): void {
    const waiter = this.quickAnswerWaiters.get(sessionKey(sessionRef));
    if (waiter) waiter.archiving = true;
    this.archivePending.noteRequested(sessionKey(sessionRef));
  }

  /** The Done path's family: archived threads stay in, because the stand-down on Done may have archived the workers already. */
  private pendingArchiveFamily(sessionRef: SessionRef): WorkspaceSessionTarget[] {
    const state: ArchiveFamilyState = this.state;
    return [
      ...descendantThreads(state.childThreadLinks ?? [], sessionRef),
      ...workflowTreeOf(state, sessionRef),
    ];
  }

  /**
   * The thread's task will be archived when its run ends: it and the threads it started are
   * marked at once. Synchronous, so the plugin's later events find the mark.
   */
  noteTaskArchivePending(sessionRef: SessionRef): void {
    const family = this.pendingArchiveFamily(sessionRef);
    this.archivePending.announce(
      sessionKey(sessionRef),
      [sessionRef, ...family].map(sessionKey),
      this.sessionFromState(sessionRef)?.status === "running",
    );
  }

  /** Moves the window off a marked thread. A mark that is gone means the run or the archive already ended. */
  async moveOffPendingArchive(sessionRef: SessionRef): Promise<DesktopAppState> {
    await this.initialize();
    if (!this.archivePending.has(sessionKey(sessionRef))) return this.refreshState();
    const family = this.pendingArchiveFamily(sessionRef);
    const selection = selectionAfterArchive(this.state, sessionRef, family);
    return this.refreshState({
      ...selection,
      clearLastError: true,
    });
  }

  /** An archive starts: its threads leave every list before the slow work. */
  private markArchiving(
    target: WorkspaceSessionTarget,
    family: readonly WorkspaceSessionTarget[],
  ): void {
    const key = sessionKey(target);
    this.archivePending.announce(
      key,
      [target, ...family].map(sessionKey),
      this.sessionFromState(target)?.status === "running",
    );
    // Without this the mark would go when the archive stops the run.
    this.archivePending.noteRequested(key);
    this.emit();
  }

  clearArchivePending(target: WorkspaceSessionTarget): void {
    this.archivePending.clear(sessionKey(target));
  }

  /** A run that ends with no archive request will get no archive, so the threads are listed again. */
  private noteArchivePendingStatus(sessionRef: SessionRef, status: string): void {
    this.archivePending.noteStatus(sessionKey(sessionRef), status);
  }

  private noteQuickAnswerStatus(sessionRef: SessionRef, status: string): void {
    const waiter = this.quickAnswerWaiters.get(sessionKey(sessionRef));
    if (!waiter) return;
    if (status === "running") waiter.sawRunning = true;
    else if (waiter.sawRunning && !waiter.archiving) waiter.settle();
  }

  async respondToHostUiRequest(
    sessionRef: SessionRef,
    response: HostUiResponse,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.closeQuestionCard(sessionRef, response);
  }

  async setSessionModelFromPhone(
    sessionRef: SessionRef,
    provider: string,
    modelId: string,
    billing?: BillingType,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.setSessionModelFromPhone(sessionRef, provider, modelId, billing);
  }

  async setSessionThinkingLevelFromPhone(
    sessionRef: SessionRef,
    thinkingLevel: string,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.setSessionThinkingLevelFromPhone(sessionRef, thinkingLevel);
  }

  async answerCardFromPhone(
    sessionRef: SessionRef,
    answer: PhoneCardAnswer,
  ): Promise<CardAnswerResult> {
    return this.conversationOwner.answerCardFromPhone(sessionRef, answer);
  }

  async sendHostUiResponse(sessionRef: SessionRef, response: HostUiResponse): Promise<void> {
    await this.respondToCard(sessionRef, response);
  }

  private async refreshSessionCommands(sessionRef: SessionRef): Promise<void> {
    const key = sessionKey(sessionRef);
    const commands = await this.driver.getSessionCommands(sessionRef);
    this.sessionState.sessionCommandsBySession.set(key, [...commands]);
  }

  async refreshSessionCommandsFor(sessionRef: SessionRef): Promise<void> {
    await this.refreshSessionCommands(sessionRef);
  }

  /**
   * Coalesce command refreshes for a single session. Status-change bursts
   * (`sessionUpdated`) used to await one `getSessionCommands` round-trip per
   * event on the serialized event queue, amplifying drain latency. Instead we run
   * at most one refresh at a time per session: requests arriving mid-flight mark
   * it dirty so exactly one trailing refresh runs afterward, keeping commands
   * correct for the final event without a redundant call per event. Runs detached
   * from the event queue and publishes the fresh commands itself once settled.
   */
  private refreshSessionCommandsCoalesced(sessionRef: SessionRef): void {
    const key = sessionKey(sessionRef);
    const existing = this.sessionCommandRefreshers.get(key);
    if (existing) {
      existing.dirty = true;
      return;
    }

    const entry = { dirty: false };
    this.sessionCommandRefreshers.set(key, entry);
    void (async () => {
      let refreshed = false;
      try {
        do {
          entry.dirty = false;
          if (!this.sessionState.sessionSubscriptions.has(key)) {
            break;
          }
          try {
            await this.refreshSessionCommands(sessionRef);
            refreshed = true;
          } catch (error) {
            // A transient refresh failure must not drop the trailing refresh a
            // later status-change event already requested: keep the dirty bit so
            // the loop re-runs for it instead of aborting the burst.
            console.error(`[app-store] coalesced session command refresh failed for ${key}`, error);
          }
        } while (entry.dirty);
      } finally {
        this.sessionCommandRefreshers.delete(key);
        // The session can close (deleting its commands + unsubscribing) while a
        // refresh is in flight; the resolved refresh would then resurrect a stale
        // commands entry for a gone session, so drop it instead of publishing.
        if (!this.sessionState.sessionSubscriptions.has(key)) {
          this.sessionState.sessionCommandsBySession.delete(key);
        } else if (refreshed) {
          this.state = this.syncDerivedSessionState(this.state, sessionRef);
          this.emit();
        }
      }
    })().catch((error: unknown) => {
      console.error("[app-store] session command refresh publication failed", error);
    });
  }

  getLearnedRuntimeCommandCompatibility(
    workspaceId: string,
    command: RuntimeCommandRecord,
  ): ExtensionCommandCompatibilityRecord | undefined {
    return getLearnedCommandCompatibility(
      this.extensionCommandCompatibilityByWorkspace,
      workspaceId,
      command,
    );
  }

  beginRuntimeCommandExecution(sessionRef: SessionRef, command: RuntimeCommandRecord): void {
    this.pendingRuntimeCommandsBySession.set(sessionKey(sessionRef), { command });
  }

  finishRuntimeCommandExecution(
    sessionRef: SessionRef,
    timestamp = new Date().toISOString(),
  ): PendingRuntimeCommandExecution | undefined {
    const key = sessionKey(sessionRef);
    const pending = this.pendingRuntimeCommandsBySession.get(key);
    if (!pending) {
      return undefined;
    }

    this.pendingRuntimeCommandsBySession.delete(key);
    if (!pending.blockedMessage) {
      recordLearnedCommandCompatibility(
        this.extensionCommandCompatibilityByWorkspace,
        sessionRef.workspaceId,
        {
          commandName: pending.command.name,
          extensionPath: pending.command.sourceInfo.path,
          status: "supported",
          message: "Observed working in the app.",
          capability: "gui-safe",
          updatedAt: timestamp,
        },
      );
    }

    return pending;
  }

  clearExtensionUiForSession(sessionRef: SessionRef): void {
    const key = sessionKey(sessionRef);
    if (!this.sessionState.extensionUiBySession.has(key)) {
      return;
    }

    this.clearExtensionDialogTimeoutsForSession(sessionRef);
    this.sessionState.extensionUiBySession.delete(key);
    this.state = this.syncDerivedSessionState(this.state, sessionRef);
  }

  private async refreshSessionCommandsForWorkspace(workspaceId: string): Promise<void> {
    const sessionRefs = this.sessionRefsForWorkspace(workspaceId);
    await Promise.all(sessionRefs.map((sessionRef) => this.refreshSessionCommands(sessionRef)));
  }

  private reportExtensionCompatibilityIssue(
    sessionRef: SessionRef,
    issue: Extract<SessionDriverEvent, { type: "extensionCompatibilityIssue" }>["issue"],
    timestamp: string,
  ): void {
    const key = sessionKey(sessionRef);
    const pending = this.pendingRuntimeCommandsBySession.get(key);
    if (pending) {
      const message = `/${pending.command.name} requires terminal-only ${formatCapabilityLabel(issue.capability)} and is not supported in the app yet. Use pi in the terminal for this command.`;
      pending.blockedMessage = message;
      recordLearnedCommandCompatibility(
        this.extensionCommandCompatibilityByWorkspace,
        sessionRef.workspaceId,
        {
          commandName: pending.command.name,
          extensionPath: pending.command.sourceInfo.path,
          status: "terminal-only",
          message,
          capability: issue.capability,
          updatedAt: timestamp,
        },
      );
      this.sessionState.sessionErrorsBySession.set(key, { message });
      return;
    }

    const fingerprint = `${issue.extensionPath ?? "<unknown>"}:${issue.eventName ?? "<unknown>"}:${issue.capability}`;
    const seen = this.reportedCompatibilityIssuesBySession.get(key) ?? new Set<string>();
    if (seen.has(fingerprint)) {
      return;
    }

    seen.add(fingerprint);
    this.reportedCompatibilityIssuesBySession.set(key, seen);
    this.sessionState.sessionErrorsBySession.set(key, { message: issue.message });
  }

  private sessionRefsForWorkspace(workspaceId: string): SessionRef[] {
    const workspace = this.state.workspaces.find((entry) => entry.id === workspaceId);
    if (!workspace) {
      return [];
    }

    return workspace.sessions
      .map((session) => ({
        workspaceId,
        sessionId: session.id,
      }))
      .filter((sessionRef) => {
        const key = sessionKey(sessionRef);
        return (
          (this.state.selectedWorkspaceId === workspaceId &&
            this.state.selectedSessionId === sessionRef.sessionId) ||
          this.sessionState.sessionCommandsBySession.has(key) ||
          this.sessionState.sessionSubscriptions.has(key)
        );
      });
  }

  private getOrCreateExtensionUiState(sessionRef: SessionRef) {
    const key = sessionKey(sessionRef);
    const existing = this.sessionState.extensionUiBySession.get(key);
    if (existing) {
      return existing;
    }

    const created = createEmptyExtensionUiState();
    this.sessionState.extensionUiBySession.set(key, created);
    return created;
  }

  /** True when the thread's MCP card took the request; such a notice notifies nobody. */
  private applyHostUiRequest(
    event: Extract<SessionDriverEvent, { type: "hostUiRequest" }>,
  ): boolean {
    const key = sessionKey(event.sessionRef);
    if (event.request.kind === "reset") {
      this.clearExtensionDialogTimeoutsForSession(event.sessionRef);
      this.sessionState.extensionUiBySession.delete(key);
      return false;
    }
    if (event.request.kind === "dismiss") {
      this.clearExtensionDialogTimeout(event.sessionRef, event.request.requestId);
      this.removePendingExtensionDialog(event.sessionRef, event.request.requestId);
      return false;
    }

    const uiState = this.getOrCreateExtensionUiState(event.sessionRef);
    applyHostUiRequestToExtensionUiState(uiState, event.request);

    switch (event.request.kind) {
      case "editorText":
        this.setComposerDraftForSession(
          event.sessionRef,
          event.request.text,
          "extension-editor-text",
        );
        break;
      case "notify": {
        // The app's own reconnect is answered on its card row, and pi's one-time MCP warning is
        // the card itself. A warning that does not read as pi's stays a toast.
        if (this.mcpCards.captureNotify(event.sessionRef, event.request)) {
          return true;
        }
        const mcpWarning =
          event.request.level === "warning"
            ? parseMcpAttentionWarning(event.request.message)
            : undefined;
        if (mcpWarning) {
          this.mcpCards.acceptWarning(
            event.sessionRef,
            mcpWarning,
            this.mcpCardAnchor(event.sessionRef),
          );
          return true;
        }
        // The app shows plan limits itself, once for all threads.
        const limitNotice =
          event.request.level === "warning"
            ? parseBridgeLimitNotice(event.request.message)
            : undefined;
        if (limitNotice) {
          // No response header reports a request billed while no limit is reached.
          if (limitNotice === "extraUsage") {
            this.providerLimits.handle({
              type: "providerLimit",
              sessionRef: event.sessionRef,
              timestamp: event.timestamp,
              provider: "claude-bridge",
              model: "",
              modelName: "",
              billing: "plan",
              state: "extraUsage",
            });
          }
          return true;
        }
        this.addExtensionNotice(
          event.sessionRef,
          extensionNoticeFromRequest(event.request, event.timestamp),
        );
        break;
      }
      default:
        if (isExtensionUiDialogRequest(event.request)) {
          const dialog = event.request;
          this.clearExtensionDialogTimeout(event.sessionRef, dialog.requestId);
          uiState.pendingDialogs = [
            ...uiState.pendingDialogs.filter((entry) => entry.requestId !== dialog.requestId),
            dialog,
          ];
          this.scheduleExtensionDialogTimeout(event.sessionRef, dialog);
          this.workflowOwner.relayQuestions().catch((error: unknown) => {
            console.error("[app-store] relayQuestions failed", error);
          });
        }
        break;
    }
    return false;
  }

  private extensionDialogTimeoutKey(sessionRef: SessionRef, requestId: string): string {
    return `${sessionKey(sessionRef)}:${requestId}`;
  }

  private clearExtensionDialogTimeout(sessionRef: SessionRef, requestId: string): void {
    const key = this.extensionDialogTimeoutKey(sessionRef, requestId);
    const timer = this.extensionDialogTimeoutTimers.get(key);
    if (!timer) {
      return;
    }
    clearTimeout(timer);
    this.extensionDialogTimeoutTimers.delete(key);
  }

  private clearExtensionDialogTimeoutsForSession(sessionRef: SessionRef): void {
    const prefix = `${sessionKey(sessionRef)}:`;
    for (const [key, timer] of this.extensionDialogTimeoutTimers) {
      if (!key.startsWith(prefix)) {
        continue;
      }
      clearTimeout(timer);
      this.extensionDialogTimeoutTimers.delete(key);
    }
  }

  private removePendingExtensionDialog(sessionRef: SessionRef, requestId: string): boolean {
    const key = sessionKey(sessionRef);
    const uiState = this.sessionState.extensionUiBySession.get(key);
    if (!uiState) {
      return false;
    }

    const nextDialogs = uiState.pendingDialogs.filter((entry) => entry.requestId !== requestId);
    if (nextDialogs.length === uiState.pendingDialogs.length) {
      return false;
    }

    uiState.pendingDialogs = nextDialogs;
    this.state = this.syncDerivedSessionState(
      {
        ...this.state,
        revision: this.state.revision + 1,
      },
      sessionRef,
    );
    this.emit();
    this.closeStaleUserCardsInBackground();
    return true;
  }

  /** A card a lead wrote for the user closes once the card it is about is no longer open. */
  private closeStaleUserCardsInBackground(): void {
    this.workflowOwner.closeStaleUserCards().catch((error: unknown) => {
      console.error("[app-store] closeStaleUserCards failed", error);
    });
  }

  /** Notices share the dialog timer map, so session reset and close clear both. */
  private addExtensionNotice(sessionRef: SessionRef, notice: SessionExtensionNoticeRecord): void {
    const dropped = appendExtensionNotice(this.getOrCreateExtensionUiState(sessionRef), notice);
    for (const entry of dropped) {
      this.clearExtensionDialogTimeout(sessionRef, extensionNoticeTimerId(entry.id));
    }
    this.scheduleExtensionNoticeExpiry(sessionRef, notice.id);
  }

  private scheduleExtensionNoticeExpiry(sessionRef: SessionRef, noticeId: string): void {
    const timerId = extensionNoticeTimerId(noticeId);
    this.clearExtensionDialogTimeout(sessionRef, timerId);
    const timerKey = this.extensionDialogTimeoutKey(sessionRef, timerId);
    const timer = setTimeout(() => {
      this.extensionDialogTimeoutTimers.delete(timerKey);
      const uiState = this.sessionState.extensionUiBySession.get(sessionKey(sessionRef));
      if (!uiState || !removeExtensionNotice(uiState, noticeId)) {
        return;
      }
      this.state = this.syncDerivedSessionState(
        { ...this.state, revision: this.state.revision + 1 },
        sessionRef,
      );
      this.emit();
    }, EXTENSION_NOTICE_TIMEOUT_MS);
    this.extensionDialogTimeoutTimers.set(timerKey, timer);
  }

  private scheduleExtensionDialogTimeout(
    sessionRef: SessionRef,
    dialog: ExtensionUiDialogRequest,
  ): void {
    if (dialog.timeoutMs === undefined) {
      return;
    }

    const timerKey = this.extensionDialogTimeoutKey(sessionRef, dialog.requestId);
    const timer = setTimeout(() => {
      this.extensionDialogTimeoutTimers.delete(timerKey);
      this.removePendingExtensionDialog(sessionRef, dialog.requestId);
    }, dialog.timeoutMs);
    this.extensionDialogTimeoutTimers.set(timerKey, timer);
  }

  private async handleSessionEvent(
    event: SessionDriverEvent,
    subscriptionKey = sessionKey(event.sessionRef),
  ): Promise<void> {
    const key = sessionKey(event.sessionRef);
    // A queued task whose run just ended may have merged or left Merge: look now, not at the next timer.
    if (
      event.type === "runCompleted" &&
      this.state.mergeQueue.some((lane) =>
        lane.entries.some(
          (entry) =>
            entry.workspaceId === event.sessionRef.workspaceId &&
            entry.sessionId === event.sessionRef.sessionId,
        ),
      )
    ) {
      this.tickMergeQueueInBackground();
    }
    if (subscriptionKey !== key) {
      this.migrateSessionSubscriptionKey(subscriptionKey, key);
    }
    if (subscriptionKey === key && (await this.applyExtensionUiOnlyEvent(event))) {
      return;
    }
    // Apply-then-publish is wrapped so the finally always either emits or
    // schedules a coalesced emit. Token-level assistantDelta / redundant
    // sessionUpdated ticks must not publish a full app snapshot per token.
    // First running tick for a new runningRunId still emits immediately.
    const deferPublish = this.streamingUiPublisher.shouldDefer(event);
    let takenByApp = false;
    try {
      const knownSession = this.sessionFromState(event.sessionRef);
      const shouldFollowSessionMutation =
        subscriptionKey !== key && this.currentSelectedSessionKey() === subscriptionKey;
      let refreshedFollowedSession = false;
      if (
        !knownSession &&
        (event.type === "sessionOpened" ||
          event.type === "sessionUpdated" ||
          event.type === "runCompleted" ||
          event.type === "hostUiRequest")
      ) {
        if (this.refreshStateDepth === 0) {
          await this.refreshState({
            selectedWorkspaceId:
              this.state.selectedWorkspaceId === event.sessionRef.workspaceId
                ? event.sessionRef.workspaceId
                : this.state.selectedWorkspaceId,
            selectedSessionId: shouldFollowSessionMutation
              ? event.sessionRef.sessionId
              : this.state.selectedSessionId,
            clearLastError: true,
          });
          refreshedFollowedSession = shouldFollowSessionMutation;
        } else {
          // The compensating reload that would pull this unknown session into
          // state is skipped while a refresh is already unwinding, and
          // applySessionEventState then silently no-ops for the missing session —
          // so the event (e.g. a rename) is dropped. Make that drop visible.
          console.warn(
            `[app-store] ${event.type} for unknown session ${key} skipped reload ` +
              `(refreshStateDepth=${this.refreshStateDepth}); event state not applied`,
          );
        }
      }

      // A message kept as failed shows its own error, so the thread shows none for it.
      const rowShowsFailure =
        event.type === "runFailed" &&
        event.unsentMessageId !== undefined &&
        findUnsent(this.sessionState.unsentMessagesBySession, key, event.unsentMessageId) !==
          undefined;
      switch (event.type) {
        case "queuedMessageStarted":
          this.removeDeliveredQueuedMessage(event.sessionRef, event.message.id);
          void this.conversationOwner
            .overtakeEdit(event.sessionRef, event.message.id)
            .catch((error: unknown) => {
              console.error("[app-store] saving the attachments of an ended edit failed", error);
            });
          break;
        case "assistantDelta":
          appendAssistantDelta(
            this.sessionState.transcriptCache,
            this.sessionState.activeAssistantMessageBySession,
            event.sessionRef,
            event.text,
          );
          break;
        case "sessionOpened":
        case "runCompleted":
          if (event.type === "runCompleted") {
            this.activityRefs.set(key, event.sessionRef);
            this.threadActivity.runEnded(key);
            this.threadPauses.runEnded(event.sessionRef, {
              endedByPause: event.endedByPause === true,
            });
          }
          this.noteQuickAnswerStatus(event.sessionRef, event.snapshot.status);
          this.noteArchivePendingStatus(event.sessionRef, event.snapshot.status);
          this.closingTurns.noteStatus(event.sessionRef, event.snapshot.status);
          this.updateSessionConfig(event.sessionRef, event.snapshot.config);
          this.updateSessionUsage(event.sessionRef, event.snapshot.usage);
          this.updateLastRunOutcome(event.snapshot);
          this.updateQueuedComposerMessages(event.sessionRef, event.snapshot.queuedMessages);
          this.updateHeldThreadMessages(event.sessionRef, event.snapshot.heldThreadMessages);
          await this.refreshSessionCommands(event.sessionRef);
          break;
        case "sessionUpdated":
          if (event.snapshot.status === "running" && knownSession?.status !== "running") {
            this.threadPauses.runStarted(event.sessionRef);
            this.activityRefs.set(key, event.sessionRef);
            this.threadActivity.runStarted(key);
          } else if (event.snapshot.status !== "running" && knownSession?.status === "running") {
            this.activityRefs.set(key, event.sessionRef);
            this.threadActivity.runEnded(key);
          }
          this.noteQuickAnswerStatus(event.sessionRef, event.snapshot.status);
          this.noteArchivePendingStatus(event.sessionRef, event.snapshot.status);
          this.closingTurns.noteStatus(event.sessionRef, event.snapshot.status);
          this.updateSessionConfig(event.sessionRef, event.snapshot.config);
          this.updateSessionUsage(event.sessionRef, event.snapshot.usage);
          this.updateLastRunOutcome(event.snapshot);
          this.updateQueuedComposerMessages(event.sessionRef, event.snapshot.queuedMessages);
          this.updateHeldThreadMessages(event.sessionRef, event.snapshot.heldThreadMessages);
          if (event.snapshot.status !== "running") {
            this.refreshSessionCommandsCoalesced(event.sessionRef);
          }
          break;
        case "providerLimit":
          this.providerLimits.handle(event);
          break;
        case "runFailed":
          this.activityRefs.set(key, event.sessionRef);
          this.threadActivity.runEnded(key);
          this.providerLimits.handle(event);
          if (!event.resumeNotStarted) {
            this.threadPauses.runEnded(event.sessionRef, { endedByPause: false });
          }
          if (!rowShowsFailure) {
            this.state = {
              ...this.state,
              lastError: event.error.message,
            };
          }
          await this.refreshSessionCommands(event.sessionRef);
          break;
        case "extensionCompatibilityIssue":
          this.reportExtensionCompatibilityIssue(event.sessionRef, event.issue, event.timestamp);
          break;
        case "sessionClosed":
          this.clearExtensionDialogTimeoutsForSession(event.sessionRef);
          this.sessionState.extensionUiBySession.delete(key);
          this.mcpCards.forget(key);
          this.threadActivity.forget(key);
          this.activityRefs.delete(key);
          this.sessionState.sessionCommandsBySession.delete(key);
          this.sessionState.sessionUsageBySession.delete(key);
          this.sessionState.queuedComposerMessagesBySession.delete(key);
          this.sessionState.heldThreadMessagesBySession.delete(key);
          this.sessionState.queuedComposerEditsBySession.delete(key);
          this.sessionState.endedComposerEditsBySession.delete(key);
          this.clearPendingAutoTitle(event.sessionRef);
          this.pendingRuntimeCommandsBySession.delete(key);
          this.reportedCompatibilityIssuesBySession.delete(key);
          break;
        case "toolStarted":
        case "toolUpdated":
        case "toolFinished":
          break;
        case "hostUiRequest":
          takenByApp = this.applyHostUiRequest(event);
          break;
        default:
          break;
      }

      if (event.type === "sessionClosed") {
        this.sessionState.sessionSubscriptions.get(key)?.();
        this.sessionState.sessionSubscriptions.delete(key);
      }

      if (event.type === "runFailed") {
        if (!rowShowsFailure) {
          this.sessionState.sessionErrorsBySession.set(key, { message: event.error.message });
        }
      } else if (event.type === "runCompleted" || event.type === "sessionClosed") {
        this.sessionState.sessionErrorsBySession.delete(key);
      }

      const eventTag = `session-event:${event.type}`;
      timed(eventTag, applyTimelineEvent)(this.sessionState.transcriptCache, event, {
        runMetricsBySession: this.sessionState.runMetricsBySession,
        runningSinceBySession: this.sessionState.runningSinceBySession,
        activeAssistantMessageBySession: this.sessionState.activeAssistantMessageBySession,
        pendingAssistantMessageBySession: this.sessionState.pendingAssistantMessageBySession,
        extensionToolLabels: (ref) =>
          extensionToolLabels(this.runtimeByWorkspace.get(ref.workspaceId)),
        rowShowsFailure,
      });
      const liveStatus = statusOfEvent(event);
      if (liveStatus) this.sessionState.liveStatusBySession.set(key, liveStatus);
      this.state = timed(eventTag, applySessionEventState)(
        this.state,
        event,
        this.sessionState.transcriptCache,
        this.sessionState.runningSinceBySession,
        this.sessionState.lastViewedAtBySession,
      );
      if (event.type === "toolFinished") {
        await this.orchestrationOwner.handleOrchestrationThreadToolResult(event);
      }
      this.markSessionViewedIfActivelyViewed(event.sessionRef);
      this.state = this.syncDerivedSessionState(this.state, event.sessionRef);
      this.orchestrationOwner.handleChildSessionEvent(event);
      // Defer derived orchestration work as well as IPC. Otherwise token events
      // still rescan parent evidence before the publisher coalesces them.
      if (!deferPublish) {
        this.refreshOrchestrationForSessions([event.sessionRef]);
      }
      if (shouldFollowSessionMutation && event.type !== "sessionClosed") {
        this.applyFastSessionSelection(event.sessionRef);
        if (!refreshedFollowedSession) {
          this.startSelectedSessionHydration(event.sessionRef);
        }
      }
      if (event.type !== "hostUiRequest") {
        this.schedulePersistUiState();
      }
    } catch (error) {
      console.error(`[app-store] failed to apply session event ${event.type} for ${key}`, error);
    } finally {
      if (deferPublish) {
        this.streamingUiPublisher.schedule(event.sessionRef);
        if (!takenByApp) await this.emitSessionEvent(event, this.state);
      } else {
        this.streamingUiPublisher.cancel(event.sessionRef);
        const snapshot = this.emit();
        if (event.type === "runCompleted" || event.type === "runFailed") {
          const durationMs = Date.now() - Date.parse(event.timestamp);
          if (durationMs >= SLOW_END_OF_RUN_STEP_MS) {
            this.recordEndOfRunStep?.({
              sessionRef: event.sessionRef,
              step: "window-state",
              source: "main",
              durationMs,
            });
          }
        }
        this.publishSelectedTranscriptFor(event.sessionRef);
        if (!takenByApp) await this.emitSessionEvent(event, snapshot);
      }
      this.streamingUiPublisher.observe(event);
    }
  }

  private refreshOrchestrationForSessions(sessionRefs: readonly SessionRef[]): void {
    const members = sessionRefs.filter(
      (sessionRef) =>
        this.orchestrationOwner.hasOrchestrationChildSession(sessionRef) ||
        this.orchestrationOwner.hasOrchestrationParentSession(sessionRef),
    );
    if (members.length === 0) {
      return;
    }
    this.state = {
      ...this.state,
      ...this.orchestrationChildrenState(
        this.orchestrationOwner.projectOrchestrationChildrenForSessions(members),
      ),
    };
    this.scheduleOrchestrationSupervision();
  }

  workspaceRefFromState(workspaceId: string): WorkspaceRef | undefined {
    const ws = this.state.workspaces.find((entry) => entry.id === workspaceId);
    if (!ws) {
      return undefined;
    }

    return {
      workspaceId: ws.id,
      path: ws.path,
      displayName: ws.name,
    };
  }

  private resolveModelSettingsWorkspaceId(workspaceId: string): string {
    if (this.state.modelSettingsScopeMode !== "per-repo") {
      return workspaceId;
    }
    return resolveRepoWorkspaceId(this.state.workspaces, workspaceId) ?? workspaceId;
  }

  private async loadLiveGlobalModelSettings(
    workspaces: readonly { workspaceId: string; path: string; displayName: string }[],
    preferredWorkspaceId?: string,
  ): Promise<ModelSettingsSnapshot> {
    const fallbackWorkspace =
      (preferredWorkspaceId
        ? workspaces.find((entry) => entry.workspaceId === preferredWorkspaceId)
        : undefined) ?? workspaces[0];
    if (!fallbackWorkspace) {
      return this.state.globalModelSettings;
    }
    return this.driver.runtimeSupervisor.getGlobalModelSettings({
      workspaceId: fallbackWorkspace.workspaceId,
      path: fallbackWorkspace.path,
      displayName: fallbackWorkspace.displayName,
    });
  }

  /**
   * `folder` is the one the thread runs in, when it is not the workspace's settings owner.
   * `childGoal` is a child thread's brief.
   */
  async buildCreateSessionOptions(
    workspaceId: string,
    folder?: string,
    childGoal?: string,
  ): Promise<CreateSessionOptions | undefined> {
    const perRepo = this.state.modelSettingsScopeMode === "per-repo";
    const workspace = this.state.workspaces.find((entry) => entry.id === workspaceId);
    // A role thread takes the default's billing type also when none is saved.
    const isRole = roleOf(this.roleFacts(workspace, childGoal)) !== undefined;
    if (!perRepo && !isRole && Object.keys(this.defaultModelBilling).length === 0) {
      return undefined;
    }
    // Pi reads the project file of the folder the thread runs in; a new worktree lacks untracked ones.
    const effectiveSettings = await this.loadEffectiveModelSettingsForWorkspace(
      workspaceId,
      perRepo ? undefined : folder,
    );
    if (!effectiveSettings) {
      return undefined;
    }
    const { defaultProvider: provider, defaultModelId: modelId } = effectiveSettings;
    const role = await this.roleStartModelFor(workspaceId, workspace, childGoal, folder);
    const billing = role
      ? role.billing
      : savedDefaultBilling(
          this.defaultModelBilling,
          this.defaultBillingKey(this.resolveModelSettingsWorkspaceId(workspaceId)),
          effectiveSettings,
        );
    const initialModel =
      role ??
      (provider && modelId ? { provider, modelId, ...(billing ? { billing } : {}) } : undefined);
    const model = initialModel ? { initialModel } : {};
    const billed = billing ? { ...model, billing } : model;
    // Shared settings are pi's own default, so only a saved billing type needs the model named.
    if (!perRepo) {
      return billing || role ? billed : undefined;
    }
    return {
      ...billed,
      ...(effectiveSettings.defaultThinkingLevel
        ? { initialThinkingLevel: effectiveSettings.defaultThinkingLevel }
        : {}),
    };
  }

  private async roleStartModelFor(
    workspaceId: string,
    workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec" | "freeform"> | undefined,
    childGoal?: string,
    folder?: string,
  ) {
    const facts = this.roleFacts(workspace, childGoal);
    if (!roleOf(facts)) return undefined;
    // An agent can start a thread in a project no window has shown yet.
    await this.ensureRuntimeLoaded(workspaceId);
    const runtime = this.runtimeByWorkspace.get(workspaceId);
    const settings = await this.loadEffectiveModelSettingsForWorkspace(
      workspaceId,
      this.state.modelSettingsScopeMode === "per-repo" ? undefined : folder,
    );
    if (!runtime || !settings) return roleStartModel({ ...facts, runtime });
    const defaultBilling = savedDefaultBilling(
      this.defaultModelBilling,
      this.defaultBillingKey(this.resolveModelSettingsWorkspaceId(workspaceId)),
      settings,
    );
    return roleStartModel({
      ...facts,
      runtime: {
        ...runtime,
        settings: {
          ...runtime.settings,
          ...settings,
          ...(defaultBilling ? { defaultBilling } : {}),
        },
      },
    });
  }

  private roleFacts(
    workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec" | "freeform"> | undefined,
    childGoal: string | undefined,
  ) {
    return {
      workspace,
      childGoal,
      lifecycleEnabled: this.isBuiltinExtensionEnabled(LIFECYCLE_BUILTIN),
      runtime: undefined,
    };
  }

  private defaultBillingKey(ownerWorkspaceId: string): string {
    return this.state.modelSettingsScopeMode === "per-repo" ? ownerWorkspaceId : SHARED_DEFAULT_KEY;
  }

  private async resolveExtensionFlags(
    workspaceId: string,
    requested: ExtensionFlagValues | undefined,
  ): Promise<ResolvedExtensionFlags> {
    if (requested && Object.keys(requested).length > 0) {
      await this.ensureRuntimeLoaded(workspaceId);
    }
    return resolveExtensionFlags(requested, this.runtimeByWorkspace.get(workspaceId));
  }

  private recordExtensionFlags(
    sessionRef: SessionRef,
    applied: ExtensionFlagValues,
    workspaceDefaults?: { readonly workspaceId: string; readonly chosen: ExtensionFlagValues },
  ): void {
    const key = sessionKey(sessionRef);
    if (Object.keys(applied).length > 0)
      this.sessionState.extensionFlagsBySession.set(key, applied);
    else this.sessionState.extensionFlagsBySession.delete(key);
    if (workspaceDefaults) {
      const { workspaceId, chosen } = workspaceDefaults;
      if (Object.keys(chosen).length > 0) this.extensionFlagsByWorkspace.set(workspaceId, chosen);
      else this.extensionFlagsByWorkspace.delete(workspaceId);
    }
    this.schedulePersistUiState();
  }

  private threadDefaultOf(ref: SessionRef): ThreadDefault {
    const workspace = this.state.workspaces.find((entry) => entry.id === ref.workspaceId);
    return threadDefault({
      workspace,
      lifecycleEnabled: this.isBuiltinExtensionEnabled(LIFECYCLE_BUILTIN),
      childGoal: this.state.orchestrationChildren.find(
        (child) =>
          child.childWorkspaceId === ref.workspaceId && child.childSessionId === ref.sessionId,
      )?.goal,
      runsWorkflow: this.workflowOf(ref) !== null,
      lockedBilling: workspace?.sessions.find((entry) => entry.id === ref.sessionId)?.config
        ?.lockedBilling,
      runtime: getEffectiveModelRuntime(this.state, workspace),
    });
  }

  async setSessionDefault(
    target: WorkspaceSessionTarget,
    picker: PickerKind,
  ): Promise<DesktopAppState> {
    return this.conversationOwner.setSessionDefault(target, picker);
  }

  private recordPick(
    sessionRef: SessionRef,
    picker: PickerKind,
    value: boolean | string | undefined,
  ): void {
    const key = sessionKey(sessionRef);
    const flags = withPick(this.sessionState.extensionFlagsBySession.get(key), picker, value);
    if (Object.keys(flags).length > 0) this.sessionState.extensionFlagsBySession.set(key, flags);
    else this.sessionState.extensionFlagsBySession.delete(key);
    this.state = {
      ...this.state,
      extensionFlagsBySession: mapToRecord(this.sessionState.extensionFlagsBySession),
    };
    this.schedulePersistUiState();
  }

  private serializeRuntimeState(): Record<string, RuntimeSnapshot> {
    return mapToRecord(this.runtimeByWorkspace);
  }

  private async serializeRuntimeStateForCurrentWorkspaces(): Promise<
    Record<string, RuntimeSnapshot>
  > {
    const scopedModelSettingsByWorkspace =
      this.state.modelSettingsScopeMode === "per-repo"
        ? await this.loadScopedModelSettingsByWorkspace(
            this.state.workspaces,
            this.state.workspaces.map((workspace) => ({
              workspaceId: workspace.id,
              path: workspace.path,
              displayName: workspace.name,
            })),
            this.state.globalModelSettings,
          )
        : undefined;
    return this.serializeEffectiveRuntimeState(
      this.state.workspaces,
      scopedModelSettingsByWorkspace,
      this.state.globalModelSettings,
    );
  }

  private async loadScopedModelSettingsByWorkspace(
    workspaces: DesktopAppState["workspaces"],
    workspaceRefs: readonly { workspaceId: string; path: string; displayName: string }[],
    globalModelSettings: ModelSettingsSnapshot,
  ): Promise<Record<string, ModelSettingsSnapshot>> {
    const uniqueOwnerIds = [
      ...new Set(
        workspaces.map(
          (workspace) => resolveRepoWorkspaceId(workspaces, workspace.id) ?? workspace.id,
        ),
      ),
    ];
    const refsByWorkspaceId = new Map(
      workspaceRefs.map((workspace) => [workspace.workspaceId, workspace] as const),
    );
    const ownerSettings = await Promise.all(
      uniqueOwnerIds.map(async (workspaceId) => {
        const workspace = refsByWorkspaceId.get(workspaceId);
        if (!workspace) {
          return undefined;
        }
        return [
          workspaceId,
          mergeModelSettingsSnapshot(
            globalModelSettings,
            await readProjectModelSettingsFile(workspace.path),
          ),
        ] as const;
      }),
    );

    return Object.fromEntries(
      ownerSettings.filter((entry): entry is readonly [string, ModelSettingsSnapshot] =>
        Boolean(entry),
      ),
    );
  }

  /**
   * Runtime snapshots as windows see them: per-repo mode shows a worktree its repo's model
   * settings, and app-global mode shows every workspace the global ones. Each model's scope is
   * re-resolved by pi against the patterns shown when they differ from the workspace's own.
   */
  private async serializeEffectiveRuntimeState(
    workspaces: DesktopAppState["workspaces"],
    scopedModelSettingsByWorkspace: Record<string, ModelSettingsSnapshot> | undefined,
    globalModelSettings: ModelSettingsSnapshot,
  ): Promise<Record<string, RuntimeSnapshot>> {
    // Each way to show a runtime comes here with every open project's settings.
    this.decideModelSetup([
      globalModelSettings,
      ...Object.values(scopedModelSettingsByWorkspace ?? {}),
    ]);
    const shownModelSettings = (workspaceId: string): ModelSettingsSnapshot | undefined => {
      if (this.state.modelSettingsScopeMode !== "per-repo") {
        return globalModelSettings;
      }
      const ownerWorkspaceId = resolveRepoWorkspaceId(workspaces, workspaceId);
      return ownerWorkspaceId ? scopedModelSettingsByWorkspace?.[ownerWorkspaceId] : undefined;
    };

    const rescoped = new Map<RuntimeSnapshot, RuntimeSnapshot["models"]>();
    await Promise.all(
      workspaces.map(async (workspace) => {
        const runtime = this.runtimeByWorkspace.get(workspace.id);
        const patterns = shownModelSettings(workspace.id)?.enabledModelPatterns;
        if (
          !runtime ||
          !patterns ||
          samePatterns(runtime.settings.enabledModelPatterns, patterns)
        ) {
          return;
        }
        try {
          const models = await this.driver.runtimeSupervisor.scopeModels(
            runtime.workspace,
            runtime.models,
            patterns,
          );
          rescoped.set(runtime, models);
        } catch (error) {
          console.warn(
            `[pi-gui] Failed to resolve enabled models for ${workspace.path}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }),
    );

    // Serialize after the awaits so a runtime replaced meanwhile is not swapped for an older one.
    // A replaced runtime keeps its own scopes until the next refresh rescopes it.
    const runtimeByWorkspace = this.serializeRuntimeState();
    for (const workspace of workspaces) {
      const runtime = runtimeByWorkspace[workspace.id];
      if (!runtime) {
        continue;
      }
      const modelSettings = shownModelSettings(workspace.id);
      const models = rescoped.get(runtime);
      const shown = modelSettings
        ? applyModelSettingsSnapshot(models ? { ...runtime, models } : runtime, modelSettings)
        : runtime;
      const defaultBilling = savedDefaultBilling(
        this.defaultModelBilling,
        this.defaultBillingKey(resolveRepoWorkspaceId(workspaces, workspace.id) ?? workspace.id),
        shown.settings,
      );
      runtimeByWorkspace[workspace.id] = defaultBilling
        ? { ...shown, settings: { ...shown.settings, defaultBilling } }
        : shown;
    }

    return shareEqualRuntimeParts(runtimeByWorkspace);
  }

  /** Once, when a loaded project's providers are known. */
  private decideModelSetup(settings: readonly ModelSettingsSnapshot[]): void {
    if (this.modelSetup) return;
    this.modelSetup = nextModelSetup(undefined, [...this.runtimeByWorkspace.values()], settings);
    if (!this.modelSetup) return;
    this.state = { ...this.state, modelSetupOpen: this.modelSetup === "open" };
    this.schedulePersistUiState();
  }

  async finishModelSetup(): Promise<DesktopAppState> {
    await this.initialize();
    if (this.modelSetup === "done") {
      return copyStateSharingChildren(this.state);
    }
    const previous = this.modelSetup;
    this.modelSetup = "done";
    this.state = {
      ...this.state,
      modelSetupOpen: false,
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    await this.saveSetting(() => {
      this.modelSetup = previous;
      this.state = { ...this.state, modelSetupOpen: previous === "open" };
    });
    return this.emit();
  }

  /**
   * Status, widget and title changes only touch one session's extension UI, and extensions can
   * send them many times a second (a spinner in the title, for one). Send that session's UI on
   * its own instead of the whole app state. Anything else returns false and takes the full path.
   */
  private async applyExtensionUiOnlyEvent(event: SessionDriverEvent): Promise<boolean> {
    if (
      event.type !== "hostUiRequest" ||
      (event.request.kind !== "status" &&
        event.request.kind !== "widget" &&
        event.request.kind !== "title") ||
      !this.sessionFromState(event.sessionRef)
    ) {
      return false;
    }
    const key = sessionKey(event.sessionRef);
    const uiState = this.getOrCreateExtensionUiState(event.sessionRef);
    applyHostUiRequestToExtensionUiState(uiState, event.request);
    const ui = serializeExtensionUiState(uiState);
    // Same counter as emit(), so the renderer orders this against full state pushes.
    this.publishRevision = Math.max(this.publishRevision, this.state.revision) + 1;
    this.state = {
      ...this.state,
      revision: this.publishRevision,
      sessionExtensionUiBySession: { ...this.state.sessionExtensionUiBySession, [key]: ui },
    };
    const update = { sessionKey: key, ui, revision: this.publishRevision };
    for (const listener of this.extensionUiListeners) {
      listener(update);
    }
    await this.emitSessionEvent(event, this.state);
    return true;
  }

  private serializeSessionExtensionUiState() {
    return Object.fromEntries(
      [...this.sessionState.extensionUiBySession.entries()].map(
        ([key, value]) => [key, serializeExtensionUiState(value)] as const,
      ),
    );
  }

  private syncDerivedSessionState(state: DesktopAppState, sessionRef: SessionRef): DesktopAppState {
    const key = sessionKey(sessionRef);
    const serializedExtensionUi = this.sessionState.extensionUiBySession.get(key);

    return {
      ...state,
      sessionCommandsBySession: updateRecordValue(
        state.sessionCommandsBySession,
        key,
        this.sessionState.sessionCommandsBySession.get(key),
      ),
      sessionUsageBySession: updateRecordValue(
        state.sessionUsageBySession,
        key,
        this.sessionState.sessionUsageBySession.get(key),
      ),
      sessionExtensionUiBySession: updateRecordValue(
        state.sessionExtensionUiBySession,
        key,
        serializedExtensionUi ? serializeExtensionUiState(serializedExtensionUi) : undefined,
      ),
      extensionCommandCompatibilityByWorkspace: serializeCompatibilityByWorkspace(
        this.extensionCommandCompatibilityByWorkspace,
      ),
      lastViewedAtBySession: updateRecordValue(
        state.lastViewedAtBySession,
        key,
        this.sessionState.lastViewedAtBySession.get(key),
      ),
      lastInteractedAtBySession: updateRecordValue(
        state.lastInteractedAtBySession,
        key,
        this.sessionState.lastInteractedAtBySession.get(key),
      ),
      queuedComposerMessages: this.resolveQueuedComposerMessages(
        state.selectedWorkspaceId,
        state.selectedSessionId,
      ),
      failedMessages: this.resolveFailedMessages(
        state.selectedWorkspaceId,
        state.selectedSessionId,
      ),
      editingQueuedMessageId: this.resolveEditingQueuedMessageId(
        state.selectedWorkspaceId,
        state.selectedSessionId,
      ),
      overtakenQueuedEdit: this.resolveOvertakenQueuedEdit(
        state.selectedWorkspaceId,
        state.selectedSessionId,
      ),
      lastError: this.resolveSelectedSessionError(
        state.selectedWorkspaceId,
        state.selectedSessionId,
        false,
      )?.message,
    };
  }

  selectedSessionRef(): SessionRef | undefined {
    if (!this.state.selectedWorkspaceId || !this.state.selectedSessionId) {
      return undefined;
    }

    return toSessionRef({
      workspaceId: this.state.selectedWorkspaceId,
      sessionId: this.state.selectedSessionId,
    });
  }

  private selectedSessionRefForView(view: DesktopAppViewState): SessionRef | undefined {
    const selectedWorkspaceId = this.resolveViewWorkspaceId(view.selectedWorkspaceId, this.state);
    const selectedSessionId = this.resolveViewSessionId(
      selectedWorkspaceId,
      view.selectedSessionId,
      this.state,
    );
    if (!selectedWorkspaceId || !selectedSessionId) {
      return undefined;
    }

    return toSessionRef({
      workspaceId: selectedWorkspaceId,
      sessionId: selectedSessionId,
    });
  }

  private resolveViewWorkspaceId(
    preferredWorkspaceId: string | undefined,
    state: DesktopAppState,
  ): string {
    if (
      preferredWorkspaceId &&
      state.workspaces.some((workspace) => workspace.id === preferredWorkspaceId)
    ) {
      return preferredWorkspaceId;
    }
    if (
      state.selectedWorkspaceId &&
      state.workspaces.some((workspace) => workspace.id === state.selectedWorkspaceId)
    ) {
      return state.selectedWorkspaceId;
    }
    return state.workspaces[0]?.id ?? "";
  }

  private resolveViewSessionId(
    selectedWorkspaceId: string,
    preferredSessionId: string | undefined,
    state: DesktopAppState,
  ): string {
    const workspace = state.workspaces.find((entry) => entry.id === selectedWorkspaceId);
    if (!workspace) {
      return "";
    }
    if (
      preferredSessionId &&
      workspace.sessions.some((session) => session.id === preferredSessionId)
    ) {
      return preferredSessionId;
    }
    if (
      state.selectedWorkspaceId === selectedWorkspaceId &&
      workspace.sessions.some((session) => session.id === state.selectedSessionId)
    ) {
      return state.selectedSessionId;
    }
    if (
      !preferredSessionId &&
      state.activeView === "new-thread" &&
      state.selectedWorkspaceId === selectedWorkspaceId &&
      !state.selectedSessionId
    ) {
      return "";
    }
    return (
      workspace.sessions.find((session) => !session.archivedAt && !session.archivePending)?.id ?? ""
    );
  }

  sessionFromState(sessionRef: SessionRef) {
    return this.state.workspaces
      .find((w) => w.id === sessionRef.workspaceId)
      ?.sessions.find((s) => s.id === sessionRef.sessionId);
  }

  private async loadEffectiveModelSettingsForWorkspace(
    workspaceId: string,
    folder?: string,
  ): Promise<ModelSettingsSnapshot | undefined> {
    const ownerWorkspaceId = this.resolveModelSettingsWorkspaceId(workspaceId);
    const ownerWorkspace = this.workspaceRefFromState(ownerWorkspaceId);
    if (!ownerWorkspace) {
      return undefined;
    }
    const globalModelSettings =
      this.state.modelSettingsScopeMode === "per-repo" &&
      hasStoredModelSettings(this.state.globalModelSettings)
        ? this.state.globalModelSettings
        : await this.loadLiveGlobalModelSettings(
            this.state.workspaces.map((workspace) => ({
              workspaceId: workspace.id,
              path: workspace.path,
              displayName: workspace.name,
            })),
            ownerWorkspaceId,
          );
    return mergeModelSettingsSnapshot(
      globalModelSettings,
      await readProjectModelSettingsFile(folder ?? ownerWorkspace.path),
    );
  }

  private async restoreGlobalModelSettings(
    settings: ModelSettingsSnapshot,
    workspaces?: readonly { workspaceId: string; path: string; displayName: string }[],
    preferredWorkspaceId?: string,
  ): Promise<void> {
    if (!hasStoredModelSettings(settings)) {
      return;
    }
    const workspaceRefs =
      workspaces ??
      this.state.workspaces.map((workspace) => ({
        workspaceId: workspace.id,
        path: workspace.path,
        displayName: workspace.name,
      }));
    const fallbackWorkspace =
      (preferredWorkspaceId
        ? workspaceRefs.find((entry) => entry.workspaceId === preferredWorkspaceId)
        : undefined) ?? workspaceRefs[0];
    if (!fallbackWorkspace) {
      return;
    }
    const workspaceRef = {
      workspaceId: fallbackWorkspace.workspaceId,
      path: fallbackWorkspace.path,
      displayName: fallbackWorkspace.displayName,
    };
    await this.driver.runtimeSupervisor.setScopedModelPatterns(
      workspaceRef,
      settings.enabledModelPatterns,
    );
    if (settings.defaultThinkingLevel) {
      await this.driver.runtimeSupervisor.setDefaultThinkingLevel(
        workspaceRef,
        settings.defaultThinkingLevel,
      );
    }
    if (settings.defaultProvider && settings.defaultModelId) {
      await this.driver.runtimeSupervisor.setDefaultModel(workspaceRef, {
        provider: settings.defaultProvider,
        modelId: settings.defaultModelId,
      });
    }
    if (this.runtimeByWorkspace.has(workspaceRef.workspaceId)) {
      this.runtimeByWorkspace.set(
        workspaceRef.workspaceId,
        await this.driver.runtimeSupervisor.refreshRuntime(workspaceRef),
      );
    }
  }

  private uiStatePayload(): PersistedUiState {
    return {
      taskWorkbenchTemplatesBySession: Object.fromEntries(this.taskWorkbenchTemplatesBySession),
      selectedWorkspaceId: this.state.selectedWorkspaceId || undefined,
      selectedSessionId: this.state.selectedSessionId || undefined,
      // Older builds reject a saved view they do not know, so the Backlog view is not saved.
      activeView:
        this.state.activeView === "backlog" ||
        this.state.activeView === "run" ||
        this.state.activeView === "thread-start"
          ? "threads"
          : this.state.activeView,
      // From the thread's draft: the shown copy still has the text just after a send took it.
      composerDraft: this.sessionState.composerDraftsBySession.get(
        this.currentSelectedSessionKey(),
      ),
      composerDraftsBySession: mapToRecord(this.sessionState.composerDraftsBySession),
      unsentMessagesBySession: toSavedUnsent(
        this.sessionState.unsentMessagesBySession,
        this.sessionState.composerAttachmentsBySession,
      ),
      extensionCommandCompatibilityByWorkspace: serializeCompatibilityByWorkspace(
        this.extensionCommandCompatibilityByWorkspace,
      ),
      extensionFlagsByWorkspace: mapToRecord(this.extensionFlagsByWorkspace),
      extensionFlagsBySession: mapToRecord(this.sessionState.extensionFlagsBySession),
      notificationPreferences: this.state.notificationPreferences,
      turnSlots: this.state.turnSlotSettings,
      disabledBuiltinExtensions:
        this.disabledBuiltinExtensions.size > 0
          ? [...this.disabledBuiltinExtensions].sort()
          : undefined,
      bundledMcpServerSwitches: mapToRecord(this.bundledMcpServerSwitches),
      integratedTerminalShell: this.state.integratedTerminalShell || undefined,
      newProjectBaseFolder: this.state.newProjectBaseFolder || undefined,
      lastViewedAtBySession: mapToRecord(this.sessionState.lastViewedAtBySession),
      lastInteractedAtBySession: mapToRecord(this.sessionState.lastInteractedAtBySession),
      pinnedAtBySession: mapToRecord(this.sessionState.pinnedAtBySession),
      pinnedSessionOrder:
        this.sessionState.pinnedSessionOrder.length > 0
          ? this.sessionState.pinnedSessionOrder
          : undefined,
      workspaceOrder: this.state.workspaceOrder.length > 0 ? this.state.workspaceOrder : undefined,
      modelSettingsScopeMode: this.state.modelSettingsScopeMode,
      appGlobalModelSettings: hasStoredModelSettings(this.state.globalModelSettings)
        ? this.state.globalModelSettings
        : undefined,
      themeMode: this.state.themeMode,
      themePresetId: this.state.themePresetId,
      sidebarCollapsed: this.state.sidebarCollapsed || undefined,
      threadGrouping: this.state.threadGrouping,
      collapsedWorkspaceIds:
        this.state.collapsedWorkspaceIds.length > 0 ? this.state.collapsedWorkspaceIds : undefined,
      enableTransparency: this.state.enableTransparency,
      quickAnswers: this.state.quickAnswers || undefined,
      leadDecisionDefaultsByWorkspace: nonEmptyRecord(this.state.leadDecisions.defaultsByWorkspace),
      leadDecisionPinsBySession: nonEmptyRecord(this.state.leadDecisions.pinsBySession),
      phoneAccessEnabled: this.phoneAccessEnabled || undefined,
      remoteRelayUrl: this.remoteRelayUrl,
      defaultModelBilling: nonEmptyRecord(this.defaultModelBilling),
      modelSetup: this.modelSetup,
    };
  }

  /** Saves now and resolves when the files are durable. */
  persistUiState(): Promise<void> {
    return this.uiStatePersistence.flushNow();
  }

  async persistComposerAttachments(
    key: string,
    attachments: readonly ComposerAttachment[],
  ): Promise<void> {
    this.composerAttachmentsRead.add(key);
    await this.attachmentStore.write(
      key,
      attachmentsToSave(
        cloneComposerAttachments(attachments),
        this.sessionState.unsentMessagesBySession.get(key),
      ),
    );
    this.schedulePersistUiState();
  }

  /** Saves 250 ms after the last request, and at most 1 s after the first request of a burst. */
  schedulePersistUiState(): void {
    this.uiStatePersistence.requestSave();
  }

  private blockPersistence(): void {
    this.uiStatePersistence.block();
  }

  private currentSelectedSessionKey(): string {
    return this.state.selectedWorkspaceId && this.state.selectedSessionId
      ? sessionKey({
          workspaceId: this.state.selectedWorkspaceId,
          sessionId: this.state.selectedSessionId,
        })
      : "";
  }

  private isSelectedSession(sessionRef: SessionRef): boolean {
    const selected = this.selectedSessionRef();
    return Boolean(
      selected &&
      selected.workspaceId === sessionRef.workspaceId &&
      selected.sessionId === sessionRef.sessionId,
    );
  }

  private buildSelectedTranscriptRecord(sessionRef: SessionRef): SelectedTranscriptRecord {
    this.ensureSessionSchemaInfo(sessionRef);
    const key = sessionKey(sessionRef);
    const schemaInfo = this.sessionSchemaInfoCache.get(key);
    // No defensive clone here: every consumer ships this record over IPC, which
    // structured-clones the payload anyway. Cloning 400+ messages per publish
    // just doubled main-process allocations during streaming.
    return {
      workspaceId: sessionRef.workspaceId,
      sessionId: sessionRef.sessionId,
      // Image data stays here; the window loads each image when its row is shown.
      transcript: transcriptForWindow(
        sessionRef,
        this.mcpCards.placeInto(
          sessionRef,
          this.sessionState.transcriptCache.get(key) ?? [],
          this.sessionState.loadedTranscriptKeys.has(key),
        ),
      ),
      ...(schemaInfo ? { schemaInfo } : {}),
    };
  }

  /**
   * Lazily read a session's schema info (the "written by a newer pi" version-skew
   * flag) and cache it so it is not an extra header read on every transcript
   * publish. On first miss the async read runs fire-and-forget; if the file was
   * written by a newer runtime we re-publish so the banner appears once the read
   * resolves. The cache is invalidated on external reconcile so an out-of-band
   * file replacement refreshes the flag.
   */
  private ensureSessionSchemaInfo(sessionRef: SessionRef): void {
    const key = sessionKey(sessionRef);
    if (this.sessionSchemaInfoCache.has(key) || this.sessionSchemaInfoInFlight.has(key)) {
      return;
    }
    this.sessionSchemaInfoInFlight.add(key);
    void this.driver
      .getSessionSchemaInfo(sessionRef)
      .then((info) => {
        this.sessionSchemaInfoCache.set(key, info);
        if (info.writtenByNewerRuntime) {
          this.publishSelectedTranscriptFor(sessionRef);
        }
      })
      .catch((error) => {
        console.error(`[app-store] failed to read session schema info for ${key}`, error);
      })
      .finally(() => {
        this.sessionSchemaInfoInFlight.delete(key);
      });
  }

  emit(): DesktopAppState {
    // A test batch publishes once, at its end.
    if (this.publishHeld) return this.state;
    // Revision must be monotonic across publishes: mutation sites bump it from
    // whatever state they captured, and long async builders (refreshState and
    // friends) can capture before concurrent session events bump it further —
    // assigning a LOWER revision than one already pushed. The renderer drops
    // lower-revision snapshots, so a regression here freezes the UI until main
    // happens to climb back past the renderer's high-water mark. Stamp the
    // revision at the publish point instead of trusting the mutation sites.
    this.publishRevision = Math.max(this.publishRevision, this.state.revision) + 1;
    this.turnGate.update();
    this.state = this.withTaskStorage(
      this.withStalled(
        this.withTaskProgress(
          this.withThreadActivity(
            this.withThreadPause(
              this.withTurnWait(
                this.withDiskSpace(
                  this.withArchivePending(
                    this.withPhoneAccess(
                      this.withRuntimeStatus(
                        this.withTaskStateRevisions({
                          ...this.state,
                          revision: this.publishRevision,
                        }),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    // Same reasoning as projectStateForView: listeners only read the snapshot or
    // send it over IPC, so it does not need a defensive deep copy.
    const snapshot = this.state;
    section("state.emit", () => {
      for (const listener of this.listeners) listener(snapshot);
    });
    this.runtimeRouter.configChanged();
    return snapshot;
  }

  /** Marks the leads of stalled tasks; rows that did not change keep their identity. */
  private withStalled(input: DesktopAppState): DesktopAppState {
    const stalled = this.silenceWatch.stalledLeads();
    let changed = false;
    const workspaces = input.workspaces.map((workspace) => {
      let sessionsChanged = false;
      const sessions = workspace.sessions.map((session) => {
        const mark = stalled.has(sessionKey({ workspaceId: workspace.id, sessionId: session.id }));
        if (Boolean(session.stalled) === mark) return session;
        sessionsChanged = true;
        const { stalled: _stalled, ...rest } = session;
        return mark ? { ...rest, stalled: true as const } : rest;
      });
      if (!sessionsChanged) return workspace;
      changed = true;
      return { ...workspace, sessions };
    });
    return changed ? { ...input, workspaces } : input;
  }

  /** Projects the pause state onto the thread records; rows that did not change keep their identity. */
  private withThreadPause(input: DesktopAppState): DesktopAppState {
    const { views, pausable, pausedCount } = this.threadPauses.projection();
    const active = views.size > 0 || pausable.size > 0;
    const subThreads = subThreadKeys(this.pauseTopology());
    const marked = subThreads.size > 0;
    if (
      !active &&
      !marked &&
      !this.projectedThreadPause &&
      this.quitWait === undefined &&
      !input.quitWait
    ) {
      return input;
    }
    this.projectedThreadPause = active || marked;
    const critical = this.diskMonitor.level() === "critical";
    const diskCauseOf = (view: ThreadPauseView | undefined) =>
      view?.cause === "disk"
        ? critical
          ? ("disk" as const)
          : ("disk-cleared" as const)
        : undefined;
    const sameView = (
      a: ThreadPauseView | undefined,
      b: DesktopAppState["workspaces"][number]["sessions"][number]["pause"],
    ) =>
      a?.state === b?.state &&
      a?.root?.sessionId === b?.root?.sessionId &&
      diskCauseOf(a) === b?.cause;
    let changed = false;
    const workspaces = input.workspaces.map((workspace) => {
      let sessionsChanged = false;
      const sessions = workspace.sessions.map((session) => {
        const key = sessionKey({ workspaceId: workspace.id, sessionId: session.id });
        const view = views.get(key);
        const available = pausable.has(key) && !view;
        const subThread = subThreads.has(key);
        if (
          sameView(view, session.pause) &&
          Boolean(session.pauseAvailable) === available &&
          Boolean(session.subThread) === subThread
        ) {
          return session;
        }
        sessionsChanged = true;
        const { pause: _pause, pauseAvailable: _available, subThread: _sub, ...rest } = session;
        return {
          ...rest,
          ...(view
            ? {
                pause: {
                  state: view.state,
                  ...(diskCauseOf(view) ? { cause: diskCauseOf(view)! } : {}),
                  ...(view.root
                    ? {
                        root: {
                          workspaceId: view.root.workspaceId,
                          sessionId: view.root.sessionId,
                          title: this.sessionFromState(view.root)?.title ?? "",
                        },
                      }
                    : {}),
                },
              }
            : {}),
          ...(available ? { pauseAvailable: true as const } : {}),
          ...(subThread ? { subThread: true as const } : {}),
        };
      });
      if (!sessionsChanged) return workspace;
      changed = true;
      return { ...workspace, sessions };
    });
    const { quitWait: _quitWait, ...rest } = input;
    return {
      ...rest,
      ...(changed ? { workspaces } : {}),
      pausedThreadCount: pausedCount,
      pauseAllAvailable: pausable.size > 0,
      ...(this.quitWait ? { quitWait: { threads: this.quitWaitRemaining() } } : {}),
    };
  }

  /** Runs one 15-second activity refresh now; tests call it instead of waiting. */
  tickThreadActivity(): void {
    this.threadActivity.tick();
  }

  /** Projects the activity lines onto the thread records; rows that did not change keep their identity. */
  private withThreadActivity(input: DesktopAppState): DesktopAppState {
    if (this.activityRefs.size === 0 && !this.projectedActivity) {
      return input;
    }
    this.projectedActivity = this.activityRefs.size > 0;
    let changed = false;
    const workspaces = input.workspaces.map((workspace) => {
      let sessionsChanged = false;
      const sessions = workspace.sessions.map((session) => {
        const activity = this.threadActivity.activityFor(
          sessionKey({ workspaceId: workspace.id, sessionId: session.id }),
        );
        if (
          activity?.text === session.activity?.text &&
          activity?.source === session.activity?.source
        ) {
          return session;
        }
        sessionsChanged = true;
        const { activity: _previous, ...rest } = session;
        return activity ? { ...rest, activity } : rest;
      });
      if (!sessionsChanged) {
        return workspace;
      }
      changed = true;
      return { ...workspace, sessions };
    });
    return changed ? { ...input, workspaces } : input;
  }

  /** Projects the threads waiting for or running their archive onto their records; other rows keep their identity. */
  private withArchivePending(input: DesktopAppState): DesktopAppState {
    const pending = this.archivePending.size > 0;
    if (!pending && !this.projectedArchivePending) {
      return input;
    }
    this.projectedArchivePending = pending;
    let changed = false;
    const workspaces = input.workspaces.map((workspace) => {
      let sessionsChanged = false;
      const sessions = workspace.sessions.map((session) => {
        const marked =
          !session.archivedAt &&
          this.archivePending.isMarked(
            sessionKey({ workspaceId: workspace.id, sessionId: session.id }),
          );
        if (marked === (session.archivePending === true)) {
          return session;
        }
        sessionsChanged = true;
        const { archivePending: _previous, ...rest } = session;
        return marked ? { ...rest, archivePending: true as const } : rest;
      });
      if (!sessionsChanged) {
        return workspace;
      }
      changed = true;
      return { ...workspace, sessions };
    });
    return changed ? { ...input, workspaces } : input;
  }

  /** Puts the storage list on the state. The list is built once per pass, never per publish. */
  private withTaskStorage(input: DesktopAppState): DesktopAppState {
    return input.taskStorage === this.taskStorageList
      ? input
      : { ...input, taskStorage: this.taskStorageList };
  }

  /** Builds the storage list for Settings and publishes it when it changed. */
  private updateTaskStorageList(): void {
    const workspaces = new Map(this.state.workspaces.map((entry) => [entry.id, entry] as const));
    const titleOf = (owner: SessionRef) =>
      workspaces.get(owner.workspaceId)?.sessions.find((entry) => entry.id === owner.sessionId)
        ?.title;
    const list = taskStorageView(
      this.worktreeTracker.live().map((entry) => {
        const title = titleOf(entry.owner);
        return {
          path: entry.path,
          title: title === undefined ? basename(entry.path) : splitStageTitle(title).title,
          project: basename(entry.projectPath),
          bytes: entry.totalsKept ? this.taskStorage.bytesFor(entry.path) : undefined,
        };
      }),
    );
    if (JSON.stringify(list) === JSON.stringify(this.taskStorageList)) return;
    this.taskStorageList = list;
    this.emit();
  }

  /** Projects each lead's task progress onto its record; rows that did not change keep their identity. */
  private withTaskProgress(input: DesktopAppState): DesktopAppState {
    let changed = false;
    const workspaces = input.workspaces.map((workspace) => {
      let sessionsChanged = false;
      const sessions = workspace.sessions.map((session) => {
        const view = this.taskProgress.progressFor(
          sessionKey({ workspaceId: workspace.id, sessionId: session.id }),
        );
        const old = session.taskProgress;
        if (
          view === old ||
          (view &&
            old &&
            view.line === old.line &&
            view.short === old.short &&
            view.stageShort === old.stageShort &&
            view.loop === old.loop &&
            view.disk === old.disk)
        ) {
          return session;
        }
        sessionsChanged = true;
        const { taskProgress: _previous, ...rest } = session;
        return view ? { ...rest, taskProgress: view } : rest;
      });
      if (!sessionsChanged) return workspace;
      changed = true;
      return { ...workspace, sessions };
    });
    return changed ? { ...input, workspaces } : input;
  }

  /** Projects the turn gate's waiting threads onto their records; other rows keep their identity. */
  private withTurnWait(input: DesktopAppState): DesktopAppState {
    const waiting = this.turnGate.hasWaiting();
    if (!waiting && !this.projectedTurnWait) {
      return input;
    }
    this.projectedTurnWait = waiting;
    let changed = false;
    const workspaces = input.workspaces.map((workspace) => {
      let sessionsChanged = false;
      const sessions = workspace.sessions.map((session) => {
        const reason = this.turnGate.waitReason(
          sessionKey({ workspaceId: workspace.id, sessionId: session.id }),
        );
        if (reason === session.turnWait) {
          return session;
        }
        sessionsChanged = true;
        const { turnWait: _previous, ...rest } = session;
        return reason ? { ...rest, turnWait: reason } : rest;
      });
      if (!sessionsChanged) {
        return workspace;
      }
      changed = true;
      return { ...workspace, sessions };
    });
    return changed ? { ...input, workspaces } : input;
  }

  private turnGateFacts(): TurnGateFacts {
    const sessionOf = (key: string) => {
      const ref = this.turnRefs.get(key);
      return ref ? this.sessionFromState(ref) : undefined;
    };
    let parentsSource: readonly unknown[] | undefined;
    let parents = new Map<string, string>();
    const hasDialog = (key: string) =>
      (this.sessionState.extensionUiBySession.get(key)?.pendingDialogs.length ?? 0) > 0;
    return {
      isRunning: (key) => sessionOf(key)?.status === "running",
      hasOpenDialog: hasDialog,
      isViewed: (key) => this.viewedThreads().has(key),
      isLowPriorityChild: (key) =>
        this.state.orchestrationChildren.some(
          (child) =>
            sessionKey({ workspaceId: child.childWorkspaceId, sessionId: child.childSessionId }) ===
              key && isLowPriorityBrief(child.goal),
        ),
      runningKeys: () =>
        this.state.workspaces.flatMap((workspace) =>
          workspace.sessions
            .filter((session) => session.status === "running")
            .map((session) => sessionKey({ workspaceId: workspace.id, sessionId: session.id })),
        ),
      isPaused: (key) => {
        const ref = this.turnRefs.get(key);
        return ref ? this.threadPauses.isPaused(ref) : false;
      },
      taskOf: (key) => {
        const children = this.state.orchestrationChildren;
        if (children !== parentsSource) {
          parentsSource = children;
          parents = new Map(
            children.map((child) => [
              sessionKey({ workspaceId: child.childWorkspaceId, sessionId: child.childSessionId }),
              sessionKey({
                workspaceId: child.parentWorkspaceId,
                sessionId: child.parentSessionId,
              }),
            ]),
          );
        }
        const seen = new Set<string>([key]);
        let top = key;
        for (let parent = parents.get(top); parent !== undefined && !seen.has(parent);) {
          seen.add(parent);
          top = parent;
          parent = parents.get(top);
        }
        return top;
      },
      queuedKeys: () =>
        [...this.sessionState.queuedComposerMessagesBySession]
          .filter(([, queue]) => queue.length > 0)
          .map(([key]) => key),
      now: () => performance.now(),
    };
  }

  /** Phone access shows only on macOS, where the remote bridge runs. */
  /** A change of a worktree's task state file is a state change, so readers of the intent refresh. */
  bumpTaskStateRevision(workspaceId: string): void {
    this.taskStateRevisions.set(workspaceId, (this.taskStateRevisions.get(workspaceId) ?? 0) + 1);
    this.noteTaskStage(workspaceId);
    this.emit();
  }

  /** The reports of the tasks that closed, oldest first. */
  taskReportList(): readonly TaskReport[] {
    return this.taskReports.list();
  }

  /** Records the stage of the task in a folder, for the report of its time per stage. */
  private noteTaskStage(workspaceId: string): void {
    const path = this.state.workspaces.find((entry) => entry.id === workspaceId)?.path;
    const stage = path ? readState(path)?.stage : undefined;
    if (!path || !stage) return;
    this.worktreeTracker
      .noteStage(path, stage)
      .catch((error: unknown) => console.warn("[app-store] a task stage was not recorded", error));
  }

  /**
   * Writes the report of a task that closes, once: a note at the end of its thread and a saved
   * record. Only the app's own measurements go in, and the thread's cleanup answer as it wrote it.
   */
  private async writeTaskReport(ref: SessionRef): Promise<void> {
    const key = sessionKey(ref);
    const owned = this.worktreeTracker.live().find((entry) => sessionKey(entry.owner) === key);
    if (!owned || this.reportedTasks.has(key)) return;
    this.reportedTasks.add(key);
    const stage = readState(owned.path)?.stage;
    if (stage) await this.worktreeTracker.noteStage(owned.path, stage);
    const log = this.worktreeTracker.live().find((entry) => entry.path === owned.path)?.stages;
    const closedAt = new Date().toISOString();
    const threads = [ref, ...descendantThreads(this.state.childThreadLinks, ref)];
    const models = new Set(
      threads.flatMap((thread) => this.sessionFromState(thread)?.config?.modelId ?? []),
    );
    const scratch = scratchDirOf(owned.path);
    const sizes = owned.totalsKept
      ? await Promise.all(
          [owned.path, ...(scratch ? [scratch] : [])].map((folder) => readFolderTotal(folder)),
        )
      : [];
    const measured = sizes.filter((size): size is number => size !== undefined);
    const replies = this.closingTurns.hadTurn(ref)
      ? (this.sessionState.transcriptCache.get(key) ?? []).filter(
          (item) => item.kind === "message" && item.role === "assistant",
        )
      : [];
    const cleanup = replies.at(-1);
    const report: TaskReport = {
      workspaceId: ref.workspaceId,
      sessionId: ref.sessionId,
      title: this.sessionFromState(ref)?.title ?? "",
      project: basename(owned.projectPath),
      startedAt: owned.createdAt,
      closedAt,
      stages: recordedStages(log ?? [], owned.createdAt, closedAt),
      models: [...models],
      threads: threads.length,
      ...(measured.length > 0 ? { bytes: measured.reduce((sum, size) => sum + size, 0) } : {}),
      ...(cleanup?.kind === "message" && cleanup.text.trim() ? { cleanup: cleanup.text } : {}),
    };
    await this.appendStopNote(ref, taskReportText(report));
    await this.taskReports.add(report);
  }

  private withTaskStateRevisions(input: DesktopAppState): DesktopAppState {
    if (this.taskStateRevisions.size === 0) return input;
    return {
      ...input,
      workspaces: input.workspaces.map((workspace) => {
        const taskStateRevision = this.taskStateRevisions.get(workspace.id);
        return taskStateRevision === undefined ? workspace : { ...workspace, taskStateRevision };
      }),
    };
  }

  private withPhoneAccess(input: DesktopAppState): DesktopAppState {
    if (process.platform !== "darwin") return input;
    return {
      ...input,
      phoneAccess: {
        enabled: this.phoneAccessEffective(),
        status: this.phoneAccessEffective() ? this.phoneAccessStatus : "off",
        relayUrl: this.usableRelayUrl(),
        ...phoneAccessPhoneState(this.phoneAccessEffective() ? this.phoneAccessPhones : undefined),
      },
    };
  }

  /** Projects each family's runtime status onto its threads. */
  private withRuntimeStatus(input: DesktopAppState): DesktopAppState {
    const workspaceStatus = this.runtimeRouter.workspaceStatus();
    const { workspaceRuntimeStatus: _previous, ...rest } = input;
    const state: DesktopAppState = workspaceStatus
      ? { ...rest, workspaceRuntimeStatus: workspaceStatus }
      : rest;
    const active = this.runtimeRouter.hasStatus();
    if (!active && !this.projectedRuntimeStatus) {
      return state;
    }
    this.projectedRuntimeStatus = active;
    return {
      ...state,
      workspaces: state.workspaces.map((workspace) => ({
        ...workspace,
        sessions: workspace.sessions.map((session) => {
          const status = this.runtimeRouter.statusOf({
            workspaceId: workspace.id,
            sessionId: session.id,
          });
          if (status === session.runtimeStatus) {
            return session;
          }
          const { runtimeStatus: _previous, ...rest } = session;
          return status ? { ...rest, runtimeStatus: status } : rest;
        }),
      })),
    };
  }

  /** A runtime process exited: its families' questions have nobody to answer them. */
  private dropQuestionsOfExitedRuntime(sessionRefs: readonly SessionRef[]): void {
    for (const sessionRef of sessionRefs) {
      const uiState = this.sessionState.extensionUiBySession.get(sessionKey(sessionRef));
      if (!uiState || uiState.pendingDialogs.length === 0) {
        continue;
      }
      for (const dialog of uiState.pendingDialogs) {
        this.clearExtensionDialogTimeout(sessionRef, dialog.requestId);
      }
      uiState.pendingDialogs = [];
      this.state = this.syncDerivedSessionState(
        { ...this.state, revision: this.state.revision + 1 },
        sessionRef,
      );
    }
    this.emit();
    this.closeStaleUserCardsInBackground();
  }

  /** The turn a crashed runtime was running is over: the thread is idle, its queue kept. */
  private markSessionInterrupted(sessionRef: SessionRef): void {
    const workspace = this.state.workspaces.find((entry) => entry.id === sessionRef.workspaceId);
    const session = workspace?.sessions.find((entry) => entry.id === sessionRef.sessionId);
    if (!workspace || !session) {
      return;
    }
    const key = sessionKey(sessionRef);
    this.enqueueSessionEvent(
      {
        type: "sessionUpdated",
        sessionRef,
        timestamp: new Date().toISOString(),
        snapshot: {
          ref: sessionRef,
          workspace: {
            workspaceId: workspace.id,
            path: workspace.path,
            displayName: workspace.name,
          },
          title: session.title,
          status: "idle",
          updatedAt: session.updatedAt,
          ...(session.preview ? { preview: session.preview } : {}),
          ...(this.sessionState.sessionConfigBySession.get(key)
            ? { config: this.sessionState.sessionConfigBySession.get(key) }
            : {}),
          ...(this.sessionState.sessionUsageBySession.get(key)
            ? { usage: this.sessionState.sessionUsageBySession.get(key) }
            : {}),
        },
      },
      key,
    ).catch(() => undefined);
  }

  /** Test mode: events the store's listeners have received, by session key. */
  private readonly sessionEventsReceived = new Map<string, number>();
  /** Test mode: handling of every session event waits for this. */
  private sessionEventHold: Promise<void> = Promise.resolve();
  private stateRefreshHold: TestHold | undefined;
  private selectionHydrationHold: TestHold | undefined;
  private slowStepHold: TestHold | undefined;
  private readonly startingPrompts = new Map<string, Promise<void>>();
  /** How many sends waited on each thread's starting prompt; it never goes down. */
  private readonly startingPromptWaits = new Map<string, number>();
  private startThreadPromptHold:
    { readonly promise: Promise<void>; readonly release: () => void } | undefined;

  /** Test mode: how many events reached the store's listener for a thread. */
  /** Test hook: resolves when every completion notice delivery that has begun is over. */
  childNoticesSettled(): Promise<void> {
    return this.orchestrationOwner.childNoticesSettled();
  }

  /** Test hook: main stops listening to the thread, then the runtime runs a message main never hears. */
  sendUnheardForTest(sessionRef: SessionRef, text: string): void {
    const key = sessionKey(sessionRef);
    this.sessionState.sessionSubscriptions.get(key)?.();
    this.sessionState.sessionSubscriptions.delete(key);
    void this.driver
      .sendUserMessage(sessionRef, { text })
      .catch((error: unknown) => console.error(error));
  }

  sessionEventsReceivedForTest(sessionRef: SessionRef): number {
    return this.sessionEventsReceived.get(sessionKey(sessionRef)) ?? 0;
  }

  /** Test hook: drops every later scheduled save, so only quit or another immediate save writes. */
  holdScheduledUiStateSavesForTest(): void {
    this.uiStatePersistence.holdScheduledSavesForTest();
  }

  extensionFlagSessionCountForTest(): number {
    return this.sessionState.extensionFlagsBySession.size;
  }

  /** Test mode: the next runtime call that answers a card fails with this message. */
  failNextRuntimeAnswerForTest(message: string): void {
    const driver = this.driver;
    driver.respondToHostUiRequest = () => {
      delete (driver as { respondToHostUiRequest?: unknown }).respondToHostUiRequest;
      return Promise.reject(new Error(message));
    };
  }

  /** Test mode: the runtime call that archives this thread fails with this message. */
  failArchiveForTest(sessionId: string, message: string): void {
    const driver = this.driver;
    const archive = driver.archiveSession.bind(driver);
    driver.archiveSession = (sessionRef) =>
      sessionRef.sessionId === sessionId ? Promise.reject(new Error(message)) : archive(sessionRef);
  }

  /** Test mode: the next fork call to the pi driver fails with this message. */
  failNextForkForTest(message: string): void {
    const driver = this.driver;
    const fork = driver.forkSession.bind(driver);
    driver.forkSession = () => {
      driver.forkSession = fork;
      return Promise.reject(new Error(message));
    };
  }

  pendingAutoTitleCountForTest(): number {
    return this.sessionState.pendingAutoTitleBySession.size;
  }

  private async waitForStartingPrompt(sessionRef: SessionRef): Promise<void> {
    const key = sessionKey(sessionRef);
    const held = this.startingPrompts.get(key);
    if (!held) return;
    this.startingPromptWaits.set(key, (this.startingPromptWaits.get(key) ?? 0) + 1);
    await held;
  }

  startingPromptWaitsForTest(sessionRef: SessionRef): number {
    return this.startingPromptWaits.get(sessionKey(sessionRef)) ?? 0;
  }

  /** Test mode: holds the prompts of threads that start_thread starts until they are released. */
  holdStartThreadPromptsForTest(): void {
    let release!: () => void;
    const promise = new Promise<void>((resolve) => (release = resolve));
    this.startThreadPromptHold = { promise, release };
  }

  releaseStartThreadPromptsForTest(): void {
    this.startThreadPromptHold?.release();
    this.startThreadPromptHold = undefined;
  }

  holdStateRefreshesForTest(): void {
    this.stateRefreshHold = createTestHold();
  }

  stateRefreshHeldForTest(): boolean {
    return (this.stateRefreshHold?.waiting ?? 0) > 0;
  }

  releaseStateRefreshesForTest(): void {
    this.stateRefreshHold?.release();
    this.stateRefreshHold = undefined;
  }

  holdSlowStepsForTest(): void {
    this.slowStepHold = createTestHold();
  }

  slowStepHeldForTest(): boolean {
    return (this.slowStepHold?.waiting ?? 0) > 0;
  }

  releaseSlowStepsForTest(): void {
    this.slowStepHold?.release();
    this.slowStepHold = undefined;
  }

  runSlowStep<T>(lane: string, work: () => Promise<T>): Promise<T> {
    return outsideActionQueue(lane, async () => {
      await waitOnTestHold(this.slowStepHold);
      return work();
    });
  }

  archivingThreadRefs(): readonly SessionRef[] {
    return [...this.archivingThreads.values()];
  }

  holdSelectionHydrationsForTest(): void {
    this.selectionHydrationHold = createTestHold();
  }

  selectionHydrationHeldForTest(): boolean {
    return (this.selectionHydrationHold?.waiting ?? 0) > 0;
  }

  releaseSelectionHydrationsForTest(): void {
    this.selectionHydrationHold?.release();
    this.selectionHydrationHold = undefined;
  }

  /** Test mode: holds handling of session events until the returned function is called. */
  holdSessionEventsForTest(): () => void {
    let release!: () => void;
    this.sessionEventHold = new Promise<void>((resolve) => {
      release = resolve;
    });
    return () => {
      this.sessionEventHold = Promise.resolve();
      release();
    };
  }

  /** Test mode: one request to a thread's runtime process, to drain the channel before it. */
  async roundTripForTest(sessionRef: SessionRef): Promise<void> {
    await this.runtimeRouter.request(sessionRef, "getSessionSchemaInfo", [sessionRef]);
  }

  /**
   * pi can save a queued message just before it dies, with no time left to say so. The lists are
   * taken before the file is read: the thread's next process replaces them.
   */
  private async handBackQueue(sessionRef: SessionRef): Promise<void> {
    const queued = this.takeQueueOfLostProcess(sessionRef);
    let saved: ReadonlySet<string> = new Set();
    if (queued.length > 0) {
      try {
        const file = await this.catalogStore.getSessionFile(sessionRef);
        if (file) saved = await savedMessageIds(file);
      } catch (error) {
        console.warn("[app-store] reading the saved messages failed", error);
      }
    }
    // The thread was removed meanwhile, with its draft and its attachments.
    if (!this.sessionFromState(sessionRef)) return;
    await this.moveQueuedMessagesToDraft(
      sessionRef,
      queued.filter((message) => !saved.has(message.id)),
    );
  }

  /**
   * Takes the lists out at once, so what follows never touches the queue of the thread's next
   * process. A thread message is not the user's: it never goes into the composer. It is held out of
   * sight and goes to the model with the thread's next run. Messages the driver already held come
   * first; each id is kept once.
   */
  private takeQueueOfLostProcess(sessionRef: SessionRef): readonly QueuedComposerMessage[] {
    const key = sessionKey(sessionRef);
    const all = this.getQueuedComposerMessages(sessionRef);
    const held = this.sessionState.heldThreadMessagesBySession.get(key) ?? [];
    if (all.length === 0 && held.length === 0) return [];
    const seen = new Set<string>();
    const threadMessages = [
      ...held,
      ...toSessionQueuedMessages(all.filter((message) => message.threadMessage)),
    ].filter((message) => {
      const id = message.threadMessage?.id;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (threadMessages.length > 0) {
      this.runtimeRouter.holdThreadMessages(sessionRef, threadMessages);
    }
    this.sessionState.heldThreadMessagesBySession.delete(key);
    this.sessionState.queuedComposerMessagesBySession.delete(key);
    this.sessionState.queuedComposerEditsBySession.delete(key);
    this.sessionState.endedComposerEditsBySession.delete(key);
    const queued = all.filter((message) => !message.threadMessage);
    // A stopped thread's saved queue must not bring back what is now in the draft.
    if (queued.length > 0) this.threadPauses.queueChanged(sessionRef);
    this.emit();
    return queued;
  }

  /**
   * Hands a lost process's queued messages back to the user: their texts go after the draft,
   * each separated by a blank line, and their attachments join the composer's.
   */
  private async moveQueuedMessagesToDraft(
    sessionRef: SessionRef,
    queued: readonly QueuedComposerMessage[],
  ): Promise<void> {
    if (queued.length === 0) return;
    const key = sessionKey(sessionRef);
    const draft = [
      this.sessionState.composerDraftsBySession.get(key) ?? "",
      ...queued.map((message) => message.text),
    ]
      .filter((part) => part.trim())
      .join("\n\n");
    this.setComposerDraftForSession(sessionRef, draft, "queued-message-edit");
    const attachments = queued.flatMap((message) => message.attachments);
    const next = [
      ...(this.sessionState.composerAttachmentsBySession.get(key) ?? []),
      ...attachments,
    ];
    if (attachments.length > 0) this.sessionState.composerAttachmentsBySession.set(key, next);
    this.emit();
    // Saved like any composer attachment, so they survive a relaunch.
    if (attachments.length > 0) await this.persistComposerAttachments(key, next);
  }

  /** The runtime processes now running, for tests and diagnostics. */
  runtimeProcesses(): RuntimeProcessInfo[] {
    return this.runtimeRouter.processes();
  }

  /** Restart pi for a busy thread's family, or Restart after the crash guard stopped restarts. */
  restartRuntime(sessionRef: SessionRef): void {
    this.runtimeRouter.restart(sessionRef);
  }

  /** Quit: ends every runtime process, killing a blocked one when the budget ends. */
  shutdownRuntimes(budgetMs: number): Promise<void> {
    return this.runtimeRouter.shutdownAll(budgetMs);
  }

  /** What each runtime process held and how a view relays to it (see DesktopExtensionViewOwner). */
  get runtimeDriver(): RuntimeDriver {
    return this.driver;
  }

  publishSelectedTranscript(): void {
    const sessionRef = this.selectedSessionRef();
    const payload = sessionRef ? this.buildSelectedTranscriptRecord(sessionRef) : null;
    for (const listener of this.selectedTranscriptListeners) {
      listener(payload);
    }
  }

  publishSelectedTranscriptFor(sessionRef: SessionRef): void {
    if (!this.isSelectedSession(sessionRef)) {
      return;
    }
    this.publishSelectedTranscript();
  }

  handleWindowActivation(): void {
    // Reconcile the active workspace on focus so returning to the window always
    // reflects external CLI changes (new sessions, appended turns, edited
    // settings) — the Codex-style sync model, with no live filesystem watcher.
    const activeWorkspaceId = this.state.selectedWorkspaceId;
    if (activeWorkspaceId) {
      this.reconcileWorkspaceOnFocus(activeWorkspaceId);
    }

    if (!this.markSelectedSessionViewedIfVisible()) {
      return;
    }

    this.schedulePersistUiState();
    this.emit();
  }

  private async emitSessionEvent(
    event: SessionDriverEvent,
    snapshot: DesktopAppState,
  ): Promise<void> {
    for (const listener of this.sessionEventListeners) {
      try {
        await listener(event, snapshot);
      } catch (error) {
        // Isolate listeners: one rejection must not skip the remaining ones.
        console.error("[app-store] session event listener failed", error);
      }
    }
  }

  async withError(error: unknown): Promise<DesktopAppState> {
    const message = describeStoreError(error);
    const ownerRendererId = recordActionError(message);
    const sessionRef = this.selectedSessionRef();
    if (sessionRef) {
      this.sessionState.sessionErrorsBySession.set(sessionKey(sessionRef), {
        message,
        ownerRendererId,
      });
    }
    this.state = {
      ...this.state,
      lastError: message,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async withSessionError(sessionRef: SessionRef, error: unknown): Promise<DesktopAppState> {
    const message = describeStoreError(error);
    const ownerRendererId = recordActionError(message);
    this.sessionState.sessionErrorsBySession.set(sessionKey(sessionRef), {
      message,
      ownerRendererId,
    });
    this.state = {
      ...this.state,
      lastError: this.isSelectedSession(sessionRef) ? message : this.state.lastError,
      revision: this.state.revision + 1,
    };
    this.schedulePersistUiState();
    return this.emit();
  }

  async withErrorHandling(fn: () => Promise<DesktopAppState>): Promise<DesktopAppState> {
    try {
      return await fn();
    } catch (error) {
      return this.withError(error);
    }
  }

  private applyFastSessionSelection(sessionRef: SessionRef): DesktopAppState {
    this.restoredSelectedSessionKeysAwaitingSelection.delete(sessionKey(sessionRef));
    this.state = {
      ...this.state,
      selectedWorkspaceId: sessionRef.workspaceId,
      selectedSessionId: sessionRef.sessionId,
      activeView: "threads",
      composerDraft: this.resolveComposerDraft(sessionRef.workspaceId, sessionRef.sessionId),
      composerDraftSyncSource: "selection",
      composerDraftSyncNonce: this.allocateComposerDraftSyncNonce(),
      composerAttachments: this.resolveComposerAttachments(
        sessionRef.workspaceId,
        sessionRef.sessionId,
      ),
      lastError: undefined,
      revision: this.state.revision + 1,
    };
    this.markSessionViewed(sessionRef);
    this.schedulePersistUiState();
    const snapshot = this.emit();
    if (this.sessionState.loadedTranscriptKeys.has(sessionKey(sessionRef))) {
      this.publishSelectedTranscript();
    }
    return snapshot;
  }

  private async hydrateSelectedSessionAfterSelection(
    sessionRef: SessionRef,
    selectionEpoch: number,
    options: { readonly markViewed?: boolean } = {},
  ): Promise<void> {
    const runtimeMissing = !this.runtimeByWorkspace.has(sessionRef.workspaceId);
    const [snapshot] = await Promise.all([
      this.ensureSessionReady(sessionRef),
      this.ensureComposerAttachmentsLoaded(sessionRef),
      runtimeMissing ? this.ensureRuntimeLoaded(sessionRef.workspaceId) : Promise.resolve(),
    ]);
    await waitOnTestHold(this.selectionHydrationHold);

    if (!this.isCurrentSelectionEpoch(sessionRef, selectionEpoch)) {
      return;
    }

    const runtimeByWorkspace = runtimeMissing
      ? await this.serializeRuntimeStateForCurrentWorkspaces()
      : undefined;
    if (!this.isCurrentSelectionEpoch(sessionRef, selectionEpoch)) {
      return;
    }

    this.clearSessionError(sessionRef);
    this.state = this.syncSelectedSessionHydrationState(
      this.state,
      sessionRef,
      snapshot,
      runtimeByWorkspace,
    );
    if (options.markViewed ?? true) {
      this.markSessionViewed(sessionRef);
    }
    this.schedulePersistUiState();
    this.emit();
    this.publishSelectedTranscriptFor(sessionRef);
  }

  private startSelectedSessionHydration(
    sessionRef: SessionRef | undefined,
    options: { readonly markViewed?: boolean } = {},
  ): void {
    if (!sessionRef) {
      return;
    }

    const selectionEpoch = ++this.selectionEpoch;
    void this.hydrateSelectedSessionAfterSelection(sessionRef, selectionEpoch, options).catch(
      (error: unknown) => {
        void this.handleSelectedSessionHydrationError(sessionRef, selectionEpoch, error).catch(
          (error: unknown) => {
            console.error("[app-store] handleSelectedSessionHydrationError failed", error);
          },
        );
      },
    );
  }

  private async handleSelectedSessionHydrationError(
    sessionRef: SessionRef,
    selectionEpoch: number,
    error: unknown,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    this.sessionState.sessionErrorsBySession.set(sessionKey(sessionRef), { message });
    if (this.isCurrentSelectionEpoch(sessionRef, selectionEpoch)) {
      await this.withError(error);
      return;
    }

    this.schedulePersistUiState();
  }

  private isCurrentSelectionEpoch(sessionRef: SessionRef, selectionEpoch: number): boolean {
    return (
      selectionEpoch === this.selectionEpoch &&
      this.state.selectedWorkspaceId === sessionRef.workspaceId &&
      this.state.selectedSessionId === sessionRef.sessionId
    );
  }

  private markSelectedSessionViewedIfVisible(): boolean {
    if (
      this.state.activeView !== "threads" ||
      !this.state.selectedWorkspaceId ||
      !this.state.selectedSessionId
    ) {
      return false;
    }

    const sessionRef = {
      workspaceId: this.state.selectedWorkspaceId,
      sessionId: this.state.selectedSessionId,
    } satisfies SessionRef;
    if (!isSessionVisibleInWindow(this.state, sessionRef, this.getWindow())) {
      return false;
    }
    if (this.restoredSelectedSessionKeysAwaitingSelection.has(sessionKey(sessionRef))) {
      return false;
    }

    return this.markSessionViewed(sessionRef);
  }

  private markSessionViewedIfActivelyViewed(sessionRef: SessionRef): boolean {
    const active = isSessionActivelyViewed(this.state, sessionRef, this.getWindow());
    if (!active) {
      return false;
    }

    return this.markSessionViewed(sessionRef);
  }

  private markSessionViewed(
    sessionRef: SessionRef,
    fallbackViewedAt = new Date().toISOString(),
  ): boolean {
    const key = sessionKey(sessionRef);
    const viewedAt = this.resolveViewedAt(sessionRef, fallbackViewedAt);
    const current = this.sessionState.lastViewedAtBySession.get(key);
    if (current && current >= viewedAt) {
      return false;
    }

    this.sessionState.lastViewedAtBySession.set(key, viewedAt);
    this.state = {
      ...this.state,
      workspaces: this.state.workspaces.map((w) =>
        w.id === sessionRef.workspaceId
          ? {
              ...w,
              sessions: w.sessions.map((s) =>
                s.id === sessionRef.sessionId
                  ? {
                      ...s,
                      lastViewedAt: viewedAt,
                      hasUnseenUpdate: false,
                    }
                  : s,
              ),
            }
          : w,
      ),
      lastViewedAtBySession: mapToRecord(this.sessionState.lastViewedAtBySession),
    };
    return true;
  }

  /** User-message inject only. Click, open, viewed, create, and focus must not call this. */
  recordUserMessageRecency(sessionRef: SessionRef, at = new Date().toISOString()): boolean {
    const key = sessionKey(sessionRef);
    const current = this.sessionState.lastInteractedAtBySession.get(key);
    if (current && current >= at) {
      return false;
    }

    this.sessionState.lastInteractedAtBySession.set(key, at);
    this.state = {
      ...this.state,
      workspaces: this.state.workspaces.map((workspace) =>
        workspace.id === sessionRef.workspaceId
          ? {
              ...workspace,
              sessions: workspace.sessions.map((session) =>
                session.id === sessionRef.sessionId
                  ? { ...session, lastInteractedAt: at }
                  : session,
              ),
            }
          : workspace,
      ),
      lastInteractedAtBySession: mapToRecord(this.sessionState.lastInteractedAtBySession),
    };
    this.schedulePersistUiState();
    return true;
  }

  private resolveViewedAt(sessionRef: SessionRef, fallbackViewedAt: string): string {
    const session = this.findSessionRecord(sessionRef);
    if (!session) {
      return fallbackViewedAt;
    }

    const activityAt = latestSessionActivityAt(
      session.updatedAt,
      this.sessionState.transcriptCache.get(sessionKey(sessionRef)) ?? [],
    );
    return activityAt > fallbackViewedAt ? activityAt : fallbackViewedAt;
  }

  private findSessionRecord(sessionRef: SessionRef) {
    return this.state.workspaces
      .find((workspace) => workspace.id === sessionRef.workspaceId)
      ?.sessions.find((session) => session.id === sessionRef.sessionId);
  }

  private clearSessionError(sessionRef: SessionRef): void {
    this.sessionState.sessionErrorsBySession.delete(sessionKey(sessionRef));
  }

  private resolveComposerDraft(
    selectedWorkspaceId: string,
    selectedSessionId: string,
    explicitDraft?: string,
  ): string {
    if (explicitDraft !== undefined) {
      if (selectedWorkspaceId && selectedSessionId) {
        const key = sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId });
        if (explicitDraft) {
          this.sessionState.composerDraftsBySession.set(key, explicitDraft);
        } else {
          this.sessionState.composerDraftsBySession.delete(key);
        }
      }
      return explicitDraft;
    }

    if (!selectedWorkspaceId || !selectedSessionId) {
      return "";
    }

    return (
      this.sessionState.composerDraftsBySession.get(
        sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }),
      ) ?? ""
    );
  }

  private resolveComposerDraftSync(
    selectedWorkspaceId: string,
    selectedSessionId: string,
    options: RefreshStateOptions,
  ): {
    readonly source: ComposerDraftSyncSource;
    readonly nonce: number;
  } {
    if (options.composerDraftSyncSource) {
      return {
        source: options.composerDraftSyncSource,
        nonce: this.allocateComposerDraftSyncNonce(),
      };
    }

    if (
      selectedWorkspaceId !== this.state.selectedWorkspaceId ||
      selectedSessionId !== this.state.selectedSessionId
    ) {
      return {
        source: "selection",
        nonce: this.allocateComposerDraftSyncNonce(),
      };
    }

    return {
      source: this.state.composerDraftSyncSource,
      nonce: this.state.composerDraftSyncNonce,
    };
  }

  setComposerDraftForSession(
    sessionRef: SessionRef,
    draft: string,
    source: "persist" | "command" | "extension-editor-text" | "queued-message-edit",
  ): void {
    const key = sessionKey(sessionRef);
    if (draft) {
      this.sessionState.composerDraftsBySession.set(key, draft);
    } else {
      this.sessionState.composerDraftsBySession.delete(key);
    }
    this.composerDraftSyncTarget = sessionRef;
    this.state = {
      ...this.state,
      composerDraft: this.isSelectedSession(sessionRef) ? draft : this.state.composerDraft,
      composerDraftSyncSource: source,
      composerDraftSyncNonce: this.allocateComposerDraftSyncNonce(),
    };
  }

  allocateComposerDraftSyncNonce(baseNonce = this.state.composerDraftSyncNonce): number {
    this.composerDraftProjectionNonce = Math.max(this.composerDraftProjectionNonce, baseNonce) + 1;
    return this.composerDraftProjectionNonce;
  }

  private resolveComposerAttachments(
    selectedWorkspaceId: string,
    selectedSessionId: string,
  ): readonly ComposerAttachment[] {
    if (!selectedWorkspaceId || !selectedSessionId) {
      return [];
    }

    return (
      this.sessionState.composerAttachmentsBySession
        .get(sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }))
        ?.map(cloneComposerAttachment) ?? []
    );
  }

  private resolveFailedMessages(
    selectedWorkspaceId: string,
    selectedSessionId: string,
  ): DesktopAppState["failedMessages"] {
    if (!selectedWorkspaceId || !selectedSessionId) return [];
    return failedMessagesOf(
      this.sessionState.unsentMessagesBySession,
      sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }),
    );
  }

  private resolveQueuedComposerMessages(
    selectedWorkspaceId: string,
    selectedSessionId: string,
  ): readonly QueuedComposerMessage[] {
    if (!selectedWorkspaceId || !selectedSessionId) {
      return [];
    }

    return (
      this.sessionState.queuedComposerMessagesBySession
        .get(sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }))
        ?.filter((message) => message.mode === "followUp" && !message.threadMessage)
        .map((message) => ({
          ...message,
          attachments: cloneComposerAttachments(message.attachments),
        })) ?? []
    );
  }

  private resolveEditingQueuedMessageId(
    selectedWorkspaceId: string,
    selectedSessionId: string,
  ): string | undefined {
    if (!selectedWorkspaceId || !selectedSessionId) {
      return undefined;
    }

    return this.sessionState.queuedComposerEditsBySession.get(
      sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }),
    )?.messageId;
  }

  private resolveOvertakenQueuedEdit(
    selectedWorkspaceId: string,
    selectedSessionId: string,
  ): DesktopAppState["overtakenQueuedEdit"] {
    if (!selectedWorkspaceId || !selectedSessionId) {
      return undefined;
    }

    const edit = this.sessionState.endedComposerEditsBySession.get(
      sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId }),
    );
    return edit?.overtaken
      ? {
          messageId: edit.messageId,
          queuedText: edit.queuedText,
          earlierDraft: edit.restoreDraft,
        }
      : undefined;
  }

  private resolveSelectedSessionError(
    selectedWorkspaceId: string,
    selectedSessionId: string,
    clearLastError?: boolean,
  ): SessionError | undefined {
    if (!selectedWorkspaceId || !selectedSessionId) {
      return undefined;
    }

    const key = sessionKey({ workspaceId: selectedWorkspaceId, sessionId: selectedSessionId });
    if (clearLastError) {
      this.sessionState.sessionErrorsBySession.delete(key);
      return undefined;
    }

    return this.sessionState.sessionErrorsBySession.get(key);
  }

  updateSessionConfig(sessionRef: SessionRef, config: SessionConfig | undefined): void {
    const key = sessionKey(sessionRef);
    if (config && Object.keys(config).length > 0) {
      this.sessionState.sessionConfigBySession.set(key, config);
    } else {
      this.sessionState.sessionConfigBySession.delete(key);
    }
    this.threadPauses.stopChanged(sessionRef);
  }

  private isStoppedForBilling(sessionRef: SessionRef): boolean {
    const config = this.sessionState.sessionConfigBySession.get(sessionKey(sessionRef));
    return config?.billingStop !== undefined;
  }

  private updateLastRunOutcome(snapshot: SessionSnapshot): void {
    const key = sessionKey(snapshot.ref);
    if (snapshot.lastRunOutcome) {
      this.sessionState.lastRunOutcomeBySession.set(key, snapshot.lastRunOutcome);
    } else {
      this.sessionState.lastRunOutcomeBySession.delete(key);
    }
  }

  private updateSessionUsage(
    sessionRef: SessionRef,
    usage: SessionUsageSnapshot | undefined,
  ): void {
    const key = sessionKey(sessionRef);
    if (usage) {
      this.sessionState.sessionUsageBySession.set(key, usage);
    } else {
      this.sessionState.sessionUsageBySession.delete(key);
    }
  }

  /** A delivered message leaves the queue in the step that puts it in the transcript. */
  private removeDeliveredQueuedMessage(sessionRef: SessionRef, messageId: string): void {
    const key = sessionKey(sessionRef);
    const queue = this.sessionState.queuedComposerMessagesBySession.get(key);
    if (!queue?.some((message) => message.id === messageId)) return;
    const next = queue.filter((message) => message.id !== messageId);
    if (next.length > 0) {
      this.sessionState.queuedComposerMessagesBySession.set(key, next);
    } else {
      this.sessionState.queuedComposerMessagesBySession.delete(key);
    }
    this.threadPauses.queueChanged(sessionRef);
  }

  updateQueuedComposerMessages(
    sessionRef: SessionRef,
    queuedMessages: readonly SessionQueuedMessage[] | undefined,
  ): void {
    const key = sessionKey(sessionRef);
    // The saved queue of a paused thread is not in the driver yet: its empty snapshot is not
    // the queue (see ensureSessionReady).
    if (this.threadPauses.holdsSavedQueue(sessionRef) && !queuedMessages?.length) return;
    const next = mergeQueuedComposerMessages(
      this.sessionState.queuedComposerMessagesBySession.get(key),
      queuedMessages,
    );
    if (next.length > 0) {
      this.sessionState.queuedComposerMessagesBySession.set(key, next);
    } else {
      this.sessionState.queuedComposerMessagesBySession.delete(key);
    }
    this.threadPauses.queueChanged(sessionRef);

    const editState = this.sessionState.queuedComposerEditsBySession.get(key);
    if (editState && !next.some((message) => message.id === editState.messageId)) {
      // Kept: a message that starts from an idle thread leaves the queue before its start event.
      this.sessionState.endedComposerEditsBySession.set(key, editState);
      this.sessionState.queuedComposerEditsBySession.delete(key);
    }
  }

  /**
   * A crash in a pausing or paused tree: the thread messages a Stop held in the dead process
   * join the front of the thread's queue, so they are saved and handed to the next process.
   */
  private keepHeldThreadMessagesQueued(sessionRef: SessionRef): void {
    if (!this.threadPauses.isPaused(sessionRef)) return;
    const key = sessionKey(sessionRef);
    const held = this.sessionState.heldThreadMessagesBySession.get(key) ?? [];
    if (held.length === 0) return;
    const queue = this.sessionState.queuedComposerMessagesBySession.get(key) ?? [];
    const queuedIds = new Set(
      queue.flatMap((entry) => (entry.threadMessage ? [entry.threadMessage.id] : [])),
    );
    const moved: QueuedComposerMessage[] = held
      .filter((entry) => !entry.threadMessage || !queuedIds.has(entry.threadMessage.id))
      .map((entry) => ({
        id: entry.id,
        mode: "steer" as const,
        text: entry.text,
        attachments: [],
        ...(entry.threadMessage ? { threadMessage: entry.threadMessage } : {}),
        ...(entry.literal ? { literal: true } : {}),
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      }));
    this.sessionState.queuedComposerMessagesBySession.set(key, [...moved, ...queue]);
    this.sessionState.heldThreadMessagesBySession.delete(key);
    this.threadPauses.queueChanged(sessionRef);
  }

  private updateHeldThreadMessages(
    sessionRef: SessionRef,
    held: readonly SessionQueuedMessage[] | undefined,
  ): void {
    const key = sessionKey(sessionRef);
    if (held && held.length > 0) {
      this.sessionState.heldThreadMessagesBySession.set(key, [...held]);
    } else {
      this.sessionState.heldThreadMessagesBySession.delete(key);
    }
    this.threadPauses.queueChanged(sessionRef);
  }

  getQueuedComposerMessages(sessionRef: SessionRef): readonly QueuedComposerMessage[] {
    return this.sessionState.queuedComposerMessagesBySession.get(sessionKey(sessionRef)) ?? [];
  }

  setQueuedComposerEditState(
    sessionRef: SessionRef,
    editState: QueuedComposerEditState | undefined,
  ): void {
    const key = sessionKey(sessionRef);
    if (editState) {
      this.sessionState.queuedComposerEditsBySession.set(key, editState);
    } else {
      this.sessionState.queuedComposerEditsBySession.delete(key);
    }
  }

  getQueuedComposerEditState(sessionRef: SessionRef): QueuedComposerEditState | undefined {
    return this.sessionState.queuedComposerEditsBySession.get(sessionKey(sessionRef));
  }

  private syncSelectedSessionHydrationState(
    state: DesktopAppState,
    sessionRef: SessionRef,
    snapshot?: SessionSnapshot,
    runtimeByWorkspace?: Record<string, RuntimeSnapshot>,
  ): DesktopAppState {
    const key = sessionKey(sessionRef);
    // No clone: the cache follows immutable-write discipline (every mutation
    // replaces the array), so this reference is a stable snapshot. Cloning the
    // whole transcript here cost O(thread) allocations per session state sync.
    const transcript = this.sessionState.transcriptCache.get(key) ?? [];
    const preview = previewFromTranscript(transcript);
    const lastViewedAt = this.sessionState.lastViewedAtBySession.get(key);
    const nextState = {
      ...state,
      ...(runtimeByWorkspace ? { runtimeByWorkspace } : {}),
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === sessionRef.workspaceId
          ? {
              ...workspace,
              sessions: workspace.sessions.map((session) => {
                if (session.id !== sessionRef.sessionId) {
                  return session;
                }

                return updateSessionRecord(session, {
                  snapshot:
                    snapshot || this.sessionState.sessionConfigBySession.has(key)
                      ? {
                          ...snapshot,
                          config:
                            this.sessionState.sessionConfigBySession.get(key) ?? snapshot?.config,
                        }
                      : undefined,
                  transcript,
                  preview,
                  status: this.sessionState.liveStatusOf(key),
                  runningSince: this.sessionState.runningSinceBySession.get(key),
                  lastViewedAt,
                });
              }),
            }
          : workspace,
      ),
      composerAttachments: this.resolveComposerAttachments(
        state.selectedWorkspaceId,
        state.selectedSessionId,
      ),
      lastError: undefined,
      revision: state.revision + 1,
    };

    return this.syncDerivedSessionState(nextState, sessionRef);
  }
  setPendingAutoTitle(
    sessionRef: SessionRef,
    pending: import("../conversation/session-state-map").PendingAutoTitle,
  ): void {
    this.clearPendingAutoTitle(sessionRef);
    this.sessionState.pendingAutoTitleBySession.set(sessionKey(sessionRef), pending);
  }

  getPendingAutoTitle(
    sessionRef: SessionRef,
  ): import("../conversation/session-state-map").PendingAutoTitle | undefined {
    return this.sessionState.pendingAutoTitleBySession.get(sessionKey(sessionRef));
  }

  clearPendingAutoTitle(sessionRef: SessionRef): void {
    const key = sessionKey(sessionRef);
    const pendingAutoTitle = this.sessionState.pendingAutoTitleBySession.get(key);
    if (!pendingAutoTitle) {
      return;
    }
    this.sessionState.pendingAutoTitleBySession.delete(key);
    pendingAutoTitle.cancel();
  }
}

/* ── Module-private free functions ───────────────────────── */

function updateRecordValue<T>(
  record: Readonly<Record<string, T>>,
  key: string,
  value: T | undefined,
): Readonly<Record<string, T>> {
  if (value === undefined) {
    if (!(key in record)) {
      return record;
    }

    const { [key]: _removed, ...rest } = record;
    return rest;
  }

  if (record[key] === value) {
    return record;
  }

  return {
    ...record,
    [key]: value,
  };
}

function applyModelSettingsSnapshot(
  runtime: RuntimeSnapshot,
  settings: ModelSettingsSnapshot,
): RuntimeSnapshot {
  return {
    ...runtime,
    settings: {
      ...runtime.settings,
      ...(settings.defaultProvider
        ? { defaultProvider: settings.defaultProvider }
        : { defaultProvider: undefined }),
      ...(settings.defaultModelId
        ? { defaultModelId: settings.defaultModelId }
        : { defaultModelId: undefined }),
      ...(settings.defaultThinkingLevel
        ? { defaultThinkingLevel: settings.defaultThinkingLevel }
        : { defaultThinkingLevel: undefined }),
      enabledModelPatterns: [...settings.enabledModelPatterns],
    },
  };
}

/**
 * Path to pi's global settings file, mirroring the runtime's own resolution
 * (`getAgentDir()/settings.json`). We resolve it locally rather than importing
 * the runtime's helper because `@earendil-works/pi-coding-agent` is ESM-only and
 * cannot be `require`d from the CJS Electron main bundle; the app store passes no
 * custom `agentDir`, so the default resolution here matches the driver's.
 */
/** `mtimeMs` of a file, or undefined if it does not exist / cannot be stat'd. */
async function statMtimeMs(path: string): Promise<number | undefined> {
  try {
    return (await stat(path)).mtimeMs;
  } catch {
    return undefined;
  }
}

/** Shows a path under the home directory as `~/…`, the way pi's docs and terminal name it. */
function withHomeAsTilde(path: string): string {
  const home = homedir();
  return path.startsWith(`${home}${sep}`) ? `~${path.slice(home.length)}` : path;
}

export function resolveGlobalSettingsPath(): string {
  const override = process.env.PI_CODING_AGENT_DIR;
  const agentDir = override
    ? override.startsWith("~")
      ? join(homedir(), override.slice(1))
      : override
    : join(homedir(), ".pi", "agent");
  return join(agentDir, "settings.json");
}

async function readProjectModelSettingsFile(
  workspacePath: string,
): Promise<Record<string, unknown>> {
  try {
    const raw = await readFile(join(workspacePath, ".pi", "settings.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function mergeModelSettingsSnapshot(
  globalSettings: ModelSettingsSnapshot,
  projectSettings: Record<string, unknown>,
): ModelSettingsSnapshot {
  const defaultProvider =
    typeof projectSettings.defaultProvider === "string"
      ? projectSettings.defaultProvider
      : globalSettings.defaultProvider;
  const defaultModelId =
    typeof projectSettings.defaultModel === "string"
      ? projectSettings.defaultModel
      : globalSettings.defaultModelId;
  const defaultThinkingLevel =
    typeof projectSettings.defaultThinkingLevel === "string"
      ? (projectSettings.defaultThinkingLevel as RuntimeSettingsSnapshot["defaultThinkingLevel"])
      : globalSettings.defaultThinkingLevel;

  return {
    enabledModelPatterns: Array.isArray(projectSettings.enabledModels)
      ? projectSettings.enabledModels.filter((value): value is string => typeof value === "string")
      : [...globalSettings.enabledModelPatterns],
    ...(defaultProvider ? { defaultProvider } : {}),
    ...(defaultModelId ? { defaultModelId } : {}),
    ...(defaultThinkingLevel ? { defaultThinkingLevel } : {}),
  };
}

function hasStoredModelSettings(
  settings: ModelSettingsSnapshot | undefined,
): settings is ModelSettingsSnapshot {
  return Boolean(
    settings &&
    (settings.enabledModelPatterns.length > 0 ||
      settings.defaultProvider ||
      settings.defaultModelId ||
      settings.defaultThinkingLevel),
  );
}

function modelSettingsEqual(left: ModelSettingsSnapshot, right: ModelSettingsSnapshot): boolean {
  return (
    left.defaultProvider === right.defaultProvider &&
    left.defaultModelId === right.defaultModelId &&
    left.defaultThinkingLevel === right.defaultThinkingLevel &&
    samePatterns(left.enabledModelPatterns, right.enabledModelPatterns)
  );
}

function samePatterns(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((pattern, index) => pattern === right[index]);
}

function mergeEnabledModelPatterns(
  existingPatterns: readonly string[],
  providerPatterns: readonly string[],
): readonly string[] {
  const merged = [...existingPatterns];
  const seen = new Set(existingPatterns);
  for (const pattern of providerPatterns) {
    if (seen.has(pattern)) {
      continue;
    }
    seen.add(pattern);
    merged.push(pattern);
  }
  return merged;
}

function reconcilePinnedSessionOrder(
  pinnedAtBySession: ReadonlyMap<string, string>,
  preferredOrder: readonly string[],
): readonly string[] {
  const pinnedKeys = new Set(pinnedAtBySession.keys());
  const ordered = [...new Set(preferredOrder)].filter((key) => pinnedKeys.has(key));
  const seen = new Set(ordered);
  const missing = [...pinnedAtBySession.keys()]
    .filter((key) => !seen.has(key))
    .sort((left, right) => {
      const leftPinnedAt = pinnedAtBySession.get(left) ?? "";
      const rightPinnedAt = pinnedAtBySession.get(right) ?? "";
      return rightPinnedAt.localeCompare(leftPinnedAt);
    });
  return [...ordered, ...missing];
}

function formatCapabilityLabel(capability: string): string {
  switch (capability) {
    case "custom":
      return "custom UI";
    case "onTerminalInput":
      return "terminal input";
    case "setEditorComponent":
      return "custom editor UI";
    case "setFooter":
      return "footer UI";
    case "setHeader":
      return "header UI";
    default:
      return capability.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  }
}

function resolveSelectedWorkspaceIdFromCatalog(
  preferredWorkspaceId: string,
  workspaces: readonly { workspaceId: string }[],
): string {
  if (preferredWorkspaceId && workspaces.some((w) => w.workspaceId === preferredWorkspaceId)) {
    return preferredWorkspaceId;
  }
  return workspaces[0]?.workspaceId ?? "";
}

/** The child store wins for an id found in both places. Newest first by `createdAt`, then `id`. */
function mergeOrchestrationChildren(
  stored: readonly OrchestrationChildThread[],
  legacy: readonly OrchestrationChildThread[] | undefined,
): OrchestrationChildThread[] {
  const storedIds = new Set(stored.map((child) => child.id));
  return [...stored, ...(legacy ?? []).filter((child) => !storedIds.has(child.id))].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );
}

function nonEmptyRecord<V>(record: Record<string, V>): Record<string, V> | undefined {
  return Object.keys(record).length > 0 ? record : undefined;
}
