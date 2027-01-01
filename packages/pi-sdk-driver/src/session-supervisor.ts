import { AsyncLocalStorage } from "node:async_hooks";
import type { Api, Model, SimpleStreamOptions } from "@earendil-works/pi-ai";
import { missingCredentialMessage } from "@pi-gui/session-driver/billing";
import { access, readFile, realpath, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
  getAgentDir,
  ModelRegistry,
  ModelRuntime,
  SessionManager,
  type AgentSessionRuntime,
  type AgentSession,
  type AgentSessionEvent,
  type CreateAgentSessionOptions,
  type InlineExtension,
  type ExtensionCommandContextActions,
  type ExtensionUIDialogOptions,
  type ExtensionUIContext,
  type ExtensionWidgetOptions,
  type SessionInfo,
} from "@earendil-works/pi-coding-agent";
import type { SessionCatalogSnapshot, WorkspaceCatalogSnapshot } from "@pi-gui/catalogs";
import type {
  NavigateSessionTreeOptions,
  NavigateSessionTreeResult,
  SessionMessageDeliveryMode,
  SendMessageOptions,
  SessionMessageInput,
  SessionQueuedMessage,
  SessionTreeNodeSnapshot,
  SessionTreeSnapshot,
} from "@pi-gui/session-driver/types";
import type {
  CreateSessionOptions,
  ExtensionFlagValues,
  ForkSessionOptions,
  ForkSessionResult,
  HostUiRequest,
  HostUiResponse,
  SessionConfig,
  SessionDriverEvent,
  SessionEventListener,
  SessionModelSelection,
  SessionModelPickOptions,
  SessionRef,
  ResponseBilling,
  SessionPlanLimits,
  SessionSnapshot,
  SessionUsageSnapshot,
  SessionSchemaInfo,
  SessionStatus,
  SessionTranscriptCustomMessage,
  SessionTranscriptItem,
  SessionTranscriptMessage,
  SessionTranscriptShell,
  Unsubscribe,
  WorkspaceId,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import type { RuntimeCommandRecord } from "@pi-gui/session-driver/runtime-types";
import { isMissingFileError, JsonCatalogStore } from "@pi-gui/catalogs/node";
import type { SessionFileCatalogStorage } from "@pi-gui/catalogs";
import {
  isShellMessage,
  QUEUED_MESSAGE_GONE_ERROR,
  parseShellCommand,
  QUESTION_RECORD_CUSTOM_TYPE,
  SENT_FROM_CUSTOM_TYPE,
  cardLinkOf,
  questionOf,
  readThreadMessageDetails,
  restoredAnswerText,
  SESSION_BUSY_ERROR_CODE,
  sessionKey,
  THREAD_MESSAGE_CUSTOM_TYPE,
} from "@pi-gui/session-driver";
import type {
  QuestionRecordOutcome,
  QuestionRecordQuestion,
  QuestionRecordSubtask,
} from "@pi-gui/session-driver";
import type { ParsedShellCommand, ThreadMessageDetails } from "@pi-gui/session-driver";
import {
  BILLING_PROVIDER_IDS,
  SECURE_API_KEY_PROVIDER_IDS,
  createBillingCredentials,
  defaultBilling,
  hasApiKey,
  hasPlanSignIn,
  type BillingType,
  type ProviderApiKeyLookup,
  type ThreadBilling,
} from "./billing-credentials.js";
import { billingStopMessage } from "./billing-stop.js";
import { createPiAuthStorage } from "./pi-auth-storage.js";
import { buildSessionSchemaInfo, readSessionFileSchemaVersion } from "./session-schema.js";
import {
  gatedBuiltinExtensions,
  type BuiltinExtension,
  type BuiltinExtensionEnabled,
} from "./builtin-extensions.js";
import {
  additionalBuiltinExtensionPaths,
  builtinExtensionsOverride,
  settingsPackageManager,
} from "./bundled-claude-bridge.js";
import { piAddonExtensions } from "./pi-addon-extensions.js";
import {
  bundledMcpExtension,
  type BundledMcpServers,
  type SharedMcpServer,
  type SharedMcpServersLost,
} from "./bundled-mcp-extension.js";
import {
  acquireLeaseFile,
  currentLeaseIdentity,
  defaultIsPidAlive,
  DEFAULT_LEASE_HEARTBEAT_MS,
  DEFAULT_LEASE_TTL_MS,
  type LeaseIdentity,
  type LeaseStalenessOptions,
  refreshLeaseFile,
  releaseLeaseFile,
  sessionLeasePath,
  SessionLeasedError,
} from "./session-lease.js";
import {
  applyHostUiRequestToExtensionUiState,
  createEmptyExtensionUiState,
  type ExtensionUiState,
} from "./extension-ui-state.js";
import {
  createUnsupportedHostUiError,
  parseUnsupportedHostUiErrorMessage,
} from "./unsupported-host-ui.js";
import { normalizeRuntimeCommandName, skillCommandName } from "./runtime-command-utils.js";
import {
  buildSnapshot,
  snapshotQueuedMessages,
  snapshotHeldThreadMessages,
  sessionHasThreadMessage,
  unsavedHeldThreadMessages,
  chainRecoveringEventQueue,
  createWorkspaceRef,
  deriveSessionConfig,
  deriveWorkspaceTitle,
  determineRunOutcome,
  displayMessagesFromSession,
  extractPreview,
  injectFileAttachmentPreamble,
  isExtensionCardEntry,
  isExtensionPinEntry,
  messageText,
  nowIso,
  persistedToolOutput,
  questionOutcome,
  userAnswerItem,
  userAnswerText,
  restorableQuestionIds,
  pendingRestoredAnswers,
  answersFirst,
  askedQuestionOf,
  restoredAnswerOption,
  previewFromSessionInfo,
  shouldPersistSnapshotForAgentEvent,
  shouldTailFromDisk,
  singleFlight,
  titleFromSessionInfo,
  toSessionErrorInfo,
  transcriptFromMessages,
  transcriptFromSession,
  transcriptItemFromCardEntry,
  transcriptItemFromPinEntry,
  customMessageTranscriptItem,
  isHiddenCustomMessage,
  lastRunOutcome,
  newestReplyEntryId,
  truncate,
  workspaceToRef,
  type RunOutcome,
} from "./session-supervisor-utils.js";
import {
  ANSWER_USER_TOOL,
  createAnswerUserExtension,
  owedReply,
  replyOwedText,
} from "./reply-owed.js";
import { forcePersistPiSession } from "./compat/pi-session-persistence.js";
import { timeEndOfRunHandlers } from "./compat/pi-end-of-run-timing.js";
import {
  givenToPi,
  installMessageId,
  messageIdOf,
  promptWithMessageId,
  setMessageId,
  withMessageId,
} from "./compat/pi-message-id.js";
import { queuedMessageIds } from "./compat/pi-agent-queue.js";
import { installStepEnd } from "./compat/pi-step-end.js";
import { useSseTransport } from "./compat/pi-sse-transport.js";
import { confirmTabs } from "./confirm-tabs.js";
import { createTurnCaptureExtension } from "./turn-capture.js";
import { createMcpAttentionExtension, type McpAttentionHost } from "./mcp-attention.js";
import { createTranscriptIdentityExtension } from "./transcript-identity.js";
import {
  createPlanLimitsExtension,
  readSessionUsage,
  type ProviderLimitReport,
} from "./session-usage.js";
import {
  createDesktopExtensionBridge,
  type PiDesktopExtensionObserver,
} from "./desktop-extension-bridge.js";
import {
  createAgentSessionRuntimeWithNpmFallback,
  type PiCreateAgentSessionOptions,
  type PiModelInfo,
} from "./npm-package-fallback.js";

type RuntimeModel = NonNullable<ReturnType<ModelRuntime["getModel"]>>;

function sessionBusyError(): Error {
  return Object.assign(
    new Error(
      "Session is already streaming. Specify deliverAs ('steer' or 'followUp') to queue the message.",
    ),
    { code: SESSION_BUSY_ERROR_CODE },
  );
}

function quickAnswerProgressOf(
  opts: unknown,
): { readonly quickAnswerProgress: Readonly<Record<string, string>> } | Record<string, never> {
  const { quickAnswer, quickAnswerProgress } = (opts ?? {}) as {
    readonly quickAnswer?: unknown;
    readonly quickAnswerProgress?: unknown;
  };
  if (
    quickAnswer !== true ||
    typeof quickAnswerProgress !== "object" ||
    quickAnswerProgress === null ||
    !Object.values(quickAnswerProgress).every((value) => typeof value === "string")
  ) {
    return {};
  }
  return { quickAnswerProgress: quickAnswerProgress as Readonly<Record<string, string>> };
}

function requireModel(modelRuntime: ModelRuntime, provider: string, modelId: string): RuntimeModel {
  const model = modelRuntime.getModel(provider, modelId);
  if (!model) {
    throw new Error(`Unknown model ${provider}:${modelId}`);
  }
  return model;
}

/**
 * Resolve a model against a live session's runtime.
 *
 * The runtime was built when the session was created, so a provider added since
 * then — a custom provider set up in Settings, say — is not in it yet. Refreshing
 * on a miss reloads `models.json` and reapplies the session's own extension
 * registrations, which is what makes a freshly added model selectable without
 * reopening the session.
 */
async function requireSessionModel(
  modelRuntime: ModelRuntime,
  provider: string,
  modelId: string,
): Promise<RuntimeModel> {
  const model = modelRuntime.getModel(provider, modelId);
  if (model) {
    return model;
  }
  await modelRuntime.refresh({ allowNetwork: false });
  return requireModel(modelRuntime, provider, modelId);
}

export interface PiSdkDriverOptions {
  readonly catalogFilePath?: string;
  /** Existing owner for catalog state. Takes precedence over catalogFilePath when provided. */
  readonly catalogStorage?: SessionFileCatalogStorage;
  readonly createAgentSessionRuntimeImpl?: (
    options?: PiCreateAgentSessionOptions,
  ) => Promise<AgentSessionRuntime>;
  readonly agentDir?: string;
  /** The API keys the app keeps in secure storage, by provider id. */
  readonly providerApiKey?: ProviderApiKeyLookup;
  readonly builtinExtensions?: readonly BuiltinExtension[];
  /** Asks the app about a thread's MCP card, so a call naming a server that needs the user waits. */
  readonly mcpAttention?: McpAttentionHost;
  /** Opens MCP sign-in pages; pi opens the platform browser when omitted. */
  readonly openUrl?: (url: string) => void;
  /** MCP servers the app adds to every session; read each time a session loads or reloads. */
  readonly bundledMcpServers?: BundledMcpServers;
  /** Gives a bundled server's shared address, and takes `pi-gui:shared-mcp-server` offers. */
  readonly sharedMcpServer?: SharedMcpServer;
  /** Tells sessions when their shared addresses are lost, so they stop using them and ask again. */
  readonly onSharedMcpServersLost?: SharedMcpServersLost;
  /**
   * Skill folders the app provides, loaded after the user's own: pi keeps the first skill of a
   * name, so a user's skill of the same name wins.
   */
  readonly additionalSkillPaths?: readonly string[];
  /** Read each time a session loads or reloads its extensions; defaults to enabled. */
  readonly isBuiltinExtensionEnabled?: BuiltinExtensionEnabled;
  /**
   * Flag values a session started with, re-applied whenever its closed pi session
   * reopens, since pi reads flags only when it loads extensions.
   */
  readonly extensionFlagValuesForSession?: (
    sessionRef: SessionRef,
  ) => ExtensionFlagValues | undefined;
  readonly desktopExtensions?: PiDesktopExtensionObserver;
  readonly onTurnCaptureBoundary?: import("@pi-gui/session-driver").TurnCaptureObserver;
  readonly onSlowEndOfRunStep?: (step: import("@pi-gui/session-driver").SlowEndOfRunStep) => void;
  readonly turnCaptureTimeoutMs?: number;
  /** Asked before a queued message starts a turn in an idle session. */
  readonly queuedStartGate?: QueuedStartGate;
  readonly generateThreadTitleOverride?: (
    workspace: WorkspaceRef,
    options: import("./thread-title-generator.js").GenerateThreadTitleOptions,
  ) => Promise<string | null | undefined>;
  readonly pickWorkspaceIconOverride?: (
    workspace: WorkspaceRef,
    options: import("./workspace-icon-picker.js").PickWorkspaceIconOptions,
  ) => Promise<string | null | undefined>;
}

export interface QueuedStartGate {
  /** Resolves when the queued message may start; rejects when `signal` aborts. */
  acquire(
    request: { readonly sessionRef: SessionRef; readonly messageId: string },
    signal: AbortSignal,
  ): Promise<void>;
  /** A granted start that did not start a turn, or a withdrawn request that may have been granted. */
  release(sessionRef: SessionRef, messageId: string): void;
}

export interface SyncWorkspaceResult {
  readonly workspace: WorkspaceRef;
  readonly sessions: SessionCatalogSnapshot["sessions"];
}

/**
 * A send as the supervisor runs it. A direct send refuses an archived thread unless the user
 * sent it (revivesArchived); a queued message starting does neither.
 */
type SendInput = SessionMessageInput & {
  readonly revivesArchived?: boolean;
  readonly refusesArchived?: boolean;
  /** A saved, shown note that starts the run (Resume), instead of a user prompt. */
  readonly note?: { readonly customType: string };
  readonly onAccepted?: (() => void) | undefined;
};

const ARCHIVED_THREAD_ERROR = "The target thread is archived.";

/**
 * The one test for whether a send is refused because its thread is archived. A send that is not
 * the user's runs it synchronously right before each handoff to pi (prompt, queue, shell command,
 * extension hook); nothing may be awaited between it and the handoff.
 */
function refusedWhileArchived(
  record: { archivedAt: string | undefined },
  input: SendInput,
): boolean {
  return Boolean(input.refusesArchived && record.archivedAt && !input.extensionCommandOnly);
}

const BILLING_CUSTOM_TYPE = "pi-gui-billing";
const BILLING_STOP_CUSTOM_TYPE = "pi-gui-billing-stop";
const BRANCH_SWITCH_CUSTOM_TYPE = "pi-gui-branch-switch";

/** pi reopens a file at its last entry, so a switch that wrote nothing is saved as one. */
function saveBranchSwitch(manager: SessionManager): void {
  if (manager.getLeafId() === (manager.getEntries().at(-1)?.id ?? null)) return;
  manager.appendCustomEntry(BRANCH_SWITCH_CUSTOM_TYPE);
  forcePersistPiSession(manager);
}

/** The point the user chose: the leaf without the hidden entries that save a switch. */
function chosenLeafId(manager: SessionManager): string | null {
  let entry = manager.getLeafEntry();
  while (entry?.type === "custom" && entry.customType === BRANCH_SWITCH_CUSTOM_TYPE) {
    entry = entry.parentId ? manager.getEntry(entry.parentId) : undefined;
  }
  return entry?.id ?? null;
}

/** Read by the thread's credential view; the record swaps it when its runtime is rebuilt. */
interface BillingHolder {
  billing?: ThreadBilling | undefined;
  /** The saved text of a stop for billing. */
  stop?: string | undefined;
  /** A stop seen by cache warming, when no run could show it: blocks more warming only. */
  warmingStop?: string | undefined;
  /** A run or compaction is active. */
  active?: () => boolean;
  /** Counts the user's picks: a reply to a request from before the last one stops only its run. */
  picks?: number;
  onStop?: (text: string) => void;
  /** Set while the response that stopped a run for a mismatch reaches the extensions. */
  stoppingReply?: boolean;
}

/** One provider request while pi prepares it. */
interface BilledRequest {
  readonly provider: string;
  /** The type its credential was read for; until that read, the thread's type. */
  billing: BillingType;
  picks: number | undefined;
  read?: boolean;
}

const preparing = new AsyncLocalStorage<BilledRequest>();

/** Set in the work of a user's slash command, which raises cards of its own while a run is active. */
const userCommand = new AsyncLocalStorage<boolean>();
const runsLeaveCommand = new WeakSet<object>();

/** A run that a command starts inherits the command's context, but its cards are the agent's. */
function leaveCommandInRuns({ agent }: AgentSession): void {
  if (runsLeaveCommand.has(agent)) return;
  runsLeaveCommand.add(agent);
  const prompt = agent.prompt.bind(agent) as (...args: unknown[]) => Promise<void>;
  agent.prompt = ((...args: unknown[]) =>
    userCommand.run(false, () => prompt(...args))) as typeof agent.prompt;
  const resume = agent.continue.bind(agent);
  agent.continue = () => userCommand.run(false, resume);
}

/** The thread's type for a credential read, noted on the request that sends the credential. */
function billingForRead(
  holder: BillingHolder,
  provider: string,
  defaultOf: (provider: string) => BillingType,
): BillingType | undefined {
  const billing = holder.billing?.billing;
  const request = preparing.getStore();
  if (request?.provider === provider && !request.read) {
    request.read = true;
    request.billing = billing ?? defaultOf(provider);
    request.picks = holder.picks;
  }
  return billing;
}

interface PreparedRequest {
  readonly options: SimpleStreamOptions;
}
type PrepareRequest = (
  model: Model<Api>,
  options: SimpleStreamOptions | undefined,
) => Promise<PreparedRequest>;

/**
 * Stops a run on a reply billed in another way than the thread's billing type.
 *
 * pi's private `prepareRequest` is the one step every request passes exactly once, with the model
 * that is really called; a virtual model passes `streamSimple` twice.
 */
function stopOnBilling(
  runtime: ModelRuntime,
  holder: BillingHolder,
  defaultOf: (provider: string) => BillingType,
): ModelRuntime {
  const inner = runtime as unknown as { prepareRequest: PrepareRequest };
  const prepare = inner.prepareRequest.bind(runtime);
  const stopText = () => holder.stop ?? (holder.active?.() ? undefined : holder.warmingStop);
  const refuseStopped = () => {
    const text = stopText();
    if (text) throw new Error(text);
  };
  inner.prepareRequest = async (model, options) => {
    refuseStopped();
    const { provider } = model;
    const request: BilledRequest = {
      provider,
      billing: holder.billing?.billing ?? defaultOf(provider),
      picks: holder.picks,
    };
    const prepared = await preparing.run(request, () => prepare(model, options));
    refuseStopped();
    const { onPayload, onResponse, fetch } = prepared.options;
    let refused: string | undefined;
    return {
      ...prepared,
      options: {
        ...prepared.options,
        // Codex repeats a request whose response callback threw, and reports no headers over WebSocket.
        ...(provider === "openai-codex" ? { maxRetries: 0, transport: "sse" as const } : {}),
        onPayload: async (payload, payloadModel) => {
          const next = await onPayload?.(payload, payloadModel);
          refuseStopped();
          return next;
        },
        // Each attempt, right before it is sent. A thrown error would be retried and lose its text.
        ...(model.api === "bedrock-converse-stream"
          ? {}
          : {
              fetch: async (...args: Parameters<typeof globalThis.fetch>) => {
                refused = stopText();
                return refused
                  ? Response.json({ error: { message: refused } }, { status: 400 })
                  : (fetch ?? globalThis.fetch)(...args);
              },
            }),
        onResponse: async (response, responseModel) => {
          if (refused) throw new Error(refused);
          const text = BILLING_PROVIDER_IDS.has(provider)
            ? billingStopMessage(provider, request.billing, response.status, response.headers)
            : undefined;
          if (!text) return onResponse?.(response, responseModel);
          if (holder.picks === request.picks) holder.onStop?.(text);
          holder.stoppingReply = response.status < 400;
          try {
            await onResponse?.(response, responseModel);
          } finally {
            holder.stoppingReply = false;
          }
          throw new Error(text);
        },
      },
    };
  };
  return runtime;
}

function readBillingEntry(manager: SessionManager): ThreadBilling | undefined {
  let found: ThreadBilling | undefined;
  for (const entry of manager.getBranch()) {
    if (entry.type !== "custom" || entry.customType !== BILLING_CUSTOM_TYPE) continue;
    const data = entry.data as Partial<ThreadBilling> | undefined;
    if (
      typeof data?.provider === "string" &&
      (data.billing === "plan" || data.billing === "extra_usage" || data.billing === "api")
    ) {
      found = {
        provider: data.provider,
        billing: data.billing,
      };
    }
  }
  return found;
}

/** The stop belongs to the thread, not to a branch: the newest entry of the whole file counts. */
function readBillingStop(manager: SessionManager): string | undefined {
  let found: string | undefined;
  for (const entry of manager.getEntries()) {
    if (entry.type !== "custom" || entry.customType !== BILLING_STOP_CUSTOM_TYPE) continue;
    const stopped = (entry.data as { stopped?: unknown } | undefined)?.stopped;
    found = typeof stopped === "string" ? stopped : undefined;
  }
  return found;
}

/** The model the thread was last set to. A reply from a model pi picked itself is no choice. */
function chosenModelOf(manager: SessionManager): { provider: string; modelId: string } | undefined {
  let chosen: { provider: string; modelId: string } | undefined;
  for (const entry of manager.getBranch()) {
    if (entry.type === "model_change")
      chosen = { provider: entry.provider, modelId: entry.modelId };
  }
  return chosen;
}

/** pi's session config plus the thread's billing type for the current provider, and its stop. */
function sessionConfigOf(manager: SessionManager): SessionConfig | undefined {
  const config = deriveSessionConfig(manager);
  if (!config) return config;
  const stored = readBillingEntry(manager);
  const billingStop = readBillingStop(manager);
  return {
    ...config,
    ...(stored && stored.provider === config.provider ? { billing: stored.billing } : {}),
    ...(billingStop ? { billingStop } : {}),
  };
}

interface ManagedSessionRecord {
  /** The thread's billing type, shared with the runtime's credential view. */
  billingHolder: BillingHolder;
  ref: SessionRef;
  workspace: WorkspaceRef;
  title: string;
  runtime: AgentSessionRuntime | undefined;
  session: AgentSession | undefined;
  sessionFile: string | undefined;
  status: SessionStatus;
  updatedAt: string;
  archivedAt: string | undefined;
  preview: string | undefined;
  config: SessionConfig | undefined;
  runningRunId: string | undefined;
  cancellationRequested: boolean;
  /** A prompt is in Pi's pre-run steps (input handlers, auth, before_agent_start). */
  promptStarting: boolean;
  /**
   * Stop arrived before Pi started its run (input handlers, auth), where Pi's abort is a
   * no-op; abort at agent_start. From before_agent_start on, Pi handles the abort itself.
   */
  abortOnRunStart: boolean;
  pendingRunOutcome: RunOutcome | undefined;
  /**
   * The newest reply entry when pi settled a run it reports aborted; cleared when the next
   * run starts. Saved in the session catalog so it survives a restart.
   */
  stoppedReplyId: string | undefined;
  /** Billing type of the latest billed response; in memory only. */
  responseBilling?: { sessionId: string; provider: string; billing: ResponseBilling } | undefined;
  /** The provider whose last response in the current run was refused. */
  limitRefusedBy?: string | undefined;
  /**
   * pi started a run (agent_start) and has not published agent_settled yet. A Stop can end
   * the visible run first, while extension agent_settled handlers still run.
   */
  runAwaitingSettle: boolean;
  /** The user stopped the run in runAwaitingSettle; only its agent_settled clears this. */
  stopBeforeSettle: boolean;
  /**
   * A pause was requested for the active run: it ends after its current step. Set until the
   * run settles, so a continue pi starts on its own ends after one step too.
   */
  pauseRequested: boolean;
  /**
   * The app queue is kept out of pi from a pause request until it is handed over again, so
   * nothing in it counts as delivered.
   */
  queueHeldFromPi: boolean;
  /** The step that the pause ended had tool results (see requestPause). */
  pauseEndedStep: boolean;
  /** A Resume run started: once pi's run is active, its queue is handed to pi. */
  handQueueOnRunStart: (() => void) | undefined;
  queuedMessages: SessionQueuedMessage[];
  /** Thread messages handed to pi for its next run; reported to main so a crash keeps them. */
  heldThreadMessages: SessionQueuedMessage[];
  /** Taken off the queue to start a turn; shown in the transcript when pi starts it. */
  startingQueuedMessage: SessionQueuedMessage | undefined;
  /** The phone mark for the user message the next prompt starts. */
  nextUserSentFrom: "phone" | undefined;
  /** The id of the user message pi is on, written back before pi saves it. */
  userMessageId: string | undefined;
  /** Tells the sender that pi took its message, once pi has saved it. */
  promptSave: PromptSave | undefined;
  queuedStartScheduled: boolean;
  /** The latest rebuild of pi's queue from queuedMessages (see changeQueue). */
  piQueueSync: Promise<void>;
  /** An idle point arrived while a start was scheduled; check again when it finishes. */
  queuedStartRecheck: boolean;
  /** Sends accepted but still awaiting reload settlement, before promptStarting is set. */
  sendsSettling: number;
  /** Queue changes accepted but not yet applied (see queueStep). */
  queueStepsPending: number;
  /**
   * Queued messages that already started. The app's list can still hold one for a moment, and a
   * queue change sent from it must not queue it again.
   */
  startedQueuedMessageIds: Set<string>;
  /** Messages pi took from its queue in this run and has not announced yet. */
  taken: SessionQueuedMessage[];
  /** Literal messages queued while pi was idle: pi's queue has no copy, so they are not delivered yet. */
  unhandedLiteralIds: Set<string>;
  /** Every queued message id this record accepted, so a late edit is not taken for a send. */
  acceptedQueuedMessageIds: Set<string>;
  /** Starting a queued message failed; it waits for the person's next send or queue change. */
  queuedStartFailed: boolean;
  /** Aborts the pending queuedStartGate request of this session. */
  queuedStartWait?: AbortController | undefined;
  closed: boolean;
  /** Cards shown again after pi-gui stopped that are still open; queued messages wait behind them. */
  restoredRequestIds: Set<string>;
  listeners: Set<SessionEventListener>;
  eventQueue: Promise<void>;
  unsubscribeAgent: (() => void) | undefined;
  pendingHostUiRequests: Map<
    string,
    {
      request: Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"];
      expiresAtMs: number | undefined;
      replayed: boolean;
      resolve: (response: HostUiResponse) => void;
      reject: (error: Error) => void;
    }
  >;
  extensionUiState: ExtensionUiState;
  /**
   * Notices reported before anyone subscribed, such as load diagnostics and the warning pi's MCP
   * extension sends within moments of a session starting; the first subscriber receives them.
   */
  undeliveredNotices: NotifyHostUiRequest[];
  bindingExtensions: boolean;
  sessionCommands: RuntimeCommandRecord[];
  /** Context, cache and usage read from pi at the last turn boundary. */
  usage: SessionUsageSnapshot | undefined;
  /** Path of the lease file this record currently holds, if any. */
  leasePath: string | undefined;
  /** mtime (epoch ms) of the JSONL last reconciled into the served transcript. */
  transcriptDiskMtimeMs: number | undefined;
  /** Custom message entries already sent as live transcript items. */
  appendedCustomEntryIds: Set<string>;
  /** A reload asked for while a turn or compaction ran; it runs once the session is idle. */
  reloadPending: boolean;
  /** The reload running now, and any queued behind it; reloads of one session never overlap. */
  reloadInFlight: Promise<void> | undefined;
  /** Extension commands (such as `/mcp login`) still running; a reload would end them. */
  extensionCommandsRunning: number;
  /**
   * `!` commands between their send and their recorded result, by run id. Stop makes the thread
   * idle at once, so a stopped command can still be waiting on an extension while the next one
   * is sent; each run keeps its own cancel flag and live item.
   */
  shellRuns: Map<string, ShellRun>;
}

interface ShellRun {
  /** Stop arrived for this command, possibly before pi started it. */
  cancelRequested: boolean;
  /** The output so far, shown in the transcript while the command runs; set once it starts. */
  live: SessionTranscriptShell | undefined;
}

function liveShellItems(record: ManagedSessionRecord): SessionTranscriptShell[] {
  return [...record.shellRuns.values()].flatMap((run) => (run.live ? [run.live] : []));
}

type NotifyHostUiRequest = Extract<
  Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"],
  { kind: "notify" }
>;

interface RegisteredCommandAdapter {
  readonly name: string;
  readonly invocationName?: string;
  readonly description?: string;
  readonly sourceInfo?: RuntimeCommandRecord["sourceInfo"];
  readonly extensionPath?: string;
}

interface PromptTemplateAdapter {
  readonly name: string;
  readonly description?: string;
  readonly sourceInfo?: RuntimeCommandRecord["sourceInfo"];
  readonly filePath?: string;
}

const NEW_THREAD_PLACEHOLDER_TITLE = "New thread";

/** A running `!` command shows at most this much of its newest output. */
const LIVE_SHELL_OUTPUT_LIMIT = 100_000;
const MAX_UNDELIVERED_NOTICES = 50;

interface SkillAdapter {
  readonly name: string;
  readonly description: string;
  readonly sourceInfo?: RuntimeCommandRecord["sourceInfo"];
  readonly filePath?: string;
  readonly source?: string;
}

/** The thread a card is about, as an entry point's agent names it when it puts that thread's card to the user. */
function cardOriginOf(opts: unknown): { subtask?: QuestionRecordSubtask; from?: string } {
  const { subtask, from } = (opts ?? {}) as { subtask?: unknown; from?: unknown };
  const { taskId, title } = (subtask ?? {}) as { taskId?: unknown; title?: unknown };
  return {
    ...(typeof taskId === "string" && taskId && typeof title === "string" && title
      ? { subtask: { taskId, title } }
      : {}),
    ...(typeof from === "string" && from ? { from } : {}),
  };
}

function decisionTypeOf(opts: unknown): { decisionType?: string } {
  const type = (opts as { decisionType?: unknown } | undefined)?.decisionType;
  return typeof type === "string" && type ? { decisionType: type } : {};
}

const MESSAGE_NOT_SAVED_ERROR = "pi could not save the message.";

/** Whether pi saved the message of one prompt; the first save tried for that message decides. */
interface PromptSave {
  readonly messageId: string | undefined;
  readonly report: () => void;
  saved: boolean | undefined;
}

export class SessionSupervisor {
  private readonly catalogs: SessionFileCatalogStorage;
  private readonly createAgentSessionRuntimeImpl: (
    options?: PiCreateAgentSessionOptions,
  ) => Promise<AgentSessionRuntime>;
  private readonly agentDir: string | undefined;
  private readonly providerApiKey: ProviderApiKeyLookup;
  private readonly builtinExtensions: readonly InlineExtension[];
  private readonly builtinExtensionList: readonly BuiltinExtension[];
  private readonly isBuiltinEnabled: BuiltinExtensionEnabled;
  private readonly builtinExtensionsOverride: ReturnType<typeof builtinExtensionsOverride>;
  private readonly piAddons: readonly InlineExtension[];
  private readonly bundledMcp: InlineExtension | undefined;
  private readonly mcpAttention: McpAttentionHost | undefined;
  private readonly additionalSkillPaths: readonly string[];
  private readonly desktopExtensions: PiDesktopExtensionObserver | undefined;
  private readonly extensionFlagValuesForSession: PiSdkDriverOptions["extensionFlagValuesForSession"];
  private readonly onTurnCaptureBoundary: PiSdkDriverOptions["onTurnCaptureBoundary"];
  private readonly onSlowEndOfRunStep: PiSdkDriverOptions["onSlowEndOfRunStep"];
  private readonly queuedStartGate: QueuedStartGate | undefined;
  private readonly turnCaptureTimeoutMs: number | undefined;
  private readonly records = new Map<string, ManagedSessionRecord>();
  /** Latest plan limits a provider reported, shared by every session on that provider. */
  private readonly planLimitsByProvider = new Map<string, SessionPlanLimits>();
  private readonly planReadingsByProvider = new Map<string, SessionPlanLimits[]>();
  private readonly ensureRecordInFlight = new Map<string, Promise<ManagedSessionRecord>>();
  /** Held while a session is reopened from the catalog or its catalog entry is archived cold. */
  private readonly reopenLocks = new Map<string, Promise<void>>();
  /** Preserve invocation order so stale touches cannot undo a later rename or removal. */
  private readonly workspaceMutationQueues = new Map<WorkspaceId, Promise<void>>();
  /** The end of each session's chain of model and thinking picks. */
  private readonly pickChains = new Map<string, Promise<void>>();
  /** Sends of each session that have not settled; a pick waits for them. */
  private readonly sendsInFlight = new Map<string, Set<Promise<void>>>();
  private readonly leaseIdentity: LeaseIdentity = currentLeaseIdentity();
  private readonly leaseTtlMs = DEFAULT_LEASE_TTL_MS;
  private readonly isPidAlive = defaultIsPidAlive;
  private leaseHeartbeat: ReturnType<typeof setInterval> | undefined;

  constructor(options: PiSdkDriverOptions = {}) {
    this.catalogs =
      options.catalogStorage ??
      (options.catalogFilePath
        ? new JsonCatalogStore({ catalogFilePath: options.catalogFilePath })
        : new JsonCatalogStore());
    const createRuntime =
      options.createAgentSessionRuntimeImpl ?? createAgentSessionRuntimeWithNpmFallback;
    this.createAgentSessionRuntimeImpl = async (createOptions) => {
      const loaderOptions = createOptions?.resourceLoaderOptions;
      if (loaderOptions && this.builtinExtensionList.some((builtin) => builtin.extensionPath)) {
        const cwd = createOptions.cwd ?? process.cwd();
        loaderOptions.additionalExtensionPaths = await additionalBuiltinExtensionPaths(
          this.builtinExtensionList,
          this.isBuiltinEnabled,
          settingsPackageManager(cwd, createOptions.agentDir ?? this.agentDir ?? getAgentDir()),
        );
      }
      return createRuntime(createOptions);
    };
    this.builtinExtensions = gatedBuiltinExtensions(
      options.builtinExtensions ?? [],
      options.isBuiltinExtensionEnabled ?? (() => true),
    );
    this.builtinExtensionList = options.builtinExtensions ?? [];
    this.isBuiltinEnabled = options.isBuiltinExtensionEnabled ?? (() => true);
    this.builtinExtensionsOverride = builtinExtensionsOverride(
      options.builtinExtensions ?? [],
      options.isBuiltinExtensionEnabled ?? (() => true),
    );
    this.piAddons = piAddonExtensions(options.openUrl ? { openUrl: options.openUrl } : {});
    this.mcpAttention = options.mcpAttention;
    this.bundledMcp = options.bundledMcpServers
      ? bundledMcpExtension(
          options.bundledMcpServers,
          options.sharedMcpServer,
          options.onSharedMcpServersLost,
        )
      : undefined;
    this.additionalSkillPaths = options.additionalSkillPaths ?? [];
    this.desktopExtensions = options.desktopExtensions;
    this.extensionFlagValuesForSession = options.extensionFlagValuesForSession;
    this.onTurnCaptureBoundary = options.onTurnCaptureBoundary;
    this.onSlowEndOfRunStep = options.onSlowEndOfRunStep;
    this.queuedStartGate = options.queuedStartGate;
    this.turnCaptureTimeoutMs = options.turnCaptureTimeoutMs;
    this.agentDir = options.agentDir;
    this.providerApiKey = options.providerApiKey ?? (() => undefined);
  }

  private get authPath(): string {
    return join(this.agentDir ?? getAgentDir(), "auth.json");
  }

  /** A new runtime for each session keeps it cwd-bound; only its credential view is ours. */
  private async sessionModelRuntime(holder: BillingHolder): Promise<ModelRuntime> {
    const agentDir = this.agentDir ?? getAgentDir();
    const defaultOf = (provider: string) => defaultBilling(provider, this.authPath);
    const runtime = await ModelRuntime.create({
      credentials: createBillingCredentials(
        await createPiAuthStorage(this.authPath),
        this.providerApiKey,
        (provider) => billingForRead(holder, provider, defaultOf),
      ),
      modelsPath: join(agentDir, "models.json"),
    });
    return stopOnBilling(runtime, holder, defaultOf);
  }

  private storeBilling(record: ManagedSessionRecord, billing: ThreadBilling): void {
    const manager = this.getWritableSessionManager(record);
    manager.appendCustomEntry(BILLING_CUSTOM_TYPE, { ...billing });
    forcePersistPiSession(manager);
    record.billingHolder.billing = billing;
    record.config = sessionConfigOf(manager);
  }

  private setBillingStop(record: ManagedSessionRecord, stopped: string | undefined): void {
    const manager = this.getWritableSessionManager(record);
    record.billingHolder.stop = stopped;
    manager.appendCustomEntry(BILLING_STOP_CUSTOM_TYPE, stopped ? { stopped } : {});
    forcePersistPiSession(manager);
    record.config = sessionConfigOf(manager);
  }

  private watchBillingStop(record: ManagedSessionRecord, session: AgentSession): void {
    const holder = record.billingHolder;
    holder.active = () => session.isStreaming || session.isCompacting;
    holder.onStop = (text) => {
      if (!holder.active?.()) {
        holder.warmingStop = text;
        return;
      }
      // What pi delivered is noted first: a held queue counts nothing as delivered.
      if (record.queueStepsPending === 0) forgetDeliveredQueuedMessages(record, session);
      record.queueHeldFromPi = true;
      session.clearQueue();
      this.queueStep(record, async (current) => {
        current.clearQueue();
      }).catch(() => undefined);
      this.setBillingStop(record, text);
    };
    holder.stop = readBillingStop(session.sessionManager);
    if (holder.stop) record.queueHeldFromPi = true;
  }

  /** The user acts on a stopped thread. Its held queue stays out of pi until handed over. */
  private clearBillingStop(record: ManagedSessionRecord): boolean {
    const holder = record.billingHolder;
    holder.warmingStop = undefined;
    if (!holder.stop) return false;
    this.setBillingStop(record, undefined);
    record.queuedStartFailed = false;
    if (record.queuedMessages.length === 0) record.queueHeldFromPi = false;
    return true;
  }

  /** The user sent a message: a stopped thread goes on, and its queue follows that message. */
  private goOnAfterStop(record: ManagedSessionRecord): void {
    if (!this.clearBillingStop(record) || this.requireSession(record).isStreaming) return;
    record.handQueueOnRunStart = () => {
      record.handQueueOnRunStart = undefined;
      record.queueHeldFromPi = false;
      this.changeQueue(record).catch((error: unknown) => {
        console.warn(
          `[pi-sdk-driver] queue hand-over failed for ${sessionKey(record.ref)}:`,
          error,
        );
      });
    };
  }

  /** Sets the billing type by the default rule on a first send or a new provider, and refuses a plan thread without its sign-in. */
  private ensureSendBilling(record: ManagedSessionRecord): void {
    const model = this.requireSession(record).model;
    if (!model || !BILLING_PROVIDER_IDS.has(model.provider)) return;
    if (record.billingHolder.billing?.provider !== model.provider) {
      this.storeBilling(record, {
        provider: model.provider,
        billing: defaultBilling(model.provider, this.authPath),
      });
    }
    const billing = record.billingHolder.billing?.billing;
    if (billing) this.requireBillingCredential(model.provider, billing);
  }

  /** Reads the credential files only, never a live session's view. */
  private requireBillingCredential(provider: string, billing: BillingType): void {
    if (
      (billing !== "api" && (provider === "openai" || !hasPlanSignIn(provider, this.authPath))) ||
      (billing === "api" &&
        SECURE_API_KEY_PROVIDER_IDS.has(provider) &&
        !hasApiKey(provider, this.authPath, this.providerApiKey))
    ) {
      throw new Error(missingCredentialMessage(provider, billing));
    }
  }

  /**
   * Options every session creation shares.
   *
   * Deliberately no `modelRuntime`: letting `createAgentSessionServices` build
   * one per session keeps it cwd-bound, so it holds exactly the extension
   * providers registered for this workspace and cannot pick up another open
   * workspace's endpoint or credentials for the same provider id.
   */
  private baseCreateOptions(
    workspace: WorkspaceRef,
    sessionManager: SessionManager,
    extensionFlagValues: ExtensionFlagValues | undefined,
  ): PiCreateAgentSessionOptions {
    const createOptions: PiCreateAgentSessionOptions = {
      cwd: workspace.path,
      sessionManager,
      ...(extensionFlagValues && Object.keys(extensionFlagValues).length > 0
        ? { extensionFlagValues: new Map(Object.entries(extensionFlagValues)) }
        : {}),
      resourceLoaderOptions: {
        ...(this.additionalSkillPaths.length > 0
          ? { additionalSkillPaths: [...this.additionalSkillPaths] }
          : {}),
        ...(this.builtinExtensionsOverride
          ? { extensionsOverride: this.builtinExtensionsOverride }
          : {}),
        extensionFactories: [
          ...this.piAddons,
          ...(this.bundledMcp ? [this.bundledMcp] : []),
          ...this.builtinExtensions,
          {
            name: "pi-gui-plan-limits",
            hidden: true,
            factory: createPlanLimitsExtension({
              workspace,
              readings: this.planReadingsByProvider,
              onPlanLimits: (limits) => this.planLimitsByProvider.set(limits.provider, limits),
              onProviderLimit: (sessionRef, provider, report) => {
                const record = this.records.get(sessionKey(sessionRef));
                // A stop for a mismatch has its own message: one notice for one event.
                if (!record) return;
                const { stoppingReply } = record.billingHolder;
                this.recordProviderLimit(
                  record,
                  sessionRef,
                  provider,
                  stoppingReply ? undefined : report,
                );
              },
              onResponseBilling: (sessionRef, provider, billing) => {
                const record = this.records.get(sessionKey(sessionRef));
                if (record)
                  record.responseBilling = { sessionId: sessionRef.sessionId, provider, billing };
              },
            }),
          },
          {
            name: "pi-gui-transcript-identity",
            hidden: true,
            factory: createTranscriptIdentityExtension({
              workspace,
              onPersisted: (sessionRef, sourceMessageId) => {
                const record = this.records.get(sessionKey(sessionRef));
                if (!record) return;
                this.queueDriverEvents(
                  record,
                  [
                    {
                      type: "assistantMessagePersisted",
                      sessionRef,
                      timestamp: nowIso(),
                      sourceMessageId,
                      ...(record.runningRunId ? { runId: record.runningRunId } : {}),
                    },
                  ],
                  { persistSnapshot: false },
                );
              },
            }),
          },
          { name: "pi-gui-answer-user", hidden: true, factory: createAnswerUserExtension() },
          ...(this.mcpAttention
            ? [
                {
                  name: "pi-gui-mcp-attention",
                  hidden: true,
                  factory: createMcpAttentionExtension({ workspace, host: this.mcpAttention }),
                },
              ]
            : []),
          ...(this.onTurnCaptureBoundary
            ? [
                {
                  name: "pi-gui-turn-capture",
                  hidden: true,
                  factory: createTurnCaptureExtension({
                    workspace,
                    observer: this.onTurnCaptureBoundary,
                    timeoutMs: this.turnCaptureTimeoutMs,
                    getRunId: (sessionId) => {
                      const record = this.records.get(
                        sessionKey({ workspaceId: workspace.workspaceId, sessionId }),
                      );
                      return record
                        ? (record.runningRunId ??= crypto.randomUUID())
                        : crypto.randomUUID();
                    },
                    isCancelled: (sessionId) =>
                      this.records.get(
                        sessionKey({ workspaceId: workspace.workspaceId, sessionId }),
                      )?.cancellationRequested ?? false,
                    isInterrupted: (sessionId) =>
                      this.records.get(
                        sessionKey({ workspaceId: workspace.workspaceId, sessionId }),
                      )?.closed ?? true,
                  }),
                },
              ]
            : []),
        ],
      },
      ...(this.agentDir ? { agentDir: this.agentDir } : {}),
    };
    if (!this.desktopExtensions) return createOptions;
    return {
      ...createOptions,
      resourceLoaderOptions: createDesktopExtensionBridge({
        workspace,
        observer: this.desktopExtensions,
      }).mergeResourceLoaderOptions(createOptions.resourceLoaderOptions ?? {}),
    };
  }

  listWorkspaces(): Promise<WorkspaceCatalogSnapshot> {
    return this.catalogs.workspaces.listWorkspaces();
  }

  listSessions(workspaceId?: WorkspaceId): Promise<SessionCatalogSnapshot> {
    return this.catalogs.sessions.listSessions(workspaceId);
  }

  async registerWorkspace(path: string, displayName?: string): Promise<WorkspaceRef> {
    const workspace = await createCanonicalWorkspaceRef(path, displayName);
    await this.registerWorkspaceRef(workspace);
    return workspace;
  }

  async syncWorkspace(path: string, displayName?: string): Promise<SyncWorkspaceResult> {
    const workspace = await createCanonicalWorkspaceRef(path, displayName);
    return this.runWorkspaceMutation(workspace.workspaceId, async () => {
      await this.registerWorkspaceRefNow(workspace);
      return this.syncWorkspaceNow(workspace);
    });
  }

  private async syncWorkspaceNow(workspace: WorkspaceRef): Promise<SyncWorkspaceResult> {
    const infos = await SessionManager.list(workspace.path);
    const existingSessions = (await this.catalogs.sessions.listSessions(workspace.workspaceId))
      .sessions;
    const existingByKey = new Map(
      existingSessions.map((session) => [sessionKey(session.sessionRef), session]),
    );
    const nextEntries = infos.map((info) =>
      this.sessionEntryFromInfo(
        workspace,
        info,
        this.records.get(sessionKey({ workspaceId: workspace.workspaceId, sessionId: info.id })),
        existingByKey.get(sessionKey({ workspaceId: workspace.workspaceId, sessionId: info.id })),
      ),
    );
    await Promise.all(
      nextEntries.map(async (entry, index) => {
        const info = infos[index];
        const provider = info
          ? await this.lastModelProvider(info.path, info.modified.getTime())
          : undefined;
        if (provider !== undefined) entry.provider = provider;
      }),
    );
    const discoveredKeys = new Set(nextEntries.map((entry) => sessionKey(entry.sessionRef)));
    const preservedEntries = (
      await Promise.all(
        existingSessions.map(async (session) => {
          const key = sessionKey(session.sessionRef);
          if (discoveredKeys.has(key)) {
            return undefined;
          }

          const sessionFilePath =
            session.sessionFilePath ?? (await this.catalogs.getSessionFile(session.sessionRef));
          if (!sessionFilePath) {
            return undefined;
          }

          try {
            await access(sessionFilePath);
          } catch (error) {
            // Only a confirmed missing file may drop a session. Transient
            // failures (unmounted volume, permissions) must not delete state.
            if (isMissingFileError(error)) {
              return undefined;
            }
          }

          const record = this.records.get(key);
          const runtimeSnapshot =
            record && record.session && !record.closed ? buildSnapshot(record) : undefined;
          return {
            ...session,
            sessionFilePath,
            status: runtimeSnapshot?.status ?? ("idle" as const),
          };
        }),
      )
    ).filter((session): session is NonNullable<typeof session> => Boolean(session));
    const preservedKeys = new Set(preservedEntries.map((entry) => sessionKey(entry.sessionRef)));
    const mergedEntries = [...nextEntries, ...preservedEntries];
    const nextSessionFiles = Object.fromEntries<string>([
      ...nextEntries.map((entry, index): [string, string] => [
        sessionKey(entry.sessionRef),
        infos[index]?.path ?? "",
      ]),
      ...preservedEntries.map((entry): [string, string] => [
        sessionKey(entry.sessionRef),
        entry.sessionFilePath ?? "",
      ]),
    ]);

    await this.catalogs.replaceWorkspaceSessions(
      workspace.workspaceId,
      mergedEntries,
      nextSessionFiles,
    );
    for (const session of existingSessions) {
      const key = sessionKey(session.sessionRef);
      if (discoveredKeys.has(key) || preservedKeys.has(key)) {
        continue;
      }

      await this.catalogs.sessions.deleteSession(session.sessionRef);
      const record = this.records.get(key);
      if (!record) {
        continue;
      }

      record.unsubscribeAgent?.();
      record.unsubscribeAgent = undefined;
      record.listeners.clear();
      await this.disposeRecordRuntimeSafely(record);
      this.records.delete(key);
    }

    return {
      workspace,
      sessions: (await this.catalogs.sessions.listSessions(workspace.workspaceId)).sessions,
    };
  }

  /**
   * Best-effort absolute path of a session's pi `.jsonl` file. Used by the app
   * layer to stat the selected session on window focus and only reload the
   * transcript when the on-disk file actually changed.
   */
  getSessionFilePath(sessionRef: SessionRef): Promise<string | undefined> {
    return this.resolveSessionFilePath(sessionRef);
  }

  async renameWorkspace(workspaceId: WorkspaceId, displayName: string): Promise<void> {
    await this.runWorkspaceMutation(workspaceId, async () => {
      const existing = await this.catalogs.workspaces.getWorkspace(workspaceId);
      if (!existing) {
        throw new Error(`Unknown workspace: ${workspaceId}`);
      }

      const nextWorkspace = await createCanonicalWorkspaceRef(
        existing.path,
        displayName.trim() || undefined,
      );
      await this.registerWorkspaceRefNow(nextWorkspace);

      for (const record of this.records.values()) {
        if (record.workspace.workspaceId === workspaceId) {
          record.workspace = nextWorkspace;
        }
      }
    });
  }

  async removeWorkspace(workspaceId: WorkspaceId): Promise<void> {
    await this.runWorkspaceMutation(workspaceId, async () => {
      const sessions = (await this.catalogs.sessions.listSessions(workspaceId)).sessions;
      await this.catalogs.workspaces.deleteWorkspace(workspaceId);

      for (const session of sessions) {
        const key = sessionKey(session.sessionRef);
        const record = this.records.get(key);
        if (!record) {
          continue;
        }

        record.unsubscribeAgent?.();
        record.unsubscribeAgent = undefined;
        record.listeners.clear();
        await this.disposeRecordRuntimeSafely(record);
        this.records.delete(key);
      }
    });
  }

  async hasUserMessage(sessionRef: SessionRef, messageId: string): Promise<boolean> {
    const record = this.records.get(sessionKey(sessionRef));
    let sessionManager = record?.closed ? undefined : record?.session?.sessionManager;
    if (!sessionManager) {
      const sessionEntry = await this.catalogs.sessions.getSession(sessionRef);
      const sessionFile = await this.resolveSessionFilePath(sessionRef, sessionEntry);
      if (!sessionFile) return false;
      sessionManager = SessionManager.open(sessionFile);
    }
    return hasSavedUserMessage(sessionManager, messageId);
  }

  async getTranscript(sessionRef: SessionRef): Promise<SessionTranscriptItem[]> {
    const record = this.records.get(sessionKey(sessionRef));
    if (record && record.session && !record.closed) {
      const diskMtimeMs = record.session.isStreaming
        ? undefined
        : await this.statMtimeMs(record.sessionFile);
      const tail = shouldTailFromDisk({
        isStreaming: record.session.isStreaming,
        diskMtimeMs,
        baselineMtimeMs: record.transcriptDiskMtimeMs,
      });
      if (tail) {
        record.transcriptDiskMtimeMs = diskMtimeMs;
        return [
          ...(await this.readTranscriptFromDisk(
            sessionRef,
            new Set(record.pendingHostUiRequests.keys()),
          )),
          ...liveShellItems(record),
        ];
      }
      return [
        ...transcriptFromSession(
          record.session.sessionManager,
          record.updatedAt,
          new Set(record.pendingHostUiRequests.keys()),
        ),
        ...liveShellItems(record),
      ];
    }
    return this.readTranscriptFromDisk(sessionRef);
  }

  /**
   * Build a transcript straight from the session's JSONL file without binding
   * an agent runtime. Pi's file is the source of truth for closed sessions, so
   * this can never serve a stale view.
   */
  private async readTranscriptFromDisk(
    sessionRef: SessionRef,
    openQuestionIds?: ReadonlySet<string>,
  ): Promise<SessionTranscriptItem[]> {
    const sessionEntry = await this.catalogs.sessions.getSession(sessionRef);
    const sessionFile = await this.resolveSessionFilePath(sessionRef, sessionEntry);
    if (!sessionFile) {
      throw new Error(`Session ${sessionKey(sessionRef)} has no tracked session file.`);
    }

    const sessionManager = SessionManager.open(sessionFile);
    return transcriptFromSession(sessionManager, sessionEntry?.updatedAt, openQuestionIds);
  }

  private async resolveSessionFilePath(
    sessionRef: SessionRef,
    sessionEntry?: SessionCatalogSnapshot["sessions"][number],
  ): Promise<string | undefined> {
    const entry = sessionEntry ?? (await this.catalogs.sessions.getSession(sessionRef));
    return (
      entry?.sessionFilePath ??
      (await this.catalogs.getSessionFile(sessionRef)) ??
      (await this.findSessionFileOnDisk(sessionRef))
    );
  }

  /**
   * Report whether a session file was written by a newer pi than the bundled
   * runtime (which would silently drop content the runtime can't parse). Cheap:
   * live sessions read the already-parsed header; closed sessions read only the
   * file's first line. Additive and read-only — no behavior change for
   * current/older sessions. See {@link SessionSchemaInfo} for field names.
   */
  async getSessionSchemaInfo(sessionRef: SessionRef): Promise<SessionSchemaInfo> {
    const record = this.records.get(sessionKey(sessionRef));
    if (record?.session && !record.closed) {
      const version = record.session.sessionManager.getHeader()?.version;
      return buildSessionSchemaInfo(typeof version === "number" ? version : undefined);
    }

    const sessionFile = await this.resolveSessionFilePath(sessionRef);
    if (!sessionFile) {
      return buildSessionSchemaInfo(undefined);
    }
    return buildSessionSchemaInfo(await readSessionFileSchemaVersion(sessionFile));
  }

  private async findSessionFileOnDisk(sessionRef: SessionRef): Promise<string | undefined> {
    const workspace = await this.catalogs.workspaces.getWorkspace(sessionRef.workspaceId);
    if (!workspace) {
      return undefined;
    }
    const infos = await SessionManager.list(workspace.path);
    return infos.find((info) => info.id === sessionRef.sessionId)?.path;
  }

  async getSessionCommands(sessionRef: SessionRef): Promise<readonly RuntimeCommandRecord[]> {
    const record = await this.ensureRecord(sessionRef);
    return record.sessionCommands;
  }

  async respondToHostUiRequest(sessionRef: SessionRef, response: HostUiResponse): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    const pending = record.pendingHostUiRequests.get(response.requestId);
    if (!pending) {
      return;
    }

    record.pendingHostUiRequests.delete(response.requestId);
    pending.resolve(response);
  }

  /**
   * Shows again the marked questions of the thread that no user message follows, from their
   * records, with no run. The other marks are cleared. Returns the ids shown again.
   */
  async restoreQuestions(
    sessionRef: SessionRef,
    requestIds: readonly string[],
  ): Promise<readonly string[]> {
    const record = await this.ensureRecord(sessionRef);
    const branch = this.requireSession(record).sessionManager.getBranch();
    const picked = restorableQuestionIds(branch, requestIds);
    // An answer given before the app stopped that is not in the session yet is queued again.
    const answers = pendingRestoredAnswers(branch, requestIds).filter(
      (answer) => !picked.includes(answer.requestId),
    );
    const holds = (requestId: string) =>
      [...record.queuedMessages, ...record.heldThreadMessages].some(
        (message) => message.threadMessage?.restoredAnswer?.requestId === requestId,
      );
    const queued = answers.filter((answer) => !holds(answer.requestId));
    if (queued.length > 0) {
      record.queuedMessages = answersFirst([
        ...queued.map((answer) => restoredAnswerMessage(answer.requestId, answer.title, answer)),
        ...record.queuedMessages,
      ]);
      record.updatedAt = nowIso();
      this.queueDriverEvents(record, [sessionUpdatedEvent(record)]);
    }
    const answered = answers.map((answer) => answer.requestId);
    for (const requestId of requestIds) {
      if (picked.includes(requestId) || answered.includes(requestId)) continue;
      void this.catalogs.sessions
        .setQuestionOpen(record.ref, requestId, false)
        .catch((error: unknown) => console.warn("[pi-sdk-driver] question mark failed:", error));
    }
    for (const requestId of picked) {
      if (record.pendingHostUiRequests.has(requestId)) continue;
      const question = askedQuestionOf(branch, requestId);
      if (!question) continue;
      const request: HostUiRequest =
        question.kind === "select"
          ? {
              kind: "select",
              requestId,
              title: question.title,
              options: question.options,
              ...(question.askUser ? { askUser: true } : {}),
              ...(question.decisionType ? { decisionType: question.decisionType } : {}),
              ...cardLinkOf(question),
              restored: true,
            }
          : {
              kind: "confirm",
              requestId,
              title: question.title,
              message: question.message,
              ...(question.tabs ? { tabs: question.tabs } : {}),
              ...(question.decisionType ? { decisionType: question.decisionType } : {}),
              restored: true,
            };
      record.restoredRequestIds.add(requestId);
      record.pendingHostUiRequests.set(requestId, {
        request,
        expiresAtMs: undefined,
        replayed: false,
        resolve: (response) => this.closeRestored(record, requestId, question, response),
        reject: () => undefined,
      });
      this.emitHostUiRequest(record, request);
    }
    if (queued.length > 0) this.startQueuedMessageWhenIdle(record);
    return [...picked, ...answered];
  }

  /** Answers a card the user already answered when it was shown again; writes both halves of its record. */
  private takeRestoredAnswer(
    record: ManagedSessionRecord,
    requestId: string,
    question: QuestionRecordQuestion,
  ): HostUiResponse | undefined {
    try {
      const manager = this.requireSession(record).sessionManager;
      const answer = restoredAnswerOption(manager.getBranch(), question);
      if (answer === undefined) return undefined;
      const { option } = answer;
      const askedAt = nowIso();
      const entryTime = this.recordQuestion(
        record,
        manager,
        requestId,
        question,
        askedAt,
        undefined,
        {
          markOpen: false,
        },
      );
      this.recordQuestion(
        record,
        manager,
        requestId,
        question,
        entryTime ?? askedAt,
        {
          type: "picked",
          ...answer,
        },
        { markOpen: false },
      );
      return question.kind === "select"
        ? { requestId, value: option, ...(answer.byAgent ? { byAgent: true } : {}) }
        : { requestId, confirmed: option === "Confirm" };
    } catch (error) {
      console.warn("[pi-sdk-driver] restored answer failed:", error);
      return undefined;
    }
  }

  private closeRestored(
    record: ManagedSessionRecord,
    requestId: string,
    question: QuestionRecordQuestion,
    response: HostUiResponse,
  ): void {
    if (record.closed) return;
    record.pendingHostUiRequests.delete(requestId);
    record.restoredRequestIds.delete(requestId);
    const outcome = questionOutcome(response);
    // pi-gui sends the pick on a card that passes its answer on to another thread's card. This
    // thread gets no message for it.
    const passedOn = question.kind === "select" && question.passOn !== undefined;
    const picked = outcome.type === "picked" && !passedOn;
    try {
      // An answer keeps the card's mark until its message is in the session.
      this.recordQuestion(
        record,
        this.requireSession(record).sessionManager,
        requestId,
        question,
        nowIso(),
        outcome,
        { markOpen: !picked, restored: picked },
      );
    } catch (error) {
      console.warn("[pi-sdk-driver] question record failed:", error);
    }
    if (outcome.type === "picked" && picked) {
      // The answer goes before every message that waited behind the card.
      record.queuedMessages = answersFirst([
        restoredAnswerMessage(requestId, question.title, outcome),
        ...record.queuedMessages,
      ]);
      record.updatedAt = nowIso();
      this.queueDriverEvents(record, [sessionUpdatedEvent(record)]);
    }
    this.startQueuedMessageWhenIdle(record);
  }

  async createSession(
    workspace: WorkspaceRef,
    options?: CreateSessionOptions,
  ): Promise<SessionSnapshot> {
    await this.registerWorkspaceRef(workspace);

    const initialModel = options?.initialModel;
    const billingHolder: BillingHolder = {};
    if (initialModel && options?.billing) {
      billingHolder.billing = { provider: initialModel.provider, billing: options.billing };
    }
    const createOptions: PiCreateAgentSessionOptions = {
      modelRuntime: await this.sessionModelRuntime(billingHolder),
      ...this.baseCreateOptions(
        workspace,
        SessionManager.create(
          workspace.path,
          undefined,
          options?.sessionId ? { id: options.sessionId } : undefined,
        ),
        options?.extensionFlagValues,
      ),
      ...(initialModel
        ? {
            // No throw on a miss: a provider registered by an extension (pi-claude-bridge, say)
            // is not in the runtime yet. It is applied below, once the extensions have loaded.
            resolveInitialModel: (modelRuntime: ModelRuntime) =>
              modelRuntime.getModel(initialModel.provider, initialModel.modelId) ?? undefined,
          }
        : {}),
      ...(options?.initialThinkingLevel
        ? {
            thinkingLevel: options.initialThinkingLevel as NonNullable<
              CreateAgentSessionOptions["thinkingLevel"]
            >,
          }
        : {}),
    };

    const runtime = await this.createAgentSessionRuntimeImpl(createOptions);
    const session = runtime.session;

    const record = this.createRecord(
      workspace,
      runtime,
      options?.title ?? deriveWorkspaceTitle(workspace),
      billingHolder,
    );
    session.sessionManager.appendSessionInfo(record.title);
    if (billingHolder.billing) {
      session.sessionManager.appendCustomEntry(BILLING_CUSTOM_TYPE, { ...billingHolder.billing });
    }
    forcePersistPiSession(session.sessionManager);
    record.config = sessionConfigOf(session.sessionManager);
    const sessionFile = record.sessionFile ?? session.sessionManager.getSessionFile();
    if (sessionFile) {
      record.sessionFile = sessionFile;
      await this.catalogs.setSessionFile(record.ref, sessionFile);
    }

    this.records.set(sessionKey(record.ref), record);
    await this.bindSessionRuntimeOrDispose(record);
    if (
      initialModel &&
      (session.model?.provider !== initialModel.provider ||
        session.model?.id !== initialModel.modelId)
    ) {
      // Extensions register their providers while binding, so a model that comes from one
      // (pi-claude-bridge, say) can be set only now. Same steps as setSessionModel.
      try {
        const model = await requireSessionModel(
          session.modelRuntime,
          initialModel.provider,
          initialModel.modelId,
        );
        session.agent.state.model = model;
        session.sessionManager.appendModelChange(model.provider, model.id);
        // pi already fitted the effort to no model, which gives "off".
        this.applySessionThinkingLevel(
          session,
          options?.initialThinkingLevel ??
            session.settingsManager.getModelThinkingLevel(model.provider, model.id) ??
            session.settingsManager.getDefaultThinkingLevel() ??
            DEFAULT_SESSION_THINKING_LEVEL,
        );
        forcePersistPiSession(session.sessionManager);
        record.config = sessionConfigOf(session.sessionManager);
      } catch (error) {
        this.records.delete(sessionKey(record.ref));
        await this.disposeRecordRuntimeSafely(record);
        throw error;
      }
    }
    this.reportLoadDiagnostics(record, runtime);
    await this.persistSnapshot(record);
    const snapshot = buildSnapshot(record);
    await this.emit(record, {
      type: "sessionOpened",
      sessionRef: record.ref,
      timestamp: nowIso(),
      snapshot,
    });
    return snapshot;
  }

  async validateForkSession(sourceRef: SessionRef, options: ForkSessionOptions): Promise<void> {
    await this.resolveForkSource(sourceRef, options);
  }

  async forkSession(
    sourceRef: SessionRef,
    options: ForkSessionOptions,
  ): Promise<ForkSessionResult> {
    const { sourceRecord, sourceFile, branch, selectedEntry } = await this.resolveForkSource(
      sourceRef,
      options,
    );

    const position = options.position ?? "before";
    let targetLeafId: string | undefined;
    let selectedText: string | undefined;
    if (position === "after") {
      const selectedIndex = branch.findIndex((entry) => entry.id === selectedEntry.id);
      if (selectedEntry.message.role !== "user") {
        // Assistant entries can be followed by tool-result entries that belong
        // to the same visible response. Include those, but stop before the next
        // assistant/user message so forking an earlier response does not keep a
        // later response from the same user turn.
        const nextMessageIndex = branch.findIndex(
          (entry, index) =>
            index > selectedIndex &&
            entry.type === "message" &&
            (entry.message.role === "user" ||
              entry.message.role === "assistant" ||
              userAnswerText(entry.message) !== undefined),
        );
        targetLeafId =
          nextMessageIndex > selectedIndex
            ? (branch[nextMessageIndex - 1]?.id ?? selectedEntry.id)
            : (branch[branch.length - 1]?.id ?? selectedEntry.id);
      } else {
        const nextUserIndex = branch.findIndex(
          (entry, index) =>
            index > selectedIndex && entry.type === "message" && entry.message.role === "user",
        );
        targetLeafId =
          nextUserIndex > selectedIndex
            ? (branch[nextUserIndex - 1]?.id ?? selectedEntry.id)
            : (branch[branch.length - 1]?.id ?? selectedEntry.id);
      }
    } else if (position === "at") {
      targetLeafId = selectedEntry.id;
    } else {
      targetLeafId = selectedEntry.parentId ?? undefined;
      selectedText =
        messageText(selectedEntry.message as unknown as Record<string, unknown>) || undefined;
    }

    const targetWorkspace = options.targetWorkspace;
    await this.registerWorkspaceRef(targetWorkspace);
    const sameWorkspace = resolve(targetWorkspace.path) === resolve(sourceRecord.workspace.path);

    // Build a branched SessionManager containing only the history up to the fork point.
    let branchedManager: SessionManager;
    if (!targetLeafId) {
      // Forking before the first user message: start a fresh empty session in the target.
      branchedManager = SessionManager.create(targetWorkspace.path);
      branchedManager.newSession({
        parentSession: sourceFile,
        ...(options.sessionId ? { id: options.sessionId } : {}),
      });
    } else if (sameWorkspace) {
      const opened = SessionManager.open(sourceFile);
      const forkedPath = opened.createBranchedSession(targetLeafId);
      if (!forkedPath) {
        throw new Error(`Failed to create forked session from ${sessionKey(sourceRef)}.`);
      }
      branchedManager = opened;
    } else {
      const forked = SessionManager.forkFrom(sourceFile, targetWorkspace.path);
      const fullForkPath = forked.getSessionFile();
      let forkedPath: string | undefined;
      try {
        forkedPath = forked.createBranchedSession(targetLeafId);
        if (!forkedPath) {
          throw new Error(`Failed to create forked session from ${sessionKey(sourceRef)}.`);
        }
      } catch (error) {
        await removeIntermediateForkSession(fullForkPath, undefined);
        throw error;
      }
      await removeIntermediateForkSession(fullForkPath, forkedPath);
      branchedManager = forked;
    }
    if (targetLeafId && options.sessionId) {
      branchedManager = await moveSessionToId(branchedManager, options.sessionId);
    }

    const forkConfig = sessionConfigOf(branchedManager);
    const forkProvider = forkConfig?.provider;
    const forkModelId = forkConfig?.modelId;
    const billingHolder: BillingHolder = { billing: readBillingEntry(branchedManager) };
    const createOptions: PiCreateAgentSessionOptions = {
      modelRuntime: await this.sessionModelRuntime(billingHolder),
      ...this.baseCreateOptions(targetWorkspace, branchedManager, options.extensionFlagValues),
      ...(forkProvider && forkModelId
        ? {
            // A model the source session used may not exist in the target
            // workspace; fall back to the runtime default rather than failing.
            resolveInitialModel: (modelRuntime: ModelRuntime) =>
              modelRuntime.getModel(forkProvider, forkModelId),
          }
        : {}),
      ...(forkConfig?.thinkingLevel
        ? {
            thinkingLevel: forkConfig.thinkingLevel as NonNullable<
              CreateAgentSessionOptions["thinkingLevel"]
            >,
          }
        : {}),
    };

    let runtime: AgentSessionRuntime;
    try {
      runtime = await this.createAgentSessionRuntimeImpl(createOptions);
    } catch (error) {
      await removeIntermediateForkSession(branchedManager.getSessionFile(), undefined);
      throw error;
    }
    const session = runtime.session;

    const title = options.title ?? sourceRecord.title;
    const record = this.createRecord(targetWorkspace, runtime, title, billingHolder);
    forcePersistPiSession(session.sessionManager);
    record.config = sessionConfigOf(session.sessionManager);
    const sessionFile = record.sessionFile ?? session.sessionManager.getSessionFile();
    if (sessionFile) {
      record.sessionFile = sessionFile;
      await this.catalogs.setSessionFile(record.ref, sessionFile);
    }

    this.records.set(sessionKey(record.ref), record);
    await this.bindSessionRuntimeOrDispose(record);
    this.reportLoadDiagnostics(record, runtime);
    await this.persistSnapshot(record);
    const snapshot = buildSnapshot(record);
    await this.emit(record, {
      type: "sessionOpened",
      sessionRef: record.ref,
      timestamp: nowIso(),
      snapshot,
    });
    return selectedText === undefined ? { snapshot } : { snapshot, selectedText };
  }

  private async resolveForkSource(
    sourceRef: SessionRef,
    options: ForkSessionOptions,
  ): Promise<{
    readonly sourceRecord: ManagedSessionRecord;
    readonly sourceFile: string;
    readonly branch: readonly SessionBranchEntry[];
    readonly selectedEntry: SessionMessageBranchEntry;
  }> {
    const sourceRecord = await this.ensureRecord(sourceRef);
    const sourceSession = this.requireSession(sourceRecord);
    const sourceManager = sourceSession.sessionManager;
    const sourceFile = sourceRecord.sessionFile ?? sourceManager.getSessionFile();
    if (!sourceFile) {
      throw new Error(
        `Session ${sessionKey(sourceRef)} cannot be forked because no session file is tracked.`,
      );
    }

    const branch = sourceManager.getBranch();
    const selectedEntry = resolveForkSourceEntry(
      branch,
      displayMessagesFromSession(sourceManager),
      options,
    );
    if (!selectedEntry) {
      const selector =
        options.sourceMessageId !== undefined
          ? `message ${options.sourceMessageId}`
          : options.sourceMessageIndex !== undefined
            ? `rendered message index ${options.sourceMessageIndex}`
            : `user message index ${options.userMessageIndex}`;
      throw new Error(`Cannot fork session ${sessionKey(sourceRef)}: no ${selector}.`);
    }

    return { sourceRecord, sourceFile, branch, selectedEntry };
  }

  async openSession(sessionRef: SessionRef): Promise<SessionSnapshot> {
    const record = await this.ensureRecord(sessionRef);
    await this.touchWorkspace(record.workspace.workspaceId);
    const snapshot = buildSnapshot(record);
    await this.emit(record, {
      type: "sessionOpened",
      sessionRef: record.ref,
      timestamp: nowIso(),
      snapshot,
    });
    return snapshot;
  }

  /** Withdraws the session's pending queuedStartGate request; nothing starts for it. */
  private abortQueuedStartWait(record: ManagedSessionRecord): void {
    record.queuedStartWait?.abort();
    record.queuedStartWait = undefined;
  }

  async archiveSession(sessionRef: SessionRef): Promise<void> {
    const archiving = this.records.get(sessionKey(sessionRef));
    if (archiving) this.abortQueuedStartWait(archiving);
    await this.updateArchivedState(sessionRef, nowIso());
  }

  /**
   * Archives only a session with nothing in flight: no run, queue, pending start,
   * or open host dialog. It never stops or drains work. The caller decides whether
   * the session's work is finished; this guard only makes the write atomic.
   */
  async archiveSessionIfIdle(sessionRef: SessionRef): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    const session = this.requireSession(record);
    if (
      isRecordBusy(record) ||
      record.runAwaitingSettle ||
      (record.status !== "idle" && record.status !== "failed") ||
      record.queuedMessages.length > 0 ||
      record.queuedStartScheduled ||
      record.sendsSettling > 0 ||
      record.queueStepsPending > 0 ||
      session.pendingMessageCount > 0 ||
      record.startingQueuedMessage ||
      record.pendingHostUiRequests.size > 0
    ) {
      throw new Error(
        "The thread is running, waiting, or has queued messages; it was not archived.",
      );
    }
    // Set before the first await, so a new prompt cannot slip between the busy check and the
    // write (a send in the meantime revives the thread).
    const archivedAt = nowIso();
    record.archivedAt = archivedAt;
    this.abortQueuedStartWait(record);
    try {
      // One catalog step commits the stamp, so a failure leaves memory and the catalog agreeing.
      await this.upsertSnapshotEntry(record);
    } catch (error) {
      // Nothing was committed: the stamp must not stay for a later snapshot to save.
      if (record.archivedAt === archivedAt) record.archivedAt = undefined;
      throw error;
    }
    await this.emit(record, sessionUpdatedEvent(record));
  }

  async unarchiveSession(sessionRef: SessionRef): Promise<void> {
    await this.updateArchivedState(sessionRef, undefined);
  }

  sendUserMessage(
    sessionRef: SessionRef,
    input: SessionMessageInput,
    options?: SendMessageOptions,
  ): Promise<void> {
    const key = sessionKey(sessionRef);
    const sent = this.sendAfterPicks(sessionRef, input, options, this.pickChains.get(key));
    const sends = this.sendsInFlight.get(key) ?? new Set<Promise<void>>();
    const forget = () => {
      sends.delete(ended);
      if (sends.size === 0 && this.sendsInFlight.get(key) === sends) this.sendsInFlight.delete(key);
    };
    const ended: Promise<void> = sent.then(forget, forget);
    this.sendsInFlight.set(key, sends.add(ended));
    return sent;
  }

  private async sendAfterPicks(
    sessionRef: SessionRef,
    input: SessionMessageInput,
    options: SendMessageOptions | undefined,
    picks: Promise<void> | undefined,
  ): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    // Counted until the send marks the session busy, so an idle-only archive cannot
    // slip in while it waits for reloads to settle.
    record.sendsSettling += 1;
    let sending: Promise<void>;
    try {
      if (picks) await picks;
      await this.settleReloadsBeforeSend(record);
      record.queuedStartFailed = false;
      this.abortQueuedStartWait(record);
      sending = this.sendReadyMessage(record, {
        ...input,
        revivesArchived: input.restoresArchived === true,
        refusesArchived: input.restoresArchived !== true,
        onAccepted: options?.onAccepted,
      });
    } finally {
      record.sendsSettling -= 1;
    }
    return sending;
  }

  /** Synchronous until the session counts as busy (promptStarting, or a command running). */
  private async sendReadyMessage(record: ManagedSessionRecord, input: SendInput): Promise<void> {
    const session = this.requireSession(record);
    this.ensureSendBilling(record);
    const isExtensionCommand =
      !input.threadMessage &&
      !input.note &&
      !input.literal &&
      this.isExtensionCommand(session, input.text);
    // Checked here, with no await since the send's last one, so an archive that landed
    // meanwhile is never undone by a message that is not the user's.
    if (refusedWhileArchived(record, input)) {
      throw new Error(ARCHIVED_THREAD_ERROR);
    }
    if (input.extensionCommandOnly && !isExtensionCommand) {
      throw new Error(`${input.text.trim().split(/\s/, 1)[0]} is not an extension command`);
    }
    const userMessage = !input.threadMessage && !input.note && !isExtensionCommand;
    const shell =
      input.threadMessage || input.note || input.literal
        ? undefined
        : parseShellCommand(input.text);
    if (shell && !session.isStreaming) {
      if (userMessage) this.goOnAfterStop(record);
      return this.sendShellCommand(record, session, input, shell);
    }
    // A caller waiting for the accept must not have the message deferred by a settling run.
    const settling = input.onAccepted !== undefined && record.runAwaitingSettle;
    if (!isExtensionCommand && (settling || (session.isStreaming && !input.deliverAs))) {
      throw sessionBusyError();
    }
    if (userMessage) this.goOnAfterStop(record);

    // A command can wait on the person (a sign-in dialog), so a reload waits for it. Counted
    // from here so a pending reload cannot start during the awaits before pi runs it.
    if (isExtensionCommand) record.extensionCommandsRunning += 1;
    try {
      const send = () => this.sendCheckedMessage(record, session, input, isExtensionCommand);
      await (isExtensionCommand ? userCommand.run(true, send) : send());
    } finally {
      if (isExtensionCommand) {
        record.extensionCommandsRunning -= 1;
        this.whenIdle(record);
      }
    }
  }

  /**
   * Runs a `!` or `!!` message through pi's own bash execution, as terminal pi does. The thread
   * counts as running meanwhile, so Stop shows and further sends queue. The command never
   * reaches the model; its recorded output does, on the next turn, unless it was `!!`.
   * Synchronous until the thread counts as busy.
   */
  private async sendShellCommand(
    record: ManagedSessionRecord,
    session: AgentSession,
    input: SendInput,
    shell: ParsedShellCommand,
  ): Promise<void> {
    if (isRecordBusy(record)) {
      throw new Error("The thread is busy. Wait for it to finish or stop it first.");
    }
    const runId = crypto.randomUUID();
    const startedAt = nowIso();
    const { command, excludeFromContext } = shell;
    record.runningRunId = runId;
    const run: ShellRun = { cancelRequested: false, live: undefined };
    record.shellRuns.set(runId, run);
    record.status = "running";
    record.updatedAt = startedAt;
    // A queued command that is running has started; it must not go back on the queue.
    const queued = record.startingQueuedMessage;
    record.startingQueuedMessage = undefined;
    if (input.revivesArchived) record.archivedAt = undefined;
    record.config = sessionConfigOf(session.sessionManager);
    record.preview = truncate(input.text.trim());

    const liveItem: SessionTranscriptShell = {
      kind: "shell",
      id: `shell-live:${runId}`,
      createdAt: startedAt,
      command,
      output: "",
      cancelled: false,
      truncated: false,
      excludeFromContext,
      status: "running",
    };
    let recorded: SessionTranscriptShell | undefined;
    let failure: unknown;
    const refusal = new Error(ARCHIVED_THREAD_ERROR);
    try {
      await this.persistSnapshot(record);
      if (queued) {
        await this.emit(record, {
          type: "queuedMessageStarted",
          sessionRef: record.ref,
          timestamp: startedAt,
          message: queued,
        });
      }
      await this.emit(record, sessionUpdatedEvent(record));

      // Extensions can take over, as in terminal pi: a returned result is recorded as it is, and
      // returned operations run the command somewhere else. A handler that throws has been
      // reported by pi, and the command is not run locally instead.
      let handled: Awaited<
        ReturnType<NonNullable<AgentSession["extensionRunner"]>["emitUserBash"]>
      >;
      // Before any extension hook can see the command.
      if (refusedWhileArchived(record, input)) throw refusal;
      try {
        handled = await session.extensionRunner?.emitUserBash({
          type: "user_bash",
          command,
          excludeFromContext,
          cwd: session.sessionManager.getCwd(),
        });
      } catch {
        return;
      }

      const recordedItem = (
        result: {
          readonly output: string;
          readonly exitCode?: number | undefined;
          readonly cancelled: boolean;
          readonly truncated: boolean;
          readonly fullOutputPath?: string | undefined;
        },
        base: SessionTranscriptShell,
      ): SessionTranscriptShell => {
        const leaf = session.sessionManager.getLeafEntry();
        const entryId =
          leaf?.type === "message" &&
          leaf.message.role === "bashExecution" &&
          leaf.message.command === command
            ? leaf.id
            : undefined;
        return {
          ...base,
          ...(entryId ? { sourceMessageId: entryId } : {}),
          output: result.output,
          ...(result.exitCode !== undefined ? { exitCode: result.exitCode } : {}),
          cancelled: result.cancelled,
          truncated: result.truncated,
          ...(result.fullOutputPath ? { fullOutputPath: result.fullOutputPath } : {}),
          status: "done",
        };
      };

      if (handled?.result) {
        session.recordBashResult(command, handled.result, { excludeFromContext });
        recorded = recordedItem(handled.result, liveItem);
      } else if (run.cancelRequested) {
        // Stopped before the command started: it is recorded as cancelled, without running.
        const result = { output: "", exitCode: undefined, cancelled: true, truncated: false };
        session.recordBashResult(command, result, { excludeFromContext });
        recorded = recordedItem(result, liveItem);
      } else {
        run.live = liveItem;
        await this.emit(record, this.shellItemEvent(record, liveItem));
        // A Stop during that announcement found no command to abort. Nothing awaits between this
        // check and executeBash registering its abort controller, so none can slip past it.
        if (refusedWhileArchived(record, input)) throw refusal;
        const cancelled = run.cancelRequested;
        const result = cancelled
          ? { output: "", exitCode: undefined, cancelled: true, truncated: false }
          : await session.executeBash(
              command,
              (chunk) => {
                const current = run.live;
                if (!current) return;
                const grown = current.output + chunk;
                const next: SessionTranscriptShell = {
                  ...current,
                  output:
                    grown.length > LIVE_SHELL_OUTPUT_LIMIT
                      ? grown.slice(grown.length - LIVE_SHELL_OUTPUT_LIMIT)
                      : grown,
                  truncated: current.truncated || grown.length > LIVE_SHELL_OUTPUT_LIMIT,
                };
                run.live = next;
                this.queueDriverEvents(record, [this.shellItemEvent(record, next)], {
                  persistSnapshot: false,
                });
              },
              {
                excludeFromContext,
                ...(handled?.operations ? { operations: handled.operations } : {}),
              },
            );
        if (cancelled) session.recordBashResult(command, result, { excludeFromContext });
        recorded = recordedItem(result, run.live ?? liveItem);
      }
    } catch (error) {
      failure = error;
    } finally {
      // Stop already made the thread idle, and a newer run may own it by now.
      if (record.runningRunId === runId) {
        record.runningRunId = undefined;
        record.status = "idle";
      }
      const last = run.live;
      record.shellRuns.delete(runId);
      record.updatedAt = nowIso();
      const events: SessionDriverEvent[] = [];
      if (recorded || last) {
        events.push(
          this.shellItemEvent(
            record,
            recorded ?? {
              ...last!,
              output: `${last!.output}\nBash command failed: ${
                failure instanceof Error ? failure.message : String(failure)
              }`,
              status: "done",
            },
          ),
        );
      }
      // A refusal is no failed run: the command was never handed over.
      if (failure !== undefined && failure !== refusal) {
        events.push({
          type: "runFailed",
          sessionRef: record.ref,
          timestamp: nowIso(),
          error: toSessionErrorInfo(failure, "SEND_FAILED"),
          runId,
        });
      }
      events.push(sessionUpdatedEvent(record));
      this.queueDriverEvents(record, events);
      this.whenIdle(record);
    }
    if (failure !== undefined) throw failure;
  }

  private shellItemEvent(
    record: ManagedSessionRecord,
    item: SessionTranscriptShell,
  ): SessionDriverEvent {
    return {
      type: "transcriptItemAppended",
      sessionRef: record.ref,
      timestamp: nowIso(),
      item,
      ...(record.runningRunId ? { runId: record.runningRunId } : {}),
    };
  }

  private async sendCheckedMessage(
    record: ManagedSessionRecord,
    session: AgentSession,
    input: SendInput,
    isExtensionCommand: boolean,
  ): Promise<void> {
    const isQueuedMessage = session.isStreaming && !isExtensionCommand && Boolean(input.deliverAs);
    const before = {
      status: record.status,
      updatedAt: record.updatedAt,
      preview: record.preview,
    };
    const runId = isQueuedMessage || isExtensionCommand ? undefined : crypto.randomUUID();
    if (!isQueuedMessage && !isExtensionCommand) {
      record.cancellationRequested = false;
      record.abortOnRunStart = false;
      // Stop can arrive from here on, before Pi has a run to abort.
      record.promptStarting = true;
    }
    record.runningRunId = runId ?? record.runningRunId;
    record.status = isQueuedMessage || isExtensionCommand ? record.status : "running";
    record.updatedAt = nowIso();
    const mine = { updatedAt: record.updatedAt, preview: undefined as string | undefined };
    // The user's own prompt to a thread brings it back from the archive. A queued message
    // starting does not: the user may have archived the thread while it ran.
    if (input.revivesArchived && !isExtensionCommand) record.archivedAt = undefined;
    record.config = sessionConfigOf(session.sessionManager);
    // A card button's command is not something the user said, so it leaves the preview.
    if (!input.extensionCommandOnly && !input.note) record.preview = truncate(input.text);
    mine.preview = record.preview;
    // Refuses a message that is not the user's once the thread is archived, and undoes only
    // what this send changed: a Stop or another change that came meanwhile is left alone.
    // The check is synchronous: nothing may await between it and handing the message to pi.
    const mustRefuse = (): boolean => refusedWhileArchived(record, input);
    const undoRefusedSend = async (reason = new Error(ARCHIVED_THREAD_ERROR)): Promise<Error> => {
      if (runId !== undefined) {
        record.promptStarting = false;
        // A run that started meanwhile (an extension's) has taken over this run id.
        const adopted = record.runAwaitingSettle || session.isStreaming;
        if (record.runningRunId === runId && !adopted) {
          record.runningRunId = undefined;
          record.status = before.status;
        }
      }
      if (record.updatedAt === mine.updatedAt) record.updatedAt = before.updatedAt;
      if (record.preview === mine.preview) record.preview = before.preview;
      // A config edit that came meanwhile stays: take the config from the runtime as it is now.
      record.config = sessionConfigOf(session.sessionManager);
      await this.persistSnapshot(record).catch(() => undefined);
      await this.emit(record, sessionUpdatedEvent(record)).catch(() => undefined);
      this.whenIdle(record);
      return reason;
    };
    try {
      await this.persistSnapshot(record);
      await this.emit(record, sessionUpdatedEvent(record));
    } catch (error) {
      record.promptStarting = false;
      throw error;
    }

    // An extension reload during the awaits above can unregister the command, and pi would
    // then send the text to the model. Refuse outside the try so the thread is left alone.
    if (input.extensionCommandOnly && !this.isExtensionCommand(session, input.text)) {
      throw new Error(`${input.text.trim().split(/\s/, 1)[0]} is no longer an extension command`);
    }
    // An archive can land during the awaits above. This check comes after the last await before
    // the prompt, and a queued message is checked again inside its queue step.
    if (mustRefuse()) throw await undoRefusedSend();
    // Another run can start during those awaits too, and pi would defer or refuse this prompt.
    if (
      input.onAccepted !== undefined &&
      !isQueuedMessage &&
      !isExtensionCommand &&
      (record.runAwaitingSettle || session.isStreaming)
    ) {
      throw await undoRefusedSend(sessionBusyError());
    }
    let refused: Error | undefined;
    let accepted = false;

    try {
      const images = input.attachments?.flatMap(
        (attachment: NonNullable<SessionMessageInput["attachments"]>[number]) =>
          attachment.kind === "image"
            ? [
                {
                  type: "image" as const,
                  data: attachment.data,
                  mimeType: attachment.mimeType,
                },
              ]
            : [],
      );
      const promptText = injectFileAttachmentPreamble(input.text, input.attachments);
      // Over the runtime process the callback returns a promise, which rejects when main is gone.
      const reportAccepted = (): void => {
        accepted = true;
        Promise.resolve(input.onAccepted?.()).catch(() => undefined);
      };
      let promptSave: PromptSave | undefined;
      const preflightResult = (result?: string): void => {
        if (result === "started") {
          promptSave = { messageId: input.messageId, report: reportAccepted, saved: undefined };
          record.promptSave = promptSave;
        } else reportAccepted();
      };
      if (isQueuedMessage) {
        // The queued-vs-prompt decision was made before the persistSnapshot/emit
        // awaits above; the agent may have finished its turn in that window. A
        // steer/follow-up now would attach to nothing and be silently dropped,
        // so re-check the live streaming state and surface a retryable error
        // instead. The catch below rolls back the optimistic queued entry.
        const finished = () =>
          new Error(
            "Session finished streaming before the queued message could be delivered. Retry to send it as a new turn.",
          );
        if (!session.isStreaming) throw finished();
        // Added to pi's queue as it is, in a queue step so it can't interleave with a change.
        if (
          input.deliverAs === "steer" &&
          !input.threadMessage &&
          !input.literal &&
          parseShellCommand(input.text)
        ) {
          throw new Error("A shell command cannot steer a running turn. Queue it as a follow-up.");
        }
        const entry = queuedMessageFromInput(input, record.updatedAt);
        let queued = false;
        await this.queueStep(record, async (current) => {
          if (!current.isStreaming) throw finished();
          // The step waited for earlier ones; an archive may have landed meanwhile. Nothing
          // awaits between this check and handing the message to pi's queue.
          if (mustRefuse()) {
            refused = await undoRefusedSend();
            return;
          }
          record.queuedMessages = threadMessagesBeforeShell([...record.queuedMessages, entry]);
          try {
            // A shell command, and what is queued behind it, waits in the app (see queueWithPi).
            if (!record.queueHeldFromPi && heldByPi(record.queuedMessages).includes(entry)) {
              await this.queueMessageWithPi(current, entry);
            }
          } catch (error) {
            record.queuedMessages = record.queuedMessages.filter((message) => message !== entry);
            throw error;
          }
          queued = true;
        });
        if (refused) throw refused;
        // The step is skipped when the session closed while it waited.
        if (!queued) throw finished();
        record.updatedAt = nowIso();
        // The message is queued now, so a failure to save or announce it is not a failed send.
        await this.saveQueueChange(record);
      } else if (isExtensionCommand) {
        await session.prompt(promptText, {
          ...(images && images.length > 0 ? { images } : {}),
          source: "interactive",
          preflightResult,
        });
      } else {
        try {
          if (input.note) {
            await session.sendCustomMessage(
              { customType: input.note.customType, content: input.text, display: true },
              { triggerTurn: true },
            );
          } else if (input.threadMessage) {
            await session.sendCustomMessage(threadCustomMessage(input.text, input.threadMessage), {
              triggerTurn: true,
            });
          } else {
            record.nextUserSentFrom = input.sentFrom;
            await promptWithMessageId(
              session,
              promptText,
              {
                ...(images && images.length > 0 ? { images } : {}),
                ...(input.literal ? { expandPromptTemplates: false } : {}),
                source: "interactive",
                preflightResult,
              },
              input.messageId,
            );
            if (promptSave && !promptSave.saved) throw new Error(MESSAGE_NOT_SAVED_ERROR);
          }
        } finally {
          record.promptSave = undefined;
          record.nextUserSentFrom = undefined;
          record.promptStarting = false;
          // No run started for this prompt, so a pause asked for meanwhile has nothing to end.
          if (!record.runAwaitingSettle) record.pauseRequested = false;
          if (record.abortOnRunStart) {
            // Pi never started a run for this prompt, so nothing is left to stop.
            record.abortOnRunStart = false;
            record.cancellationRequested = false;
          }
          // pi's agent_settled arrives inside prompt(), while the send still counted as busy.
          this.whenIdle(record);
        }
      }

      if (isExtensionCommand) {
        await this.syncRecordAfterSessionMutation(record, { emitUpdate: true });
      }
    } catch (error) {
      // A card button's command failing says nothing about the thread, which may be mid-run:
      // leave its state alone and let the app report the failure.
      if (input.extensionCommandOnly) throw error;
      // A refusal has already undone the send's own changes.
      if (refused && error === refused) throw error;
      if (!isQueuedMessage) {
        record.runningRunId = undefined;
      }
      if (!isQueuedMessage && !isExtensionCommand) {
        record.promptStarting = false;
        // A prompt that failed before a run started has no turn end to run the reload.
        this.whenIdle(record);
      }
      if (isQueuedMessage) {
        // The run may have settled while the message waited to be queued.
        if (record.session?.isStreaming || isRecordBusy(record)) record.status = "running";
      } else {
        record.status = isExtensionCommand ? "idle" : "failed";
      }
      record.updatedAt = nowIso();
      record.preview = error instanceof Error ? error.message : String(error);
      await this.persistSnapshot(record);
      await this.emit(record, {
        type: "runFailed",
        sessionRef: record.ref,
        timestamp: nowIso(),
        error: toSessionErrorInfo(error, "SEND_FAILED"),
        ...(input.messageId && !accepted ? { unsentMessageId: input.messageId } : {}),
        ...(runId ? { runId } : {}),
        ...(record.handQueueOnRunStart ? { resumeNotStarted: true as const } : {}),
      });
      await this.emit(record, sessionUpdatedEvent(record));
      throw error;
    }
  }

  /**
   * A reload swaps the session's extensions and tools, so a message goes to the reloaded ones.
   * It waits for reloads in flight (looping, as one can queue behind another) and, when a turn
   * just ended with a reload pending that has not started yet (its run waits for the event
   * queue), starts that reload now rather than letting a new turn slip in with the old tools.
   */
  private async settleReloadsBeforeSend(record: ManagedSessionRecord): Promise<void> {
    for (;;) {
      if (record.reloadInFlight) {
        await record.reloadInFlight.catch(() => undefined);
      } else if (record.reloadPending && !record.closed && !isRecordBusy(record)) {
        await this.runReload(record).catch((error: unknown) => {
          console.warn(
            `[pi-sdk-driver] pending reload failed for ${sessionKey(record.ref)}:`,
            error,
          );
        });
      } else {
        return;
      }
    }
  }

  async replaceQueuedMessages(
    sessionRef: SessionRef,
    messages: readonly SessionQueuedMessage[],
    options: { readonly restoresArchived?: boolean; readonly editedMessageId?: string } = {},
  ): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    this.requireSession(record);
    if (
      messages.some(
        (message) => message.mode === "steer" && !message.threadMessage && isShellMessage(message),
      )
    ) {
      throw new Error("A shell command cannot steer a running turn. Queue it as a follow-up.");
    }
    // Messages new to the queue that are not the user's. Each is checked again, with nothing
    // awaited before it reaches pi, because earlier messages are handed over first.
    const refusable = new Set<string>();
    let refusedAfterArchive = false;
    let ran = false;
    // Puts the queue back as it was, for a write pi rejects: a failed write queues nothing.
    let restore: () => void = () => undefined;
    const written = this.changeQueue(
      record,
      (session) => {
        ran = true;
        // The app's list can still hold messages pi has delivered; they must not go back to pi.
        forgetDeliveredQueuedMessages(record, session);
        const { editedMessageId } = options;
        if (
          editedMessageId !== undefined &&
          (!record.queuedMessages.some((message) => message.id === editedMessageId) ||
            record.taken.some((message) => message.id === editedMessageId))
        ) {
          throw new Error(QUEUED_MESSAGE_GONE_ERROR);
        }
        const next = messages
          .filter(
            (message) =>
              !record.startedQueuedMessageIds.has(message.id) &&
              !alreadyTaken(record, session, message),
          )
          .map((message) => {
            const taken = record.taken.find((item) => item.id === message.id);
            return taken ? { ...taken, mode: message.mode } : message;
          });
        // An archived thread takes only what its queue already holds (an edit or removal), or a
        // message the user sends now. A copy of something Stop cleared would restart it.
        if (record.archivedAt) {
          const queuedIds = new Set(record.queuedMessages.map((message) => message.id));
          const added = next.filter((message) => !queuedIds.has(message.id));
          if (
            added.length > 0 &&
            !(
              options.restoresArchived &&
              added.every((message) => !record.acceptedQueuedMessageIds.has(message.id))
            )
          ) {
            throw new Error(ARCHIVED_THREAD_ERROR);
          }
        }
        const previous = record.queuedMessages;
        const acceptedBefore = new Set(record.acceptedQueuedMessageIds);
        const archivedAt = record.archivedAt;
        restore = () => {
          record.queuedMessages = previous.filter(
            (message) =>
              !record.startedQueuedMessageIds.has(message.id) &&
              !alreadyTaken(record, session, message),
          );
          for (const id of record.acceptedQueuedMessageIds) {
            if (!acceptedBefore.has(id)) record.acceptedQueuedMessageIds.delete(id);
          }
          record.archivedAt ??= archivedAt;
        };
        // A queued answer to a card shown again cannot be removed by the app.
        const nextIds = new Set(next.map((message) => message.id));
        const keptAnswers = previous.filter(
          (message) =>
            message.threadMessage?.restoredAnswer !== undefined &&
            !nextIds.has(message.id) &&
            !record.startedQueuedMessageIds.has(message.id),
        );
        record.queuedMessages = answersFirst(
          threadMessagesBeforeShell(
            [...keptAnswers, ...next].map((message) => cloneQueuedMessage(message)),
          ),
        );
        record.queuedStartFailed = false;
        // A newly queued message from the user brings the thread back from the archive, as a
        // direct send does. Editing, removing, or a late copy of a message accepted before
        // (Stop clears the queue) does not.
        let accepted = false;
        for (const message of record.queuedMessages) {
          if (record.acceptedQueuedMessageIds.has(message.id)) continue;
          record.acceptedQueuedMessageIds.add(message.id);
          accepted = true;
          if (!options.restoresArchived) refusable.add(message.id);
        }
        if (accepted && options.restoresArchived) record.archivedAt = undefined;
      },
      (message) => {
        if (!refusable.has(message.id) || !record.archivedAt) return false;
        record.queuedMessages = record.queuedMessages.filter((entry) => entry.id !== message.id);
        record.acceptedQueuedMessageIds.delete(message.id);
        refusedAfterArchive = true;
        return true;
      },
      () => restore(),
    );
    try {
      await written;
    } catch (error) {
      await this.saveQueueChange(record);
      throw error;
    }
    // The step is skipped when the session closed while it waited.
    if (!ran) {
      throw new Error("The thread's session closed before the queue could change. Try again.");
    }
    if (refusedAfterArchive) throw new Error(ARCHIVED_THREAD_ERROR);

    if (record.queuedMessages.length === 0) this.abortQueuedStartWait(record);
    record.updatedAt = nowIso();
    // The queue has changed now, so a failure to save or announce it is not a failed write.
    await this.saveQueueChange(record);
    // The app queues while it believes a turn is running, but pi may have settled already.
    this.startQueuedMessageWhenIdle(record);
  }

  private async saveQueueChange(record: ManagedSessionRecord): Promise<void> {
    try {
      await this.persistSnapshot(record);
    } catch (error) {
      console.warn(`[pi-sdk-driver] could not save the queue of ${sessionKey(record.ref)}:`, error);
    }
    await this.emit(record, sessionUpdatedEvent(record));
  }

  /**
   * Every change to the queue is one step, run one at a time: `update` changes queuedMessages
   * while pi's queue still matches the list as the last step left it, then pi's queue is rebuilt
   * from the new list. An older rebuild can then never add back what a newer list dropped.
   * When the rebuild fails, `restore` puts the list back and pi's queue is rebuilt from that.
   */
  private changeQueue(
    record: ManagedSessionRecord,
    update: (session: AgentSession) => boolean | void = () => undefined,
    refuse?: (message: SessionQueuedMessage) => boolean,
    restore?: () => void,
  ): Promise<void> {
    return this.queueStep(record, async (session) => {
      // An update that changed nothing returns false, and pi's queue is left as it is.
      if (update(session) === false) return;
      session.clearQueue();
      // A pause keeps pi's queue empty: pi would continue the run to deliver from it.
      if (record.queueHeldFromPi) return;
      try {
        await this.queueWithPi(record, session, record.queuedMessages, refuse);
      } catch (error) {
        if (restore) {
          restore();
          session.clearQueue();
          // A pause can have been asked for while the rebuild ran.
          if (!record.queueHeldFromPi) {
            await this.queueWithPi(record, session, record.queuedMessages, refuse).catch(
              (cause: unknown) => {
                console.warn(
                  `[pi-sdk-driver] could not restore the queue of ${sessionKey(record.ref)}:`,
                  cause,
                );
              },
            );
          }
        }
        throw error;
      }
    });
  }

  /** Runs `step` after every earlier queue step (see changeQueue). */
  private queueStep(
    record: ManagedSessionRecord,
    step: (session: AgentSession) => Promise<void>,
  ): Promise<void> {
    record.queueStepsPending += 1;
    const run = record.piQueueSync
      .catch(() => undefined)
      .then(async () => {
        const session = record.session;
        if (!session || record.closed) return;
        await step(session);
      })
      .finally(() => {
        record.queueStepsPending -= 1;
      });
    record.piQueueSync = run;
    return run;
  }

  private async queueWithPi(
    record: ManagedSessionRecord,
    session: AgentSession,
    messages: readonly SessionQueuedMessage[],
    refuse?: (message: SessionQueuedMessage) => boolean,
  ): Promise<void> {
    record.unhandedLiteralIds.clear();
    // A shell command never goes to pi's queue, and neither does anything behind it: pi would
    // run those in the turn, ahead of the command.
    for (const message of heldByPi(messages)) {
      if (record.taken.some((item) => item.id === message.id)) continue;
      if (refuse?.(message)) continue;
      if (message.literal && !session.isStreaming) {
        record.unhandedLiteralIds.add(message.id);
        continue;
      }
      await this.queueMessageWithPi(session, message);
    }
  }

  /**
   * pi reads its queue only during a turn and empties it before the turn settles, so a message
   * queued after that (the app still showed the turn running) waits for a turn nobody starts.
   * Once the session is idle and its events are delivered, the first queued message starts the
   * next turn and the rest stay queued behind it. A start that fails puts the message back and
   * waits for the person's next send or queue change, rather than retrying on its own.
   */
  private startQueuedMessageWhenIdle(record: ManagedSessionRecord): void {
    if (record.queuedMessages.length === 0 || record.closed) return;
    if (record.restoredRequestIds.size > 0) return;
    if (record.queuedStartScheduled) {
      record.queuedStartRecheck = true;
      return;
    }
    // Held until the started turn ends, so idle points inside it don't start another.
    record.queuedStartScheduled = true;
    record.queuedStartRecheck = false;
    let started = false;
    record.eventQueue
      .then(async () => {
        await this.settleReloadsBeforeSend(record);
        let first: SessionQueuedMessage | undefined;
        let dropped = false;
        let sent: Promise<void> | undefined;
        const gate = this.queuedStartGate;
        let candidate: SessionQueuedMessage | undefined;
        let granted = false;
        if (gate) {
          candidate = this.nextQueuedStartCandidate(record);
          if (!candidate) return;
          const asked = candidate;
          const controller = new AbortController();
          record.queuedStartWait = controller;
          try {
            await gate.acquire({ sessionRef: record.ref, messageId: asked.id }, controller.signal);
            granted = true;
          } catch (error) {
            if (controller.signal.aborted) {
              // The grant may have been made before the withdrawal reached the gate.
              gate.release(record.ref, asked.id);
              return;
            }
            console.warn(
              `[pi-sdk-driver] the queued start gate failed for ${sessionKey(record.ref)}:`,
              error,
            );
          } finally {
            if (record.queuedStartWait === controller) record.queuedStartWait = undefined;
          }
        }
        await this.changeQueue(record, (session) => {
          // A thread archived with messages still queued starts none of them.
          if (record.queuedStartFailed || isRecordBusy(record) || record.archivedAt) return false;
          if (record.billingHolder.stop) return false;
          if (record.reloadPending || record.reloadInFlight) {
            record.queuedStartRecheck = true;
            return false;
          }
          const listed = record.queuedMessages.length;
          const pending = forgetDeliveredQueuedMessages(record, session);
          dropped = pending.length < listed;
          // pi delivers steering before follow-ups, so a steer goes first, unless a shell command
          // is ahead of it.
          first = heldByPi(pending).find((message) => message.mode === "steer") ?? pending[0];
          if (!first) return false;
          if (candidate && first.id !== candidate.id) {
            // The grant was for another message; ask again for this one.
            record.queuedStartRecheck = true;
            first = undefined;
            return false;
          }
          const starting = first;
          record.queueHeldFromPi = false;
          record.queuedMessages = pending.filter((message) => message !== starting);
          // Shown in the transcript when pi starts it (see takeStartingQueuedMessage).
          record.startingQueuedMessage = starting;
          record.startedQueuedMessageIds.add(starting.id);
          record.unhandedLiteralIds.delete(starting.id);
          started = true;
          // pi's queue is cleared before the prompt reads it. sendReadyMessage marks the session
          // busy before its first await, so nothing else starts a turn in between.
          session.clearQueue();
          sent = this.sendReadyMessage(record, {
            text: starting.text,
            messageId: starting.id,
            ...(starting.attachments ? { attachments: starting.attachments } : {}),
            ...(starting.threadMessage ? { threadMessage: starting.threadMessage } : {}),
            ...(starting.literal ? { literal: true } : {}),
            ...(starting.sentFrom ? { sentFrom: starting.sentFrom } : {}),
            refusesArchived: true,
          });
          sent.catch(() => undefined);
        });
        if (!first || !sent) {
          if (granted && candidate) gate?.release(record.ref, candidate.id);
          if (dropped) await this.saveQueueChange(record);
          return;
        }
        const starting = first;
        try {
          await sent;
          if (record.startingQueuedMessage === starting) {
            // An extension handled it, so pi saves no message.
            record.startingQueuedMessage = undefined;
            record.updatedAt = nowIso();
            await this.saveQueueChange(record);
          }
          const answer = starting.threadMessage?.restoredAnswer;
          if (answer) {
            await this.catalogs.sessions
              .setQuestionOpen(record.ref, answer.requestId, false)
              .catch((error: unknown) =>
                console.warn("[pi-sdk-driver] question mark failed:", error),
              );
          }
        } catch (error) {
          const neverStarted = record.startingQueuedMessage === starting;
          if (neverStarted && granted && candidate) gate?.release(record.ref, candidate.id);
          if (neverStarted && !record.closed) {
            // pi never took it: back to the front, and no more starts until the person acts.
            await this.changeQueue(record, () => {
              record.startedQueuedMessageIds.delete(starting.id);
              record.queuedStartFailed = true;
              record.queuedMessages = [starting, ...record.queuedMessages];
              record.startingQueuedMessage = undefined;
            });
            record.updatedAt = nowIso();
            await this.persistSnapshot(record);
            await this.emit(record, sessionUpdatedEvent(record));
          }
          throw error;
        } finally {
          if (record.startingQueuedMessage === starting) record.startingQueuedMessage = undefined;
        }
      })
      .catch((error: unknown) => {
        console.warn(
          `[pi-sdk-driver] starting a queued message failed for ${sessionKey(record.ref)}:`,
          error,
        );
      })
      .finally(() => {
        record.queuedStartScheduled = false;
        // A message queued as the started turn ended is now the next one's.
        if (started || record.queuedStartRecheck) this.startQueuedMessageWhenIdle(record);
      });
  }

  /** The message startQueuedMessageWhenIdle would start now, or undefined when none may start. */
  private nextQueuedStartCandidate(record: ManagedSessionRecord): SessionQueuedMessage | undefined {
    if (record.closed || record.queuedStartFailed || isRecordBusy(record) || record.archivedAt) {
      return undefined;
    }
    if (record.billingHolder.stop) return undefined;
    if (record.reloadPending || record.reloadInFlight) {
      record.queuedStartRecheck = true;
      return undefined;
    }
    return (
      heldByPi(record.queuedMessages).find((message) => message.mode === "steer") ??
      record.queuedMessages[0]
    );
  }

  /**
   * Asks the active run to end after its current step (see installStepEnd). A thread with no
   * run active or starting is left alone. pi's own queue is emptied and stays empty until the
   * run settles; the app's queue is kept.
   */
  async requestPause(sessionRef: SessionRef): Promise<void> {
    const record = this.records.get(sessionKey(sessionRef));
    if (!record?.session || record.closed) return;
    if (!record.runAwaitingSettle && !record.promptStarting && !record.session.isStreaming) return;
    record.pauseRequested = true;
    record.queueHeldFromPi = true;
    await this.queueStep(record, async (session) => {
      session.clearQueue();
    });
  }

  /**
   * Continues a thread whose run a pause ended (or cut off), with a saved, shown note that
   * starts the run. Resolves once pi's run is active; its queue is then handed to pi.
   */
  async resumeAfterPause(
    sessionRef: SessionRef,
    note: { readonly customType: string; readonly text: string },
  ): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    // Resume is no send and no pick: a thread stopped for its billing stays stopped.
    if (record.billingHolder.stop) return;
    record.sendsSettling += 1;
    let sending: Promise<void>;
    let resolveStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      resolveStarted = resolve;
    });
    try {
      await this.settleReloadsBeforeSend(record);
      record.queuedStartFailed = false;
      this.abortQueuedStartWait(record);
      // Waiting thread messages ride right after the note, in its request (pi's nextTurn).
      await this.queueStep(record, async (session) => {
        const waiting = record.queuedMessages.filter(
          (message) => message.threadMessage && !record.startedQueuedMessageIds.has(message.id),
        );
        record.queuedMessages = record.queuedMessages.filter(
          (message) => !waiting.includes(message),
        );
        await this.holdForNextRun(record, session, waiting);
      });
      record.handQueueOnRunStart = () => {
        record.queueHeldFromPi = false;
        record.handQueueOnRunStart = undefined;
        this.changeQueue(record).catch((error: unknown) => {
          console.warn(
            `[pi-sdk-driver] queue hand-over failed for ${sessionKey(record.ref)}:`,
            error,
          );
        });
        resolveStarted();
      };
      sending = this.sendReadyMessage(record, {
        text: note.text,
        note: { customType: note.customType },
        refusesArchived: true,
      });
    } finally {
      record.sendsSettling -= 1;
    }
    // A send that ends before its run starts must reject through `done`.
    const done = sending.finally(() => {
      record.handQueueOnRunStart = undefined;
    });
    done.catch(() => undefined);
    await Promise.race([started, done]);
  }

  /**
   * Hands thread messages to pi for the thread's next run. A message already held, or already in
   * the session, is skipped; the held list is updated before any await so overlapping calls
   * cannot hold one twice.
   */
  private async holdForNextRun(
    record: ManagedSessionRecord,
    session: AgentSession,
    messages: readonly SessionQueuedMessage[],
  ): Promise<void> {
    for (const message of messages) {
      const details = message.threadMessage;
      if (!details) continue;
      if (
        record.heldThreadMessages.some((held) => held.threadMessage?.id === details.id) ||
        sessionHasThreadMessage(session, details.id)
      ) {
        continue;
      }
      record.heldThreadMessages.push(message);
      // It is in pi's hands now: a later queue replacement must not bring it back.
      record.startedQueuedMessageIds.add(message.id);
      await session.sendCustomMessage(threadCustomMessage(message.text, details), {
        deliverAs: "nextTurn",
      });
    }
  }

  async cancelCurrentRun(
    sessionRef: SessionRef,
    options: { readonly keepQueue?: boolean } = {},
  ): Promise<void> {
    const record = this.records.get(sessionKey(sessionRef));
    if (!record?.session) {
      return;
    }
    this.abortQueuedStartWait(record);

    record.cancellationRequested = true;
    for (const run of record.shellRuns.values()) run.cancelRequested = true;
    record.session.abortBash();
    if (record.runAwaitingSettle) record.stopBeforeSettle = true;
    if (record.promptStarting && !record.session.isStreaming) {
      record.abortOnRunStart = true;
    }
    try {
      await record.session.abort();
    } catch (error) {
      // Abort is best-effort. Even if the runtime reports a failure we still
      // reset local run state below so the UI does not stay stuck on "running".
      console.warn(`[pi-sdk-driver] abort failed for ${sessionKey(record.ref)}:`, error);
    }

    // Aborting ends the current turn, so any steer/follow-up messages queued
    // against it can never be delivered. Clear both the SDK queue and our
    // mirror so the composer stops showing orphaned pending messages — matching
    // the SDK's own "clear the queue when the user aborts" convention.
    record.session?.clearQueue();
    if (!options.keepQueue) {
      record.queueHeldFromPi = record.billingHolder.stop !== undefined;
      // A thread message the stopped run did not take is not the user's to retype: it waits for
      // the thread's next run.
      await this.holdForNextRun(record, record.session, takeUnstartedThreadMessages(record));
      // Again after queue changes already on their way, so none of them refills it.
      this.queueStep(record, async (session) => {
        await this.holdForNextRun(record, session, takeUnstartedThreadMessages(record));
        session.clearQueue();
      }).catch(() => undefined);
    }
    record.runningRunId = undefined;
    record.status = "idle";
    // Updates the stopped run queued before this point still say "running". The idle update
    // goes after them, and Stop returns only once it is sent, so main never sees the stopped
    // thread running again.
    // A failed save rejects Stop, as before, instead of being swallowed by the queue.
    await this.persistSnapshot(record);
    this.queueDriverEvents(record, [sessionUpdatedEvent(record)], { persistSnapshot: false });
    await record.eventQueue;
    this.whenIdle(record);
  }

  /**
   * Adds a note to the thread's transcript that the user sees and the model reads on its next
   * turn, without starting one. A note sent during a run lands when that turn ends.
   */
  async appendThreadNote(
    sessionRef: SessionRef,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    const session = this.requireSession(record);
    await session.sendCustomMessage(
      {
        customType: note.customType,
        content: note.text,
        display: true,
        ...(note.details === undefined ? {} : { details: note.details }),
      },
      { triggerTurn: false },
    );
  }

  /** Note ids already sent to a live session, which may still hold them until its turn ends. */
  private readonly sentNoteIds = new WeakMap<object, Set<string>>();

  /**
   * Adds a note once per id and says whether the session has its entry yet. A caller keeps
   * the note until true: one held during a run is lost when the runtime exits.
   */
  async appendThreadNoteOnce(
    sessionRef: SessionRef,
    id: string,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<boolean> {
    const record = await this.ensureRecord(sessionRef);
    const session = this.requireSession(record);
    const saved = () =>
      session.sessionManager
        .getEntries()
        .some(
          (entry) =>
            entry.type === "custom_message" &&
            (entry.details as { readonly noteId?: unknown } | undefined)?.noteId === id,
        );
    if (saved()) return true;
    const sent = this.sentNoteIds.get(session) ?? new Set<string>();
    this.sentNoteIds.set(session, sent);
    // pi writes every held note before it goes idle, so one still missing then was lost.
    if (!sent.has(id) || !session.isStreaming) {
      // No await between the check and the send, so overlapping calls add one note.
      const adding = session.sendCustomMessage(
        {
          customType: note.customType,
          content: note.text,
          display: true,
          details: { ...(note.details as object | undefined), noteId: id },
        },
        { triggerTurn: false },
      );
      sent.add(id);
      await adding;
    }
    return saved();
  }

  /**
   * Holds thread messages out of sight until the thread's next run, which carries them after its
   * first message. Nothing is shown, saved or sent until then.
   */
  async holdThreadMessagesForNextRun(
    sessionRef: SessionRef,
    messages: readonly SessionQueuedMessage[],
  ): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    const session = this.requireSession(record);
    await this.holdForNextRun(record, session, messages);
    record.updatedAt = nowIso();
    await this.emit(record, sessionUpdatedEvent(record));
  }

  /**
   * Runs a session's picks one after another, in call order, each after the sends made before it.
   * A failed one does not stop the next.
   */
  private inPickOrder<T>(sessionRef: SessionRef, pick: () => Promise<T>): Promise<T> {
    const key = sessionKey(sessionRef);
    const picked = Promise.all([
      this.pickChains.get(key),
      ...(this.sendsInFlight.get(key) ?? []),
    ]).then(pick);
    const settled: Promise<void> = picked
      .catch(() => undefined)
      .then(() => {
        if (this.pickChains.get(key) === settled) this.pickChains.delete(key);
      });
    this.pickChains.set(key, settled);
    return picked;
  }

  setSessionModel(
    sessionRef: SessionRef,
    selection: SessionModelSelection,
    options: SessionModelPickOptions = {},
  ): Promise<SessionConfig> {
    return this.inPickOrder(sessionRef, () => this.applyModelPick(sessionRef, selection, options));
  }

  setSessionThinkingLevel(
    sessionRef: SessionRef,
    thinkingLevel: string | undefined,
  ): Promise<string> {
    return this.inPickOrder(sessionRef, () => this.applyThinkingPick(sessionRef, thinkingLevel));
  }

  private async applyModelPick(
    sessionRef: SessionRef,
    selection: SessionModelSelection,
    options: SessionModelPickOptions,
  ): Promise<SessionConfig> {
    const record = await this.ensureRecord(sessionRef);
    const session = record.session;
    if (!session) {
      throw new Error(`Session ${sessionKey(record.ref)} is not active.`);
    }

    let checked: Awaited<ReturnType<typeof this.checkModelPick>> | undefined;
    let refusal: unknown;
    for (const candidate of [selection, ...(options.fallbacks ?? [])]) {
      try {
        checked = await this.checkModelPick(record, session, candidate);
        break;
      } catch (error) {
        refusal = error;
      }
    }
    if (!checked) throw refusal;
    const { model, picked } = checked;

    const previousModel = session.model;
    const previousThinkingLevel = session.supportsThinking()
      ? session.thinkingLevel
      : (session.settingsManager.getDefaultThinkingLevel() ?? DEFAULT_SESSION_THINKING_LEVEL);

    const stored = record.billingHolder.billing;
    const changesPick =
      previousModel?.provider !== model.provider ||
      previousModel.id !== model.id ||
      (picked !== undefined &&
        (picked.provider !== stored?.provider || picked.billing !== stored.billing));

    session.agent.state.model = model;
    session.sessionManager.appendModelChange(model.provider, model.id);
    if (picked) this.storeBilling(record, picked);
    if (changesPick) record.billingHolder.picks = (record.billingHolder.picks ?? 0) + 1;
    const cleared = changesPick && this.clearBillingStop(record);
    this.applySessionThinkingLevel(session, options.thinkingLevel ?? previousThinkingLevel);
    await this.emitModelSelection(session, model, previousModel);
    forcePersistPiSession(session.sessionManager);
    record.config = sessionConfigOf(session.sessionManager);
    this.refreshUsage(record);
    await this.persistSnapshot(record);
    await this.emit(record, sessionUpdatedEvent(record));
    if (cleared) this.startQueuedMessageWhenIdle(record);
    return record.config ?? {};
  }

  /** Resolves one model of a pick and throws when it cannot be used; changes nothing. */
  private async checkModelPick(
    record: ManagedSessionRecord,
    session: AgentSession,
    selection: SessionModelSelection,
  ) {
    // The session's own runtime, not a shared one: it holds this workspace's
    // extension providers, so the endpoint and credentials resolved here are the
    // ones this workspace registered even if another workspace claims the id.
    const model = await requireSessionModel(
      session.modelRuntime,
      selection.provider,
      selection.modelId,
    );
    // A pick without a billing type, from the phone, must not leave an openai thread stopped.
    const stored = record.billingHolder.billing;
    const billing =
      selection.billing ??
      (model.provider === "openai" && stored?.provider === "openai" && stored.billing !== "api"
        ? "api"
        : undefined);
    const picked =
      billing && BILLING_PROVIDER_IDS.has(model.provider)
        ? { provider: model.provider, billing }
        : undefined;
    // A send during this call must keep the stored billing type, so the pick is not put in the holder to check it.
    if (picked) {
      this.requireBillingCredential(picked.provider, picked.billing);
    } else {
      const auth = await new ModelRegistry(session.modelRuntime).getApiKeyAndHeaders(model);
      if (!auth.ok) throw new Error(auth.error);
    }

    return { model, picked };
  }

  private async applyThinkingPick(
    sessionRef: SessionRef,
    thinkingLevel: string | undefined,
  ): Promise<string> {
    const record = await this.ensureRecord(sessionRef);
    const session = this.requireSession(record);
    const { model } = session;
    // Without a level, what pi starts a new thread on.
    this.applySessionThinkingLevel(
      session,
      thinkingLevel ??
        (model && session.settingsManager.getModelThinkingLevel(model.provider, model.id)) ??
        session.settingsManager.getDefaultThinkingLevel() ??
        DEFAULT_SESSION_THINKING_LEVEL,
    );
    forcePersistPiSession(session.sessionManager);
    record.config = sessionConfigOf(session.sessionManager);
    await this.persistSnapshot(record);
    await this.emit(record, sessionUpdatedEvent(record));
    return session.thinkingLevel;
  }

  async renameSession(
    sessionRef: SessionRef,
    title: string,
    options?: { readonly overPlaceholders?: readonly string[] },
  ): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    let nextTitle = title.trim();
    if (!nextTitle) {
      throw new Error("Session title cannot be empty.");
    }

    const sessionManager = this.getWritableSessionManager(record);
    if (options?.overPlaceholders) {
      const live = sessionManager.getSessionName()?.trim() ?? record.title;
      if (!options.overPlaceholders.includes(live)) return;
      nextTitle = `${live.slice(0, live.length - NEW_THREAD_PLACEHOLDER_TITLE.length)}${nextTitle}`;
    }
    sessionManager.appendSessionInfo(nextTitle);
    forcePersistPiSession(sessionManager);
    record.title = nextTitle;
    await this.persistSnapshot(record);
    await this.emit(record, sessionUpdatedEvent(record));
  }

  async compactSession(sessionRef: SessionRef, customInstructions?: string): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    if (!record.session) {
      throw new Error(`Session ${sessionKey(sessionRef)} is not active.`);
    }
    this.ensureSendBilling(record);

    await record.session.compact(customInstructions);
    record.runningRunId = undefined;
    record.status = "idle";
    record.config = sessionConfigOf(record.session.sessionManager);
    record.preview = extractPreview(record.session.messages) ?? record.preview;
    this.refreshUsage(record);
    await this.persistSnapshot(record);
    await this.emit(record, sessionUpdatedEvent(record));
    this.whenIdle(record);
  }

  /**
   * Reloads now when the session is idle. A reload tears down extensions (and their MCP
   * connections and tools), so, like pi's own /reload, it never interrupts a running turn or a
   * compaction: the reload waits and runs when that ends.
   */
  async reloadSessionWhenIdle(sessionRef: SessionRef): Promise<"reloaded" | "deferred"> {
    const record = await this.ensureRecord(sessionRef);
    if (isRecordBusy(record)) {
      record.reloadPending = true;
      return "deferred";
    }
    await this.runReload(record);
    return "reloaded";
  }

  /** The session may have just gone idle: run what waits for that. */
  private whenIdle(record: ManagedSessionRecord): void {
    this.runPendingReload(record);
    this.startQueuedMessageWhenIdle(record);
  }

  /** Runs a deferred reload once the events of the turn that held it are delivered. */
  private runPendingReload(record: ManagedSessionRecord): void {
    if (!record.reloadPending) return;
    record.eventQueue
      .then(async () => {
        if (!record.reloadPending || record.closed || isRecordBusy(record)) return;
        await this.runReload(record);
      })
      .catch((error: unknown) => {
        console.warn(
          `[pi-sdk-driver] deferred reload failed for ${sessionKey(record.ref)}:`,
          error,
        );
      });
  }

  async reloadSession(sessionRef: SessionRef): Promise<void> {
    const record = await this.ensureRecord(sessionRef);
    this.requireSession(record);
    await this.runReload(record);
  }

  /**
   * Every reload of a session goes through here, so they run one at a time. The pending flag is
   * cleared before anything awaits, so a deferred reload asked for twice runs once.
   */
  private runReload(record: ManagedSessionRecord): Promise<void> {
    record.reloadPending = false;
    const previous = record.reloadInFlight ?? Promise.resolve();
    const reload = previous
      .catch(() => undefined)
      .then(async () => {
        this.resetExtensionUi(record);
        const session = this.requireSession(record);
        await session.reload();
        this.timeEndOfRunHandlersOf(record, session);
        await this.syncRecordAfterSessionMutation(record, { emitUpdate: true });
      })
      .finally(() => {
        if (record.reloadInFlight === reload) record.reloadInFlight = undefined;
      });
    record.reloadInFlight = reload;
    return reload;
  }

  async getSessionTree(sessionRef: SessionRef): Promise<SessionTreeSnapshot> {
    const record = await this.ensureRecord(sessionRef);
    const session = this.requireSession(record);
    return {
      nodes: toSessionTreeNodeSnapshots(session.sessionManager.getTree()),
      leafId: chosenLeafId(session.sessionManager),
    };
  }

  async navigateSessionTree(
    sessionRef: SessionRef,
    targetId: string,
    options: NavigateSessionTreeOptions = {},
  ): Promise<NavigateSessionTreeResult> {
    const record = await this.ensureRecord(sessionRef);
    const session = this.requireSession(record);
    if (options.summarize === true) this.ensureSendBilling(record);
    const result = await session.navigateTree(targetId, options);
    if (result.cancelled || result.aborted) {
      return {
        cancelled: result.cancelled,
        ...(result.aborted ? { aborted: true } : {}),
        ...(result.editorText ? { editorText: result.editorText } : {}),
        ...(result.summaryEntry ? { summaryCreated: true } : {}),
      };
    }

    saveBranchSwitch(session.sessionManager);
    record.updatedAt = nowIso();
    await this.syncRecordAfterSessionMutation(record, { emitUpdate: true });
    return {
      cancelled: false,
      ...(result.editorText ? { editorText: result.editorText } : {}),
      ...(result.summaryEntry ? { summaryCreated: true } : {}),
    };
  }

  subscribe(sessionRef: SessionRef, listener: SessionEventListener): Unsubscribe {
    const record = this.records.get(sessionKey(sessionRef));
    if (!record) {
      throw new Error(`Unknown session ${sessionKey(sessionRef)}.`);
    }

    record.listeners.add(listener);
    void Promise.resolve(listener(sessionUpdatedEvent(record))).catch(() => {});
    this.replayExtensionUiState(record, listener);
    for (const pending of record.pendingHostUiRequests.values()) {
      pending.replayed = true;
      const { request, expiresAtMs } = pending;
      const replayed =
        expiresAtMs === undefined
          ? request
          : { ...request, timeoutMs: Math.max(1, expiresAtMs - Date.now()) };
      void Promise.resolve(
        listener({
          type: "hostUiRequest",
          sessionRef: record.ref,
          timestamp: nowIso(),
          request: replayed,
        }),
      ).catch(() => {});
    }
    for (const request of record.undeliveredNotices.splice(0)) {
      void Promise.resolve(
        listener({ type: "hostUiRequest", sessionRef: record.ref, timestamp: nowIso(), request }),
      ).catch(() => {});
    }

    return () => {
      for (const currentRecord of this.records.values()) {
        currentRecord.listeners.delete(listener);
      }
    };
  }

  async closeSession(sessionRef: SessionRef): Promise<void> {
    const record = this.records.get(sessionKey(sessionRef));
    if (!record) {
      return;
    }

    record.closed = true;
    this.abortQueuedStartWait(record);
    record.runningRunId = undefined;
    record.status = "idle";
    this.clearExtensionUiState(record);
    this.cancelPendingHostUiRequests(record);

    if (record.session) {
      try {
        await record.session.abort();
      } catch {
        // Best effort.
      }
      record.unsubscribeAgent?.();
      record.unsubscribeAgent = undefined;
      // Guard dispose so a failure still lets us persist and emit sessionClosed
      // below — otherwise the UI never learns the session closed.
      await this.disposeRecordRuntimeSafely(record);
    }

    await this.persistSnapshot(record);
    await this.emit(record, {
      type: "sessionClosed",
      sessionRef: record.ref,
      timestamp: nowIso(),
      reason: "manual",
    });
  }

  /** Closes every open session; used when the process that holds them is about to exit. */
  async closeAllSessions(): Promise<void> {
    for (const record of [...this.records.values()]) {
      await this.closeSession(record.ref);
    }
  }

  private async ensureRecord(sessionRef: SessionRef): Promise<ManagedSessionRecord> {
    const key = sessionKey(sessionRef);
    const existing = this.records.get(key);
    if (existing && existing.session && !existing.closed) {
      return existing;
    }

    // Dedupe concurrent reopen/create for the same session. Without this, two
    // callers both pass the guard above, both build a runtime across the awaits
    // below, and the second overwrites (and leaks) the first.
    return singleFlight(this.ensureRecordInFlight, key, () =>
      this.createOrReopenRecord(sessionRef, key),
    );
  }

  /** Runs `work` after every earlier holder of the key's lock; the lock is not reentrant. */
  private async withReopenLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.reopenLocks.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(work);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.reopenLocks.set(key, tail);
    try {
      return await run;
    } finally {
      if (this.reopenLocks.get(key) === tail) this.reopenLocks.delete(key);
    }
  }

  private createOrReopenRecord(sessionRef: SessionRef, key: string): Promise<ManagedSessionRecord> {
    // The catalog entry is read and the record installed under the lock that a cold archive
    // takes too, so the record never carries an archive state older than the catalog's.
    return this.withReopenLock(key, () => this.reopenRecordLocked(sessionRef, key));
  }

  private async reopenRecordLocked(
    sessionRef: SessionRef,
    key: string,
  ): Promise<ManagedSessionRecord> {
    const existing = this.records.get(key);
    if (existing && existing.session && !existing.closed) {
      return existing;
    }

    const sessionEntry = await this.catalogs.sessions.getSession(sessionRef);
    if (!sessionEntry) {
      throw new Error(`Session ${key} is not in the catalog.`);
    }

    const workspace = await this.catalogs.workspaces.getWorkspace(sessionEntry.workspaceId);
    if (!workspace) {
      throw new Error(`Workspace ${sessionEntry.workspaceId} is not in the catalog.`);
    }
    await this.touchWorkspace(workspace.workspaceId);

    const sessionFile =
      existing?.sessionFile ??
      sessionEntry.sessionFilePath ??
      (await this.catalogs.getSessionFile(sessionRef));
    if (!sessionFile) {
      throw new Error(`Session ${key} cannot be reopened because no session file is tracked.`);
    }

    // Claim the lease before opening a writable runtime. A live foreign holder
    // or a lease we cannot write both refuse the reopen, so two pi-gui
    // processes never write the same file.
    const leasePath = await this.claimSessionLease(sessionFile);

    let runtime: AgentSessionRuntime;
    const openedManager = SessionManager.open(sessionFile);
    const billingHolder: BillingHolder = { billing: readBillingEntry(openedManager) };
    // Passed so pi keeps the thread's model instead of picking a default one it has credentials for.
    const savedConfig = sessionConfigOf(openedManager);
    const saved =
      chosenModelOf(openedManager) ??
      (savedConfig?.provider && savedConfig.modelId
        ? { provider: savedConfig.provider, modelId: savedConfig.modelId }
        : undefined);
    try {
      runtime = await this.createAgentSessionRuntimeImpl({
        modelRuntime: await this.sessionModelRuntime(billingHolder),
        ...(saved
          ? {
              resolveInitialModel: (modelRuntime: ModelRuntime) =>
                modelRuntime.getModel(saved.provider, saved.modelId) ?? undefined,
            }
          : {}),
        ...this.baseCreateOptions(
          workspace,
          openedManager,
          this.extensionFlagValuesForSession?.(sessionRef),
        ),
      });
    } catch (error) {
      await this.releaseLeasePath(leasePath);
      throw error;
    }
    const session = runtime.session;

    let record: ManagedSessionRecord;
    try {
      record =
        existing ??
        this.createRecord(workspaceToRef(workspace), runtime, sessionEntry.title, billingHolder);
      record.billingHolder = billingHolder;
      record.runtime = runtime;
      record.session = session;
      record.sessionFile = sessionFile;
      record.title = sessionEntry.title;
      record.status = sessionEntry.status;
      record.updatedAt = sessionEntry.updatedAt;
      record.archivedAt = sessionEntry.archivedAt;
      record.stoppedReplyId = sessionEntry.stoppedReplyId;
      record.preview = sessionEntry.previewSnippet ?? undefined;
      record.config = sessionConfigOf(session.sessionManager);
      record.closed = false;
      record.leasePath = leasePath;
    } catch (error) {
      // The record does not own the runtime or the lease yet, so release them here.
      await this.releaseLeasePath(leasePath).catch(() => undefined);
      await runtime.dispose().catch(() => undefined);
      throw error;
    }

    this.records.set(key, record);
    this.syncLeaseHeartbeat();
    await this.bindSessionRuntimeOrDispose(record);
    if (
      saved &&
      (session.model?.provider !== saved.provider || session.model?.id !== saved.modelId)
    ) {
      // An extension can register its provider only while binding (a later copy of
      // pi-claude-bridge in one process does), so pi did not find the thread's model above
      // and picked another one. A model that is really gone keeps pi's pick.
      const model = await requireSessionModel(
        session.modelRuntime,
        saved.provider,
        saved.modelId,
      ).catch(() => undefined);
      if (model) session.agent.state.model = model;
    }
    if (
      saved &&
      session.model?.provider === saved.provider &&
      session.model.id === saved.modelId &&
      (record.config?.provider !== saved.provider || record.config.modelId !== saved.modelId)
    ) {
      // An earlier reply came from a model pi picked. Recorded again, the choice is also what
      // pi reads from the session.
      session.sessionManager.appendModelChange(saved.provider, saved.modelId);
      forcePersistPiSession(session.sessionManager);
      record.config = sessionConfigOf(session.sessionManager);
    }
    this.reportLoadDiagnostics(record, runtime);
    return record;
  }

  private createRecord(
    workspace: WorkspaceRef,
    runtime: AgentSessionRuntime,
    title: string,
    billingHolder: BillingHolder,
  ): ManagedSessionRecord {
    const session = runtime.session;
    const ref = {
      workspaceId: workspace.workspaceId,
      sessionId: session.sessionId,
    };

    const record: ManagedSessionRecord = {
      billingHolder,
      ref,
      workspace: { ...workspace },
      title,
      runtime,
      session,
      sessionFile: session.sessionFile ?? session.sessionManager.getSessionFile(),
      status: "idle",
      updatedAt: nowIso(),
      archivedAt: undefined,
      preview: undefined,
      config: sessionConfigOf(session.sessionManager),
      runningRunId: undefined,
      cancellationRequested: false,
      promptStarting: false,
      abortOnRunStart: false,
      pendingRunOutcome: undefined,
      stoppedReplyId: undefined,
      runAwaitingSettle: false,
      stopBeforeSettle: false,
      pauseRequested: false,
      queueHeldFromPi: false,
      pauseEndedStep: false,
      handQueueOnRunStart: undefined,
      queuedMessages: [],
      heldThreadMessages: [],
      startingQueuedMessage: undefined,
      nextUserSentFrom: undefined,
      userMessageId: undefined,
      promptSave: undefined,
      queuedStartScheduled: false,
      piQueueSync: Promise.resolve(),
      queuedStartRecheck: false,
      sendsSettling: 0,
      queueStepsPending: 0,
      startedQueuedMessageIds: new Set(),
      taken: [],
      unhandedLiteralIds: new Set(),
      acceptedQueuedMessageIds: new Set(),
      queuedStartFailed: false,
      closed: false,
      listeners: new Set<SessionEventListener>(),
      eventQueue: Promise.resolve(),
      unsubscribeAgent: undefined,
      restoredRequestIds: new Set(),
      pendingHostUiRequests: new Map(),
      extensionUiState: createEmptyExtensionUiState(),
      undeliveredNotices: [],
      bindingExtensions: false,
      sessionCommands: [],
      usage: undefined,
      leasePath: undefined,
      transcriptDiskMtimeMs: undefined,
      appendedCustomEntryIds: new Set(),
      reloadPending: false,
      reloadInFlight: undefined,
      extensionCommandsRunning: 0,
      shellRuns: new Map(),
    };
    return record;
  }

  private getWritableSessionManager(record: ManagedSessionRecord): SessionManager {
    const sessionManager = record.session?.sessionManager;
    if (!sessionManager) {
      throw new Error(`Session ${sessionKey(record.ref)} is not active.`);
    }
    return sessionManager;
  }

  private requireSession(record: ManagedSessionRecord): AgentSession {
    if (!record.session) {
      throw new Error(`Session ${sessionKey(record.ref)} is not active.`);
    }
    return record.session;
  }

  private requireRuntime(record: ManagedSessionRecord): AgentSessionRuntime {
    if (!record.runtime) {
      throw new Error(`Session ${sessionKey(record.ref)} runtime is not active.`);
    }
    return record.runtime;
  }

  private async disposeRecordRuntime(record: ManagedSessionRecord): Promise<void> {
    const runtime = record.runtime;
    const session = record.session;
    record.runtime = undefined;
    record.session = undefined;
    record.sessionCommands = [];
    // Release the lease before disposing so another writer can take
    // over promptly. Runs on every teardown path (close/remove/sync/rebind).
    await this.releaseSessionLease(record);
    if (runtime) {
      await runtime.dispose();
      return;
    }
    session?.dispose();
  }

  /**
   * Dispose without letting a failure abort the caller. Used by bulk teardown
   * loops (workspace removal/sync) and closeSession, where one runtime failing
   * to dispose must not skip disposing the rest or skip the sessionClosed emit.
   */
  private async disposeRecordRuntimeSafely(record: ManagedSessionRecord): Promise<void> {
    try {
      await this.disposeRecordRuntime(record);
    } catch (error) {
      console.warn(
        `[pi-sdk-driver] failed to dispose runtime for ${sessionKey(record.ref)}:`,
        error,
      );
    }
  }

  private leaseStaleness(): LeaseStalenessOptions {
    return {
      now: Date.now(),
      ttlMs: this.leaseTtlMs,
      self: this.leaseIdentity,
      isPidAlive: this.isPidAlive,
    };
  }

  /** Claim the lease for `sessionFile` or throw. Returns the lease path now held. */
  private async claimSessionLease(sessionFile: string): Promise<string> {
    const leasePath = sessionLeasePath(sessionFile);
    const result = await acquireLeaseFile(leasePath, this.leaseStaleness());
    if (result.status === "held") {
      throw new SessionLeasedError(sessionFile, result.holder);
    }
    return leasePath;
  }

  /**
   * Hold the lease for the record's current session file, moving it if a
   * rebind (fork/newSession/switch) changed the file. Freshly created files
   * cannot be contested, so a failure here is logged rather than thrown; the
   * reopen path, where a foreign writer can exist, claims before binding.
   */
  private async acquireSessionLease(record: ManagedSessionRecord): Promise<void> {
    const sessionFile = record.sessionFile;
    if (!sessionFile) {
      return;
    }
    const nextLeasePath = sessionLeasePath(sessionFile);
    if (record.leasePath === nextLeasePath) {
      return; // Already held; the heartbeat keeps it fresh.
    }
    if (record.leasePath) {
      await this.releaseSessionLease(record);
    }
    try {
      record.leasePath = await this.claimSessionLease(sessionFile);
      this.syncLeaseHeartbeat();
    } catch (error) {
      console.warn(
        `[pi-sdk-driver] failed to claim session lease for ${sessionKey(record.ref)}:`,
        error,
      );
    }
  }

  private async releaseSessionLease(record: ManagedSessionRecord): Promise<void> {
    const leasePath = record.leasePath;
    if (!leasePath) {
      return;
    }
    record.leasePath = undefined;
    this.syncLeaseHeartbeat();
    await this.releaseLeasePath(leasePath);
  }

  private async releaseLeasePath(leasePath: string): Promise<void> {
    try {
      await releaseLeaseFile(leasePath, this.leaseIdentity);
    } catch (error) {
      console.warn(`[pi-sdk-driver] failed to release session lease ${leasePath}:`, error);
    }
  }

  /** Run the heartbeat only while this process holds at least one lease. */
  private syncLeaseHeartbeat(): void {
    const holdsLease = [...this.records.values()].some((record) => record.leasePath);
    if (holdsLease && !this.leaseHeartbeat) {
      this.leaseHeartbeat = setInterval(() => {
        this.refreshHeldLeases().catch((error: unknown) => {
          console.warn("[pi-sdk-driver] session lease heartbeat failed:", error);
        });
      }, DEFAULT_LEASE_HEARTBEAT_MS);
      // Never keep the process alive just to refresh leases.
      this.leaseHeartbeat.unref?.();
    } else if (!holdsLease && this.leaseHeartbeat) {
      clearInterval(this.leaseHeartbeat);
      this.leaseHeartbeat = undefined;
    }
  }

  private async refreshHeldLeases(): Promise<void> {
    for (const record of this.records.values()) {
      const leasePath = record.leasePath;
      if (!leasePath) {
        continue;
      }
      try {
        const result = await refreshLeaseFile(leasePath, this.leaseIdentity, Date.now());
        if (result === "lost" && record.leasePath === leasePath) {
          // Only possible if this process stopped refreshing for a whole TTL
          // (e.g. it was suspended) and another writer took the file over.
          // Stop writing it: close the runtime so a later open has to claim
          // the lease again and reports who holds it.
          console.warn(
            `[pi-sdk-driver] lost session lease for ${sessionKey(record.ref)} to another writer; closing it.`,
          );
          record.leasePath = undefined;
          await this.closeSession(record.ref);
        }
      } catch (error) {
        console.warn(
          `[pi-sdk-driver] failed to refresh session lease for ${sessionKey(record.ref)}:`,
          error,
        );
      }
    }
    this.syncLeaseHeartbeat();
  }

  private timeEndOfRunHandlersOf(record: ManagedSessionRecord, session: AgentSession): void {
    if (!this.onSlowEndOfRunStep) return;
    timeEndOfRunHandlers(session, (timing) =>
      this.onSlowEndOfRunStep?.({ ...timing, sessionRef: { ...record.ref } }),
    );
  }

  private async rebindRuntimeSession(
    record: ManagedSessionRecord,
    session: AgentSession,
  ): Promise<void> {
    const previousKey = sessionKey(record.ref);
    const nextRef = {
      workspaceId: record.workspace.workspaceId,
      sessionId: session.sessionId,
    } satisfies SessionRef;
    const nextKey = sessionKey(nextRef);

    if (previousKey !== nextKey) {
      const existingTarget = this.records.get(nextKey);
      // The stopped-reply mark belongs to the session being switched to, not the one left.
      const targetStoppedReplyId = (await this.catalogs.sessions.getSession(nextRef))
        ?.stoppedReplyId;
      if (existingTarget && existingTarget !== record) {
        for (const listener of existingTarget.listeners) {
          record.listeners.add(listener);
        }
        existingTarget.unsubscribeAgent?.();
        existingTarget.unsubscribeAgent = undefined;
        this.cancelPendingHostUiRequests(existingTarget);
        await this.disposeRecordRuntime(existingTarget);
      }
      this.records.delete(previousKey);
      record.ref = nextRef;
      record.stoppedReplyId = targetStoppedReplyId;
      this.records.set(nextKey, record);
    }

    record.session = session;
    this.watchBillingStop(record, session);
    useSseTransport(session);
    installMessageId(session);
    leaveCommandInRuns(session);
    installStepEnd(session, (turn) => {
      if (!record.pauseRequested) return false;
      record.pauseEndedStep = turn.toolResults.length > 0;
      return true;
    });
    this.timeEndOfRunHandlersOf(record, session);
    // The old session's agent_settled will not reach this record any more.
    record.runAwaitingSettle = session.isStreaming;
    record.stopBeforeSettle = false;
    record.sessionFile = session.sessionFile ?? session.sessionManager.getSessionFile();
    record.unsubscribeAgent?.();
    record.unsubscribeAgent = session.subscribe((event) => {
      this.handleAgentEvent(record, event);
    });
    record.bindingExtensions = true;
    try {
      await session.bindExtensions({
        uiContext: this.createExtensionUiContext(record),
        // Tells extensions a host UI is attached (terminal pi says "tui"; the default is "print").
        mode: "rpc",
        abortHandler: () => {
          if (session.isStreaming) record.cancellationRequested = true;
          void session.abort().catch((error: unknown) => {
            console.warn("[pi-sdk-driver] extension abort failed", error);
          });
        },
        commandContextActions: this.createCommandContextActions(record),
        onError: (error) => {
          const unsupportedIssue = parseUnsupportedHostUiErrorMessage(error.error);
          if (unsupportedIssue) {
            this.emitExtensionCompatibilityIssue(record, {
              ...unsupportedIssue,
              ...(error.extensionPath ? { extensionPath: error.extensionPath } : {}),
              ...(error.event ? { eventName: error.event } : {}),
            });
            return;
          }
          this.emitExtensionError(record, error.extensionPath, error.event, error.error);
        },
      });
    } finally {
      record.bindingExtensions = false;
    }
    record.sessionCommands = this.collectSessionCommands(session);
    this.refreshUsage(record);
  }

  /**
   * Bind a freshly opened runtime; if binding fails, dispose it (releasing its
   * lease) so a half-bound record never keeps holding the session.
   */
  private async bindSessionRuntimeOrDispose(record: ManagedSessionRecord): Promise<void> {
    try {
      await this.bindSessionRuntime(record);
    } catch (error) {
      await this.disposeRecordRuntimeSafely(record);
      throw error;
    }
  }

  private async bindSessionRuntime(record: ManagedSessionRecord): Promise<void> {
    const runtime = this.requireRuntime(record);
    runtime.setRebindSession(async (session) => {
      this.clearExtensionUiState(record);
      this.cancelPendingHostUiRequests(record);
      await this.rebindRuntimeSession(record, session);
      // A rebind (fork/newSession/switch) can point at a different JSONL, so
      // move the lease and reset the disk-tail baseline to the new file.
      await this.refreshLeaseAndTranscriptBaseline(record);
    });
    await this.rebindRuntimeSession(record, runtime.session);
    await this.refreshLeaseAndTranscriptBaseline(record);
  }

  /** Claim the lease and capture the disk-tail baseline for the record's current file. */
  private async refreshLeaseAndTranscriptBaseline(record: ManagedSessionRecord): Promise<void> {
    const [, mtimeMs] = await Promise.all([
      this.acquireSessionLease(record),
      this.statMtimeMs(record.sessionFile),
    ]);
    record.transcriptDiskMtimeMs = mtimeMs;
  }

  private async statMtimeMs(filePath: string | undefined): Promise<number | undefined> {
    if (!filePath) {
      return undefined;
    }
    try {
      return (await stat(filePath)).mtimeMs;
    } catch {
      return undefined;
    }
  }

  private createCommandContextActions(
    record: ManagedSessionRecord,
  ): ExtensionCommandContextActions {
    return {
      waitForIdle: () => this.requireSession(record).waitForIdle(),
      newSession: async (options) => {
        const { cancelled } = await this.requireRuntime(record).newSession(options);
        await this.syncRecordAfterSessionMutation(record, { emitUpdate: true });
        return { cancelled };
      },
      fork: async (entryId, options) => {
        const result = await this.requireRuntime(record).fork(entryId, options);
        await this.syncRecordAfterSessionMutation(record, { emitUpdate: true });
        return { cancelled: result.cancelled };
      },
      navigateTree: async (targetId, options) => {
        const session = this.requireSession(record);
        const result = await session.navigateTree(targetId, options);
        if (!result.cancelled) saveBranchSwitch(session.sessionManager);
        await this.syncRecordAfterSessionMutation(record, { emitUpdate: true });
        return { cancelled: result.cancelled };
      },
      switchSession: async (sessionPath, options) => {
        // switchSession adopts an arbitrary existing JSONL. Claim it before the
        // runtime opens it, mirroring the reopen path, so this seam can't fork
        // a session another process holds. The rebind then moves our lease.
        const claimedPath = await this.claimSessionLease(sessionPath);
        const releaseUnusedClaim = async () => {
          if (record.leasePath !== claimedPath) {
            await this.releaseLeasePath(claimedPath);
          }
        };
        let cancelled: boolean;
        try {
          ({ cancelled } = await this.requireRuntime(record).switchSession(sessionPath, options));
        } catch (error) {
          await releaseUnusedClaim();
          throw error;
        }
        if (cancelled) {
          await releaseUnusedClaim();
        }
        await this.syncRecordAfterSessionMutation(record, { emitUpdate: true });
        return { cancelled };
      },
      reload: () => this.runReload(record),
    };
  }

  private createExtensionUiContext(record: ManagedSessionRecord): ExtensionUIContext {
    const noOpTheme = extensionUiThemeStub;

    const createDialogPromise = <T>(
      opts: ExtensionUIDialogOptions | undefined,
      defaultValue: T,
      createRequest: (requestId: string) => HostUiRequest,
      parseResponse: (response: HostUiResponse) => T,
    ): Promise<T> => {
      if (opts?.signal?.aborted) {
        return Promise.resolve(defaultValue);
      }
      if (record.bindingExtensions && opts?.timeout === undefined) {
        return Promise.resolve(defaultValue);
      }

      const requestId = crypto.randomUUID();
      const request = createRequest(requestId);
      const question = questionOf(request);
      const replayed = question ? this.takeRestoredAnswer(record, requestId, question) : undefined;
      if (replayed !== undefined) return Promise.resolve(parseResponse(replayed));
      const session = record.session;
      // Only a tool call can hand the refusal to the model; a hook before the first one cannot.
      if (session?.agent.state.pendingToolCalls.size && !userCommand.getStore()) {
        const heading = owedReply(session.sessionManager.getBranch());
        if (heading !== undefined) return Promise.reject(new Error(replyOwedText(heading)));
      }
      const recorder = question
        ? this.questionRecorder(record, requestId, question, cardOriginOf(request))
        : undefined;
      return new Promise((resolve, reject) => {
        let timeoutId: ReturnType<typeof setTimeout> | undefined;

        const cleanup = () => {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
          opts?.signal?.removeEventListener("abort", onAbort);
          record.pendingHostUiRequests.delete(requestId);
        };

        const onAbort = () => {
          cleanup();
          resolve(defaultValue);
          // pi closed the dialog itself (MCP sign-in aborts its "paste the URL" input once the
          // browser callback arrives), so the host has to take it down too.
          this.emitHostUiRequest(record, { kind: "dismiss", requestId });
          recorder?.closed({ type: "closed" });
        };

        opts?.signal?.addEventListener("abort", onAbort, { once: true });

        const timeoutMs = opts?.timeout;
        if (timeoutMs !== undefined) {
          timeoutId = setTimeout(() => {
            const replayed = record.pendingHostUiRequests.get(requestId)?.replayed === true;
            cleanup();
            resolve(defaultValue);
            if (replayed) this.emitHostUiRequest(record, { kind: "dismiss", requestId });
            recorder?.closed({ type: "closed" });
          }, timeoutMs);
        }

        record.pendingHostUiRequests.set(requestId, {
          request,
          expiresAtMs: timeoutMs === undefined ? undefined : Date.now() + timeoutMs,
          replayed: false,
          resolve: (response) => {
            cleanup();
            resolve(parseResponse(response));
            recorder?.closed(questionOutcome(response));
          },
          reject,
        });

        this.emitHostUiRequest(record, request);
        recorder?.asked();
      });
    };

    return {
      select: (title, options, opts) => {
        const onNote = (opts as { readonly onNote?: unknown } | undefined)?.onNote as
          ((note: string) => void) | undefined;
        const onAgentAnswer = (opts as { readonly onAgentAnswer?: unknown } | undefined)
          ?.onAgentAnswer as (() => void) | undefined;
        return createDialogPromise(
          opts,
          undefined,
          (requestId) => ({
            kind: "select",
            requestId,
            title,
            options,
            ...((opts as { readonly quickAnswer?: unknown } | undefined)?.quickAnswer === true
              ? { quickAnswer: true }
              : {}),
            ...((opts as { readonly alwaysNotify?: unknown } | undefined)?.alwaysNotify === true
              ? { alwaysNotify: true }
              : {}),
            ...quickAnswerProgressOf(opts),
            ...((opts as { askUser?: unknown } | undefined)?.askUser === true
              ? { askUser: true }
              : {}),
            ...decisionTypeOf(opts),
            ...cardOriginOf(opts),
            ...cardLinkOf(opts),
            ...(typeof onNote === "function" ? { takesNote: true } : {}),
            ...(opts?.timeout ? { timeoutMs: opts.timeout } : {}),
          }),
          (response) => {
            if ("cancelled" in response && response.cancelled) return undefined;
            if (!("value" in response)) return undefined;
            if (typeof onNote === "function" && response.note) {
              try {
                onNote(response.note);
              } catch (error) {
                console.error("A question's onNote failed", error);
              }
            }
            if (typeof onAgentAnswer === "function" && response.byAgent) {
              try {
                onAgentAnswer();
              } catch (error) {
                console.error("A question's onAgentAnswer failed", error);
              }
            }
            return response.value;
          },
        );
      },
      confirm: (title, message, opts) => {
        const tabs = confirmTabs(opts);
        return createDialogPromise(
          opts,
          false,
          (requestId) => ({
            kind: "confirm",
            requestId,
            title,
            message,
            ...(tabs ? { tabs } : {}),
            ...decisionTypeOf(opts),
            ...(opts?.timeout ? { timeoutMs: opts.timeout } : {}),
          }),
          (response) =>
            "cancelled" in response && response.cancelled
              ? false
              : "confirmed" in response
                ? response.confirmed
                : false,
        );
      },
      input: (title, placeholder, opts) =>
        createDialogPromise(
          opts,
          undefined,
          (requestId) => ({
            kind: "input",
            requestId,
            title,
            ...(placeholder ? { placeholder } : {}),
            ...(opts?.timeout ? { timeoutMs: opts.timeout } : {}),
          }),
          (response) =>
            "cancelled" in response && response.cancelled
              ? undefined
              : "value" in response
                ? response.value
                : undefined,
        ),
      notify: (message, level) => {
        this.emitHostUiRequest(record, {
          kind: "notify",
          requestId: crypto.randomUUID(),
          message,
          ...(level ? { level } : {}),
        });
      },
      onTerminalInput: () => () => {},
      setStatus: (key, text) => {
        this.emitHostUiRequest(record, {
          kind: "status",
          requestId: crypto.randomUUID(),
          key,
          ...(text ? { text } : {}),
        });
      },
      setWorkingMessage: () => {},
      setWorkingVisible: () => {},
      setWorkingIndicator: () => {},
      setHiddenThinkingLabel: () => {},
      setWidget: (key, content: unknown, options?: ExtensionWidgetOptions) => {
        if (content === undefined || Array.isArray(content)) {
          const lines = content as readonly string[] | undefined;
          this.emitHostUiRequest(record, {
            kind: "widget",
            requestId: crypto.randomUUID(),
            key,
            ...(lines ? { lines } : {}),
            placement: options?.placement === "belowEditor" ? "belowComposer" : "aboveComposer",
          });
        }
      },
      setFooter: () => {},
      setHeader: () => {},
      setTitle: (title) => {
        this.emitHostUiRequest(record, {
          kind: "title",
          requestId: crypto.randomUUID(),
          title,
        });
      },
      // pi-gui does not render arbitrary TUI custom components. Throwing a
      // typed unsupported-host error allows extensions to catch and degrade,
      // while uncaught command paths fail fast and are surfaced cleanly by
      // the desktop host.
      custom: async () => {
        throw createUnsupportedHostUiError("custom");
      },
      pasteToEditor: (text) => {
        this.emitHostUiRequest(record, {
          kind: "editorText",
          requestId: crypto.randomUUID(),
          text,
        });
      },
      setEditorText: (text) => {
        this.emitHostUiRequest(record, {
          kind: "editorText",
          requestId: crypto.randomUUID(),
          text,
        });
      },
      getEditorText: () => record.extensionUiState.editorText ?? "",
      editor: (title, initialValue) =>
        createDialogPromise(
          undefined,
          undefined,
          (requestId) => ({
            kind: "editor",
            requestId,
            title,
            ...(initialValue ? { initialValue } : {}),
          }),
          (response) =>
            "cancelled" in response && response.cancelled
              ? undefined
              : "value" in response
                ? response.value
                : undefined,
        ),
      setEditorComponent: () => {},
      getEditorComponent: () => undefined,
      addAutocompleteProvider: () => {},
      get theme() {
        return noOpTheme;
      },
      getAllThemes: () => [],
      getTheme: () => undefined,
      setTheme: () => ({
        success: false,
        error: "Theme switching not supported in the app host UI",
      }),
      getToolsExpanded: () => false,
      setToolsExpanded: () => {},
    };
  }

  private isExtensionCommand(session: AgentSession, text: string): boolean {
    if (!text.trimStart().startsWith("/")) {
      return false;
    }
    const trimmed = text.trimStart();
    const spaceIndex = trimmed.indexOf(" ");
    const commandName = spaceIndex === -1 ? trimmed.slice(1) : trimmed.slice(1, spaceIndex);
    return Boolean(session.extensionRunner?.getCommand(commandName));
  }

  /**
   * Hands one queued message to pi's own queue. A thread message goes only while pi is streaming:
   * outside a turn pi would append it with no turn, so it waits in the app and
   * startQueuedMessageWhenIdle starts it.
   */
  private async queueMessageWithPi(
    session: AgentSession,
    message: SessionQueuedMessage,
  ): Promise<void> {
    if (message.threadMessage) {
      if (!session.isStreaming) return;
      await session.sendCustomMessage(threadCustomMessage(message.text, message.threadMessage), {
        deliverAs: message.mode,
      });
      return;
    }
    const images = message.attachments?.flatMap(
      (attachment: NonNullable<SessionQueuedMessage["attachments"]>[number]) =>
        attachment.kind === "image"
          ? [
              {
                type: "image" as const,
                data: attachment.data,
                mimeType: attachment.mimeType,
              },
            ]
          : [],
    );
    const text = injectFileAttachmentPreamble(message.text, message.attachments);
    if (message.literal && !session.isStreaming) return;
    await withMessageId(message.id, async () => {
      if (message.literal) {
        await promptWithMessageId(
          session,
          text,
          {
            expandPromptTemplates: false,
            streamingBehavior: message.mode,
            source: "interactive",
            ...(images ? { images: [...images] } : {}),
          },
          message.id,
        );
      } else if (message.mode === "steer") {
        await session.steer(text, images ? [...images] : undefined);
      } else {
        await session.followUp(text, images ? [...images] : undefined);
      }
    });
  }

  private applySessionThinkingLevel(session: AgentSession, thinkingLevel: string): void {
    const availableLevels = session.getAvailableThinkingLevels();
    const effectiveLevel = clampThinkingLevel(
      thinkingLevel,
      availableLevels,
    ) as AgentSession["thinkingLevel"];
    if (effectiveLevel !== session.agent.state.thinkingLevel) {
      session.agent.state.thinkingLevel = effectiveLevel;
      session.sessionManager.appendThinkingLevelChange(effectiveLevel);
      return;
    }
    session.agent.state.thinkingLevel = effectiveLevel;
  }

  private async emitModelSelection(
    session: AgentSession,
    model: PiModelInfo,
    previousModel: AgentSession["model"],
  ): Promise<void> {
    const emitModelSelect = (
      session as unknown as {
        _emitModelSelect?: (
          nextModel: unknown,
          previousModel: unknown,
          source: string,
        ) => Promise<void>;
      }
    )._emitModelSelect;
    if (!emitModelSelect) {
      return;
    }
    await emitModelSelect.call(session, model, previousModel, "set");
  }

  /**
   * Writes a question's record: the answer always settles first, and a failed write is only
   * logged, so it can never block the answer.
   */
  private questionRecorder(
    record: ManagedSessionRecord,
    requestId: string,
    question: QuestionRecordQuestion,
    origin: ReturnType<typeof cardOriginOf>,
  ): { asked(): void; closed(outcome: QuestionRecordOutcome): void } {
    const manager = this.requireSession(record).sessionManager;
    let askedAt = nowIso();
    let recorded = false;
    return {
      asked: () => {
        try {
          askedAt =
            this.recordQuestion(record, manager, requestId, question, askedAt, undefined, {
              ...origin,
              markOpen: true,
            }) ?? askedAt;
          recorded = true;
        } catch (error) {
          console.warn("[pi-sdk-driver] question record failed:", error);
        }
      },
      closed: (outcome) => {
        if (!recorded) return;
        try {
          this.recordQuestion(record, manager, requestId, question, askedAt, outcome, {
            ...origin,
            markOpen: true,
          });
        } catch (error) {
          console.warn("[pi-sdk-driver] question record failed:", error);
        }
      },
    };
  }

  /** Writes one half of a question's record to the session that asked, and shows it live. */
  private recordQuestion(
    record: ManagedSessionRecord,
    manager: SessionManager,
    requestId: string,
    question: QuestionRecordQuestion,
    askedAt: string,
    outcome: QuestionRecordOutcome | undefined,
    options: {
      readonly subtask?: QuestionRecordSubtask;
      readonly from?: string;
      readonly markOpen: boolean;
      readonly restored?: boolean;
    },
  ): string | undefined {
    if (record.closed) return undefined;
    const { subtask, from, markOpen } = options;
    const entryId = manager.appendCustomEntry(
      QUESTION_RECORD_CUSTOM_TYPE,
      outcome
        ? { requestId, outcome, ...(options.restored ? { restored: true } : {}) }
        : { requestId, question, ...(subtask ? { subtask } : {}), ...(from ? { from } : {}) },
    );
    if (markOpen) {
      void this.catalogs.sessions
        .setQuestionOpen(record.ref, requestId, outcome === undefined)
        .catch((error: unknown) => console.warn("[pi-sdk-driver] question mark failed:", error));
    }
    // The asked entry's own time is the item's place in the transcript, live and reloaded.
    const entryTime = outcome ? undefined : manager.getEntry(entryId)?.timestamp;
    const createdAt = entryTime ?? askedAt;
    if (record.session?.sessionManager !== manager) return entryTime;
    this.queueDriverEvents(record, [
      {
        type: "transcriptItemAppended",
        sessionRef: record.ref,
        timestamp: nowIso(),
        item: {
          kind: "question",
          id: `question:${requestId}`,
          requestId,
          createdAt,
          question,
          ...(subtask ? { subtask } : {}),
          ...(from ? { from } : {}),
          ...(outcome ? { outcome } : {}),
        },
        ...(record.runningRunId ? { runId: record.runningRunId } : {}),
      },
    ]);
    return entryTime;
  }

  private emitHostUiRequest(
    record: ManagedSessionRecord,
    request: Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"],
  ): void {
    this.applyExtensionUiRequest(record, request);
    this.queueDriverEvents(
      record,
      [
        {
          type: "hostUiRequest",
          sessionRef: record.ref,
          timestamp: nowIso(),
          request,
        },
      ],
      { persistSnapshot: false },
    );
  }

  /**
   * pi returns what went wrong while loading a session (an unknown or valueless
   * extension flag, a provider an extension failed to register) instead of
   * throwing; terminal pi prints these at startup, so show them as extension errors.
   */
  private reportLoadDiagnostics(record: ManagedSessionRecord, runtime: AgentSessionRuntime): void {
    for (const diagnostic of runtime.diagnostics) {
      const request: NotifyHostUiRequest = {
        kind: "notify",
        requestId: crypto.randomUUID(),
        level: diagnostic.type,
        message: diagnostic.message,
      };
      if (record.listeners.size > 0) this.emitHostUiRequest(record, request);
      else this.holdNotice(record, request);
    }
  }

  /** Keeps a notice for the first subscriber; a thread nobody opens cannot grow this without bound. */
  private holdNotice(record: ManagedSessionRecord, request: NotifyHostUiRequest): void {
    record.undeliveredNotices.push(request);
    if (record.undeliveredNotices.length > MAX_UNDELIVERED_NOTICES) {
      record.undeliveredNotices.shift();
    }
  }

  private emitExtensionError(
    record: ManagedSessionRecord,
    extensionPath: string,
    eventName: string,
    error: string,
  ): void {
    this.emitHostUiRequest(record, {
      kind: "notify",
      requestId: crypto.randomUUID(),
      level: "error",
      message: `[${extensionPath}] ${eventName}: ${error}`,
    });
  }

  private emitExtensionCompatibilityIssue(
    record: ManagedSessionRecord,
    issue: Extract<SessionDriverEvent, { type: "extensionCompatibilityIssue" }>["issue"],
  ): void {
    this.queueDriverEvents(
      record,
      [
        {
          type: "extensionCompatibilityIssue",
          sessionRef: record.ref,
          timestamp: nowIso(),
          issue,
        },
      ],
      { persistSnapshot: false },
    );
  }

  private applyExtensionUiRequest(
    record: ManagedSessionRecord,
    request: Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"],
  ): void {
    applyHostUiRequestToExtensionUiState(record.extensionUiState, request);
  }

  private clearExtensionUiState(record: ManagedSessionRecord): void {
    record.extensionUiState.statuses.clear();
    record.extensionUiState.widgets.clear();
    record.extensionUiState.title = undefined;
    record.extensionUiState.editorText = undefined;
  }

  private resetExtensionUi(record: ManagedSessionRecord): void {
    this.emitHostUiRequest(record, {
      kind: "reset",
      requestId: crypto.randomUUID(),
    });
    this.clearExtensionUiState(record);
    this.cancelPendingHostUiRequests(record);
  }

  private cancelPendingHostUiRequests(record: ManagedSessionRecord): void {
    for (const [requestId, pending] of [...record.pendingHostUiRequests.entries()]) {
      record.pendingHostUiRequests.delete(requestId);
      pending.resolve({ requestId, cancelled: true });
    }
  }

  private replayExtensionUiState(
    record: ManagedSessionRecord,
    listener: SessionEventListener,
  ): void {
    const timestamp = nowIso();

    for (const [key, text] of record.extensionUiState.statuses) {
      void Promise.resolve(
        listener({
          type: "hostUiRequest",
          sessionRef: record.ref,
          timestamp,
          request: {
            kind: "status",
            requestId: `replay:status:${key}`,
            key,
            text,
          },
        }),
      ).catch(() => {});
    }

    for (const widget of record.extensionUiState.widgets.values()) {
      void Promise.resolve(
        listener({
          type: "hostUiRequest",
          sessionRef: record.ref,
          timestamp,
          request: {
            kind: "widget",
            requestId: `replay:widget:${widget.key}`,
            key: widget.key,
            ...(widget.lines ? { lines: widget.lines } : {}),
            placement: widget.placement,
          },
        }),
      ).catch(() => {});
    }

    if (record.extensionUiState.title) {
      void Promise.resolve(
        listener({
          type: "hostUiRequest",
          sessionRef: record.ref,
          timestamp,
          request: {
            kind: "title",
            requestId: "replay:title",
            title: record.extensionUiState.title,
          },
        }),
      ).catch(() => {});
    }

    if (record.extensionUiState.editorText) {
      void Promise.resolve(
        listener({
          type: "hostUiRequest",
          sessionRef: record.ref,
          timestamp,
          request: {
            kind: "editorText",
            requestId: "replay:editorText",
            text: record.extensionUiState.editorText,
          },
        }),
      ).catch(() => {});
    }
  }

  private async syncRecordAfterSessionMutation(
    record: ManagedSessionRecord,
    options: { emitUpdate?: boolean } = {},
  ): Promise<void> {
    const session = this.requireSession(record);
    const previousKey = sessionKey(record.ref);
    const nextRef = {
      workspaceId: record.workspace.workspaceId,
      sessionId: session.sessionId,
    } satisfies SessionRef;
    const nextKey = sessionKey(nextRef);

    if (previousKey !== nextKey) {
      this.records.delete(previousKey);
      record.ref = nextRef;
      this.records.set(nextKey, record);
    }

    record.sessionFile = session.sessionFile ?? session.sessionManager.getSessionFile();
    record.title =
      session.sessionName?.trim() || record.title || deriveWorkspaceTitle(record.workspace);
    record.status = session.isStreaming ? "running" : "idle";
    record.runningRunId = session.isStreaming
      ? (record.runningRunId ?? crypto.randomUUID())
      : undefined;
    record.config = sessionConfigOf(session.sessionManager);
    const displayMessages = displayMessagesFromSession(session.sessionManager);
    record.preview = extractPreview(
      displayMessages.filter((message) => !isHiddenCustomMessage(message)).at(-1),
    );
    record.sessionCommands = this.collectSessionCommands(session);
    // Tree navigation and reloads change which branch pi counts.
    this.refreshUsage(record);
    await this.persistSnapshot(record);
    if (options.emitUpdate) {
      await this.emit(record, sessionUpdatedEvent(record));
    }
  }

  /** Runs right after pi's append. pi takes a message it could not write out of the session again. */
  private noteUserMessageSaved(
    record: ManagedSessionRecord,
    message: unknown,
    queued: SessionQueuedMessage | undefined,
  ): void {
    const entry = record.session?.sessionManager.getLeafEntry();
    const saved = entry?.type === "message" && entry.message === message;
    const prompt = record.promptSave;
    if (
      prompt?.saved === undefined &&
      (prompt?.messageId === undefined || prompt.messageId === messageIdOf(message))
    ) {
      if (prompt) prompt.saved = saved;
      if (saved) prompt?.report();
    }
    if (!saved || !queued) return;
    if (record.startingQueuedMessage === queued) record.startingQueuedMessage = undefined;
    record.updatedAt = nowIso();
    this.queueDriverEvents(record, [
      {
        type: "queuedMessageStarted",
        sessionRef: record.ref,
        timestamp: record.updatedAt,
        message: queued,
      },
      sessionUpdatedEvent(record),
    ]);
  }

  private queueDriverEvents(
    record: ManagedSessionRecord,
    events: readonly SessionDriverEvent[],
    options?: {
      readonly persistSnapshot?: boolean;
    },
  ): void {
    if (events.length === 0) {
      return;
    }

    record.eventQueue = chainRecoveringEventQueue(
      record.eventQueue,
      async () => {
        if (options?.persistSnapshot !== false) {
          await this.persistSnapshot(record);
        }
        for (const event of events) {
          await this.emit(record, event);
        }
      },
      (error) => {
        // Contain the failure so the queue keeps flowing. A rethrow here would
        // leave record.eventQueue rejected and freeze the session forever.
        console.warn(
          `[pi-sdk-driver] event queue work failed for ${sessionKey(record.ref)}:`,
          error,
        );
      },
    );
  }

  /**
   * Saves which reply a stopped run left newest, straight to the catalog for the session the
   * run belonged to: a queued snapshot write could land after a session switch re-keys the
   * record. The record keeps a copy for snapshots.
   */
  private markStoppedReply(record: ManagedSessionRecord, replyId: string | undefined): void {
    record.stoppedReplyId = replyId;
    const ref = { ...record.ref };
    const key = sessionKey(ref);
    this.catalogs.sessions.setStoppedReplyId(ref, replyId).catch((error: unknown) => {
      console.warn(`[pi-sdk-driver] saving the stopped run for ${key} failed:`, error);
    });
  }

  private handleAgentEvent(record: ManagedSessionRecord, event: AgentSessionEvent): void {
    const mapped = this.mapAgentEvent(record, event);
    if (mapped.length === 0) {
      if (event.type === "agent_settled" || event.type === "compaction_end") {
        this.whenIdle(record);
      }
      return;
    }

    this.queueDriverEvents(record, mapped, {
      persistSnapshot: shouldPersistSnapshotForAgentEvent(event.type),
    });
    if (event.type === "agent_settled" || event.type === "compaction_end") {
      this.whenIdle(record);
    }
  }

  /**
   * An extension can rename the session or switch its model and thinking level before a run
   * starts (`pi.setSessionName()`, `pi.setModel()`). Show both without waiting for a reload.
   */
  private adoptSessionNameAndConfig(record: ManagedSessionRecord): void {
    const session = record.session;
    if (!session) return;
    const name = session.sessionName?.trim();
    if (name) record.title = name;
    record.config = sessionConfigOf(session.sessionManager);
  }

  private mapAgentEvent(
    record: ManagedSessionRecord,
    event: AgentSessionEvent,
  ): SessionDriverEvent[] {
    const timestamp = nowIso();
    // Calls a tool makes through ctx.executeTool() carry parentToolCallId. Pi saves them only on
    // the parent's result, so the timeline shows the parent call alone, live and after reload.
    if ("parentToolCallId" in event && event.parentToolCallId) {
      return [];
    }

    switch (event.type) {
      case "agent_start": {
        // A turn that did not come through the gate (an extension's) withdraws a pending request.
        this.abortQueuedStartWait(record);
        if (record.abortOnRunStart && record.session) {
          record.abortOnRunStart = false;
          record.session.abort().catch((error: unknown) => {
            console.warn("[pi-sdk-driver] deferred abort failed", error);
          });
        }
        record.runningRunId ??= crypto.randomUUID();
        record.pendingRunOutcome = undefined;
        this.markStoppedReply(record, undefined);
        record.runAwaitingSettle = true;
        record.status = "running";
        this.adoptSessionNameAndConfig(record);
        record.billingHolder.warmingStop = undefined;
        record.handQueueOnRunStart?.();
        return [sessionUpdatedEvent(record)];
      }
      case "turn_start":
        record.status = "running";
        return [sessionUpdatedEvent(record)];
      case "message_start":
      case "message_end":
        // pi emits both for a user message; only the start may match, or a second queued
        // message with the same text would count as started too.
        if (event.type === "message_start" && event.message.role === "user") {
          record.userMessageId = messageIdOf(event.message);
          if (record.userMessageId && record.startingQueuedMessage?.id !== record.userMessageId) {
            putBackUnsaved(record);
          }
          if (!record.startingQueuedMessage) {
            record.startingQueuedMessage = reconcileQueuedMessagesForStartedUserMessage(
              record,
              event.message,
              timestamp,
            );
            if (record.startingQueuedMessage)
              record.startedQueuedMessageIds.add(record.startingQueuedMessage.id);
          }
        }
        if (event.type === "message_start" && event.message.role === "custom") {
          const details =
            event.message.customType === THREAD_MESSAGE_CUSTOM_TYPE
              ? readThreadMessageDetails(event.message.details)
              : undefined;
          const queuedMessage = details
            ? takeStartedThreadMessage(record, details.id, timestamp)
            : undefined;
          if (queuedMessage) {
            record.startedQueuedMessageIds.add(queuedMessage.id);
            this.updatePreviewFromMessage(record, event.message);
            return [
              {
                type: "queuedMessageStarted" as const,
                sessionRef: record.ref,
                timestamp,
                message: queuedMessage,
              },
              sessionUpdatedEvent(record),
            ];
          }
        }
        this.updatePreviewFromMessage(record, event.message);
        // Pi persists the user message right after this listener, with no await in between, so
        // the mark becomes that message's parent entry.
        if (event.type === "message_end" && event.message.role === "user") {
          // An extension's message_end hook can replace the message, which drops the field.
          if (record.userMessageId) setMessageId(event.message, record.userMessageId);
          record.userMessageId = undefined;
          const starting = record.startingQueuedMessage;
          const queued =
            starting && starting.id === messageIdOf(event.message) ? starting : undefined;
          if ((queued?.sentFrom ?? record.nextUserSentFrom) === "phone") {
            record.session?.sessionManager.appendCustomEntry(SENT_FROM_CUSTOM_TYPE, {
              device: "phone",
            });
          }
          record.nextUserSentFrom = undefined;
          const { message } = event;
          // The message stays queued until then, so a process that dies before the save loses nothing.
          queueMicrotask(() => this.noteUserMessageSaved(record, message, queued));
          if (queued) return [];
        }
        if (event.type === "message_end" && event.message.role === "custom") {
          this.appendCustomMessageItem(record, event.message);
        }
        if (event.type === "message_end" && event.message.role === "assistant") {
          return toDriverEvents(
            { type: "assistantMessageEnded", sessionRef: record.ref, timestamp },
            record,
          );
        }
        return [sessionUpdatedEvent(record)];
      case "message_update": {
        const previewBefore = record.preview;
        this.updatePreviewFromMessage(record, event.message);
        if (
          event.message.role === "assistant" &&
          event.assistantMessageEvent.type === "text_delta"
        ) {
          return toDriverEvents(
            {
              type: "assistantDelta" as const,
              sessionRef: record.ref,
              timestamp,
              text: event.assistantMessageEvent.delta ?? "",
            },
            record,
          );
        }
        return record.preview === previewBefore ? [] : [sessionUpdatedEvent(record)];
      }
      case "tool_execution_start":
        record.status = "running";
        if (event.toolName === ANSWER_USER_TOOL) return [];
        return toDriverEvents(
          {
            type: "toolStarted" as const,
            sessionRef: record.ref,
            timestamp,
            toolName: event.toolName,
            callId: event.toolCallId,
            input: event.args,
          },
          record,
        );
      case "tool_execution_update": {
        const updateText = partialText(event.partialResult);
        return toDriverEvents(
          {
            type: "toolUpdated" as const,
            sessionRef: record.ref,
            timestamp,
            callId: event.toolCallId,
            ...(updateText !== undefined ? { text: updateText } : {}),
            ...(typeof event.partialResult === "number" ? { progress: event.partialResult } : {}),
          },
          record,
        );
      }
      case "tool_execution_end":
        if (event.toolName === ANSWER_USER_TOOL && !event.isError) {
          const item = userAnswerItem(event.toolCallId, event.result, timestamp);
          return item
            ? [{ type: "transcriptItemAppended" as const, sessionRef: record.ref, timestamp, item }]
            : [];
        }
        return toDriverEvents(
          {
            type: "toolFinished" as const,
            sessionRef: record.ref,
            timestamp,
            callId: event.toolCallId,
            success: !event.isError,
            // Match the saved tool result. Pi 0.99 results can also carry structuredContent
            // (up to 1 MiB of bash output) that Pi never saves.
            output: persistedToolOutput(event.result),
          },
          record,
        );
      case "turn_end":
        // The reply is persisted by turn_end, so pi's context count includes it.
        this.refreshUsage(record);
        // A tool call in this turn may have renamed the session (for example a stage change).
        this.adoptSessionNameAndConfig(record);
        return [sessionUpdatedEvent(record)];
      case "compaction_end":
        this.refreshUsage(record);
        return [sessionUpdatedEvent(record)];
      case "entry_appended":
        if (isExtensionCardEntry(event.entry) || isExtensionPinEntry(event.entry)) {
          return [
            {
              type: "transcriptItemAppended" as const,
              sessionRef: record.ref,
              timestamp,
              item: isExtensionPinEntry(event.entry)
                ? transcriptItemFromPinEntry(event.entry)
                : transcriptItemFromCardEntry(event.entry),
              ...(record.runningRunId ? { runId: record.runningRunId } : {}),
            },
          ];
        }
        // Custom messages an extension returns from a turn or settle boundary.
        if (event.entry.type === "custom_message") {
          const item = customMessageTranscriptItem(
            { ...event.entry, role: "custom" },
            event.entry.id,
            event.entry.timestamp,
          );
          return item ? this.customMessageItemEvents(record, item) : [];
        }
        // Cache-warming refreshes land as usage entries. pi announces them
        // before rescheduling the next refresh, so read once it has.
        if (event.entry.type !== "usage") return [];
        queueMicrotask(() => {
          if (record.closed) return;
          this.refreshUsage(record);
          this.queueDriverEvents(record, [sessionUpdatedEvent(record)], { persistSnapshot: false });
        });
        return [];
      case "agent_end": {
        // Pi can retry or continue from agent_before_settle after agent_end.
        // Keep one desktop run alive until Pi publishes its settled boundary.
        record.pendingRunOutcome = determineRunOutcome(
          event.messages,
          record.cancellationRequested,
        );
        return [sessionUpdatedEvent(record)];
      }
      case "agent_settled": {
        // pi announced none of these: they are plain queued messages again.
        record.taken = [];
        putBackUnsaved(record);
        const outcome = record.cancellationRequested
          ? { status: "cancelled" as const }
          : record.pendingRunOutcome;
        record.pendingRunOutcome = undefined;
        const limitProvider = record.limitRefusedBy;
        record.limitRefusedBy = undefined;
        // pi captures `aborted` before awaiting extension agent_settled handlers, so a Stop
        // the driver accepted during them counts too, even if another prompt came since.
        const stopped = event.aborted || record.stopBeforeSettle;
        record.cancellationRequested = false;
        record.runAwaitingSettle = false;
        record.stopBeforeSettle = false;
        this.markStoppedReply(
          record,
          stopped && record.session
            ? newestReplyEntryId(record.session.sessionManager.getBranch())
            : undefined,
        );
        const runId = record.runningRunId;
        const endedByPause =
          record.pauseRequested &&
          record.pauseEndedStep &&
          record.session?.messages.at(-1)?.role === "toolResult";
        record.pauseRequested = false;
        record.pauseEndedStep = false;
        record.runningRunId = undefined;
        record.status = outcome?.status === "failed" ? "failed" : "idle";
        record.updatedAt = timestamp;
        if (outcome?.status === "failed") {
          record.preview = outcome.error.message;
        }
        if (record.session) {
          record.sessionCommands = this.collectSessionCommands(record.session);
        }
        this.adoptSessionNameAndConfig(record);
        // Cache warming is armed or stopped once the run settles.
        this.refreshUsage(record);

        // User cancellation is neither successful completion nor a runtime
        // failure. Publish idle without triggering completion/failure consumers.
        if (!outcome || outcome.status === "cancelled") return [sessionUpdatedEvent(record)];

        return toDriverEvents(
          outcome.status === "completed"
            ? {
                type: "runCompleted" as const,
                sessionRef: record.ref,
                timestamp,
                snapshot: buildSnapshot(record),
                ...(endedByPause ? { endedByPause: true as const } : {}),
              }
            : {
                type: "runFailed" as const,
                sessionRef: record.ref,
                timestamp,
                error: outcome.error,
                ...(limitProvider ? { limitProvider } : {}),
              },
          record,
          runId,
        );
      }
      default:
        return [];
    }
  }

  private recordProviderLimit(
    record: ManagedSessionRecord,
    sessionRef: SessionRef,
    provider: string,
    report: ProviderLimitReport | undefined,
  ): void {
    record.limitRefusedBy = report?.state === "refused" ? provider : undefined;
    if (!report) return;
    this.queueDriverEvents(
      record,
      [{ type: "providerLimit", sessionRef, timestamp: nowIso(), ...report }],
      { persistSnapshot: false },
    );
  }

  private refreshUsage(record: ManagedSessionRecord): void {
    const session = record.session;
    if (!session) {
      record.usage = undefined;
      return;
    }
    try {
      const provider = session.model?.provider;
      record.usage = readSessionUsage(
        session,
        provider ? this.planLimitsByProvider.get(provider) : undefined,
        record.responseBilling,
      );
    } catch (error) {
      console.warn("[pi-sdk-driver] reading session usage failed", error);
    }
  }

  /**
   * Pi persists an idle custom message before its message_end, so its entry is the leaf;
   * a queued or turn-starting one is persisted just after, once this emit returns.
   */
  private appendCustomMessageItem(
    record: ManagedSessionRecord,
    message: Extract<AgentSessionEvent, { type: "message_end" }>["message"],
  ): void {
    const createdAt = nowIso();
    const draft = customMessageTranscriptItem(message as Record<string, unknown>, "", createdAt);
    if (!draft) return;
    const append = (entryId: string) => {
      this.queueDriverEvents(
        record,
        this.customMessageItemEvents(record, { ...draft, id: entryId }),
        {
          persistSnapshot: false,
        },
      );
    };
    const find = (depth: number) => {
      const sessionManager = record.session?.sessionManager;
      return sessionManager
        ? findCustomMessageEntryId(sessionManager, message, record.appendedCustomEntryIds, depth)
        : undefined;
    };
    // Checking the leaf first matters: two idle sends with equal text are both persisted
    // before a microtask runs, and a later scan would hand them each other's ids.
    const leafId = find(1);
    if (leafId) {
      append(leafId);
      return;
    }
    queueMicrotask(() => {
      if (record.closed) return;
      const entryId = find(20);
      if (entryId) append(entryId);
      else
        console.warn(
          `[pi-sdk-driver] custom message entry not found for ${sessionKey(record.ref)}`,
        );
    });
  }

  private customMessageItemEvents(
    record: ManagedSessionRecord,
    item: SessionTranscriptCustomMessage,
  ): SessionDriverEvent[] {
    record.appendedCustomEntryIds.add(item.id);
    return [
      {
        type: "transcriptItemAppended",
        sessionRef: record.ref,
        timestamp: item.createdAt,
        item,
        ...(record.runningRunId ? { runId: record.runningRunId } : {}),
      },
    ];
  }

  private updatePreviewFromMessage(record: ManagedSessionRecord, message: unknown): void {
    const preview = extractPreview(message);
    if (preview) {
      record.preview = preview;
    }
  }

  private async emit(record: ManagedSessionRecord, event: SessionDriverEvent): Promise<void> {
    if (
      event.type === "hostUiRequest" &&
      event.request.kind === "notify" &&
      record.listeners.size === 0
    ) {
      this.holdNotice(record, event.request);
      return;
    }
    for (const listener of [...record.listeners]) {
      try {
        await listener(withCurrentQueue(record, event));
      } catch (error) {
        // Isolate listeners: one throwing must not skip the remaining ones or
        // reject the caller (which would poison the event queue).
        console.warn(
          `[pi-sdk-driver] session listener failed for ${sessionKey(record.ref)}:`,
          error,
        );
      }
    }
  }

  private async persistSnapshot(record: ManagedSessionRecord): Promise<void> {
    await this.upsertSnapshotEntry(record);
    if (record.sessionFile) {
      await this.catalogs.setSessionFile(record.ref, record.sessionFile);
    }
  }

  private async upsertSnapshotEntry(record: ManagedSessionRecord): Promise<void> {
    const snapshot = buildSnapshot(record);
    await this.catalogs.sessions.upsertSession({
      sessionRef: snapshot.ref,
      workspaceId: snapshot.ref.workspaceId,
      title: snapshot.title,
      updatedAt: snapshot.updatedAt,
      status: snapshot.status,
      ...(snapshot.archivedAt !== undefined ? { archivedAt: snapshot.archivedAt } : {}),
      ...(snapshot.preview !== undefined ? { previewSnippet: snapshot.preview } : {}),
      ...(record.sessionFile ? { sessionFilePath: record.sessionFile } : {}),
      ...(snapshot.config?.provider ? { provider: snapshot.config.provider } : {}),
    });
  }

  private collectSessionCommands(session: AgentSession): RuntimeCommandRecord[] {
    const commands: RuntimeCommandRecord[] = [];

    for (const command of getRegisteredCommands(session)) {
      commands.push({
        name: normalizeRuntimeCommandName(command.invocationName ?? command.name),
        ...(command.description ? { description: command.description } : {}),
        source: "extension",
        sourceInfo: runtimeSourceInfoFromLoose(command.sourceInfo, {
          path: command.extensionPath ?? `<extension:${command.name}>`,
          source: "extension",
        }),
      });
    }

    for (const template of getPromptTemplates(session)) {
      commands.push({
        name: normalizeRuntimeCommandName(template.name),
        ...(template.description ? { description: template.description } : {}),
        source: "prompt",
        sourceInfo: runtimeSourceInfoFromLoose(template.sourceInfo, {
          path: template.filePath ?? `<prompt:${template.name}>`,
          source: "prompt",
        }),
      });
    }

    for (const skill of getSkills(session)) {
      commands.push({
        name: skillCommandName(skill.name),
        description: skill.description,
        source: "skill",
        sourceInfo: runtimeSourceInfoFromLoose(skill.sourceInfo, {
          path: skill.filePath ?? `<skill:${skill.name}>`,
          source: skill.source ?? "skill",
        }),
      });
    }

    return commands;
  }

  private async deriveWorkspaceSortOrder(workspaceId: string): Promise<number> {
    const current = await this.catalogs.workspaces.getWorkspace(workspaceId);
    if (current) {
      return current.sortOrder;
    }
    const listing = await this.catalogs.workspaces.listWorkspaces();
    return listing.workspaces.length;
  }

  private async touchWorkspace(workspaceId: WorkspaceId): Promise<void> {
    await this.runWorkspaceMutation(workspaceId, () => this.touchWorkspaceNow(workspaceId));
  }

  private async touchWorkspaceNow(
    workspaceId: WorkspaceId,
  ): Promise<WorkspaceCatalogSnapshot["workspaces"][number] | undefined> {
    const current = await this.catalogs.workspaces.getWorkspace(workspaceId);
    if (!current) {
      return undefined;
    }

    const touched = {
      ...current,
      lastOpenedAt: nowIso(),
    };
    await this.catalogs.workspaces.upsertWorkspace(touched);
    return touched;
  }

  private async registerWorkspaceRef(workspace: WorkspaceRef): Promise<void> {
    await this.runWorkspaceMutation(workspace.workspaceId, () =>
      this.registerWorkspaceRefNow(workspace),
    );
  }

  private async registerWorkspaceRefNow(workspace: WorkspaceRef): Promise<void> {
    const current = await this.catalogs.workspaces.getWorkspace(workspace.workspaceId);
    await this.catalogs.workspaces.upsertWorkspace({
      workspaceId: workspace.workspaceId,
      path: workspace.path,
      displayName: workspace.displayName ?? current?.displayName ?? deriveWorkspaceTitle(workspace),
      lastOpenedAt: nowIso(),
      sortOrder: current?.sortOrder ?? (await this.deriveWorkspaceSortOrder(workspace.workspaceId)),
      pinned: current?.pinned ?? false,
      ...(current?.removedWorktreeOf ? { removedWorktreeOf: current.removedWorktreeOf } : {}),
    });
  }

  private async runWorkspaceMutation<T>(
    workspaceId: WorkspaceId,
    mutation: () => Promise<T>,
  ): Promise<T> {
    const previous = this.workspaceMutationQueues.get(workspaceId) ?? Promise.resolve();
    const result = previous.catch(() => undefined).then(mutation);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    this.workspaceMutationQueues.set(workspaceId, settled);

    try {
      return await result;
    } finally {
      if (this.workspaceMutationQueues.get(workspaceId) === settled) {
        this.workspaceMutationQueues.delete(workspaceId);
      }
    }
  }

  private readonly modelProviderCache = new Map<
    string,
    { modifiedMs: number; provider: string | undefined }
  >();

  /** Provider of the last model_change in a session file; re-read only when the file changed. */
  private async lastModelProvider(path: string, modifiedMs: number): Promise<string | undefined> {
    const cached = this.modelProviderCache.get(path);
    if (cached && cached.modifiedMs === modifiedMs) return cached.provider;
    let provider: string | undefined;
    try {
      const lines = (await readFile(path, "utf8")).split("\n");
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const line = lines[i];
        if (!line || !line.includes('"model_change"')) continue;
        const parsed = JSON.parse(line) as { type?: unknown; provider?: unknown };
        if (parsed.type === "model_change" && typeof parsed.provider === "string") {
          provider = parsed.provider;
          break;
        }
      }
    } catch {
      return cached?.provider;
    }
    this.modelProviderCache.set(path, { modifiedMs, provider });
    return provider;
  }

  private sessionEntryFromInfo(
    workspace: WorkspaceRef,
    info: SessionInfo,
    runtimeRecord?: ManagedSessionRecord,
    existingEntry?: SessionCatalogSnapshot["sessions"][number],
  ): SessionCatalogSnapshot["sessions"][number] {
    const runtimeSnapshot =
      runtimeRecord && runtimeRecord.session && !runtimeRecord.closed
        ? buildSnapshot(runtimeRecord)
        : undefined;
    const previewSnippet = runtimeSnapshot?.preview ?? previewFromSessionInfo(info);
    const archivedAt = runtimeSnapshot?.archivedAt ?? existingEntry?.archivedAt;
    const titleFromInfo = titleFromSessionInfo(info);
    const entry: SessionCatalogSnapshot["sessions"][number] = {
      sessionRef: {
        workspaceId: workspace.workspaceId,
        sessionId: info.id,
      },
      workspaceId: workspace.workspaceId,
      title:
        runtimeSnapshot?.title ?? resolvedCatalogSessionTitle(existingEntry?.title, titleFromInfo),
      updatedAt: runtimeSnapshot?.updatedAt ?? info.modified.toISOString(),
      status: runtimeSnapshot?.status ?? "idle",
      sessionFilePath: info.path,
    };
    if (archivedAt) {
      entry.archivedAt = archivedAt;
    }
    if (previewSnippet !== undefined) {
      entry.previewSnippet = previewSnippet;
    }
    return entry;
  }

  private async updateArchivedState(
    sessionRef: SessionRef,
    archivedAt: string | undefined,
  ): Promise<void> {
    const key = sessionKey(sessionRef);
    // A session with no record is archived in the catalog alone. That write holds the lock a
    // reopen holds from reading the entry to installing its record, so the two never overlap:
    // a reopen sees the new state, or this change lands on the record the reopen installed.
    const coldDone = await this.withReopenLock(key, async () => {
      if (this.records.get(key)) return false;
      const sessionEntry = await this.catalogs.sessions.getSession(sessionRef);
      if (!sessionEntry) {
        throw new Error(`Session ${key} is not in the catalog.`);
      }
      if (sessionEntry.archivedAt === archivedAt) {
        return true;
      }

      // Unarchiving drops only archivedAt; every other field the entry holds stays.
      const nextEntry: SessionCatalogSnapshot["sessions"][number] = { ...sessionEntry };
      if (archivedAt === undefined) delete nextEntry.archivedAt;
      else nextEntry.archivedAt = archivedAt;

      await this.catalogs.sessions.upsertSession(nextEntry);
      return true;
    });
    if (coldDone) return;

    const record = this.records.get(key);
    if (!record || record.archivedAt === archivedAt) {
      return;
    }
    record.archivedAt = archivedAt;
    await this.persistSnapshot(record);
    await this.emit(record, sessionUpdatedEvent(record));
  }
}

