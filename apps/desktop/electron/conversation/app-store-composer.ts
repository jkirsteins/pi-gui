import { dropUnsent, findUnsent, putUnsent } from "./unsent-messages";
import type { DesktopSubmitOptions } from "../../contracts/ipc";
import type { SessionModelSelection } from "@pi-gui/session-driver";
import type { BillingType } from "@pi-gui/session-driver/billing";
import { modelLabel } from "../../contracts/model-options";
import { randomUUID } from "node:crypto";
import {
  isSessionBusyError,
  parseShellCommand,
  QUEUED_MESSAGE_GONE_ERROR,
  sessionKey,
  shellDraftMode,
} from "@pi-gui/session-driver";
import type {
  HostUiResponse,
  QuestionRecordOutcome,
  SessionConfig,
  SessionQueuedMessage,
  SessionRef,
  ThreadMessageDetails,
} from "@pi-gui/session-driver";
import type { RuntimeDriver } from "../runtime/runtime-driver";
import type { RuntimeCommandRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type {
  ComposerAttachment,
  DesktopAppState,
  ExtensionCommandCompatibilityRecord,
  QueuedComposerMessage,
  SessionExtensionDialogRecord,
  WorkspaceSessionTarget,
} from "../../contracts/desktop-state";
import { toSessionRef } from "../application/app-store-utils";
import type { PickerKind, SessionPicks } from "../../contracts/extension-flags";
import type { ThreadDefault } from "../orchestration/thread-default";
import { assertComposerAttachmentsAccepted } from "../../contracts/composer-attachments";
import { composerDelivery, isQuestionDialog } from "../../contracts/question-dialogs";
import type { CardAnswerResult, PhoneCardAnswer } from "../remote/phone-commands";
import { recordSendError } from "../application/action-error-scope";
import { describeStoreError } from "../application/describe-store-error";
import { phoneSubmitOptions } from "../remote/phone-commands";
import { SentMessages, type SendAttempt, type SendOutcomeListener } from "./sent-messages";
import { CardClaims, lostMessage, type CardAnswerer, type CardClaim } from "./card-claims";
import {
  formatSessionConfigStatus,
  composerSubmitNeedsSenderView,
  hasRuntimeSlashCommand,
  incompleteComposerCommandMessage,
  parseComposerCommand,
  resolveRuntimeSlashCommand,
} from "../../contracts/composer-commands";
import { appendQueuedUserMessage, appendUserMessage } from "./app-store-timeline";
import {
  cloneComposerAttachments,
  makeActivityItem,
  previewFromTranscript,
  toSessionAttachments,
  toSessionQueuedMessages,
  toTranscriptAttachments,
} from "../application/app-store-utils";
import { phoneQueueFlags } from "../remote/phone-queue-rules";
import { isTurnStartPaused, isTurnStartWithdrawn } from "../turn-gate/turn-gate";
import type { RefreshStateOptions } from "../application/refresh-state-options";
import type { PendingRuntimeCommandExecution } from "./extension-command-compatibility";
import type { QueuedComposerEditState, SessionStateMap } from "./session-state-map";

type ConversationMutableState = Pick<
  SessionStateMap,
  | "activeAssistantMessageBySession"
  | "composerAttachmentsBySession"
  | "composerDraftsBySession"
  | "unsentMessagesBySession"
  | "endedComposerEditsBySession"
  | "loadedTranscriptKeys"
  | "sessionCommandsBySession"
  | "sessionConfigBySession"
  | "sessionErrorsBySession"
  | "transcriptCache"
>;

type ConversationDriver = Pick<
  RuntimeDriver,
  | "cancelCurrentRun"
  | "compactSession"
  | "hasUserMessage"
  | "reloadSession"
  | "renameSession"
  | "replaceQueuedMessages"
  | "sendUserMessage"
  | "setSessionModel"
  | "setSessionThinkingLevel"
  | "unarchiveSession"
>;

interface ConversationOwnerHost {
  readonly driver: ConversationDriver;
  readonly conversationState: ConversationMutableState;
  runtimeForWorkspace(workspaceId: string): RuntimeSnapshot | undefined;
  initialize(): Promise<void>;
  hasPendingQuestion(sessionRef: SessionRef): boolean;
  /** An open card of the thread, by request id. */
  pendingDialog(
    sessionRef: SessionRef,
    requestId: string,
  ): SessionExtensionDialogRecord | undefined;
  /** Drops the card and sends the response to the runtime; rejects when the runtime does. */
  sendHostUiResponse(sessionRef: SessionRef, response: HostUiResponse): Promise<void>;
  /** Lets only the first answer to a question card act. */
  readonly cardClaims: CardClaims;
  /** Answers a sidebar quick answer: the runtime first, then returns when the outcome lands. */
  answerQuickQuestion(sessionRef: SessionRef, response: HostUiResponse): Promise<DesktopAppState>;
  runtimeAcceptsCommands(sessionRef: SessionRef): boolean;
  closePendingQuestions(sessionRef: SessionRef): Promise<void>;
  /** Stop's question close: every open question of the thread, a workflow lead's too. */
  closeQuestionsForStop(sessionRef: SessionRef): Promise<void>;
  refreshState(options?: RefreshStateOptions): Promise<DesktopAppState>;
  emit(): DesktopAppState;
  withError(error: unknown): Promise<DesktopAppState>;
  withSessionError(sessionRef: SessionRef, error: unknown): Promise<DesktopAppState>;
  withErrorHandling(fn: () => Promise<DesktopAppState>): Promise<DesktopAppState>;
  sessionFromState(
    sessionRef: SessionRef,
  ):
    | { archivedAt?: string; updatedAt: string; title: string; status: string; preview?: string }
    | undefined;
  describeSession(
    sessionRef: SessionRef,
  ):
    { readonly workspaceName: string; readonly title: string; readonly status: string } | undefined;
  isSelectedSession(sessionRef: SessionRef): boolean;
  clearConversationError(): void;
  publishComposerAttachments(
    sessionRef: SessionRef,
    attachments: readonly ComposerAttachment[],
  ): void;
  applyLocalSessionUpdate(
    sessionRef: SessionRef,
    update: {
      readonly title?: string;
      readonly preview?: string;
      readonly config?: SessionConfig;
    },
  ): void;
  setComposerDraftForSession(
    sessionRef: SessionRef,
    draft: string,
    source: "persist" | "command" | "extension-editor-text" | "queued-message-edit",
  ): void;
  ensureSessionReady(
    sessionRef: SessionRef,
    options?: { readonly refreshCommands?: boolean },
  ): Promise<unknown>;
  refreshSessionCommandsFor(sessionRef: SessionRef): Promise<void>;
  getLearnedRuntimeCommandCompatibility(
    workspaceId: string,
    command: RuntimeCommandRecord,
  ): ExtensionCommandCompatibilityRecord | undefined;
  beginRuntimeCommandExecution(sessionRef: SessionRef, command: RuntimeCommandRecord): void;
  finishRuntimeCommandExecution(
    sessionRef: SessionRef,
    timestamp?: string,
  ): PendingRuntimeCommandExecution | undefined;
  clearExtensionUiForSession(sessionRef: SessionRef): void;
  persistUiState(): Promise<void>;
  /** pi or the queue has the message: saved without it, then without its images. */
  unsentMessageTaken(sessionRef: SessionRef, messageId: string): Promise<void>;
  /** Resolves once a kill cannot lose the thread's unsent messages, or after a limit; never rejects. */
  saveUnsentBeforeSend(key: string, withImages: boolean): Promise<void>;
  persistComposerAttachments(
    key: string,
    attachments: readonly ComposerAttachment[],
  ): Promise<void>;
  schedulePersistUiState(): void;
  /** What "Default" means for this thread now. */
  threadDefault(sessionRef: SessionRef): ThreadDefault;
  picksOf(sessionRef: SessionRef): SessionPicks;
  /** Saves the user's pick of one picker; `undefined` puts that picker back on Default. */
  recordPick(sessionRef: SessionRef, picker: PickerKind, value: boolean | string | undefined): void;
  recordUserMessageRecency(sessionRef: SessionRef): boolean;
  getQueuedComposerMessages(sessionRef: SessionRef): readonly QueuedComposerMessage[];
  setQueuedComposerEditState(
    sessionRef: SessionRef,
    editState: QueuedComposerEditState | undefined,
  ): void;
  getQueuedComposerEditState(sessionRef: SessionRef): QueuedComposerEditState | undefined;
  reloadTranscriptFromDriver(sessionRef: SessionRef): Promise<void>;
  publishSelectedTranscriptFor(sessionRef: SessionRef): void;
  clearPendingAutoTitle(sessionRef: SessionRef): void;
  /**
   * Resolves when the turn gate lets an agent start in this idle thread begin. `onHeld` runs at
   * once when the start has to wait.
   */
  passTurnGate(
    sessionRef: SessionRef,
    starter: "agent" | "schedule",
    onHeld?: () => void,
  ): Promise<void>;
  /** The thread is in a pausing or paused tree: no message starts a run in it before Resume. */
  isThreadPaused(sessionRef: SessionRef): boolean;
  /** True while a card shown again after the app stopped is open in the thread. */
  hasRestoredCard(sessionRef: SessionRef): boolean;
  /** A run stopped the thread for its billing: only the user's send or pick starts it. */
  isStoppedForBilling(sessionRef: SessionRef): boolean;
  /** The disk level; at "critical" a user message to an idle thread waits in the queue. */
  diskLevel(): "normal" | "low" | "critical";
  /** A granted start that did not start a turn. */
  releaseTurn(sessionRef: SessionRef): void;
  /** Set while a thread that start_thread started waits for its prompt; the user's sends wait for it. */
  waitForStartingPrompt(sessionRef: SessionRef): Promise<void>;
  /** True once, when the thread's run was cut off by its process being lost. */
  consumeInterruptedRun(sessionRef: SessionRef): boolean;
  /** Tells the gate who queued a message, for when the driver asks about it. */
  noteQueuedTurn(messageId: string, starter: "user" | "agent" | "schedule"): void;
}

type ComposerStore = ConversationOwnerHost;

export interface ConversationOwner {
  clearAnsweredComposerDraft(sessionRef: SessionRef, sentDraft: string): Promise<DesktopAppState>;
  updateComposerDraft(
    sessionRef: SessionRef | undefined,
    composerDraft: string,
    editedMessageId?: string,
  ): Promise<DesktopAppState>;
  addComposerAttachments(
    sessionRef: SessionRef | undefined,
    attachments: readonly ComposerAttachment[],
  ): Promise<DesktopAppState>;
  removeComposerAttachment(
    sessionRef: SessionRef | undefined,
    attachmentId: string,
  ): Promise<DesktopAppState>;
  editQueuedComposerMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
    currentDraft?: string,
  ): Promise<DesktopAppState>;
  cancelQueuedComposerEdit(sessionRef: SessionRef | undefined): Promise<DesktopAppState>;
  removeQueuedComposerMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
  ): Promise<DesktopAppState>;
  steerQueuedComposerMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
  ): Promise<DesktopAppState>;
  /** Replaces a queued message's text in place for the phone; the composer and its edit stay as they are. */
  /** Ends the edit of a delivered message and keeps what the user typed and attached. */
  overtakeEdit(sessionRef: SessionRef, messageId: string): Promise<void>;
  replaceQueuedMessageText(
    sessionRef: SessionRef,
    messageId: string,
    text: string,
  ): Promise<DesktopAppState>;
  submitComposer(
    sessionRef: SessionRef | undefined,
    textInput: string,
    options?: DesktopSubmitOptions,
    dispatch?: SendDispatch,
  ): Promise<DesktopAppState>;
  editFailedMessage(
    sessionRef: SessionRef | undefined,
    messageId: string,
    draft: string,
  ): Promise<DesktopAppState>;
  /** True when the thread has this message: being sent, accepted, queued or in its session. */
  hasMessage(sessionRef: SessionRef, messageId: string): Promise<boolean>;
  composerSubmitNeedsSenderView(sessionRef: SessionRef | undefined, textInput: string): boolean;
  /** Sends a question card: its ticked option, its typed text, or both. */
  answerQuestionCard(
    sessionRef: SessionRef,
    answer: {
      readonly requestId: string;
      readonly option?: string;
      readonly text?: string;
      readonly withAttachments?: boolean;
      readonly untilOutcome?: boolean;
    },
    attachmentsFrom?: SessionRef,
  ): Promise<DesktopAppState>;
  /** Dismisses a choice or cancels a confirmation from the window. */
  closeQuestionCard(sessionRef: SessionRef, response: HostUiResponse): Promise<DesktopAppState>;
  /** Answers or closes a card for the phone with the same effect as the window. */
  answerCardFromPhone(sessionRef: SessionRef, answer: PhoneCardAnswer): Promise<CardAnswerResult>;
  /** Rejects when the runtime refuses the change. */
  setSessionModelFromPhone(
    sessionRef: SessionRef,
    provider: string,
    modelId: string,
    billing?: BillingType,
  ): Promise<DesktopAppState>;
  /** Rejects when the runtime refuses the change. */
  setSessionThinkingLevelFromPhone(
    sessionRef: SessionRef,
    thinkingLevel: string,
  ): Promise<DesktopAppState>;
  /**
   * Runs an extension command for a card button. It is not a user message: nothing is added
   * to the thread or taken from the composer, and the driver refuses anything that is not an
   * extension command. Throws on failure so the caller shows one kind of error.
   */
  runExtensionCommand(sessionRef: SessionRef, command: string): Promise<DesktopAppState>;
  submitPhoneMessage(
    sessionRef: SessionRef,
    text: string,
    deliverAs: "steer" | "followUp" | undefined,
    attachments: readonly ComposerAttachment[],
    messageId?: string,
  ): Promise<void>;
  submitComposerToSession(
    sessionRef: SessionRef,
    textInput: string,
    attachments: readonly ComposerAttachment[],
    options?: {
      readonly deliverAs?: "steer" | "followUp";
      readonly allowCommands?: boolean;
      readonly userSubmit?: boolean;
      readonly startedBy?: "user";
      /** Runs at once when the turn gate holds the start. */
      readonly onHeld?: () => void;
      readonly sentFrom?: "phone";
      /** The sender's id for this message; a repeat of it is not sent again. */
      readonly messageId?: string;
    },
  ): Promise<DesktopAppState>;
  setSessionModel(
    target: WorkspaceSessionTarget,
    provider: string,
    modelId: string,
    billing?: BillingType,
  ): Promise<DesktopAppState>;
  setSessionThinkingLevel(sessionRef: SessionRef, thinkingLevel: string): Promise<DesktopAppState>;
  /** Puts one picker back on Default and sets the value pi-gui would use for the thread now. */
  setSessionDefault(target: WorkspaceSessionTarget, picker: PickerKind): Promise<DesktopAppState>;
  cancelCurrentRun(sessionRef: SessionRef | undefined): Promise<DesktopAppState>;
  sendMessageToSession(
    sessionRef: SessionRef,
    text: string,
    attachments: readonly ComposerAttachment[],
    options?: {
      readonly rollbackOptimisticMessageOnError?: boolean;
      readonly restoresArchived?: boolean;
    },
  ): Promise<void>;
  deliverBackgroundInstruction(
    sessionRef: SessionRef,
    text: string,
    options?: {
      readonly rollbackOnError?: boolean;
      /** Queue the message even when the thread is idle; it then starts it. */
      readonly alwaysQueue?: boolean;
      /** Set when another thread sent the text; it is then delivered as a thread message. */
      readonly threadMessage?: ThreadMessageDetails;
      /** Who starts the turn; a scheduled run is held first when the machine is busy, and the user's start is never held. */
      readonly startedBy?: "agent" | "schedule" | "user";
      /** Runs at once when the turn gate holds the start. */
      readonly onHeld?: () => void;
      /** Checked after the thread is ready, right before the message is sent or queued. */
      readonly stillWanted?: () => boolean;
    },
  ): Promise<string | undefined>;
}

