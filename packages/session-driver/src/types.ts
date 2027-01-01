import type { BillingType } from "./billing.js";
import type { SessionUsageSnapshot, SessionPlanLimit } from "./usage.js";
import type { ThreadMessageDetails } from "./thread-message.js";
import type {
  SessionTranscriptCard,
  SessionTranscriptCustomMessage,
  SessionTranscriptMessage,
  SessionTranscriptPin,
  SessionTranscriptQuestion,
  SessionTranscriptShell,
} from "./transcript.js";

export type WorkspaceId = string;
export type SessionId = string;
export type RunId = string;
export type Timestamp = string;

export interface WorkspaceRef {
  readonly workspaceId: WorkspaceId;
  readonly path: string;
  readonly displayName?: string;
}

export interface SessionRef {
  readonly workspaceId: WorkspaceId;
  readonly sessionId: SessionId;
}

export type SessionStatus = "idle" | "running" | "failed";

export type SessionMessageDeliveryMode = "steer" | "followUp";

export interface SessionQueuedMessage {
  readonly id: string;
  readonly mode: SessionMessageDeliveryMode;
  readonly text: string;
  readonly attachments?: readonly SessionAttachment[];
  /** Set when another thread sent this message; it is then delivered as a thread message. */
  readonly threadMessage?: ThreadMessageDetails;
  /** The user's own text from a question card: never a shell command, an extension command or a prompt template. */
  readonly literal?: boolean;
  /** Set when the message came from the paired phone. */
  readonly sentFrom?: "phone";
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}

/**
 * How the newest assistant reply ended, from pi's stop reason: "completed" for a normal
 * stop, "stopped" when the run was aborted (including a user stop), "failed" for an
 * error, "incomplete" when it was cut off by length or ended on a tool call.
 */
export type SessionRunOutcome = "completed" | "stopped" | "failed" | "incomplete";

export interface SessionSnapshot {
  readonly ref: SessionRef;
  readonly workspace: WorkspaceRef;
  readonly title: string;
  readonly status: SessionStatus;
  readonly updatedAt: Timestamp;
  readonly archivedAt?: Timestamp;
  readonly preview?: string;
  readonly config?: SessionConfig;
  readonly runningRunId?: RunId;
  readonly queuedMessages?: readonly SessionQueuedMessage[];
  /** Thread messages held for the next run; never shown. */
  readonly heldThreadMessages?: readonly SessionQueuedMessage[];
  readonly usage?: SessionUsageSnapshot;
  /** Absent until the session has an assistant reply. */
  readonly lastRunOutcome?: SessionRunOutcome;
}

export interface SessionImageAttachment {
  readonly kind: "image";
  readonly mimeType: string;
  readonly data: string;
  readonly name?: string;
}

export interface SessionFileAttachment {
  readonly kind: "file";
  readonly name: string;
  readonly mimeType: string;
  readonly fsPath: string;
  readonly sizeBytes?: number;
}

export type SessionAttachment = SessionImageAttachment | SessionFileAttachment;

export interface SessionConfig {
  readonly provider?: string;
  readonly modelId?: string;
  readonly thinkingLevel?: string;
  /** The thread's billing type, when one is stored for its current provider. */
  readonly billing?: BillingType;
  /** Why a run stopped for its billing; nothing is sent until the user sends or picks. */
  readonly billingStop?: string;
}

export type SessionTreeNodeKind =
  | "message"
  | "thinking_level_change"
  | "model_change"
  | "usage"
  | "context_edit"
  | "compaction"
  | "branch_summary"
  | "custom"
  | "custom_message"
  | "label"
  | "session_info";

export interface SessionTreeNodeSnapshot {
  readonly id: string;
  readonly parentId: string | null;
  readonly kind: SessionTreeNodeKind;
  readonly timestamp: Timestamp;
  readonly label?: string;
  readonly role?: string;
  readonly customType?: string;
  readonly title: string;
  readonly preview?: string;
}