function resolvedCatalogSessionTitle(existingTitle: string | undefined, infoTitle: string): string {
  const trimmedExisting = existingTitle?.trim();
  if (!trimmedExisting) {
    return infoTitle;
  }
  if (
    trimmedExisting === NEW_THREAD_PLACEHOLDER_TITLE &&
    infoTitle !== NEW_THREAD_PLACEHOLDER_TITLE
  ) {
    return infoTitle;
  }
  return trimmedExisting;
}

const DEFAULT_SESSION_THINKING_LEVEL = "medium";
const THINKING_LEVEL_ORDER = ["off", "low", "medium", "high", "xhigh", "max"] as const;
type SessionTreeNodeRecord = ReturnType<SessionManager["getTree"]>[number];
type SessionBranchEntry = ReturnType<SessionManager["getBranch"]>[number];
type SessionMessageBranchEntry = Extract<SessionBranchEntry, { type: "message" }>;

function resolveForkSourceEntry(
  branch: readonly SessionBranchEntry[],
  renderedMessages: readonly unknown[],
  options: ForkSessionOptions,
): SessionMessageBranchEntry | undefined {
  const messageEntries = branch.filter(
    (entry): entry is SessionMessageBranchEntry => entry.type === "message",
  );

  if (options.sourceMessageId) {
    return messageEntries.find((entry) => entry.id === options.sourceMessageId);
  }

  const renderedMessageItems = transcriptFromMessages(renderedMessages).filter(
    (item): item is SessionTranscriptMessage => item.kind === "message",
  );
  if (options.sourceMessageIndex !== undefined) {
    return findBranchEntryForRenderedMessageIndex(
      branch,
      renderedMessageItems,
      options.sourceMessageIndex,
    );
  }

  if (options.userMessageIndex === undefined) {
    return undefined;
  }

  let userMessageIndex = -1;
  const renderedSourceMessageIndex = renderedMessageItems.findIndex((item) => {
    if (item.role !== "user") {
      return false;
    }
    userMessageIndex += 1;
    return userMessageIndex === options.userMessageIndex;
  });
  return renderedSourceMessageIndex === -1
    ? undefined
    : findBranchEntryForRenderedMessageIndex(
        branch,
        renderedMessageItems,
        renderedSourceMessageIndex,
      );
}

