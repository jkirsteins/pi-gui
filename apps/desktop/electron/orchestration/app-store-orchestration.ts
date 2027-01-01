import type { ThreadProcess } from "../../contracts/new-thread";
import { parentFlag } from "./child-parent-flag";
import { section } from "../diagnostics/lag-probe-active";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { sessionKey, shellDraftMode } from "@pi-gui/session-driver";
import { SHELL_FROM_AGENT_ERROR } from "../conversation/app-store-composer";
import type {
  CreateSessionOptions,
  SessionConfig,
  SessionDriverEvent,
  SessionRef,
  SessionRunOutcome,
  SessionSnapshot,
  ThreadMessageDetails,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import type { RuntimeDriver } from "../runtime/runtime-driver";
import type {
  DesktopAppState,
  OrchestrationEvidenceRecord,
  OrchestrationChildThread,
  OrchestrationChildThreadStatus,
  OrchestrationChildTranscriptMessage,
  OrchestrationSupervisionLoop,
  OrchestrationSupervisionStatus,
  SendChildThreadFollowUpInput,
  SetChildSupervisionLoopInput,
  TimelineToolCall,
  TranscriptMessage,
} from "../../contracts/desktop-state";
import { canonicalPath, primaryCheckout } from "../platform/worktrees/worktree-manager";
import { formatThreadMessage, parseThreadMessage } from "../../contracts/thread-message";
import { parseBrief } from "../../../../plugins/lifecycle/src/roles";
import { latestSessionActivityAt, previewFromTranscript } from "../application/app-store-utils";
import type { RefreshStateOptions } from "../application/refresh-state-options";
import { buildChildCompletionNotice, type ChildRunStatus } from "./child-completion-notice";
import {
  archiveChildThreadsAction,
  createChildThreadAction,
  createChildThreadPromptFromToolOutput,
  createChildThreadToolName,
  startThreadAction,
  listThreadsAction,
  listThreadsRequestedFromToolOutput,
  listThreadsToolName,
  readThreadAction,
  readThreadIdFromToolOutput,
  readThreadToolName,
  sendMessageToThreadAction,
  sendMessageToThreadFromToolOutput,
  sendMessageToThreadToolName,
  stopChildThreadAction,
  type HelperSettings,
} from "./orchestration-runtime";
import type { PickerKind } from "../../contracts/extension-flags";
import type {
  ArchiveChildThreadsToolDetails,
  CreateChildThreadToolDetails,
  StartThreadToolDetails,
  ListThreadsToolDetails,
  OrchestrationThreadListEntry,
  ReadThreadToolDetails,
  SendMessageToThreadToolDetails,
  StopChildThreadToolDetails,
} from "./orchestration-runtime";

const CHILD_TITLE_LIMIT = 56;
const MAX_CHILD_TRANSCRIPT_MESSAGES = 40;
const MAX_READ_THREAD_MESSAGES = 60;
/** How many threads list_threads returns for `workspace: "*"`, most relevant first. */
export const MAX_ALL_PROJECT_THREADS = 200;
const MAX_EVIDENCE_RECORDS_PER_CHILD = 80;
const DEFAULT_SUPERVISION_INTERVAL_MS = 60_000;
const MIN_SUPERVISION_INTERVAL_MS = 250;
const CHILD_START_TIMEOUT_MS = 10_000;
const TURN_WAIT_NOTE =
  "The thread waits for a free turn slot or for the machine load to drop. It starts on its own; do not wait for it in this turn.";
const SLOW_START_NOTICE_NOTE =
  "A [Worker run ended] notice comes when its run ends; do not wait for it in this turn.";
const CHILD_SLOW_START_NOTE = `The child thread is slow to start its run. Its brief was delivered; do not create it again. ${SLOW_START_NOTICE_NOTE}`;
const CHILD_RUNNING_FAILURE_GRACE_MS = 1_000;
const pendingCreateChildThreadToolCalls = new Set<string>();
const launchingChildren = new Set<string>();
/**
 * Children their parent stopped with stop_child_thread, by session key, until they run again.
 * Such a child counts as finished for archive_child_threads whatever its last run's outcome.
 */
const execFileAsync = promisify(execFile);

interface OrchestrationStateView {
  readonly selectedWorkspaceId?: string;
  readonly selectedSessionId?: string;
  readonly workspaces: DesktopAppState["workspaces"];
  readonly orchestrationChildren: readonly OrchestrationChildThread[];
}

type OrchestrationDriver = Pick<RuntimeDriver, "cancelCurrentRun" | "createSession">;

interface OrchestrationOwnerHost {
  readonly driver: OrchestrationDriver;
  initialize(): Promise<void>;
  orchestrationState(): OrchestrationStateView;
  /** The current children without a copy, for read-only checks that run on every session event. */
  orchestrationChildren(): readonly OrchestrationChildThread[];
  replaceOrchestrationChildren(children: readonly OrchestrationChildThread[]): void;
  refreshState(options?: RefreshStateOptions): Promise<DesktopAppState>;
  emit(): DesktopAppState;
  withError(error: unknown): Promise<DesktopAppState>;
  /** Saves soon, coalesced with other requests. */
  schedulePersistUiState(): void;
  /** Saves now and resolves when the files are durable. */
  persistUiState(): Promise<void>;
  workspaceRefFromState(workspaceId: string): WorkspaceRef | undefined;
  sessionFromState(
    sessionRef: SessionRef,
  ):
    | { archivedAt?: string; updatedAt: string; title: string; status: string; preview?: string }
    | undefined;
  ensureSessionReady(sessionRef: SessionRef): Promise<SessionSnapshot | undefined>;
  /** The driver's report of how the session's newest assistant reply ended. */
  lastRunOutcome(sessionRef: SessionRef): SessionRunOutcome | undefined;
  /** Archives only if the driver confirms nothing is in flight; throws otherwise. */
  archiveIdleSession(sessionRef: SessionRef): Promise<void>;
  /** archiveOrderUnder(state, ref) from archive-family.ts, over the current state. */
  archiveOrderUnder(sessionRef: SessionRef): readonly SessionRef[];
  beginArchiving(sessionRef: SessionRef): void;
  endArchiving(sessionRef: SessionRef): void;
  /**
   * The Stop button's steps for a thread that is running or has queued messages; returns
   * whether there was anything to stop. `dropNotice` forgets the notice owed to its parent.
   */
  stopThreadRunIfBusy(
    sessionRef: SessionRef,
    options?: { readonly dropNotice?: boolean },
  ): Promise<boolean>;
  /** A note shown in the thread's transcript and read by its model, starting no turn. */
  appendThreadNote(sessionRef: SessionRef, text: string): Promise<void>;
  /** A start was granted for the thread and its turn is not running yet. */
  turnStartGranted(sessionRef: SessionRef): boolean;
  /** The thread is listed in a pausing or paused tree: its run is not over until it continues. */
  isHeldByPause(sessionRef: SessionRef): boolean;
  /** The thread's tree is pausing or paused: a message to it waits in its queue until Resume. */
  isThreadPaused(sessionRef: SessionRef): boolean;
  isStoppedForBilling(sessionRef: SessionRef): boolean;
  /** A card shown again after the app stopped is open: a message to the thread waits in its queue. */
  hasRestoredCard(sessionRef: SessionRef): boolean;
  ensureSessionSubscription(sessionRef: SessionRef): Promise<void>;
  subscribeToSessionEvents(
    listener: (event: SessionDriverEvent, state: DesktopAppState) => void | Promise<void>,
  ): () => void;
  updateSessionConfig(sessionRef: SessionRef, config: SessionConfig | undefined): void;
  buildCreateSessionOptions(
    workspaceId: string,
    folder?: string,
    childGoal?: string,
  ): Promise<CreateSessionOptions | undefined>;
  recordPick(sessionRef: SessionRef, picker: PickerKind, value: boolean | string): void;
  /** Starts an unselected thread of the project, in a new worktree or in its folder. */
  startThread(input: {
    readonly rootWorkspaceId: string;
    readonly environment: "worktree" | "local";
    readonly title: string;
    readonly freeform?: boolean;
    readonly startedBy: string;
    readonly startPoint?: string;
  }): Promise<{ readonly ref: SessionRef; readonly promptDelivered: () => void }>;
  /** Test mode: resolves when held start_thread prompts may be delivered. */
  startThreadPromptGate(): Promise<void>;
  /** Set while a thread that start_thread started waits for its prompt. */
  waitForStartingPrompt(sessionRef: SessionRef): Promise<void>;
  isBuiltinExtensionEnabled(name: string): boolean;
  getQueuedComposerMessages(
    sessionRef: SessionRef,
  ): readonly import("../../contracts/desktop-state").QueuedComposerMessage[];
  seedSession(snapshot: SessionSnapshot): void;
  transcriptFor(sessionRef: SessionRef): readonly TranscriptMessage[];
  transcriptForKey(key: string): readonly TranscriptMessage[];
  replaceTranscript(sessionRef: SessionRef, transcript: readonly TranscriptMessage[]): void;
  isTranscriptLoaded(sessionRef: SessionRef): boolean;
  getSessionError(sessionRef: SessionRef): string | undefined;
  setSessionError(sessionRef: SessionRef, message: string): void;
  submitComposerToSession(
    sessionRef: SessionRef,
    text: string,
    attachments: readonly import("../../contracts/desktop-state").ComposerAttachment[],
    options?: {
      readonly deliverAs?: "steer" | "followUp";
      readonly allowCommands?: boolean;
      readonly startedBy?: "user";
      readonly onHeld?: () => void;
    },
  ): Promise<DesktopAppState>;
  /** True while an agent start for the thread waits at the turn gate. */
  turnStartPending(sessionRef: SessionRef): boolean;
  /** Drops the thread's agent starts that wait at the turn gate; true when there were any. */
  withdrawTurnStart(sessionRef: SessionRef): boolean;
  /** How long a prompt delivery may take to show its run before the call returns `starting`. */
  readonly childStartTimeoutMs?: number;
  /** Sends or queues text without touching the receiving thread's draft or queue edit. */
  deliverBackgroundInstruction(
    sessionRef: SessionRef,
    text: string,
    options: {
      readonly rollbackOnError: true;
      readonly threadMessage?: ThreadMessageDetails;
      readonly startedBy?: "user";
      readonly onHeld?: () => void;
    },
  ): Promise<string | undefined>;
}

export interface OrchestrationOwner {
  archiveChildThreadsToolResult(
    parentRef: SessionRef,
    threadIds: readonly string[],
  ): Promise<AgentToolResult<ArchiveChildThreadsToolDetails>>;
  reconcileDueSupervisionLoops(): { readonly changed: boolean };
  /** Tells a child's parent when a run the parent started there has ended. */
  handleChildSessionEvent(event: SessionDriverEvent): void;
  /** At startup, reports runs the parent started that the app quit before they ended. */
  /**
   * At startup, reports runs the parent started that the app quit before they ended. A child in
   * `skip` shows a card again: its notice comes when the run its answer starts ends.
   */
  reportInterruptedChildRuns(skip?: ReadonlySet<string>): Promise<void>;
  /**
   * Forgets the completion notice owed for a child thread, for a stop whose parent needs no
   * report: the parent asked for it, or is being archived or finished with it.
   */
  dropChildNotice(childRef: SessionRef): Promise<void>;
  /** Test hook: resolves when every completion notice delivery that has begun is over. */
  childNoticesSettled(): Promise<void>;
  sendChildThreadFollowUp(input: SendChildThreadFollowUpInput): Promise<DesktopAppState>;
  setChildSupervisionLoopGate(input: SetChildSupervisionLoopInput): Promise<DesktopAppState>;
  hydrateOrchestrationChildren(): Promise<void>;
  hydrateVisibleOrchestrationChildren(): Promise<void>;
  projectOrchestrationChildren(
    children?: readonly OrchestrationChildThread[],
  ): readonly OrchestrationChildThread[];
  projectOrchestrationChildrenForSessions(
    sessionRefs: readonly SessionRef[],
  ): readonly OrchestrationChildThread[];
  handleOrchestrationThreadToolResult(
    event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
  ): Promise<boolean>;
  hasOrchestrationChildSession(sessionRef: SessionRef): boolean;
  hasOrchestrationParentSession(sessionRef: SessionRef): boolean;
  createChildThreadToolResult(
    parentRef: SessionRef,
    input: ChildThreadToolInput,
  ): Promise<AgentToolResult<CreateChildThreadToolDetails>>;
  startThreadToolResult(
    callerRef: SessionRef,
    input: { readonly title: string; readonly prompt: string; readonly process?: ThreadProcess },
  ): Promise<AgentToolResult<StartThreadToolDetails>>;
  listThreadsToolResult(
    parentRef: SessionRef,
    workspace?: string,
  ): AgentToolResult<ListThreadsToolDetails>;
  readThreadToolResult(
    parentRef: SessionRef,
    threadId: string,
  ): Promise<AgentToolResult<ReadThreadToolDetails>>;
  sendMessageToThreadToolResult(
    parentRef: SessionRef,
    input: { readonly threadId: string; readonly message: string },
  ): Promise<AgentToolResult<SendMessageToThreadToolDetails>>;
  stopChildThreadToolResult(
    parentRef: SessionRef,
    input: { readonly threadId: string; readonly reason: string },
  ): Promise<AgentToolResult<StopChildThreadToolDetails>>;
}

export function createOrchestrationOwner(store: OrchestrationOwnerHost): OrchestrationOwner {
  return {
    archiveChildThreadsToolResult: (parentRef, threadIds) =>
      archiveChildThreadsToolResult(store, parentRef, threadIds),
    reconcileDueSupervisionLoops: () => reconcileDueSupervisionLoops(store),
    handleChildSessionEvent: (event) => handleChildSessionEvent(store, event),
    reportInterruptedChildRuns: (skip) => reportInterruptedChildRuns(store, skip),
    dropChildNotice: (childRef) => dropChildNotice(store, childRef),
    childNoticesSettled,
    sendChildThreadFollowUp: (input) => sendChildThreadFollowUp(store, input),
    setChildSupervisionLoopGate: (input) => setChildSupervisionLoopGate(store, input),
    hydrateOrchestrationChildren: () =>
      section("orchestration.project", () => hydrateOrchestrationChildren(store)),
    hydrateVisibleOrchestrationChildren: () => hydrateVisibleOrchestrationChildren(store),
    projectOrchestrationChildren: (children) =>
      section("orchestration.project", () => projectOrchestrationChildren(store, children)),
    projectOrchestrationChildrenForSessions: (sessionRefs) =>
      section("orchestration.project", () =>
        projectOrchestrationChildrenForSessions(store, sessionRefs),
      ),
    handleOrchestrationThreadToolResult: (event) =>
      handleOrchestrationThreadToolResult(store, event),
    hasOrchestrationChildSession: (sessionRef) =>
      hasOrchestrationChildSession(store.orchestrationChildren(), sessionRef),
    hasOrchestrationParentSession: (sessionRef) =>
      hasOrchestrationParentSession(store.orchestrationChildren(), sessionRef),
    createChildThreadToolResult: (parentRef, input) =>
      createChildThreadToolResult(store, parentRef, input),
    startThreadToolResult: (callerRef, input) => startThreadToolResult(store, callerRef, input),
    listThreadsToolResult: (parentRef, workspace) =>
      listThreadsToolResult(store, parentRef, workspace),
    readThreadToolResult: (parentRef, threadId) => readThreadToolResult(store, parentRef, threadId),
    sendMessageToThreadToolResult: (parentRef, input) =>
      sendMessageToThreadToolResult(store, parentRef, input),
    stopChildThreadToolResult: (parentRef, input) =>
      stopChildThreadToolResult(store, parentRef, input),
  };
}

interface ChildThreadToolInput {
  readonly prompt: string;
  readonly toolCallId: string;
  /** The helper's model and effort, as the lifecycle plugin approved them. */
  readonly settings?: HelperSettings;
}

interface SpawnChildThreadInput {
  readonly parentWorkspaceId: string;
  readonly parentSessionId: string;
  readonly prompt: string;
  readonly sourceToolCallId?: string;
  readonly settings?: HelperSettings;
}

interface CreatedChildThreadResult {
  readonly child: OrchestrationChildThread;
  readonly deliveryStatus: NonNullable<CreateChildThreadToolDetails["deliveryStatus"]>;
}

async function createChildThreadRecord(
  store: OrchestrationOwnerHost,
  input: SpawnChildThreadInput,
): Promise<CreatedChildThreadResult> {
  await store.initialize();
  const prompt = input.prompt.trim();
  if (!prompt) {
    throw new Error("Child thread prompt cannot be empty.");
  }

  const parent = store.sessionFromState({
    workspaceId: input.parentWorkspaceId,
    sessionId: input.parentSessionId,
  });
  if (!parent) {
    throw new Error("Select a parent thread before spawning a child.");
  }

  const workspace = store.workspaceRefFromState(input.parentWorkspaceId);
  if (!workspace) {
    throw new Error(`Unknown workspace: ${input.parentWorkspaceId}`);
  }

  const pendingKey = input.sourceToolCallId ? childToolCallKey(input) : undefined;
  if (pendingKey && pendingCreateChildThreadToolCalls.has(pendingKey)) {
    throw new Error("Child thread creation is already in progress.");
  }

  const existing = input.sourceToolCallId ? childForToolCall(store, input) : undefined;
  if (existing) {
    if (existing.status === "failed") {
      throw new Error(existing.latestTranscript || "Failed to start child thread.");
    }
    const childRef = childSessionRef(existing);
    await store.ensureSessionReady(childRef);
    return {
      child: existing,
      deliveryStatus: requireInitialPromptRun(store, childRef, isUserPrompt(prompt)),
    };
  }

  if (pendingKey) {
    pendingCreateChildThreadToolCalls.add(pendingKey);
  }
  try {
    const createOptions = await store.buildCreateSessionOptions(
      input.parentWorkspaceId,
      undefined,
      prompt,
    );
    // A saved billing type belongs to its model; another named model takes the normal billing rule.
    const named = input.settings?.model;
    const saved = createOptions?.initialModel;
    const keepsBilling =
      !named || (named.provider === saved?.provider && named.modelId === saved?.modelId);
    const parentFlags = parentFlag(input.parentSessionId, (name) =>
      store.isBuiltinExtensionEnabled(name),
    );
    const session = await store.driver.createSession(
      workspace,
      {
        ...createOptions,
        ...(keepsBilling ? {} : { billing: undefined }),
        ...(input.settings?.model ? { initialModel: input.settings.model } : {}),
        ...(input.settings?.effort ? { initialThinkingLevel: input.settings.effort } : {}),
        ...(parentFlags ? { extensionFlagValues: parentFlags } : {}),
        title: titleFromPrompt(prompt),
      },
      { parent: { workspaceId: input.parentWorkspaceId, sessionId: input.parentSessionId } },
    );
    const childRef = session.ref;
    store.seedSession(session);
    if (input.settings?.model) store.recordPick(childRef, "model", true);
    if (input.settings?.effort) store.recordPick(childRef, "effort", input.settings.effort);
    await store.ensureSessionSubscription(childRef);

    const now = new Date().toISOString();
    const git = await workspaceGitRef(input.parentWorkspaceId, workspace.path);
    const status = toOrchestrationStatus(session.status, childRef, store);
    const child: OrchestrationChildThread = {
      id: randomUUID(),
      ...(input.sourceToolCallId ? { sourceToolCallId: input.sourceToolCallId } : {}),
      parentWorkspaceId: input.parentWorkspaceId,
      parentSessionId: input.parentSessionId,
      childWorkspaceId: childRef.workspaceId,
      childSessionId: childRef.sessionId,
      title: session.title || titleFromPrompt(prompt),
      goal: prompt,
      status,
      latestTranscript: session.preview || prompt,
      transcript: [],
      evidence: [
        {
          id: evidenceId("created", input.sourceToolCallId ?? childRef.sessionId),
          childThreadId: "",
          kind: "orchestrator_acceptance",
          source: "orchestrator-accepted",
          status: "accepted",
          title: "Child thread created",
          detail: prompt,
          parentSessionId: input.parentSessionId,
          childSessionId: childRef.sessionId,
          ...(git ? { git } : {}),
          createdAt: now,
        },
      ],
      supervisionLoop: createSupervisionLoop(status, now),
      createdAt: now,
      updatedAt: session.updatedAt || now,
    };
    const childWithEvidence = {
      ...child,
      evidence: child.evidence.map((record) => ({ ...record, childThreadId: child.id })),
    };

    store.replaceOrchestrationChildren(
      projectOrchestrationChildren(store, [
        childWithEvidence,
        ...store.orchestrationState().orchestrationChildren,
      ]),
    );
    await store.refreshState({
      selectedWorkspaceId: input.parentWorkspaceId,
      selectedSessionId: input.parentSessionId,
      clearLastError: true,
      activeView: "threads",
      emitState: false,
      persistState: false,
      publishSelectedTranscript: false,
    });

    // The marker exists before the launch so a worker that reports during it clears it. While
    // launching, no notice is sent: a launch that fails is reported by this tool's own error.
    launchingChildren.add(child.id);
    const noticeId = startNoticeRequest(store, child.id, false);
    let deliveryStatus: CreatedChildThreadResult["deliveryStatus"];
    try {
      deliveryStatus = await launchPromptDelivery(
        store,
        childRef,
        isUserPrompt(prompt),
        "child thread",
        async (onHeld) => {
          await store.submitComposerToSession(childRef, prompt, [], {
            deliverAs: "followUp",
            allowCommands: false,
            onHeld,
          });
          const sendError = store.getSessionError(childRef);
          if (sendError) throw new Error(sendError);
        },
        () => sendFailedNoticeIfOwed(store, child.id, noticeId),
      );
    } catch (error) {
      launchingChildren.delete(child.id);
      updateNoticeIf(store, child.id, noticeId, () => undefined);
      markInitialPromptDeliveryFailed(store, child.id, error);
      store.schedulePersistUiState();
      throw error;
    }
    launchingChildren.delete(child.id);
    // The brief started a run (running, or already answered), so the parent is owed a notice.
    if (deliveryStatus !== "starting") {
      updateNoticeIf(store, child.id, noticeId, (due) => ({ ...due, runSeen: true }));
    }
    const launched = store.orchestrationChildren().find((entry) => entry.id === child.id);
    if (launched?.noticeDue?.id === noticeId) checkChildNotice(store, launched);
    store.schedulePersistUiState();

    return {
      child:
        store.orchestrationState().orchestrationChildren.find((entry) => entry.id === child.id) ??
        childWithEvidence,
      deliveryStatus,
    };
  } finally {
    if (pendingKey) {
      pendingCreateChildThreadToolCalls.delete(pendingKey);
    }
  }
}

async function handleCreateChildThreadToolResult(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
): Promise<boolean> {
  if (!event.success) {
    return false;
  }

  const tool = toolCallForFinishedEvent(store, event);
  if (!tool || tool.toolName !== createChildThreadToolName) {
    return false;
  }

  const finalOutput = finalThreadToolProjectionFromOutput(event.output);
  if (finalOutput) {
    updateThreadToolOutput(store, event, finalOutput);
    return true;
  }

  const prompt = createChildThreadPromptFromToolOutput(event.output);
  if (!prompt) {
    return false;
  }

  let deliveryStatus: CreatedChildThreadResult["deliveryStatus"];
  try {
    const result = await createChildThreadRecord(store, {
      parentWorkspaceId: event.sessionRef.workspaceId,
      parentSessionId: event.sessionRef.sessionId,
      prompt,
      sourceToolCallId: event.callId,
    });
    deliveryStatus = result.deliveryStatus;
  } catch (error) {
    const message = errorMessage(error);
    await store.withError(error);
    updateThreadToolOutput(
      store,
      event,
      projectionFromToolResult(createChildThreadErrorResult(prompt, message)),
    );
    return true;
  }

  const child = childForToolCall(store, {
    parentWorkspaceId: event.sessionRef.workspaceId,
    parentSessionId: event.sessionRef.sessionId,
    sourceToolCallId: event.callId,
  });
  if (!child) {
    return false;
  }

  updateCreateChildThreadToolOutput(store, event, prompt, child, deliveryStatus);
  return true;
}

async function handleOrchestrationThreadToolResult(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
): Promise<boolean> {
  if (!event.success) {
    return false;
  }

  const tool = toolCallForFinishedEvent(store, event);
  if (!tool) {
    return false;
  }

  if (tool.toolName === createChildThreadToolName) {
    return handleCreateChildThreadToolResult(store, event);
  }

  if (tool.toolName === listThreadsToolName && listThreadsRequestedFromToolOutput(event.output)) {
    updateListThreadsToolOutput(store, event);
    refreshParentOrchestrationEvidence(store, event.sessionRef);
    return true;
  }

  if (tool.toolName === readThreadToolName) {
    await updateReadThreadToolOutput(store, event);
    refreshParentOrchestrationEvidence(store, event.sessionRef);
    return true;
  }

  if (tool.toolName === sendMessageToThreadToolName) {
    await updateSendMessageToThreadToolOutput(store, event);
    refreshParentOrchestrationEvidence(store, event.sessionRef);
    return true;
  }

  return false;
}

async function sendChildThreadFollowUp(
  store: OrchestrationOwnerHost,
  input: SendChildThreadFollowUpInput,
): Promise<DesktopAppState> {
  await store.initialize();
  const text = input.text.trim();
  if (!text) {
    return store.withError("Child thread follow-up cannot be empty.");
  }

  const child = store
    .orchestrationState()
    .orchestrationChildren.find((entry) => entry.id === input.childThreadId);
  if (!child) {
    return store.withError("Unknown child thread.");
  }
  if (!child.childSessionId) {
    return store.withError("Legacy child thread records are read-only.");
  }

  const childRef = childSessionRef(child);
  if (!store.sessionFromState(childRef)) {
    return store.withError("Child thread session is no longer available.");
  }

  // The person's own follow-up: it does not wait at the turn gate, but it is not a composer submit.
  await store.submitComposerToSession(childRef, text, [], {
    deliverAs: "followUp",
    allowCommands: false,
    startedBy: "user",
  });
  updateChildSupervisionLoop(
    store,
    child.id,
    "continue",
    "Follow-up sent; monitoring child progress.",
  );
  store.schedulePersistUiState();
  return store.emit();
}

async function setChildSupervisionLoopGate(
  store: OrchestrationOwnerHost,
  input: SetChildSupervisionLoopInput,
): Promise<DesktopAppState> {
  await store.initialize();
  const child = store
    .orchestrationState()
    .orchestrationChildren.find((entry) => entry.id === input.childThreadId);
  if (!child) {
    return store.withError("Unknown child thread.");
  }

  // Stopping supervision must also stop the child agent: otherwise the loop
  // stops watching but the child keeps running (and spending) unsupervised.
  if (input.gate === "stop") {
    await cancelChildRun(store, child);
  }

  updateChildSupervisionLoop(
    store,
    input.childThreadId,
    input.gate,
    input.gate === "stop"
      ? "Parent stopped app-owned supervision for this child."
      : "Parent continued app-owned supervision.",
  );
  store.schedulePersistUiState();
  return store.emit();
}

async function cancelChildRun(
  store: OrchestrationOwnerHost,
  child: OrchestrationChildThread,
): Promise<void> {
  if (!child.childSessionId) {
    return;
  }
  // A start still waiting at the turn gate is not in the driver, so it is dropped here.
  store.withdrawTurnStart(childSessionRef(child));
  await store.driver.cancelCurrentRun(childSessionRef(child)).catch(() => undefined);
}

async function dropChildNotice(store: OrchestrationOwnerHost, childRef: SessionRef): Promise<void> {
  const key = sessionKey(childRef);
  const owed = store
    .orchestrationChildren()
    .filter((child) => child.noticeDue && sessionKey(childSessionRef(child)) === key);
  if (owed.length === 0) return;
  for (const child of owed) setNoticeDue(store, child.id, undefined);
  store.schedulePersistUiState();
}

async function createChildThreadToolResult(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  input: ChildThreadToolInput,
): Promise<AgentToolResult<CreateChildThreadToolDetails>> {
  const { child, deliveryStatus } = await createChildThreadRecord(store, {
    parentWorkspaceId: parentRef.workspaceId,
    parentSessionId: parentRef.sessionId,
    prompt: input.prompt,
    sourceToolCallId: input.toolCallId,
    ...(input.settings ? { settings: input.settings } : {}),
  });
  const details: CreateChildThreadToolDetails = {
    action: createChildThreadAction,
    prompt: input.prompt.trim(),
    childThreadId: child.id,
    childWorkspaceId: child.childWorkspaceId,
    childSessionId: child.childSessionId,
    title: child.title,
    deliveryStatus,
  };

  return {
    content: [{ type: "text", text: formatCreateChildThreadResult(details) }],
    details,
  };
}

function updateListThreadsToolOutput(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
): void {
  updateThreadToolOutput(
    store,
    event,
    finalThreadToolProjectionFromOutput(event.output) ??
      projectionFromToolResult(listThreadsToolResult(store, event.sessionRef)),
  );
}

async function updateReadThreadToolOutput(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
): Promise<void> {
  const finalOutput = finalThreadToolProjectionFromOutput(event.output);
  if (finalOutput) {
    updateThreadToolOutput(store, event, finalOutput);
    return;
  }

  const threadId = readThreadIdFromToolOutput(event.output);
  if (!threadId) {
    updateThreadToolOutput(
      store,
      event,
      projectionFromToolResult(readThreadErrorResult("", "read_thread requires a thread_id.")),
    );
    return;
  }

  updateThreadToolOutput(
    store,
    event,
    projectionFromToolResult(await readThreadToolResult(store, event.sessionRef, threadId)),
  );
}

async function updateSendMessageToThreadToolOutput(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
): Promise<void> {
  const finalOutput = finalThreadToolProjectionFromOutput(event.output);
  if (finalOutput) {
    updateThreadToolOutput(store, event, finalOutput);
    return;
  }

  const request = sendMessageToThreadFromToolOutput(event.output);
  if (!request) {
    updateThreadToolOutput(
      store,
      event,
      projectionFromToolResult(
        sendMessageToThreadErrorResult(
          "",
          "",
          "send_message_to_thread requires thread_id and message.",
        ),
      ),
    );
    return;
  }

  updateThreadToolOutput(
    store,
    event,
    projectionFromToolResult(await sendMessageToThreadToolResult(store, event.sessionRef, request)),
  );
}

async function archiveChildThreadsToolResult(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  threadIds: readonly string[],
): Promise<AgentToolResult<ArchiveChildThreadsToolDetails>> {
  await store.initialize();
  const archived: string[] = [];
  const skipped: { threadId: string; reason: string }[] = [];
  for (const threadId of new Set(threadIds)) {
    try {
      const target = ownTreeMember(store, parentRef, threadId);
      const members = await archiveIdleTree(store, target);
      for (const member of [...members, target]) {
        const record = orchestrationChildOf(store, member);
        if (record) updateChildSupervisionLoop(store, record.id, "stop", "Child thread archived.");
      }
      archived.push(orchestrationChildOf(store, target)?.id ?? sessionKey(target));
    } catch (error) {
      skipped.push({ threadId, reason: errorMessage(error) });
    }
  }
  if (archived.length) {
    store.schedulePersistUiState();
    store.emit();
  }
  return {
    content: [
      {
        type: "text",
        text: [
          `Archived ${archived.length} child thread(s). History and drafts are kept; restore them from the sidebar.`,
          ...archived.map((id) => `Archived: ${id}`),
          ...skipped.map((item) => `Skipped ${item.threadId}: ${item.reason}`),
        ].join("\n"),
      },
    ],
    details: { action: archiveChildThreadsAction, archived, skipped },
  };
}

async function stopChildThreadToolResult(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  input: { readonly threadId: string; readonly reason: string },
): Promise<AgentToolResult<StopChildThreadToolDetails>> {
  await store.initialize();
  const base = {
    action: stopChildThreadAction,
    threadId: input.threadId,
    reason: input.reason,
  } as const;
  try {
    const child = ownDirectChild(store, parentRef, input.threadId, "stopped");
    const ref = childSessionRef(child);
    if (!store.sessionFromState(ref)) throw new Error("Child thread was not found.");
    await store.ensureSessionReady(ref);
    // The parent asked for this stop, so it is owed no notice that the run ended.
    const stopped = await store.stopThreadRunIfBusy(ref, { dropNotice: true });
    const parentTitle = store.sessionFromState(parentRef)?.title ?? parentRef.sessionId;
    await store.appendThreadNote(ref, `Stopped by parent thread "${parentTitle}": ${input.reason}`);
    updateChildSupervisionLoop(store, child.id, "stop", `Stopped by parent: ${input.reason}`);
    let archived = false;
    if (isHelper(child)) {
      try {
        await archiveIdleTree(store, ref);
        archived = true;
        updateChildSupervisionLoop(store, child.id, "stop", "Helper archived after its stop.");
      } catch {
        // The helper stays open; the stop itself succeeded.
      }
    }
    store.schedulePersistUiState();
    store.emit();
    return {
      content: [
        {
          type: "text",
          text:
            (stopped
              ? `Stopped child thread ${child.id}: its run ended and its queued messages were dropped. It is idle and can be archived.`
              : `Child thread ${child.id} was already idle; its transcript now notes the stop.`) +
            (archived ? " It was archived." : ""),
        },
      ],
      details: { ...base, threadId: child.id, stopped, ...(archived ? { archived } : {}) },
    };
  } catch (error) {
    const message = errorMessage(error);
    return { content: [{ type: "text", text: message }], details: { ...base, error: message } };
  }
}

/** Resolves an id only among the caller's own children, never the UI selection. */
function ownDirectChild(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  threadId: string,
  action: "archived" | "stopped" = "archived",
): OrchestrationChildThread {
  const child = store
    .orchestrationChildren()
    .find(
      (entry) =>
        entry.parentWorkspaceId === parentRef.workspaceId &&
        entry.parentSessionId === parentRef.sessionId &&
        (entry.id === threadId ||
          entry.childSessionId === threadId ||
          sessionKey(childSessionRef(entry)) === threadId),
    );
  if (!child || sessionKey(childSessionRef(child)) === sessionKey(parentRef)) {
    throw new Error(`Only direct child threads of this thread can be ${action}.`);
  }
  return child;
}

/** Resolves an id among the threads under the caller, never the UI selection. */
function ownTreeMember(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  threadId: string,
): SessionRef {
  const tree = store.archiveOrderUnder(parentRef);
  const record = store
    .orchestrationChildren()
    .find(
      (entry) =>
        entry.id === threadId &&
        tree.some((member) => sessionKey(member) === sessionKey(childSessionRef(entry))),
    );
  const member = record
    ? childSessionRef(record)
    : tree.find((entry) => entry.sessionId === threadId || sessionKey(entry) === threadId);
  if (!member || sessionKey(member) === sessionKey(parentRef)) {
    throw new Error("Only threads under this thread can be archived.");
  }
  return { workspaceId: member.workspaceId, sessionId: member.sessionId };
}

function orchestrationChildOf(
  store: OrchestrationOwnerHost,
  ref: SessionRef,
): OrchestrationChildThread | undefined {
  return store
    .orchestrationChildren()
    .find((entry) => sessionKey(childSessionRef(entry)) === sessionKey(ref));
}

function assertOpenSession(store: OrchestrationOwnerHost, ref: SessionRef): void {
  const session = store.sessionFromState(ref);
  if (!session) throw new Error("Child thread was not found.");
  if (session.archivedAt) throw new Error("Child thread is already archived.");
}

/**
 * The app checks that the thread and everything under it is idle whatever the last run
 * outcome; the driver guarantees nothing is in flight at the moment of each write. Returns
 * the threads archived under the target.
 */
async function archiveIdleTree(
  store: OrchestrationOwnerHost,
  ref: SessionRef,
  stillWanted?: () => boolean,
): Promise<readonly SessionRef[]> {
  const unwanted = () => {
    if (stillWanted && !stillWanted())
      throw new Error("A newer report is on its way; it was not archived.");
  };
  assertOpenSession(store, ref);
  await store.ensureSessionReady(ref);
  // Opening a cold thread awaits; the user may have archived it meanwhile.
  assertOpenSession(store, ref);
  const record = orchestrationChildOf(store, ref);
  const busy = record ? busyChildReason(store, record) : busyThreadReason(store, ref);
  if (busy) throw new Error(`${busy}; it was not archived.`);
  const tree = store.archiveOrderUnder(ref).filter((member) => {
    const session = store.sessionFromState(member);
    return session !== undefined && !session.archivedAt;
  });
  for (const member of tree) {
    const reason = busyTreeMemberReason(store, member);
    if (reason) throw new Error(reason);
  }
  unwanted();
  store.beginArchiving(ref);
  try {
    for (const member of tree) {
      unwanted();
      await store.archiveIdleSession(member);
    }
    unwanted();
    await store.archiveIdleSession(ref);
  } finally {
    store.endArchiving(ref);
  }
  return tree;
}

function busyThreadReason(store: OrchestrationOwnerHost, ref: SessionRef): string | undefined {
  if (
    store.getQueuedComposerMessages(ref).length > 0 ||
    store.turnStartPending(ref) ||
    store.sessionFromState(ref)?.status === "running"
  ) {
    return "Child thread is running or has queued messages";
  }
  return undefined;
}

function busyTreeMemberReason(
  store: OrchestrationOwnerHost,
  member: SessionRef,
): string | undefined {
  const session = store.sessionFromState(member);
  if (
    store.getQueuedComposerMessages(member).length > 0 ||
    store.turnStartPending(member) ||
    session?.status === "running"
  ) {
    return `Thread "${session?.title ?? member.sessionId}" under it is running or has queued messages; nothing was archived.`;
  }
  return undefined;
}

/** Busy means running, with queued messages, or not yet started; any last run outcome is idle. */
function busyChildReason(
  store: OrchestrationOwnerHost,
  child: OrchestrationChildThread,
): string | undefined {
  const ref = childSessionRef(child);
  const session = store.sessionFromState(ref);
  if (!session) return "Child thread was not found";
  const status = toOrchestrationStatus(session.status, ref, store, child.evidence);
  if (status === "running" || status === "waiting")
    return "Child thread is running or has queued messages";
  if (status === "queued") return "Child thread has not started its work";
  return undefined;
}

function listThreadsToolResult(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  workspace?: string,
): AgentToolResult<ListThreadsToolDetails> {
  store.replaceOrchestrationChildren(projectOrchestrationChildren(store));
  const listed = workspace
    ? listThreadsInWorkspaces(store, parentRef, workspace)
    : listThreadsWithSiblingWorktrees(store, parentRef);
  if (typeof listed === "string") {
    return {
      content: [{ type: "text", text: listed }],
      details: { action: listThreadsAction, workspace, error: listed },
    };
  }
  const capped = workspace?.trim() === "*" && listed.length > MAX_ALL_PROJECT_THREADS;
  const threads = capped ? listed.slice(0, MAX_ALL_PROJECT_THREADS) : listed;
  const omitted = listed.length - threads.length;
  const text = capped
    ? `${formatThreadList(threads)}\nShowing ${threads.length} of ${listed.length} threads: this project's first, then the most recently updated. ${omitted} more are not listed; pass workspace with a project name to list that project's threads.`
    : formatThreadList(threads);
  return {
    content: [{ type: "text", text }],
    details: {
      action: listThreadsAction,
      ...(workspace ? { workspace } : {}),
      threads,
      ...(capped ? { omittedThreadCount: omitted } : {}),
    },
  };
}

async function readThreadToolResult(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  threadId: string,
): Promise<AgentToolResult<ReadThreadToolDetails>> {
  const target = resolveThreadTarget(store, parentRef, threadId);
  if (typeof target === "string") {
    return readThreadErrorResult(threadId, target);
  }

  await store.ensureSessionReady(target.sessionRef);
  const transcript = store.transcriptFor(target.sessionRef);
  const session = store.sessionFromState(target.sessionRef);
  const messages = toThreadReadMessages(transcript);
  const title = session?.title ?? target.child?.title ?? target.sessionRef.sessionId;
  const status = target.child?.status ?? session?.status ?? "unknown";
  const details: ReadThreadToolDetails = {
    action: readThreadAction,
    threadId,
    workspaceId: target.sessionRef.workspaceId,
    sessionId: target.sessionRef.sessionId,
    title,
    status,
    ...(target.child
      ? {
          childThreadId: target.child.id,
          goal: target.child.goal,
        }
      : {}),
    messages,
  };

  return {
    content: [
      { type: "text", text: formatThreadReadResult({ ...details, title, status, messages }) },
    ],
    details,
  };
}

async function startThreadToolResult(
  store: OrchestrationOwnerHost,
  callerRef: SessionRef,
  input: { readonly title: string; readonly prompt: string; readonly process?: ThreadProcess },
): Promise<AgentToolResult<StartThreadToolDetails>> {
  const fail = (
    error: string,
    extra: Partial<StartThreadToolDetails> = {},
  ): AgentToolResult<StartThreadToolDetails> => ({
    content: [{ type: "text", text: error }],
    details: {
      action: startThreadAction,
      title: input.title,
      prompt: input.prompt,
      error,
      ...extra,
    },
  });
  // These checks run before anything is created, so a refused call leaves no worktree or session.
  if (hasOrchestrationChildSession(store.orchestrationChildren(), callerRef)) {
    return fail(
      "A child thread cannot start threads. Report the finding to your parent thread with send_message_to_thread.",
    );
  }
  if (parseThreadMessage(input.prompt)) {
    return fail(
      "The prompt cannot start with a [Message from project ...] header; the app adds it.",
    );
  }
  if (shellDraftMode(input.prompt.trim()) !== undefined) return fail(SHELL_FROM_AGENT_ERROR);
  const project = projectOf(store.orchestrationState().workspaces, callerRef.workspaceId);
  if (!project) return fail("Unknown project for this thread.");
  const environment = project.isGitRepository ? "worktree" : "local";
  let rootWorkspaceId = project.id;
  let startPoint: string | undefined;
  let started: { readonly ref: SessionRef; readonly promptDelivered: () => void };
  try {
    if (environment === "worktree") {
      // The caller may run in a linked worktree that the app lists as its own folder.
      const primary = await primaryCheckout(project.path);
      startPoint = primary.head;
      for (const workspace of store.orchestrationState().workspaces) {
        if (workspace.rootWorkspaceId) continue;
        if ((await canonicalPath(workspace.path)) === primary.path) {
          rootWorkspaceId = workspace.id;
          break;
        }
      }
    }
    started = await store.startThread({
      rootWorkspaceId,
      environment,
      title: input.title,
      startedBy: sessionKey(callerRef),
      ...(startPoint ? { startPoint } : {}),
      ...(input.process === "freeform" ? { freeform: true } : {}),
    });
  } catch (error) {
    return fail(errorMessage(error));
  }
  const threadId = sessionKey(started.ref);
  const ids = { threadId, workspaceId: started.ref.workspaceId, sessionId: started.ref.sessionId };
  let sent: AgentToolResult<SendMessageToThreadToolDetails>;
  try {
    await store.startThreadPromptGate();
    // Like a user's start, the prompt skips the turn gate, so it is always first.
    sent = await sendMessageToThreadToolResult(
      store,
      callerRef,
      { threadId, message: input.prompt },
      { startingPrompt: true },
    );
  } finally {
    started.promptDelivered();
  }
  if (sent.details?.error) {
    return fail(
      `The thread ${threadId} started, but its prompt was not delivered: ${sent.details.error}`,
      ids,
    );
  }
  const details: StartThreadToolDetails = {
    action: startThreadAction,
    title: input.title,
    prompt: input.prompt,
    ...ids,
    environment,
  };
  return {
    content: [
      {
        type: "text",
        text: `Started thread "${input.title}" (${threadId}) in ${environment === "worktree" ? "a new worktree" : "this folder"}. It runs on its own and does not report back.`,
      },
    ],
    details,
  };
}

async function sendMessageToThreadToolResult(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  input: { readonly threadId: string; readonly message: string },
  /** start_thread's first message: it skips the turn gate and the starting-prompt hold, and always names the sender's title. */
  options: { readonly startingPrompt?: true } = {},
): Promise<AgentToolResult<SendMessageToThreadToolDetails>> {
  const target = resolveThreadTarget(store, parentRef, input.threadId);
  if (typeof target === "string") {
    return sendMessageToThreadErrorResult(input.threadId, input.message, target);
  }
  if (parseThreadMessage(input.message)) {
    // Only the app writes this header, so the receiver's "From project" label is trustworthy.
    return sendMessageToThreadErrorResult(
      input.threadId,
      input.message,
      "The message cannot start with a [Message from project ...] header; send only the body.",
    );
  }
  // The header hides a leading ! from the composer's own check, so the body is checked here.
  if (shellDraftMode(input.message.trim()) !== undefined) {
    return sendMessageToThreadErrorResult(input.threadId, input.message, SHELL_FROM_AGENT_ERROR);
  }
  // A message from another thread waits for a starting prompt, which the prompt itself skips.
  if (!options.startingPrompt) await store.waitForStartingPrompt(target.sessionRef);

  const workspaces = store.orchestrationState().workspaces;
  const senderProject = projectOf(workspaces, parentRef.workspaceId);
  const targetProject = projectOf(workspaces, target.sessionRef.workspaceId);
  const crossProject = !options.startingPrompt && senderProject?.id !== targetProject?.id;
  const reporterBefore = store
    .orchestrationChildren()
    .find(
      (child) =>
        child.noticeDue &&
        sessionKey(childSessionRef(child)) === sessionKey(parentRef) &&
        sessionKey(parentSessionRef(child)) === sessionKey(target.sessionRef),
    );
  // A message to an idle thread returns only after its run ends, so the notice is owed from
  // before delivery. A failed delivery puts the earlier state back.
  const priorNoticeDue = target.child?.noticeDue;
  const reportedId = reporterBefore?.noticeDue?.id;
  let noticeId: string | undefined;
  if (target.child) {
    noticeId = expectChildNotice(store, target.child.id, false);
    await store.persistUiState();
  }
  const threadMessage: ThreadMessageDetails = {
    id: randomUUID(),
    kind: "message",
    senderWorkspaceId: parentRef.workspaceId,
    senderSessionId: parentRef.sessionId,
    project: senderProject?.name ?? parentRef.workspaceId,
    ...(crossProject ? {} : { title: store.sessionFromState(parentRef)?.title ?? "" }),
  };
  const delivered = formatThreadMessage(
    {
      project: senderProject?.name ?? parentRef.workspaceId,
      threadId: sessionKey(parentRef),
      ...(crossProject ? {} : { title: store.sessionFromState(parentRef)?.title ?? "" }),
    },
    input.message,
  );
  // The receiver may be mid-edit by the user, so its composer is left alone.
  const deliver = (onHeld: () => void) =>
    store.deliverBackgroundInstruction(target.sessionRef, delivered, {
      rollbackOnError: true,
      threadMessage,
      onHeld,
      ...(options.startingPrompt ? { startedBy: "user" as const } : {}),
    });
  let waiting = false;
  let starting = false;
  try {
    if (
      store.sessionFromState(target.sessionRef)?.status === "running" ||
      store.isThreadPaused(target.sessionRef) ||
      store.isStoppedForBilling(target.sessionRef) ||
      store.hasRestoredCard(target.sessionRef)
    ) {
      // Queued at once; nothing waits on the running turn, on Resume, on a stopped thread, or on
      // a card shown again.
      await deliver(() => undefined);
    } else {
      // An idle recipient's prompt resolves only when its turn ends, so return once it starts,
      // or at once when the turn gate holds the start.
      const launched = await launchPromptDelivery(
        store,
        target.sessionRef,
        (item) => item.kind === "custom" && item.threadMessage?.id === threadMessage.id,
        "thread",
        deliver,
        () => sendFailedNoticeIfOwed(store, target.child?.id, noticeId),
      );
      waiting = launched === "waiting";
      starting = launched === "starting";
    }
  } catch (error) {
    if (target.child && noticeId) {
      updateNoticeIf(store, target.child.id, noticeId, () => priorNoticeDue);
    }
    return sendMessageToThreadErrorResult(input.threadId, input.message, errorMessage(error));
  }
  // Only a report that reached the parent stands in for the notice. One still on its way
  // (waiting or starting) leaves the notice owed: a rare duplicate beats a lost wake-up.
  // A newer request from the parent during the delivery has its own id and stays.
  if (reporterBefore && reportedId && !waiting && !starting) {
    updateNoticeIf(store, reporterBefore.id, reportedId, () => undefined);
    store.schedulePersistUiState();
  }
  if (target.child) {
    updateChildSupervisionLoop(
      store,
      target.child.id,
      "continue",
      "Follow-up sent; monitoring child progress.",
    );
    store.schedulePersistUiState();
  }

  const queuedMessages = store.getQueuedComposerMessages(target.sessionRef);
  const status = waiting
    ? "waiting"
    : starting
      ? "starting"
      : queuedMessages.length > 0
        ? "queued"
        : "sent";
  const details: SendMessageToThreadToolDetails = {
    action: sendMessageToThreadAction,
    threadId: input.threadId,
    workspaceId: target.sessionRef.workspaceId,
    sessionId: target.sessionRef.sessionId,
    status,
    queuedMessageCount: queuedMessages.length,
    ...(starting && target.child ? { noticeFollows: true } : {}),
    message: input.message,
    ...(crossProject && targetProject ? { project: targetProject.name } : {}),
  };

  return {
    content: [{ type: "text", text: formatSendMessageToThreadResult(details) }],
    details,
  };
}

function projectOrchestrationChildren(
  store: OrchestrationOwnerHost,
  children: readonly OrchestrationChildThread[] = store.orchestrationState().orchestrationChildren,
): readonly OrchestrationChildThread[] {
  const now = new Date().toISOString();
  const parentEvidenceByChild = parentEvidenceIndex(store, children);
  return children.map((child) =>
    projectOrchestrationChild(store, child, now, parentEvidenceByChild.get(child.id) ?? []),
  );
}

function projectOrchestrationChildrenForSessions(
  store: OrchestrationOwnerHost,
  sessionRefs: readonly SessionRef[],
): readonly OrchestrationChildThread[] {
  const now = new Date().toISOString();
  const children = store.orchestrationChildren();
  const parentEvidenceByChild = parentEvidenceIndex(store, children);
  const keys = new Set(sessionRefs.map(sessionKey));
  return children.map((child) =>
    child.childSessionId && keys.has(sessionKey(childSessionRef(child)))
      ? projectOrchestrationChild(store, child, now, parentEvidenceByChild.get(child.id) ?? [])
      : child,
  );
}

function reconcileDueSupervisionLoops(
  store: OrchestrationOwnerHost,
  now: Date = new Date(),
): { readonly changed: boolean; readonly nextRunAt?: string } {
  let shouldPublish = false;
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const currentChildren = store.orchestrationState().orchestrationChildren;
  const parentEvidenceByChild = parentEvidenceIndex(store, currentChildren);
  const children = currentChildren.map((child) => {
    const beforeKey = supervisionPublishKey(child);
    const projectedChild = projectOrchestrationChild(
      store,
      child,
      nowIso,
      parentEvidenceByChild.get(child.id) ?? [],
    );
    if (supervisionPublishKey(projectedChild) !== beforeKey) {
      shouldPublish = true;
    }
    if (!projectedChild.childSessionId || projectedChild.supervisionLoop?.status === "stopped") {
      return projectedChild;
    }
    const loop = projectSupervisionLoop(
      projectedChild.supervisionLoop,
      projectedChild.status,
      nowIso,
    );
    if (!loop.nextRunAt || Date.parse(loop.nextRunAt) > nowMs) {
      return loop === projectedChild.supervisionLoop
        ? projectedChild
        : { ...projectedChild, supervisionLoop: loop };
    }
    const advancedChild = {
      ...projectedChild,
      supervisionLoop: advanceSupervisionLoop(loop, projectedChild.status, now),
    };
    if (supervisionPublishKey(advancedChild) !== beforeKey) {
      shouldPublish = true;
    }
    return advancedChild;
  });

  store.replaceOrchestrationChildren(children);

  return {
    changed: shouldPublish,
    nextRunAt: nextSupervisionRunAt(children),
  };
}

async function hydrateOrchestrationChildren(store: OrchestrationOwnerHost): Promise<void> {
  await hydrateVisibleOrchestrationChildren(store);
}

async function hydrateVisibleOrchestrationChildren(store: OrchestrationOwnerHost): Promise<void> {
  const state = store.orchestrationState();
  const visibleChildren = state.orchestrationChildren.filter(
    (child) =>
      child.parentWorkspaceId === state.selectedWorkspaceId &&
      child.parentSessionId === state.selectedSessionId,
  );
  const seen = new Set<string>();
  const hydrationTasks: Promise<unknown>[] = [];
  for (const child of visibleChildren) {
    if (!child.childSessionId) {
      continue;
    }
    const childRef = childSessionRef(child);
    const key = sessionKey(childRef);
    if (seen.has(key) || !store.sessionFromState(childRef) || store.isTranscriptLoaded(childRef)) {
      continue;
    }
    seen.add(key);
    hydrationTasks.push(
      store.ensureSessionReady(childRef).catch((error) => {
        store.setSessionError(childRef, errorMessage(error));
      }),
    );
  }
  await Promise.all(hydrationTasks);
}

function hasOrchestrationChildSession(
  children: readonly OrchestrationChildThread[],
  sessionRef: SessionRef,
): boolean {
  return children.some(
    (child) =>
      Boolean(child.childSessionId) &&
      child.childWorkspaceId === sessionRef.workspaceId &&
      child.childSessionId === sessionRef.sessionId,
  );
}

function hasOrchestrationParentSession(
  children: readonly OrchestrationChildThread[],
  sessionRef: SessionRef,
): boolean {
  return children.some(
    (child) =>
      child.parentWorkspaceId === sessionRef.workspaceId &&
      child.parentSessionId === sessionRef.sessionId,
  );
}

export function toPersistedOrchestrationChildren(
  children: readonly OrchestrationChildThread[],
): readonly OrchestrationChildThread[] | undefined {
  if (children.length === 0) {
    return undefined;
  }
  return children.map((child) => ({
    ...child,
    latestTranscript: child.childSessionId ? child.goal : child.latestTranscript,
    transcript: child.childSessionId ? [] : child.transcript,
    evidence: capEvidenceRecords(child.evidence),
    // A run seen before the app quit is gone after the restart; the startup check settles it.
    ...(child.noticeDue
      ? {
          noticeDue: {
            id: child.noticeDue.id,
            requestedAt: child.noticeDue.requestedAt,
            runSeen: false,
          },
        }
      : {}),
  }));
}

export function nextSupervisionRunAt(
  children: readonly OrchestrationChildThread[],
): string | undefined {
  return children
    .flatMap((child) =>
      child.supervisionLoop?.status !== "stopped" &&
      child.supervisionLoop?.nextRunAt &&
      Number.isFinite(Date.parse(child.supervisionLoop.nextRunAt))
        ? [child.supervisionLoop.nextRunAt]
        : [],
    )
    .sort()[0];
}

function parentSessionRef(child: OrchestrationChildThread): SessionRef {
  return { workspaceId: child.parentWorkspaceId, sessionId: child.parentSessionId };
}

type NoticeDue = NonNullable<OrchestrationChildThread["noticeDue"]>;

function setNoticeDue(
  store: OrchestrationOwnerHost,
  childThreadId: string | undefined,
  due: NoticeDue | undefined,
): void {
  if (!childThreadId) return;
  store.replaceOrchestrationChildren(
    store.orchestrationChildren().map((child) => {
      if (child.id !== childThreadId) return child;
      const { noticeDue: _current, ...rest } = child;
      return due ? { ...rest, noticeDue: due } : rest;
    }),
  );
}

/**
 * Changes the child's marker only while it is still request `noticeId`, in one synchronous
 * step, so an older request can never touch a newer one. Returns whether it changed.
 */
function updateNoticeIf(
  store: OrchestrationOwnerHost,
  childThreadId: string,
  noticeId: string,
  update: (due: NoticeDue) => NoticeDue | undefined,
): boolean {
  const due = store.orchestrationChildren().find((entry) => entry.id === childThreadId)?.noticeDue;
  if (due?.id !== noticeId) return false;
  setNoticeDue(store, childThreadId, update(due));
  return true;
}

/** Starts a new parent request in the child and returns its id; it replaces any older one. */
function startNoticeRequest(
  store: OrchestrationOwnerHost,
  childThreadId: string,
  runSeen: boolean,
): string {
  const id = randomUUID();
  setNoticeDue(store, childThreadId, { id, requestedAt: new Date().toISOString(), runSeen });
  return id;
}

/** Records that the parent started a run in this child, then checks whether it already ended. */
function expectChildNotice(
  store: OrchestrationOwnerHost,
  childThreadId: string,
  runSeen: boolean,
): string {
  const id = startNoticeRequest(store, childThreadId, runSeen);
  const child = store.orchestrationChildren().find((entry) => entry.id === childThreadId);
  if (child) checkChildNotice(store, child);
  return id;
}

function sendFailedNoticeIfOwed(
  store: OrchestrationOwnerHost,
  childThreadId: string | undefined,
  noticeId: string | undefined,
): void {
  if (!childThreadId || !noticeId) return;
  void sendChildNotice(store, childThreadId, noticeId, () => Promise.resolve("failed")).catch(
    () => undefined,
  );
}

/** A helper is a child whose prompt has no Role: header. */
const isHelper = (child: OrchestrationChildThread) => parseBrief(child.goal) === undefined;

/** Archives a helper, with everything under it, once it is idle and owes its parent nothing. */
function helperArchiveBlocked(
  store: OrchestrationOwnerHost,
  childId: string,
  landedNoticeId: string,
): boolean {
  const child = store.orchestrationChildren().find((entry) => entry.id === childId);
  if (!child || child.noticeDue) return true;
  const newest = newestNoticeIds.get(child.id);
  if (newest !== undefined && newest !== landedNoticeId) return true;
  return store
    .getQueuedComposerMessages(parentSessionRef(child))
    .some(
      (queued) =>
        queued.threadMessage?.kind === "run-ended" &&
        queued.threadMessage.senderWorkspaceId === child.childWorkspaceId &&
        queued.threadMessage.senderSessionId === child.childSessionId &&
        queued.threadMessage.id !== landedNoticeId,
    );
}

async function archiveHelper(
  store: OrchestrationOwnerHost,
  helper: OrchestrationChildThread,
  landedNoticeId: string,
): Promise<void> {
  try {
    if (helperArchiveBlocked(store, helper.id, landedNoticeId)) return;
    const child = store.orchestrationChildren().find((entry) => entry.id === helper.id)!;
    const ref = childSessionRef(child);
    const session = store.sessionFromState(ref);
    if (
      !session ||
      session.archivedAt ||
      session.status === "running" ||
      store.getQueuedComposerMessages(ref).length > 0 ||
      store.turnStartPending(ref)
    ) {
      return;
    }
    const members = await archiveIdleTree(
      store,
      ref,
      () => !helperArchiveBlocked(store, child.id, landedNoticeId),
    );
    newestNoticeIds.delete(child.id);
    for (const member of [...members, ref]) {
      const record = orchestrationChildOf(store, member);
      if (record)
        updateChildSupervisionLoop(store, record.id, "stop", "Helper archived after its report.");
    }
    store.schedulePersistUiState();
    store.emit();
  } catch (error) {
    console.warn("[orchestration] could not archive a helper", error);
  }
}

function handleChildSessionEvent(store: OrchestrationOwnerHost, event: SessionDriverEvent): void {
  if (
    event.type === "transcriptItemAppended" &&
    event.item.kind === "custom" &&
    event.item.threadMessage?.kind === "run-ended"
  ) {
    const sender = event.item.threadMessage;
    const helper = store
      .orchestrationChildren()
      .find(
        (entry) =>
          entry.parentWorkspaceId === event.sessionRef.workspaceId &&
          entry.parentSessionId === event.sessionRef.sessionId &&
          entry.childWorkspaceId === sender.senderWorkspaceId &&
          entry.childSessionId === sender.senderSessionId &&
          isHelper(entry),
      );
    if (helper) archiveHelper(store, helper, sender.id).catch(() => undefined);
    return;
  }
  if (
    event.type !== "sessionUpdated" &&
    event.type !== "runCompleted" &&
    event.type !== "runFailed"
  ) {
    return;
  }
  const key = sessionKey(event.sessionRef);
  const child = store
    .orchestrationChildren()
    .find((entry) => entry.noticeDue && sessionKey(childSessionRef(entry)) === key);
  if (child) checkChildNotice(store, child);
}

/**
 * A run counts as seen once the child runs or has queued messages. It has ended when the
 * child is then idle or failed with an empty queue; only then is the notice sent.
 */
function checkChildNotice(store: OrchestrationOwnerHost, child: OrchestrationChildThread): void {
  const due = child.noticeDue;
  if (!due || launchingChildren.has(child.id)) return;
  const ref = childSessionRef(child);
  const session = store.sessionFromState(ref);
  if (!session) return;
  if (
    session.status === "running" ||
    store.getQueuedComposerMessages(ref).length > 0 ||
    store.turnStartPending(ref) ||
    store.turnStartGranted(ref)
  ) {
    if (!due.runSeen)
      updateNoticeIf(store, child.id, due.id, (current) => ({ ...current, runSeen: true }));
    return;
  }
  if (!due.runSeen) return;
  // A run a pause ended is not over: its notice comes when the continued run ends.
  if (store.isHeldByPause(ref)) return;
  const status: ChildRunStatus =
    session.status === "failed" ? "failed" : (store.lastRunOutcome(ref) ?? "incomplete");
  void sendChildNotice(store, child.id, due.id, () => Promise.resolve(status)).catch(
    () => undefined,
  );
}

async function reportInterruptedChildRuns(
  store: OrchestrationOwnerHost,
  skip: ReadonlySet<string> = new Set(),
): Promise<void> {
  // Delivery to an idle parent returns only after its run ends, so each child goes on its own.
  await Promise.all(
    store
      .orchestrationChildren()
      .filter(
        (child) =>
          child.noticeDue &&
          !skip.has(sessionKey(childSessionRef(child))) &&
          store.sessionFromState(childSessionRef(child))?.status !== "running" &&
          !store.isHeldByPause(childSessionRef(child)),
      )
      .map((child) =>
        sendChildNotice(store, child.id, child.noticeDue?.id ?? "", async (current) => {
          const ref = childSessionRef(current);
          await store.ensureSessionReady(ref);
          const outcome = store.lastRunOutcome(ref);
          const reply = newestReply(store, current);
          const answeredAfterRequest =
            reply !== undefined &&
            Date.parse(reply.createdAt) >= Date.parse(current.noticeDue?.requestedAt ?? "");
          return answeredAfterRequest && (outcome === "completed" || outcome === "failed")
            ? outcome
            : "interrupted";
        }),
      ),
  );
}

function newestReply(
  store: OrchestrationOwnerHost,
  child: OrchestrationChildThread,
): Extract<TranscriptMessage, { kind: "message" }> | undefined {
  const transcript = store.transcriptFor(childSessionRef(child));
  for (let index = transcript.length - 1; index >= 0; index -= 1) {
    const item = transcript[index];
    if (item?.kind === "message" && item.role === "assistant" && item.text.trim()) return item;
  }
  return undefined;
}

/**
 * Clears the marker and saves before delivering, so a crash between the two loses one notice
 * instead of sending it twice. A parent that is archived or gone gets nothing.
 */
/** Every notice delivery the app has begun and not finished. */
const noticeDeliveries = new Set<Promise<void>>();

/** The thread message id of the newest run-ended notice the app started to deliver, by child record id. In memory only. */
const newestNoticeIds = new Map<string, string>();

function sendChildNotice(
  store: OrchestrationOwnerHost,
  childThreadId: string,
  noticeId: string,
  decideStatus: (child: OrchestrationChildThread) => Promise<ChildRunStatus>,
): Promise<void> {
  const delivery = deliverChildNotice(store, childThreadId, noticeId, decideStatus).finally(() => {
    noticeDeliveries.delete(delivery);
  });
  noticeDeliveries.add(delivery);
  return delivery;
}

/** Resolves when no notice delivery that has begun is still running. */
async function childNoticesSettled(): Promise<void> {
  while (noticeDeliveries.size > 0) await Promise.allSettled([...noticeDeliveries]);
}

async function deliverChildNotice(
  store: OrchestrationOwnerHost,
  childThreadId: string,
  noticeId: string,
  decideStatus: (child: OrchestrationChildThread) => Promise<ChildRunStatus>,
): Promise<void> {
  const find = () => store.orchestrationChildren().find((entry) => entry.id === childThreadId);
  const owed = (due: NoticeDue | undefined) => due?.id === noticeId;
  try {
    const found = find();
    if (!found || !owed(found.noticeDue)) return;
    const status = await decideStatus(found);
    // The check and the claim run with no await between them.
    const child = find();
    if (!child?.noticeDue || !owed(child.noticeDue)) return;
    const requestedAt = Date.parse(child.noticeDue.requestedAt);
    setNoticeDue(store, child.id, undefined);
    const threadMessageId = randomUUID();
    newestNoticeIds.set(child.id, threadMessageId);
    await store.persistUiState();
    const reply = newestReply(store, child);
    const childRef = childSessionRef(child);
    const project = projectOf(store.orchestrationState().workspaces, childRef.workspaceId);
    const text = formatThreadMessage(
      {
        project: project?.name ?? childRef.workspaceId,
        threadId: sessionKey(childRef),
        title: child.title,
      },
      buildChildCompletionNotice({
        title: child.title,
        childThreadId: child.id,
        status,
        ...(reply && Date.parse(reply.createdAt) >= requestedAt ? { finalReply: reply.text } : {}),
      }),
    );
    await store.deliverBackgroundInstruction(parentSessionRef(child), text, {
      rollbackOnError: true,
      threadMessage: {
        id: threadMessageId,
        kind: "run-ended",
        status,
        senderWorkspaceId: childRef.workspaceId,
        senderSessionId: childRef.sessionId,
        project: project?.name ?? childRef.workspaceId,
        title: child.title,
      },
    });
  } catch (error) {
    console.warn(`[orchestration] dropped the notice for child ${childThreadId}:`, error);
  }
}

function childSessionRef(child: OrchestrationChildThread): SessionRef {
  return {
    workspaceId: child.childWorkspaceId,
    sessionId: child.childSessionId,
  };
}

async function launchPromptDelivery(
  store: OrchestrationOwnerHost,
  childRef: SessionRef,
  isPrompt: (item: TranscriptMessage) => boolean,
  subject: string,
  deliver: (onHeld: () => void) => Promise<unknown>,
  /** Called once when a delivery that returned `waiting` or `starting` fails later. */
  onLateFailure: () => void,
): Promise<CreatedChildThreadResult["deliveryStatus"]> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let waitingFinished = false;
    let submissionEnded = false;
    const noRunMessage = `The ${subject} prompt submission completed without starting a run or producing a response.`;
    let runningTimer: ReturnType<typeof setTimeout> | undefined;
    const startTimeoutMs = store.childStartTimeoutMs ?? CHILD_START_TIMEOUT_MS;
    const timeout = setTimeout(() => {
      if (!submissionEnded) {
        finish("starting");
      } else {
        finish(
          promptShown()
            ? "running"
            : new Error(
                `The ${subject} did not acknowledge its prompt within ${startTimeoutMs}ms.`,
              ),
        );
      }
    }, startTimeoutMs);
    const unsubscribe = store.subscribeToSessionEvents((event) => {
      if (sessionKey(event.sessionRef) !== sessionKey(childRef)) {
        return;
      }
      if (event.type === "runFailed") {
        finish(new Error(`Failed to start ${subject}: ${event.error.message}`));
        return;
      }
      if (event.type === "sessionClosed" && event.reason === "failed") {
        finish(new Error(`Failed to start ${subject}: the session closed.`));
        return;
      }
      if (submissionEnded) acknowledgeAfterSubmission();
      else acknowledgeCurrentState();
    });

    function promptShown(): boolean {
      return store.transcriptFor(childRef).some(isPrompt);
    }

    // The turn is over, so only the run's own events are left; they end with its idle or failure update.
    function acknowledgeAfterSubmission(): void {
      try {
        const status = initialPromptDeliveryStatus(store, childRef, isPrompt, subject);
        if (status === "responded") {
          finish(status);
        } else if (store.sessionFromState(childRef)?.status !== "running") {
          finish(promptShown() ? "running" : new Error(noRunMessage));
        }
      } catch (error) {
        finish(error instanceof Error ? error : new Error(errorMessage(error)));
      }
    }

    function cleanup(): void {
      clearTimeout(timeout);
      if (runningTimer) {
        clearTimeout(runningTimer);
      }
      unsubscribe();
    }

    function finish(result: CreatedChildThreadResult["deliveryStatus"] | Error): void {
      if (settled) {
        return;
      }
      settled = true;
      waitingFinished = result === "waiting" || result === "starting";
      cleanup();
      if (result instanceof Error) {
        reject(result);
      } else {
        resolve(result);
      }
    }

    function acknowledgeCurrentState(): void {
      try {
        const status = initialPromptDeliveryStatus(store, childRef, isPrompt, subject);
        if (status === "responded") {
          finish(status);
        } else if (status === "running" && !runningTimer) {
          // The driver publishes `running` immediately before session.prompt().
          // Race submission completion and failure events against a bounded grace
          // so deterministic auth/config failures win without awaiting the turn.
          runningTimer = setTimeout(() => finish("running"), CHILD_RUNNING_FAILURE_GRACE_MS);
        }
      } catch (error) {
        finish(error instanceof Error ? error : new Error(errorMessage(error)));
      }
    }

    // Observed only here, so a late failure can never become an unhandled rejection.
    const submission = (async () => deliver(() => finish("waiting")))();
    void submission.then(
      () => {
        if (settled) {
          return;
        }
        submissionEnded = true;
        if (runningTimer) {
          clearTimeout(runningTimer);
          runningTimer = undefined;
        }
        acknowledgeAfterSubmission();
      },
      (error) => {
        if (settled && waitingFinished) {
          // The tool call is over; the failure shows in the thread that never started.
          store.setSessionError(childRef, errorMessage(error));
          onLateFailure();
          return;
        }
        finish(error instanceof Error ? error : new Error(errorMessage(error)));
      },
    );
  });
}