export function createConversationOwner(store: ConversationOwnerHost): ConversationOwner {
  return {
    updateComposerDraft: (sessionRef, draft, editedMessageId) =>
      updateComposerDraft(store, sessionRef, draft, editedMessageId),
    clearAnsweredComposerDraft: (sessionRef, sentDraft) =>
      clearAnsweredComposerDraft(store, sessionRef, sentDraft),
    addComposerAttachments: (sessionRef, attachments) =>
      addComposerAttachments(store, sessionRef, attachments),
    removeComposerAttachment: (sessionRef, attachmentId) =>
      removeComposerAttachment(store, sessionRef, attachmentId),
    editQueuedComposerMessage: (sessionRef, messageId, currentDraft) =>
      editQueuedComposerMessage(store, sessionRef, messageId, currentDraft),
    cancelQueuedComposerEdit: (sessionRef) => cancelQueuedComposerEdit(store, sessionRef),
    removeQueuedComposerMessage: (sessionRef, messageId) =>
      removeQueuedComposerMessage(store, sessionRef, messageId),
    steerQueuedComposerMessage: (sessionRef, messageId) =>
      steerQueuedComposerMessage(store, sessionRef, messageId),
    overtakeEdit: (sessionRef, messageId) => overtakeEdit(store, sessionRef, messageId),
    replaceQueuedMessageText: (sessionRef, messageId, text) =>
      replaceQueuedMessageText(store, sessionRef, messageId, text),
    submitComposer: (sessionRef, text, options, dispatch) =>
      submitInOrder(store, sessionRef, text, options, dispatch),
    editFailedMessage: (sessionRef, messageId, draft) =>
      editFailedMessage(store, sessionRef, messageId, draft),
    hasMessage: (sessionRef, messageId) => hasMessage(store, sessionRef, messageId),
    runExtensionCommand: (sessionRef, command) => runExtensionCommand(store, sessionRef, command),
    answerQuestionCard: (sessionRef, answer, attachmentsFrom) =>
      answerQuestionCard(store, sessionRef, answer, attachmentsFrom),
    closeQuestionCard: (sessionRef, response) => closeQuestionCard(store, sessionRef, response),
    answerCardFromPhone: (sessionRef, answer) => answerCardFromPhone(store, sessionRef, answer),
    setSessionModelFromPhone: (sessionRef, provider, modelId, billing) =>
      setSessionModelFromPhone(store, sessionRef, provider, modelId, billing),
    setSessionThinkingLevelFromPhone: (sessionRef, thinkingLevel) =>
      setSessionThinkingLevelFromPhone(store, sessionRef, thinkingLevel),
    composerSubmitNeedsSenderView: (sessionRef, text) =>
      sessionRef
        ? composerSubmitNeedsSenderView(
            text,
            store.runtimeForWorkspace(sessionRef.workspaceId),
            store.conversationState.sessionCommandsBySession.get(sessionKey(sessionRef)),
          )
        : text.trimStart().startsWith("/"),
    submitPhoneMessage: (sessionRef, text, deliverAs, attachments, messageId) =>
      submitPhoneMessage(store, sessionRef, text, deliverAs, attachments, messageId),
    submitComposerToSession: (sessionRef, text, attachments, options) =>
      submitComposerToSession(store, sessionRef, text, attachments, options),
    setSessionModel: (target, provider, modelId, billing) =>
      setSessionModel(store, target, provider, modelId, billing),
    setSessionThinkingLevel: (sessionRef, thinkingLevel) =>
      setSessionThinkingLevel(store, sessionRef, thinkingLevel),
    setSessionDefault: (target, picker) => setSessionDefault(store, target, picker),
    cancelCurrentRun: (sessionRef) => cancelCurrentRun(store, sessionRef),
    sendMessageToSession: (sessionRef, text, attachments, options) =>
      sendMessageToSession(store, sessionRef, text, attachments, options),
    deliverBackgroundInstruction: (sessionRef, text, options) =>
      deliverBackgroundInstruction(store, sessionRef, text, options),
  };
}

/* ── Public methods ─────────────────────────────────────── */

async function updateComposerDraft(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  composerDraft: string,
  editedMessageId?: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef)) {
    return store.emit();
  }
  // A save of an edit that a delivery overtook must not drop the draft from before the edit.
  const ended =
    editedMessageId === undefined
      ? undefined
      : store.conversationState.endedComposerEditsBySession.get(sessionKey(sessionRef));
  const draft =
    ended?.overtaken && ended.messageId === editedMessageId
      ? overtakenDraft(ended, composerDraft)
      : composerDraft;
  store.setComposerDraftForSession(sessionRef, draft, "persist");
  store.clearConversationError();
  store.schedulePersistUiState();
  return store.emit();
}

async function clearAnsweredComposerDraft(
  store: ComposerStore,
  sessionRef: SessionRef,
  sentDraft: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (
    !store.sessionFromState(sessionRef) ||
    (store.conversationState.composerDraftsBySession.get(sessionKey(sessionRef)) ?? "") !==
      sentDraft
  ) {
    return store.emit();
  }
  store.setComposerDraftForSession(sessionRef, "", "persist");
  store.schedulePersistUiState();
  return store.emit();
}

async function addComposerAttachments(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  attachments: readonly ComposerAttachment[],
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef) || attachments.length === 0) {
    return store.emit();
  }

  const key = sessionKey(sessionRef);
  const existing = store.conversationState.composerAttachmentsBySession.get(key) ?? [];
  const accepted = assertComposerAttachmentsAccepted(existing, attachments);
  const next = [...existing, ...accepted];
  store.conversationState.composerAttachmentsBySession.set(key, next);
  store.clearConversationError();
  store.publishComposerAttachments(sessionRef, next);
  await store.persistComposerAttachments(key, next);
  return store.emit();
}

async function removeComposerAttachment(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  attachmentId: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef)) {
    return store.emit();
  }

  const key = sessionKey(sessionRef);
  const existing = store.conversationState.composerAttachmentsBySession.get(key) ?? [];
  const next = existing.filter((attachment) => attachment.id !== attachmentId);
  if (next.length > 0) {
    store.conversationState.composerAttachmentsBySession.set(key, next);
  } else {
    store.conversationState.composerAttachmentsBySession.delete(key);
  }
  store.publishComposerAttachments(sessionRef, next);
  await store.persistComposerAttachments(key, next);
  return store.emit();
}

async function editQueuedComposerMessage(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  messageId: string,
  currentDraft = "",
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef)) {
    return store.emit();
  }

  const key = sessionKey(sessionRef);
  const message = store
    .getQueuedComposerMessages(sessionRef)
    .find((entry) => entry.id === messageId);
  if (!message) {
    return store.emit();
  }

  store.conversationState.endedComposerEditsBySession.delete(key);
  store.setQueuedComposerEditState(sessionRef, {
    messageId,
    queuedText: message.text,
    queuedAttachmentIds: message.attachments.map((attachment) => attachment.id),
    restoreDraft: currentDraft || store.conversationState.composerDraftsBySession.get(key) || "",
    restoreAttachments: cloneComposerAttachments(
      store.conversationState.composerAttachmentsBySession.get(key) ?? [],
    ),
  });
  store.setComposerDraftForSession(sessionRef, message.text, "queued-message-edit");
  store.conversationState.composerAttachmentsBySession.set(
    key,
    cloneComposerAttachments(message.attachments),
  );
  await store.persistComposerAttachments(key, message.attachments);

  return store.refreshState({
    clearLastError: true,
    markSelectedSessionViewed: false,
  });
}

async function cancelQueuedComposerEdit(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef)) {
    return store.emit();
  }

  const editState = store.getQueuedComposerEditState(sessionRef);
  if (!editState) {
    return store.emit();
  }

  const key = sessionKey(sessionRef);
  store.setQueuedComposerEditState(sessionRef, undefined);
  store.setComposerDraftForSession(sessionRef, editState.restoreDraft, "queued-message-edit");
  if (editState.restoreAttachments.length > 0) {
    store.conversationState.composerAttachmentsBySession.set(
      key,
      cloneComposerAttachments(editState.restoreAttachments),
    );
  } else {
    store.conversationState.composerAttachmentsBySession.delete(key);
  }
  await store.persistComposerAttachments(key, editState.restoreAttachments);

  return store.refreshState({
    clearLastError: true,
    markSelectedSessionViewed: false,
  });
}

/** What the composer shows after a delivery took the edited message: nothing typed is lost. */
function overtakenDraft(edit: QueuedComposerEditState, text: string): string {
  if (text.trim() === edit.queuedText.trim()) return edit.restoreDraft;
  return [text, edit.restoreDraft].filter((part) => part.trim() !== "").join("\n\n");
}