/**
 * The session tree as a flat list, in depth-first order: every parent comes before its
 * children, and siblings run oldest first. A node whose parentId is null, its own id, or not
 * in the list is a root. It is flat on purpose: Electron's contextBridge refuses values nested more than
 * 1000 levels deep, and a nested tree gains a level per entry on its longest path.
 */
export interface SessionTreeSnapshot {
  readonly nodes: readonly SessionTreeNodeSnapshot[];
  readonly leafId: string | null;
}

export interface NavigateSessionTreeOptions {
  readonly summarize?: boolean;
  readonly customInstructions?: string;
}

export interface NavigateSessionTreeResult {
  readonly cancelled: boolean;
  readonly aborted?: boolean;
  readonly editorText?: string;
  readonly summaryCreated?: boolean;
}

export interface SessionModelSelection {
  readonly provider: string;
  readonly modelId: string;
  readonly billing?: BillingType;
}

export interface SessionModelPickOptions {
  /** Tried in order when the selection is refused. */
  readonly fallbacks?: readonly SessionModelSelection[];
  /** The effort to set with the model; absent keeps the thread's. */
  readonly thinkingLevel?: string;
}

export interface SessionMessageInput {
  readonly text: string;
  readonly attachments?: readonly SessionAttachment[];
  readonly deliverAs?: SessionMessageDeliveryMode;
  /** Set when another thread sent this message; it is then delivered as a thread message. */
  readonly threadMessage?: ThreadMessageDetails;
  /**
   * Refuse the message unless it runs a command an extension registered. Set for commands
   * that come from an extension's button, so a button can never start a model turn.
   */
  readonly extensionCommandOnly?: boolean;
  /**
   * Set only for the user's own composer send. Every other message to an archived session is
   * refused; this one brings the session back from the archive.
   */
  readonly restoresArchived?: boolean;
  /** The user's own text from a question card: never a shell command, an extension command or a prompt template. */
  readonly literal?: boolean;
  /** Set when the message came from the paired phone; the driver marks it in the session file. */
  readonly sentFrom?: "phone";
  /** The sender's id for this message, saved with it and used as its queue entry's id. */
  readonly messageId?: string;
}

export interface CreateSessionOptions {
  /** The new session's id, when the caller needs it before the session exists. */
  readonly sessionId?: string;
  readonly title?: string;
  readonly initialModel?: SessionModelSelection;
  readonly initialThinkingLevel?: string;
  /** The thread's billing type for its initial model's provider; set by the default rule when omitted. */
  readonly billing?: BillingType;
  /** Values for flags the session's extensions registered, applied when pi loads them. */
  readonly extensionFlagValues?: ExtensionFlagValues;
}

/** Extension flag values by flag name, as `pi --name` (boolean) or `pi --name value` (string). */
export type ExtensionFlagValues = Readonly<Record<string, boolean | string>>;

export type ForkPosition = "before" | "at" | "after";

export interface ForkSessionOptions {
  /** Target workspace for the forked session (the source workspace, or a new worktree). */
  readonly targetWorkspace: WorkspaceRef;
  /** The fork's session id, chosen before the fork runs. */
  readonly sessionId?: string;
  /** ID of the rendered source message selected as the fork point, when it maps to a session entry. */
  readonly sourceMessageId?: string;
  /** 0-based index of the rendered source message selected as the fork point. */
  readonly sourceMessageIndex?: number;
  /** 0-based rendered user-message index kept as a fallback for older callers. */
  readonly userMessageIndex?: number;
  /**
   * "before" (default) forks before the selected user message so it can be edited and
   * re-sent; "at" keeps the selected user message in the forked history.
   */
  readonly position?: ForkPosition;
  /** Optional title for the forked session. Defaults to the source session title. */
  readonly title?: string;
  /** Flag values for the fork's pi session, normally the ones the source started with. */
  readonly extensionFlagValues?: ExtensionFlagValues;
}

export interface ForkSessionResult {
  readonly snapshot: SessionSnapshot;
  /** When forking "before", the text of the selected user message for composer prefill. */
  readonly selectedText?: string;
}