function requireInitialPromptRun(
  store: OrchestrationOwnerHost,
  childRef: SessionRef,
  isPrompt: (item: TranscriptMessage) => boolean,
): CreatedChildThreadResult["deliveryStatus"] {
  const status = initialPromptDeliveryStatus(store, childRef, isPrompt);
  if (status) {
    return status;
  }
  if (store.turnStartPending(childRef)) {
    return "waiting";
  }
  throw new Error(
    "Child thread has no evidence that its initial prompt started a run or produced a response.",
  );
}

function initialPromptDeliveryStatus(
  store: OrchestrationOwnerHost,
  childRef: SessionRef,
  isPrompt: (item: TranscriptMessage) => boolean,
  subject = "child thread",
): CreatedChildThreadResult["deliveryStatus"] | undefined {
  const key = sessionKey(childRef);
  const sessionError = store.getSessionError(childRef);
  if (sessionError) {
    throw new Error(`Failed to start ${subject}: ${sessionError}`);
  }

  const session = store.sessionFromState(childRef);
  if (session?.status === "failed") {
    throw new Error(`Failed to start ${subject}: ${session.preview || "the session failed."}`);
  }

  const transcript = store.transcriptFor(childRef);
  const promptIndex = transcript.map(isPrompt).lastIndexOf(true);
  if (promptIndex < 0) {
    return undefined;
  }
  if (transcript.slice(promptIndex + 1).some(isWorkerResponse)) {
    return "responded";
  }
  return session?.status === "running" ? "running" : undefined;
}