async function keepLateEdit(
  store: ComposerStore,
  sessionRef: SessionRef,
  edit: QueuedComposerEditState,
  text: string,
  attachments: readonly ComposerAttachment[],
): Promise<void> {
  const key = sessionKey(sessionRef);
  // The delivered message's attachments are gone; those from before the edit come back.
  const dropped = new Set([
    ...edit.queuedAttachmentIds,
    ...edit.restoreAttachments.map((attachment) => attachment.id),
  ]);
  const next = cloneComposerAttachments([
    ...edit.restoreAttachments,
    ...attachments.filter((attachment) => !dropped.has(attachment.id)),
  ]);
  if (store.getQueuedComposerEditState(sessionRef)?.messageId === edit.messageId) {
    store.setQueuedComposerEditState(sessionRef, undefined);
  }
  store.conversationState.endedComposerEditsBySession.set(key, { ...edit, overtaken: true });
  store.setComposerDraftForSession(sessionRef, overtakenDraft(edit, text), "queued-message-edit");
  if (next.length > 0) {
    store.conversationState.composerAttachmentsBySession.set(key, next);
  } else {
    store.conversationState.composerAttachmentsBySession.delete(key);
  }
  await store.persistComposerAttachments(key, next);
}

/** The open edit of a message, or the one a queue update already ended. */
function editOfMessage(
  store: ComposerStore,
  sessionRef: SessionRef,
  messageId: string,
): QueuedComposerEditState | undefined {
  const open = store.getQueuedComposerEditState(sessionRef);
  if (open?.messageId === messageId) return open;
  return endedEditOf(store, sessionRef, messageId);
}

function endedEditOf(
  store: ComposerStore,
  sessionRef: SessionRef,
  messageId: string,
): QueuedComposerEditState | undefined {
  const ended = store.conversationState.endedComposerEditsBySession.get(sessionKey(sessionRef));
  return ended?.messageId === messageId ? ended : undefined;
}

async function overtakeEdit(
  store: ComposerStore,
  sessionRef: SessionRef,
  messageId: string,
): Promise<void> {
  const edit = editOfMessage(store, sessionRef, messageId);
  if (!edit || edit.overtaken) return;
  const key = sessionKey(sessionRef);
  await keepLateEdit(
    store,
    sessionRef,
    edit,
    store.conversationState.composerDraftsBySession.get(key) ?? "",
    store.conversationState.composerAttachmentsBySession.get(key) ?? [],
  );
}

async function removeQueuedComposerMessage(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  messageId: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef)) {
    return store.emit();
  }

  const editState = store.getQueuedComposerEditState(sessionRef);
  const key = sessionKey(sessionRef);

  if (editState?.messageId === messageId) {
    store.setQueuedComposerEditState(sessionRef, undefined);
    store.setComposerDraftForSession(sessionRef, editState.restoreDraft, "queued-message-edit");
    if (editState.restoreAttachments.length > 0) {
      store.conversationState.composerAttachmentsBySession.set(
        key,
        cloneComposerAttachments(editState.restoreAttachments),
      );
    } else {
      store.conversationState.composerAttachmentsBySession.delete(key);
    }
    await store.persistComposerAttachments(key, editState.restoreAttachments);
  }

  await serializeQueueWrite(store, sessionRef, () =>
    store.driver.replaceQueuedMessages(
      sessionRef,
      toSessionQueuedMessages(
        store.getQueuedComposerMessages(sessionRef).filter((message) => message.id !== messageId),
      ),
    ),
  );
  return store.refreshState({
    clearLastError: true,
    markSelectedSessionViewed: false,
  });
}

async function steerQueuedComposerMessage(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  messageId: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef)) {
    return store.emit();
  }

  const target = sessionRef;
  return serializeQueueWrite(store, target, async () => {
    const current = store.getQueuedComposerMessages(sessionRef);
    const queuedMessage = current.find((message) => message.id === messageId);
    // A shell command runs after the turn; it cannot steer it.
    if (!queuedMessage || parseShellCommand(queuedMessage.text)) {
      return store.emit();
    }

    const steeredMessage = {
      ...queuedMessage,
      mode: "steer" as const,
      updatedAt: new Date().toISOString(),
    };
    const next = current.map((message) => (message.id === messageId ? steeredMessage : message));
    const nextSessionQueuedMessages = toSessionQueuedMessages(next);
    const optimisticSteerMessage = nextSessionQueuedMessages.find(
      (message) => message.id === messageId,
    );

    if (optimisticSteerMessage) {
      appendQueuedUserMessage(
        store.conversationState.transcriptCache,
        sessionRef,
        optimisticSteerMessage,
      );
      store.publishSelectedTranscriptFor(sessionRef);
    }

    try {
      await store.driver.replaceQueuedMessages(sessionRef, nextSessionQueuedMessages);
      return store.refreshState({
        clearLastError: true,
        markSelectedSessionViewed: false,
      });
    } catch (error) {
      if (optimisticSteerMessage) {
        removeOptimisticQueuedUserMessage(store, sessionRef, optimisticSteerMessage.id);
      }
      return store.withSessionError(sessionRef, error);
    }
  });
}

async function replaceQueuedMessageText(
  store: ComposerStore,
  sessionRef: SessionRef,
  messageId: string,
  text: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!store.sessionFromState(sessionRef)) return store.emit();
  await serializeQueueWrite(store, sessionRef, () => {
    const current = store.getQueuedComposerMessages(sessionRef);
    const existing = current.find((message) => message.id === messageId);
    if (!existing) throw new Error("The queued message is gone.");
    if (!phoneQueueFlags(existing).canEdit) {
      throw new Error("This message cannot be edited on the phone.");
    }
    const next = replaceQueuedComposerMessage(current, messageId, {
      ...existing,
      text: text.trim(),
      updatedAt: new Date().toISOString(),
    });
    return store.driver.replaceQueuedMessages(sessionRef, toSessionQueuedMessages(next), {
      editedMessageId: messageId,
    });
  });
  return store.refreshState({ clearLastError: true, markSelectedSessionViewed: false });
}

interface SendArrival {
  /** The queued message's edit that was open when the send arrived. */
  readonly edit: QueuedComposerEditState | undefined;
  /** Lets the next send of the thread start. */
  readonly release?: () => void;
}

type SendDispatch = (send: () => Promise<DesktopAppState>) => Promise<DesktopAppState>;

const sendLanes = new WeakMap<ComposerStore, Map<string, Promise<void>>>();

/** The window's sends of a thread go to pi one after the other: each starts once the outcome of the one before is known. */
function submitInOrder(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  textInput: string,
  options: DesktopSubmitOptions = {},
  dispatch: SendDispatch = (send) => send(),
): Promise<DesktopAppState> {
  // Read before any wait: an edit opened later is not the one this send answers.
  const edit = sessionRef ? store.getQueuedComposerEditState(sessionRef) : undefined;
  // An edit changes a message that is queued already, so it has no place in the order.
  if (!sessionRef || edit || options.editedMessageId !== undefined) {
    return dispatch(() => submitComposer(store, sessionRef, textInput, options, { edit }));
  }
  const key = sessionKey(sessionRef);
  const waits = sendLanes.get(store)?.has(key) === true;
  const claimed =
    !waits || options.retry ? options : claimMessage(store, sessionRef, textInput, options);
  if (waits) {
    store
      .saveUnsentBeforeSend(key, true)
      .catch((error) => console.error("[composer] saving the waiting message failed", error));
  }
  return inOrder(store, sessionRef, (release) =>
    dispatch(() => submitComposer(store, sessionRef, textInput, claimed, { edit, release })),
  );
}

/** Runs the sends of a thread one after the other; `release` lets the next one start before this one ends. */
function inOrder<T>(
  store: ComposerStore,
  sessionRef: SessionRef,
  send: (release: () => void) => Promise<T>,
): Promise<T> {
  let lanes = sendLanes.get(store);
  if (!lanes) sendLanes.set(store, (lanes = new Map<string, Promise<void>>()));
  const key = sessionKey(sessionRef);
  const before = lanes.get(key);
  let release!: () => void;
  const lane = new Promise<void>((resolve) => (release = resolve));
  lanes.set(key, lane);
  const forget = () => {
    if (lanes.get(key) === lane) lanes.delete(key);
  };
  void lane.then(forget, forget);
  const run = () => send(release).finally(release);
  return before ? before.then(run) : run();
}

/** Takes a message and its own files out of the composer at once; commands stay there until they run. */
function claimMessage(
  store: ComposerStore,
  sessionRef: SessionRef,
  textInput: string,
  options: DesktopSubmitOptions,
): DesktopSubmitOptions {
  const text = textInput.trim();
  const { messageId } = options;
  const key = sessionKey(sessionRef);
  const { composerAttachmentsBySession, composerDraftsBySession, unsentMessagesBySession } =
    store.conversationState;
  const attachments = ownAttachments(
    composerAttachmentsBySession.get(key) ?? [],
    options.attachmentIds,
  );
  if (!messageId || !store.sessionFromState(sessionRef)) return options;
  if (text.startsWith("/") || shellDraftMode(text) !== undefined) return options;
  if (!text && attachments.length === 0) return options;
  putUnsent(unsentMessagesBySession, key, {
    id: messageId,
    text,
    attachments: cloneComposerAttachments(attachments),
  });
  if (composerDraftsBySession.get(key)?.trim() === text) composerDraftsBySession.delete(key);
  if (attachments.length > 0) {
    takeFromComposer(store, key, attachments);
    store.publishComposerAttachments(sessionRef, composerAttachmentsBySession.get(key) ?? []);
  }
  return { ...options, retry: true };
}

/** Gives a message's files back, before those added since. */
function putBackInComposer(
  store: ComposerStore,
  key: string,
  sent: readonly ComposerAttachment[],
): ComposerAttachment[] {
  const map = store.conversationState.composerAttachmentsBySession;
  const ids = new Set(sent.map((attachment) => attachment.id));
  const added = (map.get(key) ?? []).filter((attachment) => !ids.has(attachment.id));
  const back = [...cloneComposerAttachments(sent), ...added];
  map.set(key, back);
  return back;
}

function ownAttachments(
  composer: readonly ComposerAttachment[],
  ids: readonly string[] | undefined,
): readonly ComposerAttachment[] {
  return ids ? composer.filter((attachment) => ids.includes(attachment.id)) : composer;
}

function takeFromComposer(
  store: ComposerStore,
  key: string,
  sent: readonly ComposerAttachment[],
): void {
  const map = store.conversationState.composerAttachmentsBySession;
  const ids = new Set(sent.map((attachment) => attachment.id));
  const left = (map.get(key) ?? []).filter((attachment) => !ids.has(attachment.id));
  if (left.length > 0) map.set(key, left);
  else map.delete(key);
}

async function submitComposer(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  textInput: string,
  options: DesktopSubmitOptions = {},
  arrival: SendArrival,
): Promise<DesktopAppState> {
  await store.initialize();
  if (options.retry) return retryFailedMessage(store, sessionRef, textInput, options, arrival);
  const text = textInput.trim();
  const attachments = sessionRef
    ? ownAttachments(
        store.conversationState.composerAttachmentsBySession.get(sessionKey(sessionRef)) ?? [],
        options.attachmentIds,
      )
    : [];
  if (!text && attachments.length === 0) {
    return store.emit();
  }
  if (!sessionRef || !store.sessionFromState(sessionRef)) {
    const error = "Create or select a session before sending a message.";
    recordSendError(error);
    return store.withError(error);
  }
  const ended = store.conversationState.endedComposerEditsBySession?.get(sessionKey(sessionRef));
  if (ended?.overtaken && ended.messageId === options.editedMessageId) {
    await keepLateEdit(store, sessionRef, ended, textInput, attachments);
    return store.refreshState({ clearLastError: true, markSelectedSessionViewed: false });
  }
  // A slash command needs the thread's commands from a ready pi. Refuse it instead of waiting,
  // so it never holds the window queue; the text stays for the user to send again.
  if (text.startsWith("/") && !store.runtimeAcceptsCommands(sessionRef)) {
    store.conversationState.composerDraftsBySession.set(sessionKey(sessionRef), textInput);
    recordSendError(SLASH_COMMAND_BEFORE_READY_ERROR);
    return store.withSessionError(sessionRef, SLASH_COMMAND_BEFORE_READY_ERROR);
  }

  return submitFromWindow(store, sessionRef, textInput, attachments, options, arrival);
}