export interface SessionEventBase {
  readonly type: string;
  readonly sessionRef: SessionRef;
  readonly timestamp: Timestamp;
  readonly runId?: RunId;
}

export interface SessionOpenedEvent extends SessionEventBase {
  readonly type: "sessionOpened";
  readonly snapshot: SessionSnapshot;
}

export interface SessionUpdatedEvent extends SessionEventBase {
  readonly type: "sessionUpdated";
  readonly snapshot: SessionSnapshot;
}

export interface AssistantDeltaEvent extends SessionEventBase {
  readonly type: "assistantDelta";
  readonly text: string;
}

/** Finalizes one assistant message while the containing run may continue. */
export interface AssistantMessageEndedEvent extends SessionEventBase {
  readonly type: "assistantMessageEnded";
}

/** Identifies the immediately preceding ended assistant message after Pi persists it. */
export interface AssistantMessagePersistedEvent extends SessionEventBase {
  readonly type: "assistantMessagePersisted";
  readonly sourceMessageId: string;
}

/**
 * A transcript item that arrives outside the assistant stream: an extension's custom message,
 * card or pin, or a shell command. A custom message, card or pin has the `id` a later reload
 * projects. A shell item is sent again each time its output grows and once more when it is
 * recorded, with the same `id` each time; the recorded one also carries `sourceMessageId`.
 */
export interface TranscriptItemAppendedEvent extends SessionEventBase {
  readonly type: "transcriptItemAppended";
  readonly item:
    | SessionTranscriptCustomMessage
    | SessionTranscriptMessage
    | SessionTranscriptCard
    | SessionTranscriptPin
    | SessionTranscriptQuestion
    | SessionTranscriptShell;
}

export interface QueuedMessageStartedEvent extends SessionEventBase {
  readonly type: "queuedMessageStarted";
  readonly message: SessionQueuedMessage;
}

export interface ToolStartedEvent extends SessionEventBase {
  readonly type: "toolStarted";
  readonly toolName: string;
  readonly callId: string;
  readonly input?: unknown;
}

export interface ToolUpdatedEvent extends SessionEventBase {
  readonly type: "toolUpdated";
  readonly callId: string;
  readonly text?: string;
  readonly progress?: number;
}

export interface ToolFinishedEvent extends SessionEventBase {
  readonly type: "toolFinished";
  readonly callId: string;
  readonly success: boolean;
  readonly output?: unknown;
}

export interface RunCompletedEvent extends SessionEventBase {
  readonly type: "runCompleted";
  readonly snapshot: SessionSnapshot;
  /** A pause ended the run after its step; the run continues on Resume and is not over. */
  readonly endedByPause?: true;
}

export interface SessionErrorInfo {
  readonly message: string;
  readonly code?: string;
  readonly details?: unknown;
}

export interface ExtensionCompatibilityIssue {
  readonly capability: string;
  readonly classification: "terminal-only";
  readonly message: string;
  readonly extensionPath?: string;
  readonly eventName?: string;
}

export interface RunFailedEvent extends SessionEventBase {
  readonly type: "runFailed";
  readonly error: SessionErrorInfo;
  /** The message pi did not take; whoever keeps it as a failed message shows the error there. */
  readonly unsentMessageId?: string;
  /** The provider whose refusal ended this run: the run's last provider response was refused. */
  readonly limitProvider?: string;
  /** A Resume whose run never started: the thread is still to continue. */
  readonly resumeNotStarted?: true;
}

export type HostUiResponse =
  | {
      readonly requestId: string;
      readonly value: string;
      /** Text the user typed with the answer, for a question that takes a note. */
      readonly note?: string;
      /** An agent decided the answer. */
      readonly byAgent?: true;
      readonly replied?: true;
    }
  | {
      readonly requestId: string;
      readonly confirmed: boolean;
      readonly note?: string;
      readonly replied?: true;
      /** The user pressed Cancel. */
      readonly byUser?: true;
    }
  | {
      readonly requestId: string;
      readonly cancelled: true;
      /** The user answered in text, which reaches the thread as a message. */
      readonly replied?: true;
      /** The user closed the card. Stop and the app close cards too, without this mark. */
      readonly byUser?: true;
    };