function isUserPrompt(prompt: string): (item: TranscriptMessage) => boolean {
  return (item) => item.kind === "message" && item.role === "user" && item.text === prompt;
}

function isWorkerResponse(item: TranscriptMessage): boolean {
  return item.kind === "tool" || (item.kind === "message" && item.role === "assistant");
}

function markInitialPromptDeliveryFailed(
  store: OrchestrationOwnerHost,
  childThreadId: string,
  error: unknown,
): void {
  const now = new Date().toISOString();
  const message = errorMessage(error);
  store.replaceOrchestrationChildren(
    store.orchestrationState().orchestrationChildren.map((child) =>
      child.id === childThreadId
        ? {
            ...child,
            status: "failed",
            latestTranscript: message,
            evidence: mergeEvidenceRecords(child.evidence, [
              {
                id: evidenceId("delivery-failed", child.sourceToolCallId ?? child.childSessionId),
                childThreadId: child.id,
                kind: "blocker",
                source: "blocker",
                status: "failed",
                title: "Initial prompt delivery failed",
                detail: message,
                parentSessionId: child.parentSessionId,
                childSessionId: child.childSessionId,
                createdAt: now,
              },
            ]),
            updatedAt: now,
          }
        : child,
    ),
  );
}

function projectOrchestrationChild(
  store: OrchestrationOwnerHost,
  child: OrchestrationChildThread,
  nowIso: string,
  parentEvidence: readonly OrchestrationEvidenceRecord[],
): OrchestrationChildThread {
  if (!child.childSessionId) {
    return child;
  }
  const childRef = childSessionRef(child);
  const key = sessionKey(childRef);
  const session = store.sessionFromState(childRef);
  const rawTranscript = recentTranscriptItems(store.transcriptFor(childRef));
  const transcript = toChildTranscript(rawTranscript, MAX_CHILD_TRANSCRIPT_MESSAGES);
  const latestTranscript = session?.preview || previewFromTranscript(rawTranscript) || child.goal;
  const updatedAt = latestSessionActivityAt(session?.updatedAt ?? child.updatedAt, rawTranscript);
  const status = session
    ? toOrchestrationStatus(session.status, childRef, store, child.evidence)
    : child.status;

  return {
    ...child,
    title: session?.title || child.title,
    status,
    latestTranscript,
    transcript,
    evidence: mergeEvidenceRecords(child.evidence, [
      ...evidenceFromChildTranscript(child, rawTranscript),
      ...parentEvidence,
      ...blockerEvidenceFromChildStatus(child, status, updatedAt),
    ]),
    supervisionLoop: session?.archivedAt
      ? stopSupervisionLoop(child.supervisionLoop, status, nowIso, "Child thread archived.")
      : projectSupervisionLoop(child.supervisionLoop, status, nowIso),
    updatedAt,
  };
}