/** The person's send from the window: the answer says why when the message was not taken. */
async function submitFromWindow(
  store: ComposerStore,
  sessionRef: SessionRef,
  textInput: string,
  attachments: readonly ComposerAttachment[],
  options: SubmitOptions,
  arrival: SendArrival,
): Promise<DesktopAppState> {
  const { release } = arrival;
  let sendError: string | undefined;
  const state = await submitComposerToSession(store, sessionRef, textInput, attachments, {
    ...options,
    userSubmit: true,
    keepsFailed: true,
    onRuns: release,
    editAtStart: arrival,
    onOutcome: (error) => {
      release?.();
      sendError = error;
    },
  });
  if (sendError !== undefined) recordSendError(sendError);
  return state;
}

async function retryFailedMessage(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  textInput: string,
  options: DesktopSubmitOptions,
  arrival: SendArrival,
): Promise<DesktopAppState> {
  const { messageId } = options;
  if (!sessionRef || !messageId || !store.sessionFromState(sessionRef)) return store.emit();
  const key = sessionKey(sessionRef);
  if (
    !sentMessagesOf(store).has(sessionRef, messageId) &&
    (await hasMessage(store, sessionRef, messageId))
  ) {
    await store.unsentMessageTaken(sessionRef, messageId);
    return store.refreshState({ markSelectedSessionViewed: false });
  }
  const failed = findUnsent(store.conversationState.unsentMessagesBySession, key, messageId);
  let attachments = failed?.attachments;
  if (!attachments) {
    // Main never got this message, so its attachments are still in the composer.
    const ids = new Set(options.attachmentIds);
    const composer = store.conversationState.composerAttachmentsBySession.get(key) ?? [];
    attachments = composer.filter((attachment) => ids.has(attachment.id));
    // The message has them before the composer drops them, so no write leaves them out.
    putUnsent(store.conversationState.unsentMessagesBySession, key, {
      id: messageId,
      text: textInput.trim(),
      attachments,
    });
    if (attachments.length > 0) {
      await setComposerAttachments(
        store,
        sessionRef,
        composer.filter((attachment) => !ids.has(attachment.id)),
      );
    }
  }
  return submitFromWindow(
    store,
    sessionRef,
    failed?.text ?? textInput,
    attachments,
    {
      deliverAs: options.deliverAs,
      messageId,
      retry: true,
      allowCommands: false,
    },
    arrival,
  );
}

/** The core gives the draft with the text in it; main puts the attachments before those there. */
async function editFailedMessage(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
  messageId: string,
  draft: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef || !store.sessionFromState(sessionRef)) return store.emit();
  const key = sessionKey(sessionRef);
  const unsent = store.conversationState.unsentMessagesBySession;
  const failed = findUnsent(unsent, key, messageId);
  if (failed?.reason === undefined || sentMessagesOf(store).has(sessionRef, messageId)) {
    return store.emit();
  }
  const ids = new Set(failed.attachments.map((attachment) => attachment.id));
  const composer = store.conversationState.composerAttachmentsBySession.get(key) ?? [];
  const next = [...failed.attachments, ...composer.filter((attachment) => !ids.has(attachment.id))];
  if (next.length > 0) {
    store.conversationState.composerAttachmentsBySession.set(key, cloneComposerAttachments(next));
  }
  store.conversationState.composerDraftsBySession.set(key, draft);
  dropUnsent(unsent, key, messageId);
  store.publishComposerAttachments(sessionRef, next);
  await store.persistUiState();
  await store.persistComposerAttachments(key, next);
  return store.refreshState({ markSelectedSessionViewed: false });
}

async function setComposerAttachments(
  store: ComposerStore,
  sessionRef: SessionRef,
  attachments: readonly ComposerAttachment[],
): Promise<void> {
  const key = sessionKey(sessionRef);
  if (attachments.length > 0) {
    store.conversationState.composerAttachmentsBySession.set(
      key,
      cloneComposerAttachments(attachments),
    );
  } else {
    store.conversationState.composerAttachmentsBySession.delete(key);
  }
  await store.persistComposerAttachments(key, attachments);
  store.publishComposerAttachments(sessionRef, attachments);
}

const queueWrites = new WeakMap<ComposerStore, Map<string, Promise<unknown>>>();

// Each write builds the queue from main's mirror; two at once would drop one message. The driver keeps the mirror current (see emit in session-supervisor.ts).
function serializeQueueWrite<T>(
  store: ComposerStore,
  sessionRef: SessionRef,
  run: () => Promise<T>,
): Promise<T> {
  let chains = queueWrites.get(store);
  if (!chains) {
    chains = new Map();
    queueWrites.set(store, chains);
  }
  const key = sessionKey(sessionRef);
  const previous = chains.get(key) ?? Promise.resolve();
  const result = previous.then(run, run);
  const settled: Promise<void> = result.then(
    () => undefined,
    () => undefined,
  );
  chains.set(
    key,
    settled.then(() => {
      if (chains.get(key) === tail) chains.delete(key);
    }),
  );
  const tail = chains.get(key);
  return result;
}

const sentMessages = new WeakMap<ComposerStore, SentMessages>();

function sentMessagesOf(store: ComposerStore): SentMessages {
  let sent = sentMessages.get(store);
  if (!sent) {
    sent = new SentMessages();
    sentMessages.set(store, sent);
  }
  return sent;
}

async function hasMessage(
  store: ComposerStore,
  sessionRef: SessionRef,
  messageId: string,
): Promise<boolean> {
  return (
    sentMessagesOf(store).has(sessionRef, messageId) ||
    store.getQueuedComposerMessages(sessionRef).some((message) => message.id === messageId) ||
    store.driver.hasUserMessage(sessionRef, messageId)
  );
}

interface SubmitOptions {
  readonly deliverAs?: "steer" | "followUp";
  readonly allowCommands?: boolean;
  /** Set for the user's own composer submit, never for a message from another agent. */
  readonly userSubmit?: boolean;
  /** The person's own action that is not a composer submit; it skips the turn gate only. */
  readonly startedBy?: "user";
  readonly onHeld?: () => void;
  /** Text typed on a question card: it leaves the composer's draft, attachments and edit alone. */
  readonly cardText?: { readonly closesQuestions: boolean };
  /**
   * A message from the paired phone. It is a plain user message that leaves the composer's
   * draft, attachments and queued edit alone, and it never restores an archived thread.
   */
  readonly sentFrom?: "phone";
  readonly messageId?: string;
  readonly editedMessageId?: string;
  /** The window's own send: a message that is not sent is kept as failed, not handed back. */
  readonly keepsFailed?: boolean;
  /** A failed message sent again; it leaves the composer alone. */
  readonly retry?: boolean;
  /** Told once whether the message was taken, without waiting for the reply to end. */
  readonly onOutcome?: SendOutcomeListener;
  /** Told once a shell command runs; its outcome comes at its end. */
  readonly onRuns?: () => void;
  readonly editAtStart?: Pick<SendArrival, "edit">;
}

/** Resolves once the phone's message is taken, and rejects with the reason when it is not. */
function submitPhoneMessage(
  store: ComposerStore,
  sessionRef: SessionRef,
  text: string,
  deliverAs: "steer" | "followUp" | undefined,
  attachments: readonly ComposerAttachment[],
  messageId?: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    inOrder(store, sessionRef, (release) =>
      submitComposerToSession(store, sessionRef, text, attachments, {
        ...phoneSubmitOptions(deliverAs, messageId),
        onOutcome: (error) => {
          release();
          if (error === undefined) resolve();
          else reject(new Error(error));
        },
      }),
    ).catch((error: unknown) => {
      console.error("[main] phone message failed", error);
    });
  });
}

function submitComposerToSession(
  store: ComposerStore,
  sessionRef: SessionRef,
  textInput: string,
  attachments: readonly ComposerAttachment[],
  options: SubmitOptions = {},
): Promise<DesktopAppState> {
  return sentMessagesOf(store).once(
    sessionRef,
    options.messageId,
    (attempt) => sendComposerSubmit(store, sessionRef, textInput, attachments, options, attempt),
    () => store.emit(),
    options.onOutcome,
  );
}

