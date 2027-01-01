import type { BillingType } from "@pi-gui/session-driver/billing";
import { applyTranscriptPatch } from "./client-core";
import type { MergeQueueLaneView, MergeQueueMergedRecord } from "./merge-queue";
import type { WorkflowView } from "./workflows";
import type { LeadDecisionSettings } from "./lead-decisions";
import type { WorkerRole } from "./task-threads";
import type {
  ExtensionFlagValues,
  HostUiRequest,
  SessionConfig,
  SessionUsageSnapshot,
} from "@pi-gui/session-driver";
import type {
  ModelSettingsSnapshot,
  RuntimeCommandRecord,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import type { SessionSchemaInfo, ThreadMessageDetails } from "@pi-gui/session-driver";
import type { PullRequestRecord } from "./pull-requests";
export type { SessionSchemaInfo } from "@pi-gui/session-driver";
export type SessionStatus = "idle" | "running" | "failed";
export type { SessionRole, TimelineToolCall, TranscriptMessage } from "./timeline-types";
import type { TranscriptMessage } from "./timeline-types";
import type { ScheduledTaskRecord } from "./scheduled-tasks";
import type { ScriptRunRecord } from "./project-runs";
import type { ProviderLimitStatus } from "./limit-status";
import type { ThreadStartRecord } from "./thread-start";
import { EMPTY_TASK_STORAGE, type TaskStorageView } from "./task-storage";
export type {
  CreateScheduledTaskInput,
  ScheduledTaskFilter,
  ScheduledTaskRecord,
  ScheduledTaskSchedule,
  ScheduledTaskStatus,
  ScheduledTaskTarget,
  UpdateScheduledTaskInput,
} from "./scheduled-tasks";

export type AppView =
  | "threads"
  | "run"
  | "thread-start"
  | "new-thread"
  | "new-project"
  | "scheduled"
  | "backlog"
  | "skills"
  | "extensions"
  | "settings";
export type WorkspaceKind = "primary" | "worktree";
export type WorktreeStatus = "ready" | "missing" | "error";
export type NewThreadEnvironment = "local" | "worktree";
export type ThemeMode = "system" | "light" | "dark";
export const themePresetIds = [
  "default",
  "catppuccin",
  "tokyo-night",
  "nord",
  "dracula",
  "gruvbox",
  "github",
  "vscode",
] as const;
export type ThemePresetId = (typeof themePresetIds)[number];
export type ModelSettingsScopeMode = "app-global" | "per-repo";
export type ThreadGrouping = "time" | "workspace";

export function isThreadGrouping(value: unknown): value is ThreadGrouping {
  return value === "time" || value === "workspace";
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

export function isThemePresetId(value: unknown): value is ThemePresetId {
  return typeof value === "string" && themePresetIds.includes(value as ThemePresetId);
}
export type ComposerDraftSyncSource =
  | "state"
  | "selection"
  | "pending-selection"
  | "persist"
  | "remote-persist"
  | "command"
  | "extension-editor-text"
  | "queued-message-edit";

export interface NotificationPreferences {
  readonly backgroundFailure: boolean;
  readonly attentionNeeded: boolean;
}

export interface TurnSlotSettings {
  readonly capEnabled: boolean;
  readonly cap: number;
  readonly loadPauseEnabled: boolean;
  readonly pauseAbove: number;
  readonly resumeBelow: number;
  readonly resumeAfterSeconds: number;
  readonly loadFloor: number;
  readonly diskPauseEnabled: boolean;
  readonly diskLowGb: number;
  readonly diskCriticalGb: number;
}

export const DEFAULT_TURN_SLOT_SETTINGS: TurnSlotSettings = {
  capEnabled: true,
  cap: 5,
  loadPauseEnabled: false,
  pauseAbove: 2.0,
  resumeBelow: 1.5,
  resumeAfterSeconds: 60,
  loadFloor: 1,
  diskPauseEnabled: true,
  diskLowGb: 50,
  diskCriticalGb: 10,
};

/** Returns the reason the settings cannot be saved, or undefined when they are valid. */
export function validateTurnSlotSettings(value: TurnSlotSettings): string | undefined {
  if (!Number.isInteger(value.cap) || value.cap < 1 || value.cap > 50) {
    return "Turns at once must be a whole number from 1 to 50";
  }
  if (!Number.isFinite(value.pauseAbove) || value.pauseAbove < 0.1 || value.pauseAbove > 100) {
    return "Pause above must be from 0.1 to 100";
  }
  if (!Number.isFinite(value.resumeBelow) || value.resumeBelow < 0.1 || value.resumeBelow > 100) {
    return "Resume below must be from 0.1 to 100";
  }
  if (value.resumeBelow >= value.pauseAbove) {
    return "Resume below must be lower than Pause above";
  }
  if (
    !Number.isInteger(value.resumeAfterSeconds) ||
    value.resumeAfterSeconds < 0 ||
    value.resumeAfterSeconds > 3600
  ) {
    return "Resume after must be a whole number of seconds from 0 to 3600";
  }
  if (!Number.isInteger(value.loadFloor) || value.loadFloor < 1 || value.loadFloor > 50) {
    return "Always allow at least must be a whole number from 1 to 50";
  }
  if (!Number.isInteger(value.diskLowGb) || value.diskLowGb < 1 || value.diskLowGb > 10000) {
    return "Low disk space below must be a whole number of GB from 1 to 10000";
  }
  if (
    !Number.isInteger(value.diskCriticalGb) ||
    value.diskCriticalGb < 1 ||
    value.diskCriticalGb > 10000
  ) {
    return "Disk almost full below must be a whole number of GB from 1 to 10000";
  }
  if (value.diskCriticalGb >= value.diskLowGb) {
    return "Disk almost full below must be lower than Low disk space below";
  }
  return undefined;
}

export interface ComposerImageAttachment {
  readonly id: string;
  readonly kind: "image";
  readonly name: string;
  readonly mimeType: string;
  readonly data: string;
}

export interface ComposerFileAttachment {
  readonly id: string;
  readonly kind: "file";
  readonly name: string;
  readonly mimeType: string;
  readonly fsPath: string;
  readonly sizeBytes?: number;
}

export type ComposerAttachment = ComposerImageAttachment | ComposerFileAttachment;

export type QueuedComposerMessageMode = "steer" | "followUp";

/** A message the user sent from the window that was not sent. */
export interface FailedComposerMessage {
  readonly id: string;
  readonly text: string;
  readonly reason: string;
  readonly attachments: readonly ComposerAttachment[];
  /** Some of its attachments are gone, so it offers no Retry. */
  readonly lost?: true;
}

export interface QueuedComposerMessage {
  readonly id: string;
  readonly mode: QueuedComposerMessageMode;
  readonly text: string;
  readonly attachments: readonly ComposerAttachment[];
  /** Set when another thread sent this message; the queue shows it as a thread message. */
  readonly threadMessage?: ThreadMessageDetails;
  /** The user's own card text: never a shell command or an extension command. */
  readonly literal?: boolean;
  /** Set when the paired phone sent this message. */
  readonly sentFrom?: "phone";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TaskProgressView {
  /** The full line, as in the task thread's status line. */
  readonly line: string;
  /** Short form without the stage, for the sidebar row. */
  readonly short: string;
  /** Short form with the stage, for the epic panel row. */
  readonly stageShort: string;
  /** The loop text; set only while the loop signal is on. */
  readonly loop?: string;
  /** The task's disk space, for example "38 GB"; set only for a task that takes a lot of space. */
  readonly disk?: string;
}

export interface ThreadActivity {
  readonly text: string;
  readonly source: "output" | "summary";
}

export interface SessionRecord {
  readonly id: string;
  readonly title: string;
  readonly updatedAt: string;
  readonly pinnedAt?: string;
  readonly lastViewedAt?: string;
  readonly lastInteractedAt?: string;
  readonly archivedAt?: string;
  /** Set while the thread is being archived or waits for its run to end before it is archived. Thread lists leave it out. */
  readonly archivePending?: true;
  /** Absent means unknown; empty means none. */
  readonly pullRequests?: readonly PullRequestRecord[];
  readonly preview: string;
  readonly status: SessionStatus;
  readonly runningSince?: string;
  readonly hasUnseenUpdate: boolean;
  readonly config?: SessionConfig;
  /** Provider saved in the session file, for a session whose live config is not known yet. */
  readonly modelProvider?: string;
  /** Set while the pi runtime process of the thread's family is not ready; see RuntimeStatus. */
  readonly runtimeStatus?: RuntimeStatus;
  /** Set while an agent start for this thread waits at the turn gate. */
  readonly turnWait?: "slot" | "load" | "disk-low" | "disk-critical";
  /** Set on a lead thread whose task has facts to show. */
  readonly taskProgress?: TaskProgressView;
  /** One-line "what the agent is doing" text for the sidebar; not saved. */
  readonly activity?: ThreadActivity;
  /** Set on the lead of a task that the silence watch reports as stalled. */
  readonly stalled?: true;
  /** Set on a thread of a pausing or paused tree; `root` names the top-level thread, on any other. */
  readonly pause?: {
    readonly state: "pausing" | "paused";
    /** Set only for a tree the disk pause paused; "disk-cleared" once the level is no longer critical. */
    readonly cause?: "disk" | "disk-cleared";
    readonly root?: {
      readonly workspaceId: string;
      readonly sessionId: string;
      readonly title: string;
    };
  };
  /** Set on a top-level thread whose tree has running work and is not paused: Pause shows. */
  readonly pauseAvailable?: true;
  /** Set on a thread that is not top-level (`isTopLevel` in thread-pause/pause-tree.ts): no Stop. */
  readonly subThread?: true;
}

/**
 * What the thread view shows while its family's runtime process cannot answer:
 * starting, restarting after a crash or restart, busy (blocked), or crash-looping.
 */
export type RuntimeStatus =
  "starting" | "restarting" | "stoppedUnexpectedly" | "busy" | "crashLoop";

export type OrchestrationChildThreadStatus =
  "queued" | "running" | "waiting" | "complete" | "failed";
export type OrchestrationSupervisionGate = "continue" | "stop" | "wake";
export type OrchestrationSupervisionStatus = "monitoring" | "attention" | "stopped";
export type OrchestrationEvidenceKind =
  | "worker_report"
  | "orchestrator_acceptance"
  | "orchestrator_observation"
  | "orchestrator_action"
  | "command"
  | "review_finding"
  | "blocker";
export type OrchestrationEvidenceSource =
  | "worker-reported"
  | "orchestrator-accepted"
  | "orchestrator-observed"
  | "orchestrator-action"
  | "command"
  | "review"
  | "blocker";
export type OrchestrationEvidenceStatus =
  "reported" | "accepted" | "running" | "passed" | "failed" | "blocked";

export interface OrchestrationEvidenceGitRef {
  readonly workspaceId: string;
  readonly branchName?: string;
  readonly headSha?: string;
}

export interface OrchestrationEvidenceRecord {
  readonly id: string;
  readonly childThreadId: string;
  readonly kind: OrchestrationEvidenceKind;
  readonly source: OrchestrationEvidenceSource;
  readonly status: OrchestrationEvidenceStatus;
  readonly title: string;
  readonly detail?: string;
  readonly command?: string;
  readonly toolName?: string;
  readonly severity?: "P0" | "P1" | "P2" | "P3";
  readonly parentSessionId?: string;
  readonly childSessionId?: string;
  readonly git?: OrchestrationEvidenceGitRef;
  readonly createdAt: string;
  readonly updatedAt?: string;
}

export interface OrchestrationSupervisionLoop {
  readonly id: string;
  readonly status: OrchestrationSupervisionStatus;
  readonly gate: OrchestrationSupervisionGate;
  readonly intervalMs: number;
  readonly iterationCount: number;
  readonly lastCheckedAt: string;
  readonly nextRunAt?: string;
  readonly reason: string;
  readonly lastChildStatus: OrchestrationChildThreadStatus;
  readonly stoppedAt?: string;
}

export interface OrchestrationChildTranscriptMessage {
  readonly id: string;
  readonly role: "parent" | "child" | "system";
  readonly text: string;
  readonly createdAt: string;
}

export interface OrchestrationChildThread {
  readonly id: string;
  readonly sourceToolCallId?: string;
  readonly parentWorkspaceId: string;
  readonly parentSessionId: string;
  readonly childWorkspaceId: string;
  readonly childSessionId: string;
  readonly title: string;
  readonly goal: string;
  readonly status: OrchestrationChildThreadStatus;
  readonly latestTranscript: string;
  readonly transcript: readonly OrchestrationChildTranscriptMessage[];
  readonly evidence: readonly OrchestrationEvidenceRecord[];
  readonly supervisionLoop?: OrchestrationSupervisionLoop;
  /**
   * Set while the parent is owed a notice for a run it started in this child. `runSeen` turns
   * true once the child is seen running, so a stale idle event is not read as the run's end.
   */
  readonly noticeDue?: {
    /** The parent request this marker belongs to; a newer request gets a new id. */
    readonly id: string;
    readonly requestedAt: string;
    readonly runSeen: boolean;
  };
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * One parent/child link as the window draws it: ids, title and status only, never the
 * child's goal, transcript or evidence. Main derives these from orchestrationChildren.
 */
export interface ChildThreadLink {
  readonly id: string;
  readonly parentWorkspaceId: string;
  readonly parentSessionId: string;
  readonly childWorkspaceId: string;
  readonly childSessionId: string;
  readonly title: string;
  readonly status: OrchestrationChildThreadStatus;
  /** Set only for a child whose brief names a worker role; main fills it. */
  readonly role?: WorkerRole;
}

/** Derives the links, returning `previous` when nothing the window draws has changed. */
export function childThreadLinksOf(
  children: readonly OrchestrationChildThread[],
  previous: readonly ChildThreadLink[],
  roleOf: (child: OrchestrationChildThread) => WorkerRole | undefined,
): readonly ChildThreadLink[] {
  const same =
    children.length === previous.length &&
    children.every((child, index) => {
      const link = previous[index]!;
      return (
        link.id === child.id &&
        link.parentWorkspaceId === child.parentWorkspaceId &&
        link.parentSessionId === child.parentSessionId &&
        link.childWorkspaceId === child.childWorkspaceId &&
        link.childSessionId === child.childSessionId &&
        link.title === child.title &&
        link.status === child.status &&
        link.role === roleOf(child)
      );
    });
  if (same) return previous;
  return children.map((child) => {
    const role = roleOf(child);
    return {
      id: child.id,
      parentWorkspaceId: child.parentWorkspaceId,
      parentSessionId: child.parentSessionId,
      childWorkspaceId: child.childWorkspaceId,
      childSessionId: child.childSessionId,
      title: child.title,
      status: child.status,
      ...(role ? { role } : {}),
    };
  });
}

export interface SendChildThreadFollowUpInput {
  readonly childThreadId: string;
  readonly text: string;
}

export interface SetChildSupervisionLoopInput {
  readonly childThreadId: string;
  readonly gate: Extract<OrchestrationSupervisionGate, "continue" | "stop">;
}

export interface SelectedTranscriptRecord {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly transcript: readonly TranscriptMessage[];
  // Session-file schema-version skew, when known. `writtenByNewerRuntime` drives the version-skew
  // notice; undefined until the (async, static-per-session) header read resolves.
  readonly schemaInfo?: SessionSchemaInfo;
}

// What changed since the transcript last sent to a window: `deleteCount` rows at `start` were
// replaced by `rows`. Sending this instead of a tens-of-MB transcript keeps both processes free.
// `baseLength` is the length of that last-sent transcript. A window holding a transcript of
// another length asks for the whole transcript instead; this catches a lost or misapplied patch
// that changed the length, not one that replaced rows and kept it.
export interface SelectedTranscriptPatch {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly baseLength: number;
  readonly start: number;
  readonly deleteCount: number;
  readonly rows: readonly TranscriptMessage[];
}

// Rows are replaced, never edited in place, so identity finds the changed range.
// Undefined when only a whole record can describe the change.
export function selectedTranscriptPatch(
  previous: SelectedTranscriptRecord,
  next: SelectedTranscriptRecord,
): SelectedTranscriptPatch | undefined {
  if (
    previous.workspaceId !== next.workspaceId ||
    previous.sessionId !== next.sessionId ||
    previous.schemaInfo !== next.schemaInfo
  ) {
    return undefined;
  }
  const before = previous.transcript;
  const after = next.transcript;
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before[start] === after[start]) {
    start += 1;
  }
  let end = 0;
  while (
    end < shorter - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end += 1;
  }
  return {
    workspaceId: next.workspaceId,
    sessionId: next.sessionId,
    baseLength: before.length,
    start,
    deleteCount: before.length - start - end,
    rows: after.slice(start, after.length - end),
  };
}

// Undefined when the patch does not fit this record, so the window must pull the whole transcript.
export function applySelectedTranscriptPatch(
  record: SelectedTranscriptRecord | null,
  patch: SelectedTranscriptPatch,
): SelectedTranscriptRecord | undefined {
  return applyTranscriptPatch(record, patch);
}

export interface WorktreeRecord {
  readonly id: string;
  readonly rootWorkspaceId: string;
  readonly linkedWorkspaceId?: string;
  readonly name: string;
  readonly path: string;
  readonly status: WorktreeStatus;
  readonly branchName?: string;
  readonly updatedAt: string;
}

export interface SessionExtensionStatusRecord {
  readonly key: string;
  readonly text: string;
}

export interface SessionExtensionWidgetRecord {
  readonly key: string;
  readonly lines: readonly string[];
  readonly placement: "aboveComposer" | "belowComposer";
}

export type SessionExtensionDialogRecord = Extract<
  HostUiRequest,
  { readonly kind: "confirm" | "select" | "input" | "editor" }
>;

export interface SessionExtensionNoticeRecord {
  readonly id: string;
  readonly level: "info" | "warning" | "error";
  readonly message: string;
  readonly createdAt: string;
}

export interface SessionExtensionUiStateRecord {
  readonly instanceId: string;
  readonly statuses: readonly SessionExtensionStatusRecord[];
  readonly widgets: readonly SessionExtensionWidgetRecord[];
  readonly pendingDialogs: readonly SessionExtensionDialogRecord[];
  /** `ctx.ui.notify` toasts, newest last. Main caps and expires them; the renderer only draws them. */
  readonly notices: readonly SessionExtensionNoticeRecord[];
  readonly title?: string;
  readonly editorText?: string;
}

/**
 * One session's extension UI, sent on its own when only its status, widgets or title changed.
 * `revision` comes from the same counter as full state pushes, so a stale one is dropped.
 */
export interface SessionExtensionUiUpdate {
  readonly sessionKey: string;
  readonly ui: SessionExtensionUiStateRecord;
  readonly revision: number;
}

export type ExtensionCommandCompatibilityStatus = "supported" | "terminal-only";

export interface ExtensionCommandCompatibilityRecord {
  readonly commandName: string;
  readonly extensionPath: string;
  readonly status: ExtensionCommandCompatibilityStatus;
  readonly message: string;
  readonly capability: string;
  readonly updatedAt: string;
}

export interface WorkspaceRecord {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly lastOpenedAt: string;
  /** App-owned URL of the project's icon; a linked worktree carries its root project's. */
  readonly iconUrl?: string;
  readonly kind: WorkspaceKind;
  readonly isGitRepository: boolean;
  /** The folder has `openspec/config.yaml`, so its worktree threads can run under the task lifecycle. */
  readonly usesOpenSpec: boolean;
  /** A linked worktree whose threads run no lifecycle. */
  readonly freeform?: true;
  readonly rootWorkspaceId?: string;
  readonly branchName?: string;
  /** The worktree was removed after its owner thread was archived; its threads are read-only. */
  readonly worktreeRemoved?: true;
  /** Counts changes of the lifecycle task state file of this folder; readers refresh on it. */
  readonly taskStateRevision?: number;
  readonly sessions: readonly SessionRecord[];
}

export interface NewProjectTarget {
  readonly path: string;
  readonly blocked: boolean;
}

export interface CreateProjectInput {
  readonly baseFolder: string;
  readonly name: string;
  readonly description: string;
}

export type StartThreadInput = {
  readonly rootWorkspaceId: string;
  readonly environment: NewThreadEnvironment;
  readonly prompt?: string;
  readonly attachments?: readonly ComposerAttachment[];
  readonly provider?: string;
  readonly modelId?: string;
  /** The picked billing type; unset leaves the default rule to the first send. */
  readonly billing?: BillingType;
  readonly thinkingLevel?: string;
  /**
   * The flag values chosen for this thread, `false` and empty strings included so
   * they are remembered as the workspace's next defaults. Main checks them against
   * the flags the workspace's extensions registered before pi sees them.
   */
  readonly extensionFlags?: ExtensionFlagValues;
  /** Marks the new worktree Freeform, so its threads run no lifecycle. */
  readonly freeform?: boolean;
};

export type ForkThreadPosition = "before" | "at" | "after";

export type ForkThreadInput = {
  readonly sourceWorkspaceId: string;
  readonly sourceSessionId: string;
  /** Root workspace used as the base when forking into a new worktree. */
  readonly rootWorkspaceId: string;
  /** "local" forks into the source workspace; "worktree" creates a new worktree. */
  readonly environment: NewThreadEnvironment;
  /** ID of the rendered transcript message selected as the fork point, when it maps to a session entry. */
  readonly sourceMessageId?: string;
  /** 0-based index of the rendered transcript message selected as the fork point. */
  readonly sourceMessageIndex?: number;
  /** 0-based rendered user-message index kept as a fallback for older callers. */
  readonly userMessageIndex?: number;
  readonly position?: ForkThreadPosition;
};

export interface RemoveWorktreeInput {
  readonly workspaceId: string;
  readonly worktreeId: string;
}

export interface StartupDiagnostic {
  readonly scope: "application" | "workspace";
  readonly message: string;
  readonly workspacePath?: string;
}

/** The relay phone access uses until the user saves another. */
export const DEFAULT_REMOTE_RELAY_URL = "wss://pi-relay.kirsteins.me";

export type PhoneAccessStatus =
  | "off"
  | "connecting"
  | "connected"
  | "outdated"
  | "reconnecting"
  | "unreachable"
  | "unreadable"
  | "stopped";

/** The paired phone. Times are milliseconds since 1970. */
export interface PairedPhoneState {
  readonly key: string;
  readonly name?: string;
  readonly pairedAt: number;
  readonly lastSeen: number;
  readonly connected: boolean;
}

/** A phone that paired and waits for the user to allow it. */
export interface AwaitingPhoneState {
  readonly key: string;
  readonly name?: string;
}

export interface PhoneAccessState {
  readonly enabled: boolean;
  readonly status: PhoneAccessStatus;
  readonly relayUrl: string;
  /** Present only while the bridge runs. */
  readonly phone?: PairedPhoneState;
  readonly awaiting?: AwaitingPhoneState;
}

/** A pairing code for one window; it is never part of the state push. */
export interface PhonePairingCode {
  readonly payload: string;
  readonly expiresAt: number;
  /** The code's phone id; pass it to cancelPhonePairing. */
  readonly id: string;
}

/** One server a thread's run waits for on its MCP card. */
export interface DesktopMcpWait {
  /** `mcp-wait:<uuid>`, made when the thread starts to wait for this server. */
  readonly id: string;
  readonly server: string;
  readonly state: "needs-sign-in" | "starting" | "sign-in-open" | "on-mac" | "failed" | "checking";
  readonly error?: string;
  /** Only in state `sign-in-open`. */
  readonly signIn?: { readonly url: string; readonly redirect: string };
}

export interface DesktopAppState {
  readonly workspaces: readonly WorkspaceRecord[];
  readonly worktreesByWorkspace: Readonly<Record<string, readonly WorktreeRecord[]>>;
  readonly selectedWorkspaceId: string;
  readonly selectedSessionId: string;
  readonly activeView: AppView;
  readonly composerDraft: string;
  readonly composerDraftSyncSource: ComposerDraftSyncSource;
  readonly composerDraftSyncNonce: number;
  readonly composerAttachments: readonly ComposerAttachment[];
  readonly queuedComposerMessages: readonly QueuedComposerMessage[];
  /** Messages pi took from the queue that the selected transcript may not show yet. */
  readonly startedQueuedMessages?: readonly QueuedComposerMessage[];
  /** The selected thread's messages that were not sent, oldest first. */
  readonly failedMessages: readonly FailedComposerMessage[];
  readonly editingQueuedMessageId?: string;
  /** The last edit of the selected thread that a delivery overtook. */
  readonly overtakenQueuedEdit?: {
    readonly messageId: string;
    readonly queuedText: string;
    readonly earlierDraft: string;
  };
  readonly runtimeByWorkspace: Readonly<Record<string, RuntimeSnapshot>>;
  readonly sessionCommandsBySession: Readonly<Record<string, readonly RuntimeCommandRecord[]>>;
  /** Context, cache and usage for open sessions; absent until pi reports it. */
  readonly sessionUsageBySession: Readonly<Record<string, SessionUsageSnapshot>>;
  readonly sessionExtensionUiBySession: Readonly<Record<string, SessionExtensionUiStateRecord>>;
  readonly extensionCommandCompatibilityByWorkspace: Readonly<
    Record<string, readonly ExtensionCommandCompatibilityRecord[]>
  >;
  /** Flag values last chosen for a new thread in each root workspace: the next thread's defaults. */
  readonly extensionFlagsByWorkspace: Readonly<Record<string, ExtensionFlagValues>>;
  /** Flag values each thread's pi session started with (only the ones pi receives). */
  readonly extensionFlagsBySession: Readonly<Record<string, ExtensionFlagValues>>;
  /**
   * Main's full child records, transcripts included. Window state pushes leave this
   * empty; the window reads childThreadLinks instead.
   */
  readonly orchestrationChildren: readonly OrchestrationChildThread[];
  readonly childThreadLinks: readonly ChildThreadLink[];
  readonly scheduledTasks: readonly ScheduledTaskRecord[];
  /** Script runs of every project, archived ones included. */
  readonly scriptRuns: readonly ScriptRunRecord[];
  /** The run the run view shows; empty when none. */
  readonly selectedRunId: string;
  /** Threads being set up, newest first. In memory only. */
  readonly threadStarts: readonly ThreadStartRecord[];
  /** The starting thread the thread-start view shows; empty when none. */
  readonly selectedStartId: string;
  readonly workflows: readonly WorkflowView[];
  /** The local merge queue, one lane per repository and base branch. */
  readonly mergeQueue: readonly MergeQueueLaneView[];
  /** The last merges that went through the merge queue, newest first. */
  readonly mergeQueueMerged: readonly MergeQueueMergedRecord[];
  /** Running totals of the worktrees pi-gui made with a thread and removed after archive. */
  readonly worktreeTotals: { readonly created: number; readonly removed: number };
  /** The disk space each open task takes, for Settings. */
  readonly taskStorage: TaskStorageView;
  readonly notificationPreferences: NotificationPreferences;
  /** App-wide provider limit status, in memory only. */
  readonly providerLimits: readonly ProviderLimitStatus[];
  readonly turnSlotSettings: TurnSlotSettings;
  readonly integratedTerminalShell: string;
  /** Base folder of the last project made with New project; empty before the first. */
  readonly newProjectBaseFolder: string;
  readonly lastViewedAtBySession: Readonly<Record<string, string>>;
  readonly lastInteractedAtBySession: Readonly<Record<string, string>>;
  readonly pinnedAtBySession: Readonly<Record<string, string>>;
  /** The MCP servers each thread's run waits for; a thread that waits for none has no key. */
  readonly mcpWaitsBySession: Readonly<Record<string, readonly DesktopMcpWait[]>>;
  readonly pinnedSessionOrder: readonly string[];
  readonly workspaceOrder: readonly string[];
  readonly modelSettingsScopeMode: ModelSettingsScopeMode;
  readonly globalModelSettings: ModelSettingsSnapshot;
  readonly themeMode: ThemeMode;
  readonly themePresetId: ThemePresetId;
  readonly sidebarCollapsed: boolean;
  readonly threadGrouping: ThreadGrouping;
  /** Folder groups the user collapsed in the sidebar, by workspace id. */
  readonly collapsedWorkspaceIds: readonly string[];
  readonly enableTransparency: boolean;
  /** Quick answers on sidebar rows and phone notifications. Experimental, off by default. */
  readonly quickAnswers: boolean;
  /** Lead decision defaults per project and pins per thread; see `resolveDecisions`. */
  readonly leadDecisions: LeadDecisionSettings;
  /** Set only on macOS, where Settings shows the Phone access row. */
  readonly phoneAccess?: PhoneAccessState;
  readonly startupDiagnostics: readonly StartupDiagnostic[];
  /** Set while the workspace runtime, which Settings reads from, is not ready. */
  readonly workspaceRuntimeStatus?: "starting" | "restarting";
  /** Paused top-level threads, for the sidebar's "N paused threads". */
  readonly pausedThreadCount: number;
  /** A top-level tree runs and is not paused: the sidebar offers Pause all. */
  readonly pauseAllAvailable: boolean;
  /** Set while quit waits for running threads to finish their step. */
  readonly quitWait?: { readonly threads: number };
  /** Set only while the disk level is low or critical. */
  readonly diskSpace?: {
    readonly level: "low" | "critical";
    readonly freeBytes: number;
    readonly resumeAtGb: number;
  };
  readonly revision: number;
  readonly lastError?: string;
  /** True only in the window whose own request reported lastError; that window's action helper shows it inline. */
  readonly lastErrorShownInline?: boolean;
  /** Set only on the answer to the request whose own work failed; never stored or pushed. */
  readonly actionError?: string;
  /** Set only on the answer to a composer send whose message was not taken; never stored or pushed. */
  readonly sendError?: string;
}

export interface CreateSessionInput {
  readonly workspaceId: string;
  readonly title?: string;
}

export interface WorkspaceSessionTarget {
  readonly workspaceId: string;
  readonly sessionId: string;
}

export function createEmptyDesktopAppState(): DesktopAppState {
  return {
    workspaces: [],
    worktreesByWorkspace: {},
    selectedWorkspaceId: "",
    selectedSessionId: "",
    activeView: "threads",
    composerDraft: "",
    composerDraftSyncSource: "state",
    composerDraftSyncNonce: 0,
    composerAttachments: [],
    queuedComposerMessages: [],
    failedMessages: [],
    runtimeByWorkspace: {},
    sessionCommandsBySession: {},
    sessionUsageBySession: {},
    sessionExtensionUiBySession: {},
    extensionCommandCompatibilityByWorkspace: {},
    extensionFlagsByWorkspace: {},
    extensionFlagsBySession: {},
    orchestrationChildren: [],
    childThreadLinks: [],
    scheduledTasks: [],
    scriptRuns: [],
    selectedRunId: "",
    threadStarts: [],
    selectedStartId: "",
    workflows: [],
    mergeQueue: [],
    mergeQueueMerged: [],
    worktreeTotals: { created: 0, removed: 0 },
    taskStorage: EMPTY_TASK_STORAGE,
    notificationPreferences: {
      backgroundFailure: true,
      attentionNeeded: true,
    },
    providerLimits: [],
    turnSlotSettings: DEFAULT_TURN_SLOT_SETTINGS,
    integratedTerminalShell: "",
    newProjectBaseFolder: "",
    lastViewedAtBySession: {},
    lastInteractedAtBySession: {},
    pinnedAtBySession: {},
    mcpWaitsBySession: {},
    pinnedSessionOrder: [],
    workspaceOrder: [],
    modelSettingsScopeMode: "app-global",
    globalModelSettings: {
      enabledModelPatterns: [],
    },
    themeMode: "system",
    themePresetId: "default",
    sidebarCollapsed: false,
    threadGrouping: "time",
    collapsedWorkspaceIds: [],
    enableTransparency: false,
    quickAnswers: false,
    leadDecisions: { defaultsByWorkspace: {}, pinsBySession: {} },
    pausedThreadCount: 0,
    pauseAllAvailable: false,
    startupDiagnostics: [],
    revision: 0,
  };
}

export function getSelectedWorkspace(state: DesktopAppState): WorkspaceRecord | undefined {
  return state.workspaces.find((workspace) => workspace.id === state.selectedWorkspaceId);
}

export interface DesktopAppViewState {
  readonly selectedWorkspaceId?: string;
  readonly selectedSessionId?: string;
  readonly activeView?: AppView;
  readonly selectedRunId?: string;
  readonly selectedStartId?: string;
  readonly sidebarCollapsed?: boolean;
}

export function getSelectedSession(state: DesktopAppState): SessionRecord | undefined {
  return getSelectedWorkspace(state)?.sessions.find(
    (session) => session.id === state.selectedSessionId,
  );
}