function createSupervisionLoop(
  status: OrchestrationChildThreadStatus,
  nowIso: string,
): OrchestrationSupervisionLoop {
  const intervalMs = supervisionIntervalMs();
  return {
    id: randomUUID(),
    status: "monitoring",
    gate: "continue",
    intervalMs,
    iterationCount: 0,
    lastCheckedAt: nowIso,
    nextRunAt: nextIso(nowIso, intervalMs),
    reason: monitoringReason(status),
    lastChildStatus: status,
  };
}

function projectSupervisionLoop(
  loop: OrchestrationSupervisionLoop | undefined,
  status: OrchestrationChildThreadStatus,
  nowIso: string,
): OrchestrationSupervisionLoop {
  if (!loop) {
    return createSupervisionLoop(status, nowIso);
  }
  if (loop.status === "stopped" || loop.gate === "stop") {
    return loop;
  }
  if (status === "complete" || status === "failed") {
    if (loop.gate === "wake" && loop.lastChildStatus === status) {
      return loop;
    }
    return {
      ...loop,
      status: "attention",
      gate: "wake",
      lastCheckedAt: nowIso,
      nextRunAt: undefined,
      reason:
        status === "failed"
          ? "Child failed; parent review is needed."
          : "Child completed; parent review is ready.",
      lastChildStatus: status,
    };
  }
  if (loop.gate !== "continue" || loop.status !== "monitoring" || loop.lastChildStatus !== status) {
    return {
      ...loop,
      status: "monitoring",
      gate: "continue",
      lastCheckedAt: nowIso,
      nextRunAt: loop.nextRunAt ?? nextIso(nowIso, loop.intervalMs),
      reason: monitoringReason(status),
      lastChildStatus: status,
    };
  }
  return loop;
}