function findBranchEntryForRenderedMessageIndex(
  branch: readonly SessionBranchEntry[],
  renderedMessages: readonly SessionTranscriptMessage[],
  targetRenderedIndex: number,
): SessionMessageBranchEntry | undefined {
  if (targetRenderedIndex < 0 || targetRenderedIndex >= renderedMessages.length) {
    return undefined;
  }
  const branchMessages = branch.filter(
    (entry): entry is SessionMessageBranchEntry => entry.type === "message",
  );
  let branchStartIndex = 0;
  for (const [renderedIndex, renderedMessage] of renderedMessages.entries()) {
    if (renderedMessage.role !== "user" && renderedMessage.role !== "assistant") {
      if (renderedIndex === targetRenderedIndex) {
        return undefined;
      }
      continue;
    }
    const branchIndex = branchMessages.findIndex((entry, index) => {
      if (index < branchStartIndex) {
        return false;
      }
      const answer = userAnswerText(entry.message);
      if (answer !== undefined)
        return renderedMessage.role === "assistant" && answer === renderedMessage.text;
      return (
        entry.message.role === renderedMessage.role &&
        messageText(entry.message as unknown as Record<string, unknown>) === renderedMessage.text
      );
    });
    if (branchIndex === -1) {
      return undefined;
    }
    const entry = branchMessages[branchIndex];
    if (renderedIndex === targetRenderedIndex) {
      return entry;
    }
    branchStartIndex = branchIndex + 1;
  }
  return undefined;
}