export interface HostUiTab {
  readonly label: string;
  readonly markdown: string;
  /** The same content as groups, items and details, for hosts that can fold it. */
  readonly outline?: HostUiOutline;
}

export interface HostUiOutline {
  /** What one detail is called, as in "3 scenarios". */
  readonly detailNoun: { readonly one: string; readonly other: string };
  readonly groups: readonly HostUiOutlineGroup[];
}

/** The old and new text of an outline entry, for hosts that draw the change themselves. */
export interface HostUiTextChange {
  /** Shown before the change, such as "Moved from ADDED to MODIFIED." */
  readonly note?: string;
  readonly before: string;
  readonly after: string;
}

export interface HostUiOutlineGroup {
  readonly title: string;
  readonly markdown: string;
  /** Drawn in place of markdown by hosts that can; markdown stays the full text. */
  readonly change?: HostUiTextChange;
  readonly items: readonly HostUiOutlineItem[];
}

export type HostUiBadgeTone = "added" | "removed" | "changed";

export interface HostUiOutlineItem {
  readonly title: string;
  readonly badge?: string;
  readonly badgeTone?: HostUiBadgeTone;
  readonly markdown: string;
  /** Drawn in place of markdown by hosts that can; markdown stays the full text. */
  readonly change?: HostUiTextChange;
  readonly details: readonly HostUiOutlineDetail[];
}

export interface HostUiOutlineDetail {
  readonly title: string;
  readonly badge?: string;
  readonly badgeTone?: HostUiBadgeTone;
  readonly markdown: string;
  /** Drawn in place of markdown by hosts that can; markdown stays the full text. */
  readonly change?: HostUiTextChange;
}

export type HostUiRequest =
  | {
      readonly kind: "confirm";
      readonly requestId: string;
      readonly title: string;
      readonly message: string;
      /** Shown in place of the message by hosts that can draw tabs. */
      readonly tabs?: readonly HostUiTab[];
      /** The lead decision type this card covers, set by the lifecycle plugin. */
      readonly decisionType?: string;
      readonly defaultValue?: boolean;
      /** Shown again after pi-gui stopped, from its record. */
      readonly restored?: boolean;
      readonly timeoutMs?: number;
    }
  | {
      readonly kind: "input";
      readonly requestId: string;
      readonly title: string;
      readonly placeholder?: string;
      readonly initialValue?: string;
      readonly timeoutMs?: number;
    }
  | {
      readonly kind: "select";
      readonly requestId: string;
      readonly title: string;
      readonly options: readonly string[];
      readonly allowMultiple?: boolean;
      /** The sender marked the card safe to answer from the thread's sidebar row. */
      readonly quickAnswer?: boolean;
      /** The card notifies whatever the user's notification settings are. */
      readonly alwaysNotify?: boolean;
      /** The sender takes the text typed with the answer (`onNote`). */
      readonly takesNote?: boolean;
      /** Progress text per option, shown in the sidebar row until that answer's outcome lands. */
      readonly quickAnswerProgress?: Readonly<Record<string, string>>;
      /** The lifecycle's ask_user question. */
      readonly askUser?: boolean;
      /** The lead decision type this card covers, set by the lifecycle plugin. */
      readonly decisionType?: string;
      /**
       * Set on a card an entry point's agent wrote about a card of a thread under it. `subtask` and
       * `from` label the card's record. `aboutThread` is that thread, as workspace id and session
       * id: the open card gets its labels from it. `passOn` names that thread's card and, for each
       * option of this card in order, the answer pi-gui sends to it when the user picks the option.
       */
      readonly subtask?: { readonly taskId: string; readonly title: string };
      readonly from?: string;
      readonly aboutThread?: readonly [workspaceId: string, sessionId: string];
      readonly passOn?: { readonly card: string; readonly answers: readonly string[] };
      /** Shown again after pi-gui stopped, from its record. */
      readonly restored?: boolean;
      readonly timeoutMs?: number;
    }
  | {
      readonly kind: "editor";
      readonly requestId: string;
      readonly title: string;
      readonly initialValue?: string;
    }
  | {
      readonly kind: "notify";
      readonly requestId: string;
      readonly message: string;
      readonly level?: "info" | "warning" | "error";
    }
  | {
      readonly kind: "status";
      readonly requestId: string;
      readonly key: string;
      readonly text?: string;
    }
  | {
      readonly kind: "widget";
      readonly requestId: string;
      readonly key: string;
      readonly lines?: readonly string[];
      readonly placement?: "aboveComposer" | "belowComposer";
    }
  | {
      readonly kind: "title";
      readonly requestId: string;
      readonly title: string;
    }
  | {
      readonly kind: "editorText";
      readonly requestId: string;
      readonly text: string;
    }
  | {
      readonly kind: "reset";
      readonly requestId: string;
    }
  | {
      /** pi closed the dialog with this `requestId` itself, such as a sign-in that finished. */
      readonly kind: "dismiss";
      readonly requestId: string;
    };