function stopSupervisionLoop(
  loop: OrchestrationSupervisionLoop | undefined,
  status: OrchestrationChildThreadStatus,
  nowIso: string,
  reason: string,
): OrchestrationSupervisionLoop {
  if (loop?.status === "stopped") return loop;
  const existing = loop ?? createSupervisionLoop(status, nowIso);
  return {
    ...existing,
    status: "stopped",
    gate: "stop",
    lastCheckedAt: nowIso,
    nextRunAt: undefined,
    reason,
    lastChildStatus: status,
    stoppedAt: nowIso,
  };
}

function advanceSupervisionLoop(
  loop: OrchestrationSupervisionLoop,
  status: OrchestrationChildThreadStatus,
  now: Date,
): OrchestrationSupervisionLoop {
  const nowIso = now.toISOString();
  const projected = projectSupervisionLoop(loop, status, nowIso);
  if (projected.gate === "wake" || projected.status === "stopped") {
    return {
      ...projected,
      iterationCount: loop.iterationCount + 1,
    };
  }
  return {
    ...projected,
    iterationCount: loop.iterationCount + 1,
    lastCheckedAt: nowIso,
    nextRunAt: nextIso(nowIso, projected.intervalMs),
    reason: monitoringReason(status),
    lastChildStatus: status,
  };
}