/** Every path that leaves the message unsent calls `attempt.failed()` or throws. */
async function sendComposerSubmit(
  store: ComposerStore,
  sessionRef: SessionRef,
  textInput: string,
  attachments: readonly ComposerAttachment[],
  options: SubmitOptions,
  attempt: SendAttempt,
): Promise<DesktopAppState> {
  const text = textInput.trim();
  const cardText = options.cardText;
  const sentFrom = options.sentFrom;
  const retry = options.retry === true;
  const keepsComposer = cardText !== undefined || sentFrom !== undefined || retry;
  const editAtStart = keepsComposer
    ? undefined
    : options.editAtStart
      ? options.editAtStart.edit
      : store.getQueuedComposerEditState(sessionRef);
  const openEdit = () => {
    const open = store.getQueuedComposerEditState(sessionRef);
    return editAtStart !== undefined && open?.messageId === editAtStart.messageId
      ? open
      : undefined;
  };
  const restoresArchived = options.userSubmit === true && sentFrom === undefined;
  const key = sessionKey(sessionRef);
  // The user's submit reopens a thread whose process was lost. Only a slash command also waits
  // for the session's commands from the runtime; other text shows in the thread at once.
  const failedId = options.keepsFailed === true ? options.messageId : undefined;
  const listed = store.sessionFromState(sessionRef) !== undefined;
  /** Whether this send already took its text out of the saved draft. */
  let draftCleared = false;
  /** Keeps the message with its reason, and takes what it was sent from out of the composer. */
  const failMessage = async (id: string, error: unknown): Promise<DesktopAppState> => {
    const reason = describeStoreError(error);
    // The thread was removed meanwhile, with its draft and its unsent messages.
    if (listed && !store.sessionFromState(sessionRef)) {
      attempt.failed(reason);
      return store.emit();
    }
    putUnsent(store.conversationState.unsentMessagesBySession, key, {
      id,
      text,
      reason,
      attachments: cloneComposerAttachments(attachments),
    });
    let composerLeft: readonly ComposerAttachment[] | undefined;
    if (!retry) {
      // Only the draft it was sent from goes: a lost process may have handed queued messages back.
      const draft = store.conversationState.composerDraftsBySession.get(key)?.trim();
      if (!draftCleared && draft === text) {
        store.conversationState.composerDraftsBySession.delete(key);
      }
      const sentIds = new Set(attachments.map((attachment) => attachment.id));
      const composer = store.conversationState.composerAttachmentsBySession.get(key) ?? [];
      if (composer.some((attachment) => sentIds.has(attachment.id))) {
        composerLeft = composer.filter((attachment) => !sentIds.has(attachment.id));
        if (composerLeft.length > 0) {
          store.conversationState.composerAttachmentsBySession.set(key, [...composerLeft]);
        } else {
          store.conversationState.composerAttachmentsBySession.delete(key);
        }
        store.publishComposerAttachments(sessionRef, composerLeft);
      }
    }
    try {
      await store.persistUiState();
      if (composerLeft) await store.persistComposerAttachments(key, composerLeft);
    } catch (saveError) {
      // The message stays in memory; the next save or the quit writes it.
      console.error("[main] saving the failed message failed", saveError);
    }
    attempt.failed(reason);
    return store.refreshState({ markSelectedSessionViewed: false });
  };
  if (options.userSubmit === true && store.sessionFromState(sessionRef)) {
    try {
      await store.ensureSessionReady(sessionRef, { refreshCommands: text.startsWith("/") });
    } catch (error) {
      const message =
        retry || (!text.startsWith("/") && shellDraftMode(text) === undefined && !openEdit());
      if (failedId === undefined || !message) throw error;
      return failMessage(failedId, error);
    }
  }
  // Read with no await before the act it guards: a delivery can land in any of them.
  const lateEdit = (): QueuedComposerEditState | undefined =>
    options.editedMessageId === undefined
      ? undefined
      : endedEditOf(store, sessionRef, options.editedMessageId);
  const handBack = async (edit: QueuedComposerEditState): Promise<DesktopAppState> => {
    await keepLateEdit(store, sessionRef, edit, textInput, attachments);
    attempt.failed();
    return store.refreshState({ clearLastError: true, markSelectedSessionViewed: false });
  };
  // Before any command: a late Enter runs none.
  const late = lateEdit();
  if (late) return handBack(late);
  const runtime = store.runtimeForWorkspace(sessionRef.workspaceId);
  const sessionCommands =
    store.conversationState.sessionCommandsBySession.get(sessionKey(sessionRef)) ?? [];
  const allowCommands = options.allowCommands ?? true;
  // `!cmd` and `!!cmd` run a shell command. Only the person typing can start one: a message
  // from an agent or a schedule is never run as a command.
  const shell = keepsComposer ? undefined : parseShellCommand(text);
  if (!keepsComposer && shellDraftMode(text) !== undefined) {
    if (options.userSubmit !== true) throw new Error(SHELL_FROM_AGENT_ERROR);
    // Nothing to run: nothing is sent and the draft stays.
    if (!shell) {
      attempt.failed();
      return store.emit();
    }
  }
  const runtimeSlashCommand =
    allowCommands && hasRuntimeSlashCommand(text, runtime, sessionCommands);
  const resolvedRuntimeSlashCommand = runtimeSlashCommand
    ? resolveRuntimeSlashCommand(text, runtime, sessionCommands)
    : undefined;

  if (allowCommands && text.startsWith("/") && !runtimeSlashCommand) {
    const handled = await runComposerCommand(
      store,
      sessionRef,
      text,
      textInput,
      attempt,
      options.editedMessageId,
    ).catch(async (error: unknown) => {
      const lateDuringCommand = lateEdit();
      if (lateDuringCommand) {
        await keepLateEdit(store, sessionRef, lateDuringCommand, textInput, attachments);
      }
      throw error;
    });
    if (handled) {
      return handled;
    }
  }

  // Its earlier save can have failed.
  if (retry) await store.saveUnsentBeforeSend(sessionKey(sessionRef), attachments.length > 0);
  if (options.userSubmit === true) await store.waitForStartingPrompt(sessionRef);
  store.consumeInterruptedRun(sessionRef);
  const selectedSession = store.sessionFromState(sessionRef);
  // Only the user's own submit brings an archived thread back. The driver refuses the rest too,
  // for an archive that lands after this check.
  if (selectedSession?.archivedAt && options.userSubmit !== true) {
    throw new Error(ARCHIVED_THREAD_ERROR);
  }
  let isRunning = selectedSession?.status === "running";
  // A paused tree starts nothing before Resume: every message waits in the queue.
  // A card shown again holds every message behind it: the driver's queue keeps it until then.
  let paused =
    store.isThreadPaused(sessionRef) ||
    store.diskLevel() === "critical" ||
    store.hasRestoredCard(sessionRef);
  // An agent's start of an idle thread waits for its turn at the gate; the thread is untouched meanwhile.
  let passedTurnGate = false;
  if (
    options.userSubmit !== true &&
    options.startedBy !== "user" &&
    !isRunning &&
    !paused &&
    !resolvedRuntimeSlashCommand
  ) {
    try {
      await store.passTurnGate(sessionRef, "agent", options.onHeld);
      passedTurnGate = true;
      isRunning = store.sessionFromState(sessionRef)?.status === "running";
    } catch (error) {
      if (isTurnStartWithdrawn(error)) {
        attempt.failed();
        return store.emit();
      }
      if (!isTurnStartPaused(error)) throw error;
      paused = true;
    }
  }
  // The delivery can land during the waits above, so look again.
  const lateAfterWaits = lateEdit();
  if (lateAfterWaits) {
    if (passedTurnGate) store.releaseTurn(sessionRef);
    return handBack(lateAfterWaits);
  }
  const editingState = openEdit();
  let optimisticSteerMessage: SessionQueuedMessage | undefined;
  let sentAsPrompt = false;
  let taken = false;
  let shellRuns = false;
  const markTaken = () => {
    taken = true;
    attempt.taken();
    if (options.messageId) {
      void store.unsentMessageTaken(sessionRef, options.messageId).catch((error: unknown) => {
        console.error("[main] dropping the sent message's saved copy failed", error);
      });
    }
  };
  /** Called in the same tick the draft goes, so one write has the text in one place or the other. */
  const holdUnsent = (): Promise<void> | undefined => {
    if (failedId === undefined || editingState || shell || resolvedRuntimeSlashCommand) {
      return undefined;
    }
    putUnsent(store.conversationState.unsentMessagesBySession, key, {
      id: failedId,
      text,
      attachments: cloneComposerAttachments(attachments),
    });
    takeFromComposer(store, key, attachments);
    return store.saveUnsentBeforeSend(key, attachments.length > 0);
  };
  try {
    if (resolvedRuntimeSlashCommand) {
      const learnedCompatibility = store.getLearnedRuntimeCommandCompatibility(
        sessionRef.workspaceId,
        resolvedRuntimeSlashCommand,
      );
      if (learnedCompatibility?.status === "terminal-only") {
        let back = [...(store.conversationState.composerAttachmentsBySession.get(key) ?? [])];
        if (attachments.length > 0) {
          back = putBackInComposer(store, key, attachments);
          await store.persistComposerAttachments(key, back);
        }
        store.setComposerDraftForSession(
          sessionRef,
          textAfterDraft(store, key, textInput),
          "command",
        );
        store.publishComposerAttachments(sessionRef, back);
        attempt.failed(learnedCompatibility.message);
        return store.withSessionError(sessionRef, learnedCompatibility.message);
      }

      store.beginRuntimeCommandExecution(sessionRef, resolvedRuntimeSlashCommand);
    }

    const queueForRunningTurn = async (): Promise<DesktopAppState> => {
      // A shell command waits its turn as a follow-up. It is no answer to a question, and the
      // attachments stay in the composer for the next message.
      const delivery = composerDelivery({
        requested: options.deliverAs,
        userSubmit: options.userSubmit === true,
        hasQuestion: store.hasPendingQuestion(sessionRef),
      });
      const deliverAs = cardText ? "steer" : shell ? "followUp" : delivery.deliverAs;
      const closesQuestions = cardText
        ? cardText.closesQuestions
        : shell
          ? false
          : delivery.closesQuestions;
      await serializeQueueWrite(store, sessionRef, async () => {
        // After a busy refusal the draft went with the send, and the composer has the next one.
        if (!keepsComposer && !editingState && !draftCleared) {
          forgetSentDraft(store, key, textInput);
          draftCleared = true;
          const saved = holdUnsent();
          if (!shell) takeFromComposer(store, key, attachments);
          // Before the queue is read: it can change during the wait.
          await saved;
        }
        if (
          editingState &&
          !store
            .getQueuedComposerMessages(sessionRef)
            .some((message) => message.id === editingState.messageId)
        ) {
          throw new Error(QUEUED_MESSAGE_GONE_ERROR);
        }
        const nextMessage = buildQueuedComposerMessage({
          existing: editingState
            ? store
                .getQueuedComposerMessages(sessionRef)
                .find((message) => message.id === editingState.messageId)
            : undefined,
          text,
          attachments: shell ? [] : attachments,
          mode: deliverAs,
          ...(options.messageId ? { id: options.messageId } : {}),
          ...(cardText ? { literal: true } : {}),
          ...(sentFrom ? { sentFrom } : {}),
        });
        const nextQueuedMessages = editingState
          ? replaceQueuedComposerMessage(
              store.getQueuedComposerMessages(sessionRef),
              editingState.messageId,
              nextMessage,
            )
          : cardText
            ? // Card text goes first: pi hands steers to the model one at a time, in queue order.
              [nextMessage, ...store.getQueuedComposerMessages(sessionRef)]
            : [...store.getQueuedComposerMessages(sessionRef), nextMessage];

        if (editingState) {
          if (!draftCleared) {
            forgetSentDraft(store, key, textInput);
            draftCleared = true;
            if (!shell) takeFromComposer(store, key, attachments);
          }
          store.setQueuedComposerEditState(sessionRef, undefined);
        }
        const nextSessionQueuedMessages = toSessionQueuedMessages(nextQueuedMessages);
        optimisticSteerMessage =
          deliverAs === "steer"
            ? nextSessionQueuedMessages.find((message) => message.id === nextMessage.id)
            : undefined;
        const showSteer = () => {
          if (!optimisticSteerMessage) return;
          appendQueuedUserMessage(
            store.conversationState.transcriptCache,
            sessionRef,
            optimisticSteerMessage,
          );
          store.publishSelectedTranscriptFor(sessionRef);
        };
        // An edit's row may be the delivered one, so it changes only once the driver took the edit.
        if (!editingState) showSteer();
        store.recordUserMessageRecency(sessionRef);
        store.noteQueuedTurn(
          nextMessage.id,
          options.userSubmit === true || options.startedBy === "user" ? "user" : "agent",
        );
        // Hand the message to the driver before any await: the session may settle meanwhile, and
        // the driver must see the queued send before an agent archive can (see archiveSessionIfIdle).
        await store.driver.replaceQueuedMessages(sessionRef, nextSessionQueuedMessages, {
          restoresArchived,
          ...(editingState ? { editedMessageId: editingState.messageId } : {}),
        });
        markTaken();
        if (editingState) showSteer();
      });
      if (closesQuestions) {
        // The reply is queued already, so a failure here must not hand the draft back.
        await store.closePendingQuestions(sessionRef).catch((error: unknown) => {
          console.error("[main] closing the answered question failed", error);
        });
      }
      if (!shell && !keepsComposer) {
        await store.persistComposerAttachments(
          key,
          store.conversationState.composerAttachmentsBySession.get(key) ?? [],
        );
      }
      return store.refreshState({
        clearLastError: true,
        markSelectedSessionViewed: false,
      });
    };

    if ((isRunning || paused) && !resolvedRuntimeSlashCommand) {
      return await queueForRunningTurn();
    }

    if (resolvedRuntimeSlashCommand?.source === "extension") {
      // pi runs an extension command and ignores attachments, so it is not a message: only the
      // typed text is used up.
      clearSentDraft(store, sessionRef, textInput);
      options.onRuns?.();
      await sendExtensionCommand(store, sessionRef, text);
    } else {
      try {
        sentAsPrompt = true;
        await sendMessageToSession(store, sessionRef, text, attachments, {
          onDraftCleared: () => {
            draftCleared = true;
            return holdUnsent();
          },
          restoresArchived,
          keepsComposer,
          literal: cardText !== undefined,
          ...(sentFrom ? { sentFrom } : {}),
          ...(options.messageId ? { messageId: options.messageId } : {}),
          onAccepted: shell
            ? () => {
                shellRuns = true;
                options.onRuns?.();
              }
            : markTaken,
        });
        markTaken();
      } catch (error) {
        // The app showed the thread idle while pi still runs its turn: queue like a running thread.
        if (
          options.userSubmit === true &&
          !resolvedRuntimeSlashCommand &&
          isSessionBusyError(error)
        ) {
          sentAsPrompt = false;
          return await queueForRunningTurn();
        }
        throw error;
      }
    }
    const runtimeCommandOutcome = resolvedRuntimeSlashCommand
      ? store.finishRuntimeCommandExecution(sessionRef)
      : undefined;
    // The command turned out to need a terminal, so it did not run.
    if (runtimeCommandOutcome?.blockedMessage) {
      attempt.failed(runtimeCommandOutcome.blockedMessage);
    } else {
      // Only now is an extension command known to have run; a failure past here is not a failed send.
      markTaken();
    }
    if (runtimeSlashCommand) {
      await store.refreshSessionCommandsFor(sessionRef);
    }
    return store.refreshState({
      clearLastError: !runtimeCommandOutcome?.blockedMessage,
      markSelectedSessionViewed: false,
    });
  } catch (error) {
    if (passedTurnGate) store.releaseTurn(sessionRef);
    if (resolvedRuntimeSlashCommand) {
      store.finishRuntimeCommandExecution(sessionRef);
    }
    // The message was taken and its run was cut off with the process. The crash handler already
    // moved the queue into the composer, so handing the sent text back would replace that draft.
    // A shell command reports only its start, which does not set `taken`. Card text still throws, so its card stays open.
    const interrupted = sentAsPrompt && store.consumeInterruptedRun(sessionRef);
    if (interrupted && (taken || shell) && !cardText) return store.emit();
    if (editingState && error instanceof Error && error.message === QUEUED_MESSAGE_GONE_ERROR) {
      return handBack(editingState);
    }
    if (failedId !== undefined && !editingState && !shell && !resolvedRuntimeSlashCommand) {
      if (optimisticSteerMessage) {
        removeOptimisticQueuedUserMessage(store, sessionRef, optimisticSteerMessage.id);
      }
      // A message pi saved is in the transcript; only its run failed.
      return taken ? store.withSessionError(sessionRef, error) : failMessage(failedId, error);
    }
    if (keepsComposer) {
      // The composer was never touched, so there is nothing to hand back.
    } else if (resolvedRuntimeSlashCommand?.source === "extension") {
      // The command path cleared the shown draft before sending, so hand the text back there too.
      store.setComposerDraftForSession(
        sessionRef,
        textAfterDraft(store, key, textInput),
        "command",
      );
    } else if (textInput) {
      store.conversationState.composerDraftsBySession.set(
        key,
        textAfterDraft(store, key, textInput),
      );
    }
    if (!keepsComposer && !shellRuns && attachments.length > 0) {
      const back = putBackInComposer(store, key, attachments);
      await store.persistComposerAttachments(key, back);
    }
    if (editingState) {
      store.setQueuedComposerEditState(sessionRef, editingState);
    }
    if (optimisticSteerMessage) {
      removeOptimisticQueuedUserMessage(store, sessionRef, optimisticSteerMessage.id);
    }
    if (cardText) throw error;
    if (!taken) attempt.failed(describeStoreError(error));
    return store.withSessionError(sessionRef, error);
  }
}