export interface HostUiRequestEvent extends SessionEventBase {
  readonly type: "hostUiRequest";
  readonly request: HostUiRequest;
}

export interface ExtensionCompatibilityIssueEvent extends SessionEventBase {
  readonly type: "extensionCompatibilityIssue";
  readonly issue: ExtensionCompatibilityIssue;
}

export interface SessionClosedEvent extends SessionEventBase {
  readonly type: "sessionClosed";
  readonly reason: "manual" | "ended" | "failed";
}

export type ProviderLimitState = "refused" | "extraUsage" | "plan" | "served";

export type LimitBilling = "plan" | "apiKey";

export interface ProviderLimitEvent extends SessionEventBase {
  readonly type: "providerLimit";
  readonly provider: string;
  readonly model: string;
  /** pi's model display name, or the model id when the name is empty. */
  readonly modelName: string;
  /** Anthropic and OpenAI providers only. */
  readonly billing?: LimitBilling;
  readonly state: ProviderLimitState;
  /** Refused only, when known. */
  readonly resetsAt?: Timestamp;
  /** The plan windows of the response, when it has any. */
  readonly limits?: readonly SessionPlanLimit[];
}

/** The merge queue took the task's head place away: it stays approved and is fixed outside the queue. */
export interface MergeQueueEjectedEvent extends SessionEventBase {
  readonly type: "mergeQueueEjected";
  readonly reason: string;
}

/** A thread's run started to wait for MCP servers it did not wait for before. */
export interface McpWaitStartedEvent extends SessionEventBase {
  readonly type: "mcpWaitStarted";
  readonly servers: readonly string[];
}

export type SessionDriverEvent =
  | SessionOpenedEvent
  | SessionUpdatedEvent
  | AssistantDeltaEvent
  | AssistantMessageEndedEvent
  | AssistantMessagePersistedEvent
  | TranscriptItemAppendedEvent
  | QueuedMessageStartedEvent
  | ToolStartedEvent
  | ToolUpdatedEvent
  | ToolFinishedEvent
  | RunCompletedEvent
  | RunFailedEvent
  | HostUiRequestEvent
  | ExtensionCompatibilityIssueEvent
  | ProviderLimitEvent
  | MergeQueueEjectedEvent
  | McpWaitStartedEvent
  | SessionClosedEvent;

export type SessionEventListener = (event: SessionDriverEvent) => void | Promise<void>;
export type Unsubscribe = () => void;

/** `replaceQueuedMessages` refused: the edited message is delivered or removed. */
export const QUEUED_MESSAGE_GONE_ERROR = "The queued message is gone.";

export interface SendMessageOptions {
  /** Called once pi took the message. With it, a message pi would defer is refused as busy. */
  readonly onAccepted?: () => void;
}