function monitoringReason(status: OrchestrationChildThreadStatus): string {
  if (status === "waiting") {
    return "Child has queued follow-up; waiting for the run to continue.";
  }
  if (status === "queued") {
    return "Child queued; waiting for the run to start.";
  }
  return "Monitoring child thread.";
}

function supervisionPublishKey(child: OrchestrationChildThread): string {
  const loop = child.supervisionLoop;
  return [
    child.id,
    child.status,
    loop?.status ?? "",
    loop?.gate ?? "",
    loop?.reason ?? "",
    loop?.lastChildStatus ?? "",
    loop?.stoppedAt ?? "",
  ].join("\0");
}

function updateChildSupervisionLoop(
  store: OrchestrationOwnerHost,
  childThreadId: string,
  gate: SetChildSupervisionLoopInput["gate"],
  reason: string,
): void {
  const nowIso = new Date().toISOString();
  store.replaceOrchestrationChildren(
    store.orchestrationState().orchestrationChildren.map((child) => {
      if (child.id !== childThreadId) {
        return child;
      }
      const existing = child.supervisionLoop ?? createSupervisionLoop(child.status, nowIso);
      const intervalMs = existing.intervalMs || supervisionIntervalMs();
      const status: OrchestrationSupervisionStatus = gate === "stop" ? "stopped" : "monitoring";
      return {
        ...child,
        supervisionLoop: {
          ...existing,
          status,
          gate,
          intervalMs,
          lastCheckedAt: nowIso,
          nextRunAt: gate === "stop" ? undefined : nextIso(nowIso, intervalMs),
          reason,
          lastChildStatus: child.status,
          ...(gate === "stop" ? { stoppedAt: nowIso } : { stoppedAt: undefined }),
        },
      };
    }),
  );
}

function supervisionIntervalMs(): number {
  const configured = Number(process.env.PI_APP_ORCHESTRATION_SUPERVISION_INTERVAL_MS);
  if (!Number.isFinite(configured) || configured <= 0) {
    return DEFAULT_SUPERVISION_INTERVAL_MS;
  }
  return Math.max(MIN_SUPERVISION_INTERVAL_MS, Math.floor(configured));
}

function nextIso(fromIso: string, intervalMs: number): string {
  return new Date(Date.parse(fromIso) + intervalMs).toISOString();
}

function updateCreateChildThreadToolOutput(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
  prompt: string,
  child: OrchestrationChildThread,
  deliveryStatus: CreatedChildThreadResult["deliveryStatus"],
): void {
  updateThreadToolOutput(store, event, {
    detail: `Created child thread: ${child.title}`,
    text: `Created child thread: ${child.title}`,
    details: {
      action: createChildThreadAction,
      prompt,
      childThreadId: child.id,
      childWorkspaceId: child.childWorkspaceId,
      childSessionId: child.childSessionId,
      title: child.title,
      deliveryStatus,
    },
  });
}

function updateThreadToolOutput(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
  output: {
    readonly detail: string;
    readonly text: string;
    readonly details: Readonly<Record<string, unknown>>;
    readonly status?: TimelineToolCall["status"];
  },
): void {
  const key = sessionKey(event.sessionRef);
  const transcript = [...store.transcriptFor(event.sessionRef)];
  const index = transcript.findIndex(
    (item) => item.kind === "tool" && item.callId === event.callId,
  );
  const item = transcript[index];
  if (!item || !isTimelineToolCall(item)) {
    return;
  }
  transcript[index] = {
    ...item,
    status: output.status ?? item.status,
    detail: output.detail,
    output: {
      content: [
        {
          type: "text",
          text: output.text,
        },
      ],
      details: output.details,
    },
  };
  store.replaceTranscript(event.sessionRef, transcript);
}

function refreshParentOrchestrationEvidence(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
): void {
  if (
    !store
      .orchestrationState()
      .orchestrationChildren.some(
        (child) =>
          child.parentWorkspaceId === parentRef.workspaceId &&
          child.parentSessionId === parentRef.sessionId,
      )
  ) {
    return;
  }
  store.replaceOrchestrationChildren(projectOrchestrationChildren(store));
}

function toolCallForFinishedEvent(
  store: OrchestrationOwnerHost,
  event: Extract<SessionDriverEvent, { type: "toolFinished" }>,
): TimelineToolCall | undefined {
  const transcript = store.transcriptFor(event.sessionRef);
  return transcript?.find(
    (item): item is TimelineToolCall => isTimelineToolCall(item) && item.callId === event.callId,
  );
}

type ThreadListEntry = OrchestrationThreadListEntry;

interface ResolvedThreadTarget {
  readonly sessionRef: SessionRef;
  readonly child?: OrchestrationChildThread;
}

function createChildThreadErrorResult(
  prompt: string,
  error: string,
): AgentToolResult<CreateChildThreadToolDetails> {
  return {
    content: [{ type: "text", text: error }],
    details: {
      action: createChildThreadAction,
      prompt,
      error,
    },
  };
}

function readThreadErrorResult(
  threadId: string,
  error: string,
): AgentToolResult<ReadThreadToolDetails> {
  return {
    content: [{ type: "text", text: error }],
    details: {
      action: readThreadAction,
      threadId,
      error,
    },
  };
}

function sendMessageToThreadErrorResult(
  threadId: string,
  message: string,
  error: string,
): AgentToolResult<SendMessageToThreadToolDetails> {
  return {
    content: [{ type: "text", text: error }],
    details: {
      action: sendMessageToThreadAction,
      threadId,
      message,
      error,
    },
  };
}

function projectionFromToolResult(
  result: AgentToolResult<
    | CreateChildThreadToolDetails
    | ListThreadsToolDetails
    | ReadThreadToolDetails
    | SendMessageToThreadToolDetails
  >,
): {
  readonly detail: string;
  readonly text: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly status?: TimelineToolCall["status"];
} {
  const details = result.details as unknown as Readonly<Record<string, unknown>>;
  return {
    detail: detailFromThreadToolDetails(details),
    text: textFromAgentToolResult(result),
    details,
    ...(typeof details.error === "string" ? { status: "error" as const } : {}),
  };
}

function finalThreadToolProjectionFromOutput(output: unknown):
  | {
      readonly detail: string;
      readonly text: string;
      readonly details: Readonly<Record<string, unknown>>;
      readonly status?: TimelineToolCall["status"];
    }
  | undefined {
  if (!isRecord(output) || !isRecord(output.details) || !isFinalThreadToolDetails(output.details)) {
    return undefined;
  }
  return {
    detail: detailFromThreadToolDetails(output.details),
    text: textFromToolOutput(output),
    details: output.details,
    ...(typeof output.details.error === "string" ? { status: "error" as const } : {}),
  };
}

function isFinalThreadToolDetails(details: Record<string, unknown>): boolean {
  if (typeof details.error === "string") {
    return true;
  }
  if (details.action === listThreadsAction) {
    return Array.isArray(details.threads);
  }
  if (details.action === createChildThreadAction) {
    return typeof details.childThreadId === "string";
  }
  if (details.action === readThreadAction) {
    return Array.isArray(details.messages);
  }
  if (details.action === sendMessageToThreadAction) {
    return (
      details.status === "queued" ||
      details.status === "sent" ||
      details.status === "waiting" ||
      details.status === "starting"
    );
  }
  return false;
}