/**
 * pi's `createBranchedSession` always makes its own id, so the branched file is written again under
 * `sessionId` and the first one is removed.
 */
async function moveSessionToId(
  manager: SessionManager,
  sessionId: string,
): Promise<SessionManager> {
  const header = manager.getHeader()!;
  const oldFile = manager.getSessionFile()!;
  const file = join(dirname(oldFile), basename(oldFile).replace(header.id, sessionId));
  const lines = [{ ...header, id: sessionId }, ...manager.getEntries()]
    .map((entry) => `${JSON.stringify(entry)}\n`)
    .join("");
  try {
    await writeFile(file, lines, { flag: "wx" });
  } catch (error) {
    // A partial write must not stay under the chosen id. With EEXIST the file is not ours.
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      await unlink(file).catch(() => undefined);
    }
    throw error;
  } finally {
    await removeIntermediateForkSession(oldFile, undefined);
  }
  return SessionManager.open(file);
}

async function removeIntermediateForkSession(
  sessionFile: string | undefined,
  keepSessionFile: string | undefined,
): Promise<void> {
  if (!sessionFile || (keepSessionFile && resolve(sessionFile) === resolve(keepSessionFile))) {
    return;
  }
  try {
    await unlink(sessionFile);
  } catch (error) {
    if (!isMissingFileError(error)) {
      throw error;
    }
  }
}