export interface SessionDriver {
  /** Whether the session file holds a user message with this id, on any branch. */
  hasUserMessage(sessionRef: SessionRef, messageId: string): Promise<boolean>;
  createSession(workspace: WorkspaceRef, options?: CreateSessionOptions): Promise<SessionSnapshot>;
  validateForkSession(sourceRef: SessionRef, options: ForkSessionOptions): Promise<void>;
  forkSession(sourceRef: SessionRef, options: ForkSessionOptions): Promise<ForkSessionResult>;
  openSession(sessionRef: SessionRef): Promise<SessionSnapshot>;
  archiveSession(sessionRef: SessionRef): Promise<void>;
  unarchiveSession(sessionRef: SessionRef): Promise<void>;
  sendUserMessage(
    sessionRef: SessionRef,
    input: SessionMessageInput,
    options?: SendMessageOptions,
  ): Promise<void>;
  replaceQueuedMessages(
    sessionRef: SessionRef,
    messages: readonly SessionQueuedMessage[],
    options?: { readonly restoresArchived?: boolean; readonly editedMessageId?: string },
  ): Promise<void>;
  cancelCurrentRun(
    sessionRef: SessionRef,
    options?: { readonly keepQueue?: boolean },
  ): Promise<void>;
  /** Ends the active run after its current step. A thread with no run is left alone. */
  requestPause(sessionRef: SessionRef): Promise<void>;
  /** Continues a thread a pause stopped, with a saved, shown note that starts the run. */
  resumeAfterPause(
    sessionRef: SessionRef,
    note: { readonly customType: string; readonly text: string },
  ): Promise<void>;
  /** Returns the thread's config after the change. */
  setSessionModel(
    sessionRef: SessionRef,
    selection: SessionModelSelection,
    options?: SessionModelPickOptions,
  ): Promise<SessionConfig>;
  /** Without a level, sets what a new thread starts on. Returns the level really set. */
  setSessionThinkingLevel(
    sessionRef: SessionRef,
    thinkingLevel: string | undefined,
  ): Promise<string>;
  /**
   * With `overPlaceholders`, the title applies only while the session's live name is one of these
   * titles, and keeps the text in front of "New thread".
   */
  renameSession(
    sessionRef: SessionRef,
    title: string,
    options?: { readonly overPlaceholders?: readonly string[] },
  ): Promise<void>;
  compactSession(sessionRef: SessionRef, customInstructions?: string): Promise<void>;
  reloadSession(sessionRef: SessionRef): Promise<void>;
  getSessionTree(sessionRef: SessionRef): Promise<SessionTreeSnapshot>;
  navigateSessionTree(
    sessionRef: SessionRef,
    targetId: string,
    options?: NavigateSessionTreeOptions,
  ): Promise<NavigateSessionTreeResult>;
  getSessionCommands(
    sessionRef: SessionRef,
  ): Promise<readonly import("./runtime-types.js").RuntimeCommandRecord[]>;
  respondToHostUiRequest(sessionRef: SessionRef, response: HostUiResponse): Promise<void>;
  /**
   * Shows again the marked questions of the thread that no user message follows, from their
   * records, and clears the other marks. Returns the ids shown again.
   */
  restoreQuestions(
    sessionRef: SessionRef,
    requestIds: readonly string[],
  ): Promise<readonly string[]>;
  subscribe(sessionRef: SessionRef, listener: SessionEventListener): Unsubscribe;
  closeSession(sessionRef: SessionRef): Promise<void>;
}

export interface SessionSchemaInfo {
  /**
   * The session file's header version. `undefined` when the file has no
   * readable session header (e.g. missing/corrupt), in which case skew cannot
   * be determined and is assumed absent.
   */
  readonly fileSchemaVersion: number | undefined;
  /** The bundled runtime's schema version. */
  readonly runtimeSchemaVersion: number;
  /** True when the file was written by a newer pi than the bundled runtime. */
  readonly writtenByNewerRuntime: boolean;
}