function detailFromThreadToolDetails(details: Readonly<Record<string, unknown>>): string {
  if (typeof details.error === "string") {
    return details.error;
  }
  if (details.action === listThreadsAction) {
    const count = Array.isArray(details.threads) ? details.threads.length : 0;
    return `Listed ${count} thread${count === 1 ? "" : "s"}`;
  }
  if (details.action === createChildThreadAction) {
    const title =
      typeof details.title === "string"
        ? details.title
        : typeof details.prompt === "string"
          ? details.prompt
          : "unknown";
    return `Created child thread: ${title}`;
  }
  if (details.action === readThreadAction) {
    const title =
      typeof details.title === "string"
        ? details.title
        : typeof details.threadId === "string"
          ? details.threadId
          : "unknown";
    return `Read thread: ${title}`;
  }
  if (details.action === sendMessageToThreadAction) {
    const verb = details.status === "queued" ? "Queued" : "Sent";
    return `${verb} message to thread: ${typeof details.threadId === "string" ? details.threadId : "unknown"}`;
  }
  return "Thread tool result";
}

function textFromAgentToolResult(result: AgentToolResult<unknown>): string {
  return result.content
    .map((item) => (item.type === "text" ? item.text : ""))
    .filter(Boolean)
    .join("\n");
}

function textFromToolOutput(output: { readonly content?: unknown }): string {
  if (!Array.isArray(output.content)) {
    return "";
  }
  return output.content
    .map((item) =>
      isRecord(item) && item.type === "text" && typeof item.text === "string" ? item.text : "",
    )
    .filter(Boolean)
    .join("\n");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function listThreadsForContext(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
): readonly ThreadListEntry[] {
  const entries = new Map<string, ThreadListEntry>();
  const state = store.orchestrationState();
  const parentChildren = state.orchestrationChildren.filter(
    (child) =>
      child.parentWorkspaceId === parentRef.workspaceId &&
      child.parentSessionId === parentRef.sessionId,
  );
  const childSessionKeys = new Map(
    parentChildren.map((child) => [sessionKey(childSessionRef(child)), child] as const),
  );

  for (const workspace of state.workspaces) {
    if (
      workspace.id !== parentRef.workspaceId &&
      !parentChildren.some((child) => child.childWorkspaceId === workspace.id)
    ) {
      continue;
    }
    for (const session of workspace.sessions) {
      if (session.archivedAt) {
        continue;
      }
      const key = sessionKey({ workspaceId: workspace.id, sessionId: session.id });
      const child = childSessionKeys.get(key);
      entries.set(key, {
        threadId: child?.id ?? session.id,
        workspaceId: workspace.id,
        sessionId: session.id,
        title: child?.title ?? session.title,
        status: child?.status ?? session.status,
        ...(child ? threadListSupervisionFields(child) : {}),
        relationship: child
          ? "child"
          : session.id === parentRef.sessionId && workspace.id === parentRef.workspaceId
            ? "current"
            : "workspace",
        updatedAt: child?.updatedAt ?? session.updatedAt,
        preview: child?.latestTranscript ?? session.preview,
        ...(child ? { childThreadId: child.id } : {}),
      });
    }
  }

  for (const child of parentChildren) {
    const key = sessionKey(childSessionRef(child));
    if (entries.has(key) || store.sessionFromState(childSessionRef(child))?.archivedAt) {
      continue;
    }
    entries.set(key, {
      threadId: child.id,
      workspaceId: child.childWorkspaceId,
      sessionId: child.childSessionId,
      title: child.title,
      status: child.status,
      ...threadListSupervisionFields(child),
      relationship: "child",
      updatedAt: child.updatedAt,
      preview: child.latestTranscript,
      childThreadId: child.id,
    });
  }

  return [...entries.values()].sort(compareThreadListEntries);
}

function listThreadsWithSiblingWorktrees(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
): readonly ThreadListEntry[] {
  const own = listThreadsForContext(store, parentRef);
  const entries = new Map(own.map((thread) => [sessionKey(thread), thread] as const));
  const workspaces = store.orchestrationState().workspaces;
  const callerProject = projectOf(workspaces, parentRef.workspaceId);
  for (const workspace of workspaces) {
    if (projectOf(workspaces, workspace.id)?.id !== callerProject?.id) continue;
    for (const thread of outsideThreadEntries(workspaces, workspace, callerProject)) {
      if (!entries.has(sessionKey(thread))) entries.set(sessionKey(thread), thread);
    }
  }
  return [...entries.values()].sort(compareThreadListEntries);
}

/** Non-archived threads of a workspace outside the caller's own listing, by `workspaceId:sessionId`. */
function outsideThreadEntries(
  workspaces: DesktopAppState["workspaces"],
  workspace: DesktopAppState["workspaces"][number],
  callerProject: DesktopAppState["workspaces"][number] | undefined,
): readonly ThreadListEntry[] {
  const project = projectOf(workspaces, workspace.id);
  const sameProject = project?.id === callerProject?.id;
  return workspace.sessions
    .filter((session) => !session.archivedAt)
    .map((session) => ({
      threadId: sessionKey({ workspaceId: workspace.id, sessionId: session.id }),
      workspaceId: workspace.id,
      sessionId: session.id,
      title: session.title,
      status: session.status,
      relationship: sameProject ? "other_worktree" : "other_project",
      ...(sameProject
        ? { worktree: workspace.name }
        : { project: project?.name ?? workspace.name }),
      updatedAt: session.updatedAt,
      preview: session.preview ?? "",
    }));
}

/**
 * Threads in the projects `workspace` names: a name, path or id, or `*` for all of them.
 * The caller's own project lists exactly as {@link listThreadsForContext} does; other
 * projects' threads use their unambiguous `workspaceId:sessionId` as the thread id.
 */
function listThreadsInWorkspaces(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  workspace: string,
): readonly ThreadListEntry[] | string {
  const workspaces = store.orchestrationState().workspaces;
  const wanted = workspace.trim();
  const names = (entry: (typeof workspaces)[number] | undefined) =>
    !!entry &&
    (entry.id === wanted ||
      entry.path === wanted ||
      entry.name.toLowerCase() === wanted.toLowerCase());
  // Naming a project lists its worktrees too; naming a worktree lists only that worktree.
  const matches =
    wanted === "*"
      ? workspaces
      : workspaces.filter((entry) => names(entry) || names(projectOf(workspaces, entry.id)));
  if (matches.length === 0) {
    const known = workspaces.map((entry) => entry.name).join(", ");
    return `Unknown project: ${wanted}. Projects: ${known || "none"}.`;
  }
  const entries = new Map<string, ThreadListEntry>();
  if (matches.some((entry) => entry.id === parentRef.workspaceId)) {
    for (const thread of listThreadsForContext(store, parentRef)) {
      entries.set(sessionKey(thread), thread);
    }
  }
  const callerProject = projectOf(workspaces, parentRef.workspaceId);
  for (const entry of matches) {
    for (const thread of outsideThreadEntries(workspaces, entry, callerProject)) {
      if (!entries.has(sessionKey(thread))) entries.set(sessionKey(thread), thread);
    }
  }
  return [...entries.values()].sort(compareThreadListEntries);
}

/**
 * A thread outside the caller's own listing, in another worktree or project, named by the
 * `workspaceId:sessionId` id list_threads gives it. A bare session id does not resolve here.
 */
function resolveOtherProjectThread(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  threadId: string,
): ResolvedThreadTarget | string {
  const workspaces = store.orchestrationState().workspaces;
  for (const workspace of workspaces) {
    const session = workspace.sessions.find(
      (entry) =>
        !entry.archivedAt &&
        sessionKey({ workspaceId: workspace.id, sessionId: entry.id }) === threadId,
    );
    if (session) {
      return { sessionRef: { workspaceId: workspace.id, sessionId: session.id } };
    }
  }
  return `Unknown thread: ${threadId}`;
}

/** The primary workspace a workspace belongs to; its worktrees share the project. */
function projectOf(
  workspaces: DesktopAppState["workspaces"],
  workspaceId: string,
): DesktopAppState["workspaces"][number] | undefined {
  const workspace = workspaces.find((entry) => entry.id === workspaceId);
  const rootId = workspace?.rootWorkspaceId ?? workspaceId;
  return workspaces.find((entry) => entry.id === rootId) ?? workspace;
}

function compareThreadListEntries(left: ThreadListEntry, right: ThreadListEntry): number {
  const rank = relationshipRank(left.relationship) - relationshipRank(right.relationship);
  if (rank !== 0) {
    return rank;
  }
  if (left.updatedAt !== right.updatedAt) {
    return right.updatedAt.localeCompare(left.updatedAt);
  }
  return left.title.localeCompare(right.title);
}

const RELATIONSHIP_RANK: Record<ThreadListEntry["relationship"], number> = {
  current: 0,
  child: 1,
  workspace: 2,
  other_worktree: 3,
  other_project: 4,
};

function relationshipRank(relationship: ThreadListEntry["relationship"]): number {
  return RELATIONSHIP_RANK[relationship];
}

function threadListSupervisionFields(
  child: OrchestrationChildThread,
): Pick<ThreadListEntry, "supervisionGate" | "supervisionReason" | "nextSupervisionRunAt"> {
  if (!child.supervisionLoop) {
    return {};
  }
  return {
    supervisionGate: child.supervisionLoop.gate,
    supervisionReason: child.supervisionLoop.reason,
    ...(child.supervisionLoop.nextRunAt
      ? { nextSupervisionRunAt: child.supervisionLoop.nextRunAt }
      : {}),
  };
}

/** The thread a tool call names, or the error to report. */
function resolveThreadTarget(
  store: OrchestrationOwnerHost,
  parentRef: SessionRef,
  threadId: string,
): ResolvedThreadTarget | string {
  const normalized = threadId.trim();
  if (!normalized) {
    return `Unknown thread: ${threadId}`;
  }

  const visibleThread = listThreadsForContext(store, parentRef).find(
    (thread) =>
      thread.threadId === normalized ||
      thread.sessionId === normalized ||
      thread.childThreadId === normalized ||
      `${thread.workspaceId}:${thread.sessionId}` === normalized,
  );
  if (!visibleThread) {
    return resolveOtherProjectThread(store, parentRef, normalized);
  }

  const child = visibleThread.childThreadId
    ? store
        .orchestrationState()
        .orchestrationChildren.find((entry) => entry.id === visibleThread.childThreadId)
    : undefined;
  return {
    sessionRef: {
      workspaceId: visibleThread.workspaceId,
      sessionId: visibleThread.sessionId,
    },
    ...(child ? { child } : {}),
  };
}

function formatThreadList(threads: readonly ThreadListEntry[]): string {
  if (threads.length === 0) {
    return "No visible threads.";
  }
  return [
    "Visible threads:",
    ...threads.map(
      (thread) =>
        `- ${thread.threadId} (${thread.relationship}, ${thread.status}): ${thread.title}` +
        (thread.project ? ` [project: ${thread.project}]` : "") +
        (thread.worktree ? ` [worktree: ${thread.worktree}]` : "") +
        (thread.supervisionGate
          ? ` [gate=${thread.supervisionGate}: ${thread.supervisionReason ?? "monitoring"}]`
          : "") +
        (thread.preview ? ` - ${thread.preview}` : ""),
    ),
  ].join("\n");
}

function formatThreadReadResult(result: {
  readonly threadId: string;
  readonly title: string;
  readonly status: string;
  readonly goal?: string;
  readonly messages: readonly OrchestrationChildTranscriptMessage[];
}): string {
  const lines = [
    `Thread ${result.threadId}: ${result.title}`,
    `Status: ${result.status}`,
    ...(result.goal ? [`Goal: ${result.goal}`] : []),
    "Transcript:",
  ];
  if (result.messages.length === 0) {
    lines.push("- No transcript messages loaded.");
  } else {
    lines.push(...result.messages.map((message) => `- ${message.role}: ${message.text}`));
  }
  return lines.join("\n");
}

function formatCreateChildThreadResult(result: CreateChildThreadToolDetails): string {
  return (
    `Created child thread: ${result.title ?? result.prompt}\n` +
    `childThreadId: ${result.childThreadId ?? ""}\n` +
    `childWorkspaceId: ${result.childWorkspaceId ?? ""}\n` +
    `childSessionId: ${result.childSessionId ?? ""}` +
    (result.deliveryStatus ? `\ninitialPrompt: ${result.deliveryStatus}` : "") +
    (result.deliveryStatus === "waiting" ? `\n${TURN_WAIT_NOTE}` : "") +
    (result.deliveryStatus === "starting" ? `\n${CHILD_SLOW_START_NOTE}` : "")
  );
}

function formatSendMessageToThreadResult(result: SendMessageToThreadToolDetails): string {
  if (result.status === "waiting") {
    return (
      `Waiting to send message to thread ${result.threadId}` +
      (result.project ? ` in project ${result.project}` : "") +
      `.\n${TURN_WAIT_NOTE}`
    );
  }
  if (result.status === "starting") {
    return (
      `Delivered message to thread ${result.threadId}` +
      (result.project ? ` in project ${result.project}` : "") +
      ". The thread is slow to start its run. Do not send the message again." +
      (result.noticeFollows ? ` ${SLOW_START_NOTICE_NOTE}` : "")
    );
  }
  const verb = result.status === "queued" ? "Queued" : "Sent";
  return (
    `${verb} message to thread ${result.threadId}` +
    (result.project ? ` in project ${result.project}` : "") +
    "." +
    (result.queuedMessageCount && result.queuedMessageCount > 0
      ? ` Pending messages: ${result.queuedMessageCount}.`
      : "")
  );
}

function toThreadReadMessages(
  transcript: readonly TranscriptMessage[],
): readonly OrchestrationChildTranscriptMessage[] {
  return toChildTranscript(transcript, MAX_READ_THREAD_MESSAGES);
}

function mergeEvidenceRecords(
  existing: readonly OrchestrationEvidenceRecord[] = [],
  derived: readonly OrchestrationEvidenceRecord[],
): readonly OrchestrationEvidenceRecord[] {
  const records = new Map<string, OrchestrationEvidenceRecord>();
  for (const record of existing) {
    records.set(record.id, record);
  }
  for (const record of derived) {
    records.set(record.id, {
      ...records.get(record.id),
      ...record,
    });
  }
  return capEvidenceRecords(
    [...records.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
  );
}

function capEvidenceRecords(
  records: readonly OrchestrationEvidenceRecord[],
): readonly OrchestrationEvidenceRecord[] {
  if (records.length <= MAX_EVIDENCE_RECORDS_PER_CHILD) {
    return records;
  }
  const priority = records.filter(
    (record) =>
      record.status === "blocked" ||
      record.status === "failed" ||
      record.source === "orchestrator-accepted",
  );
  const remaining = records.filter((record) => !priority.includes(record));
  return [...priority, ...remaining].slice(0, MAX_EVIDENCE_RECORDS_PER_CHILD);
}

interface ParentEvidenceCacheEntry {
  readonly transcript: readonly TranscriptMessage[];
  readonly childrenSignature: string;
  readonly records: readonly OrchestrationEvidenceRecord[];
}

// The owner and transcript arrays are immutable snapshots. Weak ownership avoids
// retaining a closed app store; one entry per parent replaces older revisions.
const parentEvidenceCaches = new WeakMap<
  OrchestrationOwnerHost,
  Map<string, ParentEvidenceCacheEntry>
>();

function parentEvidenceIndex(
  store: OrchestrationOwnerHost,
  children: readonly OrchestrationChildThread[],
): ReadonlyMap<string, readonly OrchestrationEvidenceRecord[]> {
  const childById = new Map(children.map((child) => [child.id, child] as const));
  const parentKeys = new Set(
    children.map((child) =>
      sessionKey({
        workspaceId: child.parentWorkspaceId,
        sessionId: child.parentSessionId,
      }),
    ),
  );
  let cache = parentEvidenceCaches.get(store);
  if (!cache) {
    cache = new Map();
    parentEvidenceCaches.set(store, cache);
  }
  for (const key of cache.keys()) {
    if (!parentKeys.has(key)) cache.delete(key);
  }
  // Evidence records include session identities, but not changing child status,
  // previews or evidence arrays. New/replaced children must invalidate records.
  const childrenSignature = JSON.stringify(
    children.map((child) => [child.id, child.parentSessionId, child.childSessionId]),
  );
  const index = new Map<string, OrchestrationEvidenceRecord[]>();
  for (const key of parentKeys) {
    const transcript = store.transcriptForKey(key);
    let entry = cache.get(key);
    if (entry?.transcript !== transcript || entry.childrenSignature !== childrenSignature) {
      entry = {
        transcript,
        childrenSignature,
        records: evidenceFromParentTranscript(childById, transcript),
      };
      cache.set(key, entry);
    }
    for (const record of entry.records) {
      const bucket = index.get(record.childThreadId) ?? [];
      bucket.push(record);
      index.set(record.childThreadId, bucket);
    }
  }
  return index;
}

function evidenceFromChildTranscript(
  child: OrchestrationChildThread,
  transcript: readonly TranscriptMessage[],
): readonly OrchestrationEvidenceRecord[] {
  return transcript.flatMap((message): readonly OrchestrationEvidenceRecord[] => {
    if (message.kind === "tool") {
      return [commandEvidenceFromTool(child, message)];
    }
    if (message.kind !== "message" || message.role !== "assistant") {
      return [];
    }
    const text = message.text.trim();
    if (!text) {
      return [];
    }
    const severity = severityFromText(text);
    const isBlocker = looksLikeBlocker(text);
    return [
      {
        id: evidenceId("worker", message.id),
        childThreadId: child.id,
        kind: isBlocker ? "blocker" : severity ? "review_finding" : "worker_report",
        source: "worker-reported",
        status: isBlocker ? "blocked" : "reported",
        title: isBlocker
          ? "Worker reported blocker"
          : severity
            ? `${severity} review finding`
            : "Worker reported output",
        detail: truncateEvidenceDetail(text),
        ...(severity ? { severity } : {}),
        parentSessionId: child.parentSessionId,
        childSessionId: child.childSessionId,
        createdAt: message.createdAt,
      },
    ];
  });
}

function commandEvidenceFromTool(
  child: OrchestrationChildThread,
  tool: TimelineToolCall,
): OrchestrationEvidenceRecord {
  const command = commandFromToolInput(tool.input);
  return {
    id: evidenceId("command", tool.callId),
    childThreadId: child.id,
    kind: "command",
    source: "command",
    status: tool.status === "running" ? "running" : tool.status === "error" ? "failed" : "passed",
    title: command && looksLikeTestCommand(command) ? "Test command run" : "Command or tool run",
    detail: tool.detail ? truncateEvidenceDetail(tool.detail) : tool.label,
    ...(command ? { command } : {}),
    toolName: tool.toolName,
    parentSessionId: child.parentSessionId,
    childSessionId: child.childSessionId,
    createdAt: tool.createdAt,
  };
}

function evidenceFromParentTranscript(
  childById: ReadonlyMap<string, OrchestrationChildThread>,
  transcript: readonly TranscriptMessage[],
): readonly OrchestrationEvidenceRecord[] {
  return transcript.flatMap((message): readonly OrchestrationEvidenceRecord[] => {
    if (message.kind === "message" && message.role === "assistant") {
      return explicitAcceptanceEvidenceFromParentMessage(childById, message);
    }
    if (message.kind !== "tool" || message.status !== "success" || !isRecord(message.output)) {
      return [];
    }
    const details = isRecord(message.output.details) ? message.output.details : undefined;
    if (!details) {
      return [];
    }
    const childId =
      typeof details.childThreadId === "string"
        ? details.childThreadId
        : typeof details.threadId === "string"
          ? details.threadId
          : undefined;
    const child = childId ? childById.get(childId) : undefined;
    if (!child) {
      return [];
    }
    if (details.action === readThreadAction && details.childThreadId === child.id) {
      return [
        {
          id: evidenceId("observed-read", message.callId),
          childThreadId: child.id,
          kind: "orchestrator_observation",
          source: "orchestrator-observed",
          status: "reported",
          title: "Orchestrator read child output",
          detail: truncateEvidenceDetail(textFromToolOutput(message.output)),
          parentSessionId: child.parentSessionId,
          childSessionId: child.childSessionId,
          createdAt: message.createdAt,
        },
      ];
    }
    if (details.action === sendMessageToThreadAction && details.threadId === child.id) {
      return [
        {
          id: evidenceId("follow-up", message.callId),
          childThreadId: child.id,
          kind: "orchestrator_action",
          source: "orchestrator-action",
          status: "reported",
          title: "Orchestrator sent follow-up",
          ...(typeof details.message === "string"
            ? { detail: truncateEvidenceDetail(details.message) }
            : {}),
          parentSessionId: child.parentSessionId,
          childSessionId: child.childSessionId,
          createdAt: message.createdAt,
        },
      ];
    }
    return [];
  });
}

function explicitAcceptanceEvidenceFromParentMessage(
  childById: ReadonlyMap<string, OrchestrationChildThread>,
  message: Extract<TranscriptMessage, { kind: "message" }>,
): readonly OrchestrationEvidenceRecord[] {
  const records: OrchestrationEvidenceRecord[] = [];
  for (const line of message.text.split("\n")) {
    const match = /^orchestrator-accepted:\s*(\S+)\s*(.*)$/i.exec(line.trim());
    if (!match) {
      continue;
    }
    const child = childById.get(match[1] ?? "");
    if (!child) {
      continue;
    }
    records.push({
      id: evidenceId("accepted", `${message.id}:${child.id}`),
      childThreadId: child.id,
      kind: "orchestrator_acceptance",
      source: "orchestrator-accepted",
      status: "accepted",
      title: "Orchestrator accepted child evidence",
      detail: truncateEvidenceDetail(match[2] || message.text),
      parentSessionId: child.parentSessionId,
      childSessionId: child.childSessionId,
      createdAt: message.createdAt,
    });
  }
  return records;
}

function blockerEvidenceFromChildStatus(
  child: OrchestrationChildThread,
  status: OrchestrationChildThreadStatus,
  updatedAt: string,
): readonly OrchestrationEvidenceRecord[] {
  if (status !== "failed") {
    return [];
  }
  return [
    {
      id: evidenceId("blocker-status", child.id),
      childThreadId: child.id,
      kind: "blocker",
      source: "blocker",
      status: "blocked",
      title: "Child thread failed",
      detail: child.latestTranscript,
      parentSessionId: child.parentSessionId,
      childSessionId: child.childSessionId,
      createdAt: updatedAt,
    },
  ];
}

function commandFromToolInput(input: unknown): string | undefined {
  if (!isRecord(input)) {
    return undefined;
  }
  for (const key of ["cmd", "command", "script"]) {
    const value = input[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function looksLikeTestCommand(command: string): boolean {
  return /\b(test|spec|typecheck|build|playwright|vitest|jest|tsc)\b/i.test(command);
}

function looksLikeBlocker(text: string): boolean {
  return /^\s*(?:\[?BLOCKER\]?|blocked)\s*:/i.test(text);
}

function severityFromText(text: string): OrchestrationEvidenceRecord["severity"] | undefined {
  const match = /^\s*\[?(P[0-3])\]?\s*:/.exec(text);
  return match?.[1] as OrchestrationEvidenceRecord["severity"] | undefined;
}

function truncateEvidenceDetail(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > 260 ? `${normalized.slice(0, 257)}...` : normalized;
}

function evidenceId(prefix: string, sourceId: string): string {
  return `${prefix}:${sourceId}`;
}

async function workspaceGitRef(
  workspaceId: string,
  workspacePath: string,
): Promise<OrchestrationEvidenceRecord["git"] | undefined> {
  const [branch, head] = await gitOutputLines(workspacePath, [
    "rev-parse",
    "--abbrev-ref",
    "HEAD",
    "HEAD",
  ]);
  const branchName = branch && branch !== "HEAD" ? branch : undefined;
  if (!branchName && !head) {
    return undefined;
  }
  return {
    workspaceId,
    ...(branchName ? { branchName } : {}),
    ...(head ? { headSha: head } : {}),
  };
}

async function gitOutputLines(
  workspacePath: string,
  args: readonly string[],
): Promise<readonly string[]> {
  try {
    const { stdout } = await execFileAsync("git", args, { cwd: workspacePath });
    return stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function childForToolCall(
  store: OrchestrationOwnerHost,
  input: Pick<SpawnChildThreadInput, "parentWorkspaceId" | "parentSessionId" | "sourceToolCallId">,
): OrchestrationChildThread | undefined {
  if (!input.sourceToolCallId) {
    return undefined;
  }
  return store
    .orchestrationState()
    .orchestrationChildren.find(
      (child) =>
        child.sourceToolCallId === input.sourceToolCallId &&
        child.parentWorkspaceId === input.parentWorkspaceId &&
        child.parentSessionId === input.parentSessionId,
    );
}

function childToolCallKey(
  input: Pick<SpawnChildThreadInput, "parentWorkspaceId" | "parentSessionId" | "sourceToolCallId">,
): string {
  return `${input.parentWorkspaceId}\0${input.parentSessionId}\0${input.sourceToolCallId ?? ""}`;
}

function isTimelineToolCall(value: TranscriptMessage): value is TimelineToolCall {
  return (
    value.kind === "tool" &&
    "callId" in value &&
    "toolName" in value &&
    "status" in value &&
    typeof value.callId === "string" &&
    typeof value.toolName === "string"
  );
}

function toOrchestrationStatus(
  status: string,
  sessionRef: SessionRef,
  store: OrchestrationOwnerHost,
  evidence: readonly OrchestrationEvidenceRecord[] = [],
): OrchestrationChildThreadStatus {
  if (
    store.getQueuedComposerMessages(sessionRef).length > 0 ||
    store.turnStartPending(sessionRef)
  ) {
    return "waiting";
  }
  if (status === "failed") {
    return "failed";
  }
  if (status === "running") {
    return "running";
  }
  // An idle session that has never produced a run is queued, not complete. The
  // child record is inserted before its prompt is void-fired, so without this a
  // never-started child would read "complete" and trigger a false parent wake.
  if (!hasStartedRun(store, sessionRef, evidence)) {
    return "queued";
  }
  return "complete";
}

function hasStartedRun(
  store: OrchestrationOwnerHost,
  sessionRef: SessionRef,
  evidence: readonly OrchestrationEvidenceRecord[],
): boolean {
  return (
    store.transcriptFor(sessionRef).some(isWorkerResponse) ||
    evidence.some((record) => record.source === "worker-reported" || record.source === "command")
  );
}

function toChildTranscript(
  transcript: readonly TranscriptMessage[],
  limit: number,
): readonly OrchestrationChildTranscriptMessage[] {
  const messages: OrchestrationChildTranscriptMessage[] = [];
  for (let index = transcript.length - 1; index >= 0 && messages.length < limit; index -= 1) {
    const message = transcript[index];
    if (!message) {
      continue;
    }
    const text = transcriptText(message);
    if (!text) {
      continue;
    }
    messages.push({
      id: message.id,
      role: transcriptRole(message),
      text,
      createdAt: message.createdAt,
    });
  }
  return messages.reverse();
}

function recentTranscriptItems(
  transcript: readonly TranscriptMessage[],
): readonly TranscriptMessage[] {
  // Pins sit at the end of a transcript but are never child messages, so they take no slots.
  return transcript.filter((item) => item.kind !== "pin").slice(-MAX_CHILD_TRANSCRIPT_MESSAGES);
}

function transcriptText(message: TranscriptMessage): string {
  switch (message.kind) {
    case "message":
      return message.text;
    case "custom":
      return `[${message.customType}] ${message.text}`;
    case "card": {
      const { title, subtitle } = message.card;
      return subtitle ? `${title}: ${subtitle}` : title;
    }
    // The output of a `!!` command is kept from agents, so only its command is told.
    case "shell":
      return message.excludeFromContext || !message.output
        ? `$ ${message.command}`
        : `$ ${message.command}\n${message.output}`;
    case "activity":
    case "tool":
      return message.detail ? `${message.label}: ${message.detail}` : message.label;
    case "summary":
      return message.metadata ? `${message.label}: ${message.metadata}` : message.label;
    // A pin is extension state above the composer, the MCP card is app state placed in at publish
    // time, and a question record is the app's note of a card it showed, so none is something the
    // thread said.
    case "pin":
    case "mcp-card":
    case "question":
      return "";
    default: {
      const unhandled: never = message;
      void unhandled;
      return "";
    }
  }
}

function transcriptRole(message: TranscriptMessage): OrchestrationChildTranscriptMessage["role"] {
  if (message.kind !== "message") {
    return "system";
  }
  if (message.role === "user") {
    return "parent";
  }
  if (message.role === "assistant") {
    return "child";
  }
  return "system";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function titleFromPrompt(prompt: string): string {
  const normalized = prompt.replace(/\s+/g, " ").trim();
  if (normalized.length <= CHILD_TITLE_LIMIT) {
    return normalized;
  }
  return `${normalized.slice(0, CHILD_TITLE_LIMIT - 3).trimEnd()}...`;
}