function clampThinkingLevel(level: string, availableLevels: readonly string[]): string {
  const available = new Set(availableLevels);
  const requestedIndex = THINKING_LEVEL_ORDER.indexOf(
    level as (typeof THINKING_LEVEL_ORDER)[number],
  );
  if (requestedIndex === -1) {
    return availableLevels[0] ?? "off";
  }
  for (let index = requestedIndex; index < THINKING_LEVEL_ORDER.length; index += 1) {
    const candidate = THINKING_LEVEL_ORDER[index];
    if (candidate && available.has(candidate)) {
      return candidate;
    }
  }
  for (let index = requestedIndex - 1; index >= 0; index -= 1) {
    const candidate = THINKING_LEVEL_ORDER[index];
    if (candidate && available.has(candidate)) {
      return candidate;
    }
  }
  return availableLevels[0] ?? "off";
}

async function createCanonicalWorkspaceRef(
  path: string,
  displayName?: string,
): Promise<WorkspaceRef> {
  const canonicalPath = await canonicalizePath(path);
  return createWorkspaceRef(canonicalPath, displayName);
}

async function canonicalizePath(path: string): Promise<string> {
  const resolvedPath = resolve(path);
  try {
    return await realpath(resolvedPath);
  } catch {
    return resolvedPath;
  }
}