/** The text typed on a card reaches the thread as the user's own message, not through its composer. */
function deliverCardText(
  store: ComposerStore,
  sessionRef: SessionRef,
  text: string,
  attachments: readonly ComposerAttachment[],
  options: { readonly closesQuestions: boolean },
): Promise<DesktopAppState> {
  return submitComposerToSession(store, sessionRef, text, attachments, {
    userSubmit: true,
    allowCommands: false,
    cardText: options,
  });
}

type CardAnswer = {
  readonly requestId: string;
  readonly option?: string;
  readonly text?: string;
  readonly withAttachments?: boolean;
  readonly untilOutcome?: boolean;
};
type CardOutcome =
  | { readonly state: DesktopAppState; readonly refused?: string }
  | { readonly lost: CardClaim | undefined };
interface CardAttempt {
  refused?: string;
}

async function respondToCard(
  store: ComposerStore,
  sessionRef: SessionRef,
  response: HostUiResponse,
  attempt: CardAttempt,
): Promise<DesktopAppState> {
  try {
    await store.sendHostUiResponse(sessionRef, response);
  } catch (error) {
    attempt.refused = error instanceof Error ? error.message : String(error);
    return store.withError(error);
  }
  return store.refreshState({ clearLastError: true });
}

function responseOutcome(response: HostUiResponse): QuestionRecordOutcome {
  if ("value" in response) return { type: "picked", option: response.value };
  if ("confirmed" in response) {
    return { type: "picked", option: response.confirmed ? "Confirm" : "Cancel" };
  }
  return response.replied ? { type: "replied" } : { type: "closed" };
}

const cardKey = (sessionRef: SessionRef, requestId: string) =>
  `${sessionKey(sessionRef)}:${requestId}`;

async function answerQuestionCard(
  store: ComposerStore,
  sessionRef: SessionRef,
  answer: CardAnswer,
  attachmentsFrom?: SessionRef,
): Promise<DesktopAppState> {
  const outcome = await answerCardAs(store, sessionRef, answer, attachmentsFrom, "desktop");
  if ("state" in outcome) return outcome.state;
  if (answer.text?.trim() || answer.withAttachments === true) {
    throw new Error(CARD_CLOSED_ERROR);
  }
  return store.refreshState({ clearLastError: true });
}

async function closeQuestionCard(
  store: ComposerStore,
  sessionRef: SessionRef,
  response: HostUiResponse,
): Promise<DesktopAppState> {
  const dialog = store.pendingDialog(sessionRef, response.requestId);
  if (dialog && !isQuestionDialog(dialog)) return respondToCard(store, sessionRef, response, {});
  const outcome = await closeCardAs(store, sessionRef, response, "desktop");
  return "state" in outcome ? outcome.state : store.refreshState({ clearLastError: true });
}

async function closeCardAs(
  store: ComposerStore,
  sessionRef: SessionRef,
  response: HostUiResponse,
  by: CardAnswerer,
): Promise<CardOutcome> {
  const { requestId } = response;
  const dialog = store.pendingDialog(sessionRef, requestId);
  const key = cardKey(sessionRef, requestId);
  if (!dialog || !isQuestionDialog(dialog)) return { lost: store.cardClaims.decided(key) };
  const lost = store.cardClaims.take(key, {
    by,
    outcome: responseOutcome(response),
  });
  if (lost) return { lost };
  const attempt: CardAttempt = {};
  try {
    const state = await respondToCard(store, sessionRef, response, attempt);
    return { state, ...(attempt.refused !== undefined ? { refused: attempt.refused } : {}) };
  } finally {
    finishAttempt(store, sessionRef, requestId, attempt);
  }
}

function finishAttempt(
  store: ComposerStore,
  sessionRef: SessionRef,
  requestId: string,
  attempt: CardAttempt,
): void {
  const key = cardKey(sessionRef, requestId);
  if (attempt.refused !== undefined || store.pendingDialog(sessionRef, requestId)) {
    store.cardClaims.release(key);
  } else {
    store.cardClaims.finish(key);
  }
}