function runtimeSourceInfoFromLoose(
  sourceInfo: RuntimeCommandRecord["sourceInfo"] | undefined,
  fallback: { path: string; source: string },
): RuntimeCommandRecord["sourceInfo"] {
  if (sourceInfo) {
    return sourceInfo;
  }

  return {
    path: fallback.path,
    source: fallback.source,
    scope: "temporary",
    origin: "top-level",
  };
}

function getRegisteredCommands(session: AgentSession): readonly RegisteredCommandAdapter[] {
  return (session.extensionRunner?.getRegisteredCommands() ??
    []) as readonly RegisteredCommandAdapter[];
}

function getPromptTemplates(session: AgentSession): readonly PromptTemplateAdapter[] {
  return session.promptTemplates as readonly PromptTemplateAdapter[];
}

function getSkills(session: AgentSession): readonly SkillAdapter[] {
  return session.resourceLoader.getSkills().skills as readonly SkillAdapter[];
}

interface TreeToolCallRecord {
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

function toSessionTreeNodeSnapshots(
  roots: readonly SessionTreeNodeRecord[],
): SessionTreeNodeSnapshot[] {
  // Iterative on purpose: one path can be thousands of entries deep.
  type Pending = {
    readonly node: SessionTreeNodeRecord;
    readonly toolCalls: ReadonlyMap<string, TreeToolCallRecord>;
  };
  const snapshots: SessionTreeNodeSnapshot[] = [];
  const stack: Pending[] = [...roots].reverse().map((node) => ({ node, toolCalls: new Map() }));
  while (stack.length > 0) {
    const { node, toolCalls } = stack.pop()!;
    snapshots.push(toSessionTreeNodeSnapshot(node, toolCalls));
    const childToolCalls = extendTreeToolCalls(toolCalls, node.entry);
    for (const child of [...node.children].reverse()) {
      stack.push({ node: child, toolCalls: childToolCalls });
    }
  }
  return snapshots;
}

function toSessionTreeNodeSnapshot(
  node: SessionTreeNodeRecord,
  toolCalls: ReadonlyMap<string, TreeToolCallRecord>,
): SessionTreeNodeSnapshot {
  const role = treeNodeRole(node.entry);
  const customType = treeNodeCustomType(node.entry);
  const preview = treeNodePreview(node.entry, toolCalls);
  return {
    id: node.entry.id,
    parentId: node.entry.parentId,
    kind: node.entry.type,
    timestamp: node.entry.timestamp,
    ...(node.label ? { label: node.label } : {}),
    ...(role ? { role } : {}),
    ...(customType ? { customType } : {}),
    title: treeNodeTitle(node.entry),
    ...(preview ? { preview } : {}),
  };
}

function extendTreeToolCalls(
  toolCalls: ReadonlyMap<string, TreeToolCallRecord>,
  entry: SessionTreeNodeRecord["entry"],
): ReadonlyMap<string, TreeToolCallRecord> {
  if (entry.type !== "message" || entry.message.role !== "assistant") {
    return toolCalls;
  }

  const content = entry.message.content;
  if (!Array.isArray(content)) {
    return toolCalls;
  }

  let nextToolCalls: Map<string, TreeToolCallRecord> | undefined;
  for (const block of content) {
    if (
      typeof block !== "object" ||
      block === null ||
      !("type" in block) ||
      block.type !== "toolCall" ||
      !("id" in block) ||
      typeof block.id !== "string" ||
      !("name" in block) ||
      typeof block.name !== "string"
    ) {
      continue;
    }
    nextToolCalls ??= new Map(toolCalls);
    nextToolCalls.set(block.id, {
      name: block.name,
      arguments:
        "arguments" in block && typeof block.arguments === "object" && block.arguments !== null
          ? (block.arguments as Record<string, unknown>)
          : {},
    });
  }

  return nextToolCalls ?? toolCalls;
}

function treeNodeRole(entry: SessionTreeNodeRecord["entry"]): string | undefined {
  if (entry.type !== "message") {
    return undefined;
  }
  return entry.message.role;
}

function treeNodeCustomType(entry: SessionTreeNodeRecord["entry"]): string | undefined {
  if (entry.type === "custom" || entry.type === "custom_message") {
    return entry.customType;
  }
  return undefined;
}

function treeNodeTitle(entry: SessionTreeNodeRecord["entry"]): string {
  switch (entry.type) {
    case "message":
      switch (entry.message.role) {
        case "user":
          return "User";
        case "assistant":
          return "Assistant";
        case "toolResult":
          return "Tool result";
        case "bashExecution":
          return "Shell";
        case "branchSummary":
          return "Branch summary";
        case "compactionSummary":
          return "Compaction";
        default:
          return entry.message.role;
      }
    case "custom_message":
      return entry.customType;
    case "compaction":
      return "Compaction";
    case "branch_summary":
      return "Branch summary";
    case "model_change":
      return "Model";
    case "thinking_level_change":
      return "Thinking";
    case "custom":
      return "Custom";
    case "label":
      return "Label";
    case "session_info":
      return "Title";
    case "context_edit":
      return "Context edit";
    case "usage":
      return "Usage";
  }
  return "Entry";
}

function treeNodePreview(
  entry: SessionTreeNodeRecord["entry"],
  toolCalls: ReadonlyMap<string, TreeToolCallRecord>,
): string | undefined {
  switch (entry.type) {
    case "message":
      return previewForTreeMessage(entry.message as unknown as Record<string, unknown>, toolCalls);
    case "custom_message":
      return previewForTreeContent(entry.content);
    case "compaction":
      return `${Math.max(1, Math.round(entry.tokensBefore / 1000))}k token summary`;
    case "branch_summary":
      return truncate(entry.summary);
    case "model_change":
      return `${entry.provider}:${entry.modelId}`;
    case "thinking_level_change":
      return entry.thinkingLevel;
    case "custom":
      return entry.customType;
    case "label":
      return entry.label ?? "(cleared)";
    case "session_info":
      return entry.name || "(empty)";
    case "context_edit":
      return `${entry.replacement === null ? "Omit" : "Replace"} ${entry.targetId} in model context`;
    case "usage":
      return entry.note ?? `${entry.kind}: ${entry.provider}:${entry.model}`;
    default:
      return undefined;
  }
}

function previewForTreeMessage(
  message: Record<string, unknown>,
  toolCalls: ReadonlyMap<string, TreeToolCallRecord>,
): string | undefined {
  if (message.role === "toolResult") {
    return previewForTreeToolResult(message, toolCalls);
  }
  const content = message.content;
  if (typeof content === "string") {
    return truncate(content.trim()) || undefined;
  }
  if (Array.isArray(content)) {
    const preview = truncate(
      content
        .flatMap((part: unknown) =>
          typeof part === "object" &&
          part !== null &&
          "type" in part &&
          part.type === "text" &&
          "text" in part &&
          typeof part.text === "string"
            ? [part.text]
            : [],
        )
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
    if (preview) {
      return preview;
    }
  }
  if (message.role === "bashExecution" && typeof message.command === "string") {
    return truncate(message.command);
  }
  return undefined;
}

function previewForTreeToolResult(
  message: Record<string, unknown>,
  toolCalls: ReadonlyMap<string, TreeToolCallRecord>,
): string | undefined {
  const toolCallId = typeof message.toolCallId === "string" ? message.toolCallId : undefined;
  const toolName = typeof message.toolName === "string" ? message.toolName : undefined;
  const toolCall = toolCallId ? toolCalls.get(toolCallId) : undefined;

  if (toolCall) {
    return formatTreeToolCall(toolCall.name, toolCall.arguments);
  }

  if (toolName) {
    return `[${toolName}]`;
  }

  return "[tool]";
}

function formatTreeToolCall(name: string, args: Readonly<Record<string, unknown>>): string {
  switch (name) {
    case "read": {
      const path = shortenHomePath(String(args.path ?? args.file_path ?? ""));
      const offset = typeof args.offset === "number" ? args.offset : undefined;
      const limit = typeof args.limit === "number" ? args.limit : undefined;
      let display = path;
      if (offset !== undefined || limit !== undefined) {
        const start = offset ?? 1;
        const end = limit !== undefined ? start + limit - 1 : undefined;
        display += `:${start}${end !== undefined ? `-${end}` : ""}`;
      }
      return `[read: ${display}]`;
    }
    case "write":
      return `[write: ${shortenHomePath(String(args.path ?? args.file_path ?? ""))}]`;
    case "edit":
      return `[edit: ${shortenHomePath(String(args.path ?? args.file_path ?? ""))}]`;
    case "bash": {
      const rawCommand = String(args.command ?? "")
        .replace(/[\n\t]/g, " ")
        .trim();
      return `[bash: ${truncate(rawCommand, 50)}]`;
    }
    case "grep":
      return `[grep: /${String(args.pattern ?? "")}/ in ${shortenHomePath(String(args.path ?? "."))}]`;
    case "find":
      return `[find: ${String(args.pattern ?? "")} in ${shortenHomePath(String(args.path ?? "."))}]`;
    case "ls":
      return `[ls: ${shortenHomePath(String(args.path ?? "."))}]`;
    default: {
      const json = JSON.stringify(args);
      return truncate(`[${name}: ${json}]`, 80);
    }
  }
}

function shortenHomePath(path: string): string {
  const homePath = process.env.HOME ?? process.env.USERPROFILE ?? "";
  if (homePath && path.startsWith(homePath)) {
    return `~${path.slice(homePath.length)}`;
  }
  return path;
}

function previewForTreeContent(content: unknown): string | undefined {
  if (typeof content === "string") {
    return truncate(content.trim()) || undefined;
  }
  if (!Array.isArray(content)) {
    return undefined;
  }
  return (
    truncate(
      content
        .flatMap((part: unknown) =>
          typeof part === "object" &&
          part !== null &&
          "type" in part &&
          part.type === "text" &&
          "text" in part &&
          typeof part.text === "string"
            ? [part.text]
            : [],
        )
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    ) || undefined
  );
}

const extensionUiThemeStub = new Proxy(
  {},
  {
    get:
      () =>
      (...args: unknown[]) => {
        const last = args.at(-1);
        return typeof last === "string" ? last : "";
      },
  },
) as ExtensionUIContext["theme"];

function cloneQueuedMessage(message: SessionQueuedMessage): SessionQueuedMessage {
  return {
    ...message,
    ...(message.attachments
      ? {
          attachments: message.attachments.map(
            (attachment: NonNullable<SessionQueuedMessage["attachments"]>[number]) => ({
              ...attachment,
            }),
          ),
        }
      : {}),
  };
}

function queuedMessageFromInput(
  input: SessionMessageInput,
  timestamp: string,
): SessionQueuedMessage {
  return {
    id: input.messageId ?? crypto.randomUUID(),
    mode: input.deliverAs!,
    text: input.text,
    ...(input.attachments
      ? {
          attachments: input.attachments.map((attachment) => ({ ...attachment })),
        }
      : {}),
    ...(input.threadMessage ? { threadMessage: input.threadMessage } : {}),
    ...(input.literal ? { literal: true } : {}),
    ...(input.sentFrom ? { sentFrom: input.sentFrom } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/**
 * A message pi delivered stays listed when its text did not match the started one (pi expanded
 * a template, say). pi queues each kind in list order and takes from the front, so what it still
 * holds is the last of each kind, as many as it counts; the rest count as started. Call it only
 * when pi's queue was built from the list (no rebuild in flight).
 */
function hasSavedUserMessage(sessionManager: SessionManager, messageId: string): boolean {
  return sessionManager
    .getEntries()
    .some(
      (entry) =>
        entry.type === "message" &&
        entry.message.role === "user" &&
        messageIdOf(entry.message) === messageId,
    );
}

/** A message the session already has, or a thread message pi holds for its next run. */
function alreadyTaken(
  record: ManagedSessionRecord,
  session: AgentSession,
  message: SessionQueuedMessage,
): boolean {
  const id = message.threadMessage?.id;
  if (id === undefined) return hasSavedUserMessage(session.sessionManager, message.id);
  return (
    record.heldThreadMessages.some((held) => held.threadMessage?.id === id) ||
    sessionHasThreadMessage(session, id)
  );
}

function forgetDeliveredQueuedMessages(
  record: ManagedSessionRecord,
  session: AgentSession,
): SessionQueuedMessage[] {
  // Nothing reaches pi while the queue is held, so nothing was delivered.
  if (record.queueHeldFromPi) return record.queuedMessages;
  // pi holds only the messages before the first shell command; the rest wait in the app.
  const inPi = heldByPi(record.queuedMessages);
  const waiting = record.queuedMessages.slice(inPi.length);
  // pi does not list queued custom messages, so a thread message counts as delivered only once
  // pi announced its start (message_start, by id).
  const held = queuedMessageIds(session);
  const keeps = (message: SessionQueuedMessage) =>
    message.threadMessage
      ? !record.startedQueuedMessageIds.has(message.id)
      : record.unhandedLiteralIds.has(message.id) ||
        held.has(message.id) ||
        (!record.runAwaitingSettle && givenToPi(session, message.id));
  const listed = inPi.filter((message) => {
    if (keeps(message)) return true;
    if (!givenToPi(session, message.id)) {
      record.startedQueuedMessageIds.add(message.id);
      return false;
    }
    if (!record.taken.some((item) => item.id === message.id)) record.taken.push(message);
    return true;
  });
  record.queuedMessages = [...listed, ...waiting];
  return record.queuedMessages;
}

/** The messages pi's own queue holds: those before the first queued shell command. */
function heldByPi(messages: readonly SessionQueuedMessage[]): SessionQueuedMessage[] {
  const shell = messages.findIndex((message) => !message.threadMessage && isShellMessage(message));
  return shell === -1 ? [...messages] : messages.slice(0, shell);
}

/** A shell command runs after the turn, so no thread message may wait behind the first one. */
function threadMessagesBeforeShell(
  messages: readonly SessionQueuedMessage[],
): SessionQueuedMessage[] {
  const cut = messages.findIndex((message) => !message.threadMessage && isShellMessage(message));
  if (cut === -1) return [...messages];
  const rest = messages.slice(cut);
  return [
    ...messages.slice(0, cut),
    ...rest.filter((message) => message.threadMessage),
    ...rest.filter((message) => !message.threadMessage),
  ];
}

/** A started message that pi did not save goes back to the front, and waits for the person. */
function putBackUnsaved(record: ManagedSessionRecord): void {
  const starting = record.startingQueuedMessage;
  if (!starting || starting.threadMessage) return;
  record.startingQueuedMessage = undefined;
  record.startedQueuedMessageIds.delete(starting.id);
  record.queuedStartFailed = true;
  record.queuedMessages = [starting, ...record.queuedMessages];
}

/** pi announces a thread message's start by the id in its details. */
function takeStartedThreadMessage(
  record: ManagedSessionRecord,
  id: string,
  timestamp: string,
): SessionQueuedMessage | undefined {
  const starting = record.startingQueuedMessage;
  if (starting?.threadMessage?.id === id) {
    record.startingQueuedMessage = undefined;
    record.updatedAt = timestamp;
    return starting;
  }
  const queued = record.queuedMessages.find((message) => message.threadMessage?.id === id);
  if (!queued) return undefined;
  record.queuedMessages = record.queuedMessages.filter((message) => message !== queued);
  record.updatedAt = timestamp;
  return queued;
}

/** The queued thread messages the run has not taken; the queue is emptied in the same step. */
function takeUnstartedThreadMessages(record: ManagedSessionRecord): SessionQueuedMessage[] {
  const taken = record.queuedMessages.filter(
    (message) => message.threadMessage && !record.startedQueuedMessageIds.has(message.id),
  );
  record.queuedMessages = [];
  record.taken = [];
  return taken;
}

/** The thread message that carries the user's answer to a card shown again. */
function restoredAnswerMessage(
  requestId: string,
  title: string,
  { option, byAgent }: { readonly option: string; readonly byAgent?: true },
): SessionQueuedMessage {
  const at = nowIso();
  return {
    id: crypto.randomUUID(),
    mode: "steer",
    text: restoredAnswerText(title, option),
    threadMessage: {
      id: crypto.randomUUID(),
      kind: "message",
      appSender: { kind: "pi-gui" },
      restoredAnswer: { requestId, title, option, ...(byAgent ? { byAgent } : {}) },
    },
    createdAt: at,
    updatedAt: at,
  };
}

function threadCustomMessage(text: string, details: ThreadMessageDetails) {
  return { customType: THREAD_MESSAGE_CUSTOM_TYPE, content: text, display: true, details };
}

function reconcileQueuedMessagesForStartedUserMessage(
  record: ManagedSessionRecord,
  message: unknown,
  timestamp: string,
): SessionQueuedMessage | undefined {
  const id = messageIdOf(message);
  if (id === undefined) return undefined;
  const started =
    record.queuedMessages.find((item) => item.id === id) ??
    record.taken.find((item) => item.id === id);
  if (!started) return undefined;
  record.queuedMessages = record.queuedMessages.filter((item) => item !== started);
  record.taken = record.taken.filter((item) => item.id !== id);
  record.updatedAt = timestamp;
  return started;
}

/**
 * Pi stores the message's own content, so identity ties the entry to the event; the entry is
 * written after the message was created, which rules out an older entry with equal text.
 */
function findCustomMessageEntryId(
  sessionManager: SessionManager,
  message: Extract<AgentSessionEvent, { type: "message_end" }>["message"],
  claimed: ReadonlySet<string>,
  depth: number,
): string | undefined {
  if (message.role !== "custom") return undefined;
  const branch = sessionManager.getBranch();
  for (let index = branch.length - 1; index >= Math.max(0, branch.length - depth); index -= 1) {
    const entry = branch[index];
    if (
      entry?.type === "custom_message" &&
      entry.content === message.content &&
      entry.customType === message.customType &&
      entry.display === message.display &&
      (typeof message.timestamp !== "number" || Date.parse(entry.timestamp) >= message.timestamp) &&
      !claimed.has(entry.id)
    ) {
      return entry.id;
    }
  }
  return undefined;
}

// The queue is read when the event is sent, not when it was built: a snapshot waiting in the
// event queue must not undo a queue change sent after it.
function withCurrentQueue(
  record: ManagedSessionRecord,
  event: SessionDriverEvent,
): SessionDriverEvent {
  if (
    event.type !== "sessionUpdated" &&
    event.type !== "runCompleted" &&
    event.type !== "sessionOpened"
  ) {
    return event;
  }
  const { queuedMessages: _built, heldThreadMessages: _held, ...rest } = event.snapshot;
  // pi saves a thread message only after its message_end hooks ran; until then it stays held.
  record.heldThreadMessages = unsavedHeldThreadMessages(record.session, record.heldThreadMessages);
  return {
    ...event,
    snapshot: {
      ...rest,
      ...snapshotQueuedMessages([
        ...(record.startingQueuedMessage ? [record.startingQueuedMessage] : []),
        ...record.queuedMessages,
      ]),
      ...snapshotHeldThreadMessages(record.heldThreadMessages),
    },
  };
}

function sessionUpdatedEvent(record: ManagedSessionRecord): SessionDriverEvent {
  return {
    type: "sessionUpdated",
    sessionRef: record.ref,
    timestamp: record.updatedAt,
    snapshot: buildSnapshot(record),
  };
}

function toDriverEvents(
  base: SessionDriverEvent,
  record: ManagedSessionRecord,
  runId?: string,
): SessionDriverEvent[] {
  const id = runId ?? record.runningRunId;
  const event = id ? { ...base, runId: id } : base;
  return [event, sessionUpdatedEvent(record)];
}

/** A turn (or the steps before it), a compaction or an extension command is running. */
function isRecordBusy(record: ManagedSessionRecord): boolean {
  return (
    record.runningRunId !== undefined ||
    record.promptStarting ||
    record.session?.isStreaming === true ||
    record.session?.isCompacting === true ||
    record.extensionCommandsRunning > 0
  );
}

/** The text of a tool update: a plain string, or the text parts of a `{ content }` result joined by newlines. */
function partialText(partialResult: unknown): string | undefined {
  if (typeof partialResult === "string") return partialResult;
  const content = (partialResult as { content?: unknown } | null)?.content;
  if (!Array.isArray(content)) return undefined;
  const text = (content as { type?: unknown; text?: unknown }[])
    .filter(
      (part): part is { type: "text"; text: string } =>
        part?.type === "text" && typeof part.text === "string",
    )
    .map((part) => part.text)
    .join("\n");
  return text || undefined;
}