async function answerCardFromPhone(
  store: ComposerStore,
  sessionRef: SessionRef,
  answer: PhoneCardAnswer,
): Promise<CardAnswerResult> {
  const { requestId } = answer;
  const key = cardKey(sessionRef, requestId);
  try {
    await store.initialize();
    const dialog = store.pendingDialog(sessionRef, requestId);
    if (!dialog) return { ok: false, error: lostMessage(store.cardClaims.decided(key)) };
    if (dialog.kind !== "select" && dialog.kind !== "confirm") {
      return { ok: false, error: "This is not a card." };
    }
    let outcome: CardOutcome;
    if ("dismiss" in answer) {
      outcome = await closeCardAs(
        store,
        sessionRef,
        dialog.kind === "select" ? { requestId, cancelled: true } : { requestId, confirmed: false },
        "phone",
      );
    } else {
      const labels = dialog.kind === "select" ? dialog.options : ["Confirm"];
      const option = answer.option === undefined ? undefined : labels[answer.option];
      if (answer.option !== undefined && option === undefined) {
        return { ok: false, error: "Unknown option." };
      }
      outcome = await answerCardAs(
        store,
        sessionRef,
        {
          requestId,
          ...(option !== undefined ? { option } : {}),
          ...(answer.text !== undefined ? { text: answer.text } : {}),
        },
        undefined,
        "phone",
      );
    }
    if ("lost" in outcome) return { ok: false, error: lostMessage(outcome.lost) };
    if (outcome.refused !== undefined) return { ok: false, error: outcome.refused };
    if (!store.pendingDialog(sessionRef, requestId)) return { ok: true };
    return {
      ok: false,
      error:
        store.conversationState.sessionErrorsBySession.get(sessionKey(sessionRef))?.message ??
        "The answer did not reach the thread.",
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function answerCardAs(
  store: ComposerStore,
  sessionRef: SessionRef,
  answer: CardAnswer,
  attachmentsFrom: SessionRef | undefined,
  by: CardAnswerer,
): Promise<CardOutcome> {
  await store.initialize();
  const { requestId, option } = answer;
  const text = answer.text?.trim() || undefined;
  const key = cardKey(sessionRef, requestId);
  const dialog = store.pendingDialog(sessionRef, requestId);
  if (!dialog || (dialog.kind !== "select" && dialog.kind !== "confirm")) {
    return { lost: store.cardClaims.decided(key) };
  }
  if (option !== undefined) {
    const known = dialog.kind === "select" ? dialog.options.includes(option) : option === "Confirm";
    if (!known) {
      return {
        state: await store.withError(new Error(`"${option}" is not an option of this card.`)),
      };
    }
  }
  const running = store.sessionFromState(sessionRef)?.status === "running";
  const pick: HostUiResponse | undefined =
    option === undefined
      ? undefined
      : dialog.kind === "select"
        ? { requestId, value: option }
        : { requestId, confirmed: true };

  const attachments = attachmentsFrom
    ? [
        ...(store.conversationState.composerAttachmentsBySession.get(sessionKey(attachmentsFrom)) ??
          []),
      ]
    : [];
  const note = pick && dialog.kind === "select" && dialog.takesNote === true ? text : undefined;
  const messageText = note ? "" : (text ?? "");
  const hasMessage = messageText !== "" || attachments.length > 0;
  const deliver = (closesQuestions: boolean) =>
    tryDeliverCardText(
      store,
      sessionRef,
      messageText,
      attachments,
      attachmentsFrom,
      closesQuestions,
    );

  const attempt: CardAttempt = {};
  const runCardAnswer = async (): Promise<DesktopAppState> => {
    if (pick) {
      const answerPick = () =>
        note
          ? respondToCard(store, sessionRef, { ...pick, note }, attempt)
          : !text && answer.untilOutcome
            ? store.answerQuickQuestion(sessionRef, pick)
            : respondToCard(store, sessionRef, pick, attempt);
      if (!hasMessage) return answerPick();
      if (running) {
        // The card is answered only once its text is in the turn, so a refused write leaves it open.
        const failed = await deliver(false);
        if (failed) return failed;
        return answerPick();
      }
      await answerPick();
      return (await deliver(false)) ?? store.refreshState({ clearLastError: true });
    }

    const close = () =>
      store.pendingDialog(sessionRef, requestId)
        ? respondToCard(store, sessionRef, { requestId, cancelled: true, replied: true }, attempt)
        : store.refreshState({ clearLastError: true });
    if (running) {
      const failed = await deliver(true);
      if (failed) return failed;
      return close();
    }
    await close();
    return (await deliver(false)) ?? store.refreshState({ clearLastError: true });
  };

  if (!pick && !hasMessage) return { state: await store.refreshState({ clearLastError: true }) };
  const lost = store.cardClaims.take(key, {
    by,
    outcome: option !== undefined ? { type: "picked", option } : { type: "replied" },
  });
  if (lost) return { lost };
  try {
    const state = await runCardAnswer();
    return { state, ...(attempt.refused !== undefined ? { refused: attempt.refused } : {}) };
  } finally {
    finishAttempt(store, sessionRef, requestId, attempt);
  }
}

/** Delivers a card's message; a failure becomes the thread's error and is returned, else undefined. */
async function tryDeliverCardText(
  store: ComposerStore,
  sessionRef: SessionRef,
  text: string,
  attachments: readonly ComposerAttachment[],
  attachmentsFrom: SessionRef | undefined,
  closesQuestions: boolean,
): Promise<DesktopAppState | undefined> {
  try {
    await deliverCardText(store, sessionRef, text, attachments, { closesQuestions });
  } catch (error) {
    return store.withSessionError(sessionRef, error);
  }
  if (attachmentsFrom && attachments.length > 0) {
    await removeDeliveredAttachments(store, attachmentsFrom, attachments);
  }
  return undefined;
}

async function removeDeliveredAttachments(
  store: ComposerStore,
  from: SessionRef,
  delivered: readonly ComposerAttachment[],
): Promise<void> {
  const key = sessionKey(from);
  const ids = new Set(delivered.map((attachment) => attachment.id));
  const existing = store.conversationState.composerAttachmentsBySession.get(key) ?? [];
  const next = existing.filter((attachment) => !ids.has(attachment.id));
  if (next.length > 0) {
    store.conversationState.composerAttachmentsBySession.set(key, next);
  } else {
    store.conversationState.composerAttachmentsBySession.delete(key);
  }
  store.publishComposerAttachments(from, next);
  await store.persistComposerAttachments(key, next);
}

async function runExtensionCommand(
  store: ComposerStore,
  sessionRef: SessionRef,
  commandText: string,
): Promise<DesktopAppState> {
  await store.initialize();
  const text = commandText.trim();
  const command = resolveRuntimeSlashCommand(
    text,
    store.runtimeForWorkspace(sessionRef.workspaceId),
    store.conversationState.sessionCommandsBySession.get(sessionKey(sessionRef)) ?? [],
  );
  // The driver is the check that matters (`extensionCommandOnly`); this only keeps the
  // terminal-only bookkeeping the same as a typed command.
  const tracked = command?.source === "extension" ? command : undefined;
  if (tracked) {
    const compatibility = store.getLearnedRuntimeCommandCompatibility(
      sessionRef.workspaceId,
      tracked,
    );
    if (compatibility?.status === "terminal-only") throw new Error(compatibility.message);
    store.beginRuntimeCommandExecution(sessionRef, tracked);
  }
  // A button is not typed text, so the draft stays too.
  try {
    await sendExtensionCommand(store, sessionRef, text);
  } finally {
    if (tracked) store.finishRuntimeCommandExecution(sessionRef);
  }
  await store.refreshSessionCommandsFor(sessionRef);
  return store.refreshState({ markSelectedSessionViewed: false });
}

/**
 * Run an extension command. Not a message from the user: no bubble, no recency bump, no
 * unarchive, and attachments and a streaming reply stay as they are. pi saves nothing for the
 * command itself, so the live thread matches the reopened one.
 */
async function sendExtensionCommand(
  store: ComposerStore,
  sessionRef: SessionRef,
  text: string,
): Promise<void> {
  if (!store.conversationState.loadedTranscriptKeys.has(sessionKey(sessionRef))) {
    await store.ensureSessionReady(sessionRef);
  }
  await store.driver.sendUserMessage(sessionRef, { text, extensionCommandOnly: true });
}

async function setSessionModel(
  store: ComposerStore,
  target: WorkspaceSessionTarget,
  provider: string,
  modelId: string,
  billing: BillingType | undefined,
): Promise<DesktopAppState> {
  await store.initialize();
  return store.withErrorHandling(() =>
    applySessionModel(store, toSessionRef(target), provider, modelId, billing),
  );
}

async function setSessionModelFromPhone(
  store: ComposerStore,
  sessionRef: SessionRef,
  provider: string,
  modelId: string,
  billing: BillingType | undefined,
): Promise<DesktopAppState> {
  await store.initialize();
  return applySessionModel(store, sessionRef, provider, modelId, billing);
}

async function applySessionModel(
  store: ComposerStore,
  sessionRef: SessionRef,
  provider: string,
  modelId: string,
  billing?: BillingType,
): Promise<DesktopAppState> {
  const key = sessionKey(sessionRef);
  const label = await changeSessionModel(store, sessionRef, { provider, modelId }, billing);
  return finishSessionChange(store, sessionRef, key, `Model set to ${label}`);
}

/** Each thread's effort asked last, while its driver call is pending; no `effort` is Default. */
const askedEfforts = new Map<string, Pick<SessionPicks, "effort">>();

/** Each thread's last model Default that made no driver call; a pick started before it is not recorded. */
const uncalledDefaults = new Map<string, symbol>();

/** Sets the model the user picked and returns its name. */
async function changeSessionModel(
  store: ComposerStore,
  sessionRef: SessionRef,
  model: { provider: string; modelId: string },
  billing: BillingType | undefined,
): Promise<string> {
  const key = sessionKey(sessionRef);
  const before = uncalledDefaults.get(key);
  const label = await applyModel(store, sessionRef, [
    { ...model, ...(billing ? { billing } : {}) },
  ]);
  if (uncalledDefaults.get(key) === before) store.recordPick(sessionRef, "model", true);
  return label;
}

/**
 * Sets the first model the driver accepts, with the picked effort, which a model change would
 * otherwise reset. Returns the name of the model set.
 */
async function applyModel(
  store: ComposerStore,
  sessionRef: SessionRef,
  models: readonly SessionModelSelection[],
): Promise<string> {
  const [selection, ...fallbacks] = models as [SessionModelSelection, ...SessionModelSelection[]];
  const config = await store.driver.setSessionModel(sessionRef, selection, {
    fallbacks,
    thinkingLevel: (askedEfforts.get(sessionKey(sessionRef)) ?? store.picksOf(sessionRef)).effort,
  });
  store.conversationState.sessionConfigBySession.set(sessionKey(sessionRef), config);
  return modelLabel(store.runtimeForWorkspace(sessionRef.workspaceId), {
    ...selection,
    ...config,
  });
}

async function setSessionThinkingLevel(
  store: ComposerStore,
  sessionRef: SessionRef,
  thinkingLevel: string,
): Promise<DesktopAppState> {
  await store.initialize();
  return store.withErrorHandling(() => applySessionThinkingLevel(store, sessionRef, thinkingLevel));
}

async function setSessionDefault(
  store: ComposerStore,
  target: WorkspaceSessionTarget,
  picker: PickerKind,
): Promise<DesktopAppState> {
  await store.initialize();
  const sessionRef = toSessionRef(target);
  return store.withErrorHandling(async () => {
    const key = sessionKey(sessionRef);
    let line: string | undefined;
    if (picker === "effort") {
      const level = await changeSessionThinking(store, sessionRef, undefined);
      line = `Thinking set to Default (${level})`;
    } else {
      const { models } = store.threadDefault(sessionRef);
      if (models.length > 0) {
        line = `Model set to Default (${await applyModel(store, sessionRef, models)})`;
      } else {
        uncalledDefaults.set(key, Symbol());
      }
      store.recordPick(sessionRef, "model", undefined);
    }
    if (line) return finishSessionChange(store, sessionRef, key, line);
    return store.emit();
  });
}

async function setSessionThinkingLevelFromPhone(
  store: ComposerStore,
  sessionRef: SessionRef,
  thinkingLevel: string,
): Promise<DesktopAppState> {
  await store.initialize();
  return applySessionThinkingLevel(store, sessionRef, thinkingLevel);
}

async function applySessionThinkingLevel(
  store: ComposerStore,
  sessionRef: SessionRef,
  thinkingLevel: string,
): Promise<DesktopAppState> {
  const key = sessionKey(sessionRef);
  await changeSessionThinking(store, sessionRef, thinkingLevel);
  return finishSessionChange(store, sessionRef, key, `Thinking set to ${thinkingLevel}`);
}

/**
 * Changes the effort to the user's pick, or without one to Default, and returns the level now
 * shown. The driver ends a thread's calls in order, so the last one it accepts is recorded last.
 */
async function changeSessionThinking(
  store: ComposerStore,
  sessionRef: SessionRef,
  pick: string | undefined,
): Promise<string> {
  const level = pick ?? store.threadDefault(sessionRef).thinkingLevel;
  const key = sessionKey(sessionRef);
  const asked = { effort: pick };
  askedEfforts.set(key, asked);
  let set: string;
  try {
    set = await store.driver.setSessionThinkingLevel(sessionRef, level);
  } finally {
    if (askedEfforts.get(key) === asked) askedEfforts.delete(key);
  }
  store.recordPick(sessionRef, "effort", pick);
  const shown = pick ?? set;
  syncSessionConfig(store, key, { thinkingLevel: shown });
  return shown;
}

async function cancelCurrentRun(
  store: ComposerStore,
  sessionRef: SessionRef | undefined,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!sessionRef) {
    return store.emit();
  }

  try {
    // A tool waiting on a question would keep the run alive, so Stop answers it with "no". The
    // abort goes out first, so the closed question cannot start another model request.
    const cancelled = store.driver.cancelCurrentRun(sessionRef);
    await Promise.all([cancelled, store.closeQuestionsForStop(sessionRef)]);
    // Stop cleared the queue, so no start will follow: the edit's text is the user's to send.
    const key = sessionKey(sessionRef);
    if (!store.conversationState.endedComposerEditsBySession.get(key)?.overtaken) {
      store.conversationState.endedComposerEditsBySession.delete(key);
    }
    // The queued message-end event owns this clear, so a delayed host event queue
    // can still associate the partial live row with its persisted Pi entry.
    store.conversationState.sessionErrorsBySession.delete(sessionKey(sessionRef));
    store.clearConversationError();
    store.schedulePersistUiState();
    return store.emit();
  } catch (error) {
    return store.withSessionError(sessionRef, error);
  }
}

/* ── Internal helpers ───────────────────────────────────── */

const CARD_CLOSED_ERROR =
  "This question was closed before your answer reached it. Your message was not sent.";
const ARCHIVED_THREAD_ERROR = "The target thread is archived.";

const SLASH_COMMAND_BEFORE_READY_ERROR = "pi is not ready yet. Send the command again once it is.";

export const SHELL_FROM_AGENT_ERROR =
  "A message that starts with ! runs as a shell command, so only the person typing in the composer can send one. Start the message with other text.";

async function deliverBackgroundInstruction(
  store: ComposerStore,
  sessionRef: SessionRef,
  text: string,
  options: {
    readonly rollbackOnError?: boolean;
    readonly alwaysQueue?: boolean;
    readonly threadMessage?: ThreadMessageDetails;
    readonly startedBy?: "agent" | "schedule" | "user";
    readonly onHeld?: () => void;
    /** Checked after the thread is ready, right before the message is sent or queued. */
    readonly stillWanted?: () => boolean;
  } = {},
): Promise<string | undefined> {
  const instruction = text.trim();
  if (!instruction) {
    throw new Error("The instruction is empty.");
  }
  if (shellDraftMode(instruction) !== undefined) throw new Error(SHELL_FROM_AGENT_ERROR);
  await store.ensureSessionReady(sessionRef);
  let session = store.sessionFromState(sessionRef);
  if (!session) {
    throw new Error(`Unknown session: ${sessionRef.workspaceId}:${sessionRef.sessionId}`);
  }
  if (session.archivedAt) {
    throw new Error(ARCHIVED_THREAD_ERROR);
  }
  const startedBy = options.startedBy ?? "agent";
  let passedTurnGate = false;
  // A paused tree starts nothing before Resume: the message waits in the thread's queue.
  // A card shown again holds every message behind it, as a paused tree does.
  let queueOnly =
    options.alwaysQueue === true ||
    store.isThreadPaused(sessionRef) ||
    store.isStoppedForBilling(sessionRef) ||
    store.hasRestoredCard(sessionRef);
  if (session.status !== "running" && !queueOnly && startedBy !== "user") {
    try {
      await store.passTurnGate(sessionRef, startedBy, options.onHeld);
      passedTurnGate = true;
      session = store.sessionFromState(sessionRef) ?? session;
    } catch (error) {
      if (!isTurnStartPaused(error)) throw error;
      queueOnly = true;
    }
  }
  if (options.stillWanted && !options.stillWanted()) {
    if (passedTurnGate) store.releaseTurn(sessionRef);
    return undefined;
  }

  store.recordUserMessageRecency(sessionRef);

  if (session.status === "running" || queueOnly) {
    await serializeQueueWrite(store, sessionRef, async () => {
      const nextMessage = buildQueuedComposerMessage({
        text: instruction,
        attachments: [],
        mode: options.threadMessage ? "steer" : "followUp",
        ...(options.threadMessage ? { threadMessage: options.threadMessage } : {}),
      });
      const nextQueuedMessages = [...store.getQueuedComposerMessages(sessionRef), nextMessage];
      store.noteQueuedTurn(nextMessage.id, startedBy);
      try {
        await store.driver.replaceQueuedMessages(
          sessionRef,
          toSessionQueuedMessages(nextQueuedMessages),
        );
      } catch (error) {
        if (passedTurnGate) store.releaseTurn(sessionRef);
        throw error;
      }
    });
    // The message is queued, so a failed refresh must not make the caller send it again.
    try {
      await store.refreshState({
        clearLastError: true,
        markSelectedSessionViewed: false,
      });
    } catch (error) {
      console.error("[composer] refresh after a queued message failed", error);
    }
    return undefined;
  }

  const key = sessionKey(sessionRef);
  if (options.threadMessage) {
    // The driver records it as a thread message and the transcript shows it from there, so
    // there is no optimistic user row to add or roll back.
    store.conversationState.sessionErrorsBySession.delete(key);
    try {
      await store.driver.sendUserMessage(sessionRef, {
        text: instruction,
        attachments: [],
        threadMessage: options.threadMessage,
      });
    } catch (error) {
      if (passedTurnGate) store.releaseTurn(sessionRef);
      throw error;
    }
    return undefined;
  }
  const optimisticMessageId = appendUserMessage(
    store.conversationState.transcriptCache,
    sessionRef,
    instruction,
  );
  store.publishSelectedTranscriptFor(sessionRef);
  store.conversationState.sessionErrorsBySession.delete(key);
  try {
    await store.driver.sendUserMessage(sessionRef, {
      text: instruction,
      attachments: [],
    });
  } catch (error) {
    if (passedTurnGate) store.releaseTurn(sessionRef);
    // A caller that reports the failure and may retry must not leave an undelivered row.
    // A scheduled run keeps it, labelled with the run's error.
    if (!options.rollbackOnError) throw error;
    const transcript = store.conversationState.transcriptCache.get(key) ?? [];
    store.conversationState.transcriptCache.set(
      key,
      transcript.filter((message) => message.id !== optimisticMessageId),
    );
    store.publishSelectedTranscriptFor(sessionRef);
    throw error;
  }
  return optimisticMessageId;
}

/**
 * The sent text handed back, after what the draft holds now: text typed since, or queued messages
 * a lost process handed back.
 */
function textAfterDraft(store: ComposerStore, key: string, sent: string): string {
  const current = store.conversationState.composerDraftsBySession.get(key) ?? "";
  return current.trim() === "" || current.trim() === sent.trim() ? sent : `${current}\n\n${sent}`;
}

function forgetSentDraft(store: ComposerStore, key: string, sent: string): void {
  const drafts = store.conversationState.composerDraftsBySession;
  if (drafts.get(key)?.trim() === sent.trim()) drafts.delete(key);
}

/** Empties the draft a command was sent from, and leaves text typed since. */
function clearSentDraft(store: ComposerStore, sessionRef: SessionRef, sent: string): void {
  const draft = store.conversationState.composerDraftsBySession.get(sessionKey(sessionRef)) ?? "";
  if (draft.trim() === sent.trim()) store.setComposerDraftForSession(sessionRef, "", "command");
}

async function sendMessageToSession(
  store: ComposerStore,
  sessionRef: SessionRef,
  text: string,
  attachments: readonly ComposerAttachment[],
  options: {
    readonly rollbackOptimisticMessageOnError?: boolean;
    /** Set only for the user's own composer submit. */
    readonly restoresArchived?: boolean;
    /** Called when the draft was taken out of the composer for this send. */
    readonly onDraftCleared?: () => Promise<void> | undefined;
    /** The text is not from the composer, so its draft and attachments stay. */
    readonly keepsComposer?: boolean;
    /** The text is never run as a shell or extension command. */
    readonly literal?: boolean;
    readonly sentFrom?: "phone";
    readonly messageId?: string;
    /** Called once the message is handed to the driver, before the driver's answer. */
    readonly onDispatched?: () => void;
    /** Called once pi took the message. */
    readonly onAccepted?: () => void;
  } = {},
): Promise<void> {
  const key = sessionKey(sessionRef);
  const rollbackOptimisticMessageOnError = options.rollbackOptimisticMessageOnError ?? true;
  // A shell command is no chat message: the timeline shows its card instead, and the
  // attachments stay in the composer for the next message.
  const shell = options.literal !== true && parseShellCommand(text) !== undefined;
  if (!store.conversationState.loadedTranscriptKeys.has(key)) {
    await store.ensureSessionReady(sessionRef);
  }
  if (store.sessionFromState(sessionRef)?.archivedAt) {
    if (options.restoresArchived !== true) throw new Error(ARCHIVED_THREAD_ERROR);
    await store.driver.unarchiveSession(sessionRef);
  }
  store.recordUserMessageRecency(sessionRef);
  const optimisticMessageId = shell
    ? undefined
    : appendUserMessage(
        store.conversationState.transcriptCache,
        sessionRef,
        text,
        toTranscriptAttachments(attachments),
        options.sentFrom,
        options.messageId,
      );
  if (!shell) store.publishSelectedTranscriptFor(sessionRef);
  store.conversationState.sessionErrorsBySession.delete(key);
  let saved: Promise<void> | undefined;
  if (options.keepsComposer !== true) {
    forgetSentDraft(store, key, text);
    saved = options.onDraftCleared?.();
  }
  if (options.keepsComposer === true) {
    // The composer's attachments stay where they are.
  } else if (!shell) {
    takeFromComposer(store, key, attachments);
    await (saved ??
      store.persistComposerAttachments(
        key,
        store.conversationState.composerAttachmentsBySession.get(key) ?? [],
      ));
  } else if (
    attachments.length > 0 &&
    !store.conversationState.composerAttachmentsBySession.get(key)?.length
  ) {
    // Attachments from a new thread's surface go to the thread's composer.
    store.conversationState.composerAttachmentsBySession.set(
      key,
      cloneComposerAttachments(attachments),
    );
    await store.persistComposerAttachments(key, attachments);
  }
  try {
    const sending = store.driver.sendUserMessage(
      sessionRef,
      {
        text,
        attachments: shell ? [] : toSessionAttachments(attachments),
        ...(options.restoresArchived === true ? { restoresArchived: true } : {}),
        ...(options.literal === true ? { literal: true } : {}),
        ...(options.sentFrom ? { sentFrom: options.sentFrom } : {}),
        ...(options.messageId && !shell ? { messageId: options.messageId } : {}),
      },
      options.onAccepted ? { onAccepted: options.onAccepted } : undefined,
    );
    options.onDispatched?.();
    await sending;
  } catch (error) {
    if (rollbackOptimisticMessageOnError && optimisticMessageId) {
      const transcript = store.conversationState.transcriptCache.get(key) ?? [];
      store.conversationState.transcriptCache.set(
        key,
        transcript.filter((message) => message.id !== optimisticMessageId),
      );
      store.publishSelectedTranscriptFor(sessionRef);
    }
    throw error;
  }
}

function buildQueuedComposerMessage(options: {
  readonly text: string;
  readonly attachments: readonly ComposerAttachment[];
  readonly mode: "steer" | "followUp";
  readonly threadMessage?: ThreadMessageDetails;
  readonly literal?: boolean;
  readonly sentFrom?: "phone";
  readonly existing?: QueuedComposerMessage;
  readonly id?: string;
}): QueuedComposerMessage {
  const timestamp = new Date().toISOString();
  return {
    id: options.existing?.id ?? options.id ?? randomUUID(),
    text: options.text,
    mode: options.mode,
    attachments: cloneComposerAttachments(options.attachments),
    ...(options.threadMessage ? { threadMessage: options.threadMessage } : {}),
    ...(options.literal ? { literal: true } : {}),
    ...(options.sentFrom ? { sentFrom: options.sentFrom } : {}),
    createdAt: options.existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
}

function replaceQueuedComposerMessage(
  messages: readonly QueuedComposerMessage[],
  messageId: string,
  replacement: QueuedComposerMessage,
): QueuedComposerMessage[] {
  return messages.map((message) => (message.id === messageId ? replacement : message));
}

function removeOptimisticQueuedUserMessage(
  store: ComposerStore,
  sessionRef: SessionRef,
  messageId: string,
): void {
  const key = sessionKey(sessionRef);
  const transcript = store.conversationState.transcriptCache.get(key) ?? [];
  store.conversationState.transcriptCache.set(
    key,
    transcript.filter((message) => message.id !== messageId),
  );
  store.publishSelectedTranscriptFor(sessionRef);
}

/** Eagerly merge config fields so finishSessionChange sees them before the async sessionUpdated event arrives. */
function syncSessionConfig(store: ComposerStore, key: string, patch: Partial<SessionConfig>): void {
  const current = store.conversationState.sessionConfigBySession.get(key) ?? {};
  store.conversationState.sessionConfigBySession.set(key, { ...current, ...patch });
}

async function runComposerCommand(
  store: ComposerStore,
  sessionRef: SessionRef,
  commandText: string,
  draftText: string,
  attempt: SendAttempt,
  editedMessageId: string | undefined,
): Promise<DesktopAppState | undefined> {
  const parsed = parseComposerCommand(commandText);
  if (!parsed) {
    const message = incompleteComposerCommandMessage(commandText);
    if (message) {
      // A refused command hands its text back, like any failed send.
      store.setComposerDraftForSession(sessionRef, draftText, "command");
      attempt.failed(message);
      return store.withSessionError(sessionRef, message);
    }
    return undefined;
  }

  const key = sessionKey(sessionRef);

  if (parsed.type === "model") {
    const label = await changeSessionModel(
      store,
      sessionRef,
      { provider: parsed.provider, modelId: parsed.modelId },
      undefined,
    );
    return finishComposerCommand(
      store,
      sessionRef,
      key,
      editedMessageId,
      draftText,
      `Model set to ${label}`,
    );
  }

  if (parsed.type === "thinking") {
    await changeSessionThinking(store, sessionRef, parsed.thinkingLevel);
    return finishComposerCommand(
      store,
      sessionRef,
      key,
      editedMessageId,
      draftText,
      `Thinking set to ${parsed.thinkingLevel}`,
    );
  }

  if (parsed.type === "status") {
    return finishComposerCommand(
      store,
      sessionRef,
      key,
      editedMessageId,
      draftText,
      formatSessionConfigStatus(
        store.conversationState.sessionConfigBySession.get(key),
        store.runtimeForWorkspace(sessionRef.workspaceId),
      ),
    );
  }

  if (parsed.type === "session") {
    const session = store.describeSession(sessionRef);
    const parts = [
      `Session ${session?.title ?? sessionRef.sessionId}`,
      `ID ${sessionRef.sessionId}`,
      session ? `Workspace ${session.workspaceName}` : undefined,
      session ? `Status ${session.status}` : undefined,
    ].filter(Boolean);
    return finishComposerCommand(
      store,
      sessionRef,
      key,
      editedMessageId,
      draftText,
      parts.join(" · "),
    );
  }

  if (parsed.type === "name") {
    store.clearPendingAutoTitle(sessionRef);
    await store.driver.renameSession(sessionRef, parsed.title);
    return finishComposerCommand(
      store,
      sessionRef,
      key,
      editedMessageId,
      draftText,
      `Session renamed to ${parsed.title}`,
      {
        sessionTitle: parsed.title,
      },
    );
  }

  if (parsed.type === "compact") {
    await store.driver.compactSession(sessionRef, parsed.customInstructions);
    await store.reloadTranscriptFromDriver(sessionRef);
    return finishComposerCommand(
      store,
      sessionRef,
      key,
      editedMessageId,
      draftText,
      "Compacted session context",
    );
  }

  if (parsed.type === "reload") {
    store.clearExtensionUiForSession(sessionRef);
    await store.driver.reloadSession(sessionRef);
    await store.refreshSessionCommandsFor(sessionRef);
    return finishComposerCommand(
      store,
      sessionRef,
      key,
      editedMessageId,
      draftText,
      "Reloaded session resources",
    );
  }

  store.setComposerDraftForSession(sessionRef, draftText, "command");
  const unsupported = `Unsupported slash command: ${commandText}`;
  attempt.failed(unsupported);
  return store.withSessionError(sessionRef, unsupported);
}

function appendLocalActivity(store: ComposerStore, sessionRef: SessionRef, label: string): void {
  const key = sessionKey(sessionRef);
  const transcript = [...(store.conversationState.transcriptCache.get(key) ?? [])];
  transcript.push(makeActivityItem(label));
  store.conversationState.transcriptCache.set(key, transcript);
}

/**
 * A typed slash command ran: it consumed the command text, so clear the draft, then record the
 * change. Attachments stay for the next message, since a command is not a message.
 */
function finishComposerCommand(
  store: ComposerStore,
  sessionRef: SessionRef,
  key: string,
  editedMessageId: string | undefined,
  draftText: string,
  label: string,
  options: { readonly sessionTitle?: string } = {},
): DesktopAppState {
  // The edited message was delivered while the command ran: only the draft from before it is left.
  const ended =
    editedMessageId === undefined ? undefined : endedEditOf(store, sessionRef, editedMessageId);
  if (ended?.overtaken) store.setComposerDraftForSession(sessionRef, ended.restoreDraft, "command");
  else clearSentDraft(store, sessionRef, draftText);
  return finishSessionChange(store, sessionRef, key, label, options);
}

/** Record a session change in the transcript and sidebar without touching the composer. */
function finishSessionChange(
  store: ComposerStore,
  sessionRef: SessionRef,
  key: string,
  label: string,
  options: { readonly sessionTitle?: string } = {},
): DesktopAppState {
  appendLocalActivity(store, sessionRef, label);
  const transcript = store.conversationState.transcriptCache.get(key) ?? [];
  const preview = previewFromTranscript(transcript);
  store.applyLocalSessionUpdate(sessionRef, {
    ...(options.sessionTitle ? { title: options.sessionTitle } : {}),
    ...(preview ? { preview } : {}),
    config: store.conversationState.sessionConfigBySession.get(key),
  });
  store.schedulePersistUiState();
  const snapshot = store.emit();
  store.publishSelectedTranscriptFor(sessionRef);
  return snapshot;
}
