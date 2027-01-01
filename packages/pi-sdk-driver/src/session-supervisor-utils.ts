import { basename } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { messageIdOf } from "./compat/pi-message-id.js";
import { confirmTabs } from "./confirm-tabs.js";
import {
  SENT_FROM_CUSTOM_TYPE,
  DECISION_CUSTOM_TYPE,
  cardLinkOf,
  decisionTypeOf,
  THREAD_MESSAGE_CUSTOM_TYPE,
  readDecisionDetails,
  readThreadMessageDetails,
} from "@pi-gui/session-driver";
import {
  sessionEntryToContextMessages,
  type CustomEntry,
  type SessionEntry,
  type SessionInfo,
  type SessionManager,
} from "@earendil-works/pi-coding-agent";
import type {
  ExtensionAction,
  ExtensionCard,
  ExtensionCardRow,
  HostUiResponse,
  QuestionRecordOutcome,
  QuestionRecordQuestion,
  QuestionRecordSubtask,
  SessionAttachment,
  SessionConfig,
  SessionErrorInfo,
  SessionRef,
  SessionSnapshot,
  SessionStatus,
  SessionTranscriptAttachment,
  SessionTranscriptCard,
  SessionTranscriptMessage,
  SessionTranscriptCustomMessage,
  SessionTranscriptItem,
  SessionTranscriptPin,
  SessionTranscriptQuestion,
  SessionTranscriptShell,
  SessionRunOutcome,
  SessionUsageSnapshot,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import {
  EXTENSION_CARD_CUSTOM_TYPE,
  EXTENSION_PIN_CUSTOM_TYPE,
  QUESTION_RECORD_CUSTOM_TYPE,
  parseExtensionAction,
} from "@pi-gui/session-driver";
import type { SessionQueuedMessage } from "@pi-gui/session-driver/types";

const FILE_ATTACHMENT_BLOCK_START = "<pi-gui-file-attachments>";
const FILE_ATTACHMENT_BLOCK_END = "</pi-gui-file-attachments>";

export interface SnapshotSource {
  readonly ref: SessionRef;
  readonly workspace: WorkspaceRef;
  readonly title: string;
  readonly status: SessionStatus;
  readonly updatedAt: string;
  readonly archivedAt: string | undefined;
  readonly preview: string | undefined;
  readonly config: SessionConfig | undefined;
  readonly runningRunId: string | undefined;
  readonly queuedMessages: readonly SessionQueuedMessage[];
  readonly heldThreadMessages?: readonly SessionQueuedMessage[];
  readonly usage?: SessionUsageSnapshot | undefined;
  readonly session?:
    | {
        readonly messages: readonly unknown[];
        readonly sessionManager?: { getBranch(): readonly unknown[] };
      }
    | undefined;
  readonly stoppedReplyId?: string | undefined;
}

/**
 * How the newest assistant reply ended, from its stop reason, as a fact; callers decide
 * what it means. A user message newer than that reply makes it "incomplete": the reply
 * did not answer the latest input.
 */
export function lastRunOutcome(messages: readonly unknown[]): SessionRunOutcome | undefined {
  let unansweredUserMessage = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!isRecord(message)) continue;
    if (
      message.role === "user" ||
      (message.role === "custom" && message.customType === THREAD_MESSAGE_CUSTOM_TYPE)
    ) {
      unansweredUserMessage = true;
    }
    if (message.role !== "assistant") continue;
    if (unansweredUserMessage) return "incomplete";
    switch (message.stopReason) {
      case "stop":
        return "completed";
      case "aborted":
        return "stopped";
      case "error":
        return "failed";
      default:
        return "incomplete";
    }
  }
  return undefined;
}

/** The entry id of the newest assistant reply on a pi session branch. */
export function newestReplyEntryId(branch: readonly unknown[]): string | undefined {
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (
      isRecord(entry) &&
      entry.type === "message" &&
      isRecord(entry.message) &&
      entry.message.role === "assistant" &&
      typeof entry.id === "string"
    ) {
      return entry.id;
    }
  }
  return undefined;
}

/**
 * lastRunOutcome, plus pi's own report that the run was aborted (agent_settled `aborted`).
 * A Stop while an extension's agent_before_settle handler is pending leaves no aborted
 * reply, so the earlier normal reply would otherwise read as completed. `stoppedReplyId` is
 * the newest reply when that Stop settled; once a newer reply exists, or the branch moved,
 * the newest reply decides on its own.
 */
export function sessionRunOutcome(source: {
  readonly session: NonNullable<SnapshotSource["session"]>;
  readonly stoppedReplyId?: string | undefined;
}): SessionRunOutcome | undefined {
  const outcome = lastRunOutcome(source.session.messages);
  if (outcome !== "completed" || source.stoppedReplyId === undefined) return outcome;
  // Without the branch the mark cannot be ruled out, so it counts: an archive is refused.
  const branch = source.session.sessionManager?.getBranch();
  return !branch || newestReplyEntryId(branch) === source.stoppedReplyId ? "stopped" : outcome;
}

/** The `queuedMessages` field of a snapshot: copies, and absent when the queue is empty. */
export function snapshotQueuedMessages(messages: readonly SessionQueuedMessage[]): {
  queuedMessages?: SessionQueuedMessage[];
} {
  return messages.length > 0
    ? {
        queuedMessages: messages.map((message) => ({
          ...message,
          ...(message.attachments
            ? {
                attachments: message.attachments.map((attachment: SessionAttachment) => ({
                  ...attachment,
                })),
              }
            : {}),
        })),
      }
    : {};
}

interface SessionWithEntries {
  readonly sessionManager?: { getEntries?(): readonly unknown[] };
}

/** True once the session's entries hold the thread message with this id. */
export function sessionHasThreadMessage(
  session: SessionWithEntries | undefined,
  id: string,
): boolean {
  return (
    session?.sessionManager?.getEntries?.().some((entry) => {
      const custom = entry as { type?: string; customType?: string; details?: unknown };
      return (
        custom.type === "custom_message" &&
        custom.customType === THREAD_MESSAGE_CUSTOM_TYPE &&
        readThreadMessageDetails(custom.details)?.id === id
      );
    }) ?? false
  );
}

/** The held messages pi has not saved yet; all of them when there is no session. */
export function unsavedHeldThreadMessages(
  session: SessionWithEntries | undefined,
  held: readonly SessionQueuedMessage[],
): SessionQueuedMessage[] {
  if (!session) return [...held];
  return held.filter(
    (message) =>
      !message.threadMessage || !sessionHasThreadMessage(session, message.threadMessage.id),
  );
}

/** The `heldThreadMessages` field of a snapshot: copies, and absent when none are held. */
export function snapshotHeldThreadMessages(messages: readonly SessionQueuedMessage[] | undefined): {
  heldThreadMessages?: SessionQueuedMessage[];
} {
  const { queuedMessages } = snapshotQueuedMessages(messages ?? []);
  return queuedMessages ? { heldThreadMessages: queuedMessages } : {};
}

export function buildSnapshot(source: SnapshotSource): SessionSnapshot {
  const outcome = source.session
    ? sessionRunOutcome({ session: source.session, stoppedReplyId: source.stoppedReplyId })
    : undefined;
  return {
    ref: { ...source.ref },
    workspace: { ...source.workspace },
    title: source.title.trim() || deriveWorkspaceTitle(source.workspace),
    status: source.status,
    updatedAt: source.updatedAt,
    ...(source.archivedAt !== undefined ? { archivedAt: source.archivedAt } : {}),
    ...(source.preview !== undefined ? { preview: source.preview } : {}),
    ...(source.config ? { config: source.config } : {}),
    ...(source.runningRunId !== undefined ? { runningRunId: source.runningRunId } : {}),
    ...(source.usage ? { usage: source.usage } : {}),
    ...(outcome ? { lastRunOutcome: outcome } : {}),
    ...snapshotQueuedMessages(source.queuedMessages),
    ...snapshotHeldThreadMessages(
      unsavedHeldThreadMessages(
        source.session as unknown as SessionWithEntries | undefined,
        source.heldThreadMessages ?? [],
      ),
    ),
  };
}

export function deriveSessionConfig(sessionManager: {
  buildSessionContext(): {
    thinkingLevel: string;
    model: { provider: string; modelId: string } | null;
  };
}): SessionConfig | undefined {
  const context = sessionManager.buildSessionContext();
  const config: SessionConfig = {
    ...(context.model ? { provider: context.model.provider, modelId: context.model.modelId } : {}),
    ...(context.thinkingLevel && context.thinkingLevel !== "off"
      ? { thinkingLevel: context.thinkingLevel }
      : {}),
  };
  return Object.keys(config).length > 0 ? config : undefined;
}

/**
 * Whether an agent event's driver events should be persisted to the catalog
 * before they are emitted.
 *
 * Streaming partials (`message_update`) only mutate in-memory preview state, so
 * persisting on each one bought nothing and cost an atomic catalog write -- full
 * re-read, re-serialize, fsync, rename, directory fsync -- per token, all
 * serialized on the catalog's single mutation queue. Any other session
 * operation that writes the catalog (most visibly createSession) then waited out
 * the whole delta backlog.
 *
 * Crash-recovery state stays current to the last message boundary:
 * `message_start`/`message_end`, `tool_execution_*`, `agent_end` and every other
 * snapshot-producing event still persist. The one observable trade-off is that
 * the catalog's `previewSnippet` no longer refreshes per token; it catches up at
 * the next discrete event.
 */
export function shouldPersistSnapshotForAgentEvent(eventType: string): boolean {
  return eventType !== "message_update";
}

export function workspaceToRef(workspace: {
  workspaceId: string;
  path: string;
  displayName: string;
}): WorkspaceRef {
  return {
    workspaceId: workspace.workspaceId,
    path: workspace.path,
    displayName: workspace.displayName,
  };
}

export function deriveWorkspaceTitle(workspace: WorkspaceRef): string {
  return workspace.displayName?.trim() || basename(workspace.path) || workspace.path;
}

export function createWorkspaceRef(path: string, displayName?: string): WorkspaceRef {
  return {
    workspaceId: path,
    path,
    ...(displayName ? { displayName } : {}),
  };
}

export function titleFromSessionInfo(info: SessionInfo): string {
  const preferred = info.name?.trim();
  if (preferred) {
    return preferred;
  }

  const firstMessage = truncate(info.firstMessage, 72);
  if (firstMessage) {
    return firstMessage;
  }

  return basename(info.cwd || info.path);
}

export function previewFromSessionInfo(info: SessionInfo): string | undefined {
  const text = truncate(info.firstMessage || info.allMessagesText, 140);
  return text || undefined;
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** A custom message its extension sent with `display: false`: model context only. */
export function isHiddenCustomMessage(message: unknown): boolean {
  return isRecord(message) && message.role === "custom" && message.display !== true;
}

export function extractPreview(message: unknown): string | undefined {
  if (!isRecord(message) || isHiddenCustomMessage(message)) {
    return undefined;
  }

  const text = messageText(message);
  if (text) {
    return truncate(text);
  }

  if (typeof message.stopReason === "string" && typeof message.errorMessage === "string") {
    return truncate(message.errorMessage);
  }

  return undefined;
}

export type RunOutcome =
  | { readonly status: "completed" }
  | { readonly status: "cancelled" }
  | { readonly status: "failed"; readonly error: SessionErrorInfo };

export function determineRunOutcome(
  messages: readonly unknown[],
  cancellationRequested = false,
): RunOutcome {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!isRecord(message) || message.role !== "assistant") continue;
    const stopReason = typeof message.stopReason === "string" ? message.stopReason : undefined;
    if (stopReason === "aborted" && cancellationRequested) {
      return { status: "cancelled" };
    }
    if (stopReason === "error" || stopReason === "aborted") {
      const messageText =
        typeof message.errorMessage === "string" && message.errorMessage.trim().length > 0
          ? message.errorMessage
          : stopReason === "aborted"
            ? "Run aborted"
            : "Run failed";
      return { status: "failed", error: { message: messageText, code: stopReason.toUpperCase() } };
    }
    break;
  }
  return { status: "completed" };
}

export function toSessionErrorInfo(error: unknown, code: string): SessionErrorInfo {
  if (error instanceof Error) {
    return {
      message: error.message,
      code,
      details: {
        name: error.name,
        stack: error.stack,
      },
    };
  }

  return {
    message: typeof error === "string" ? error : "Unknown error",
    code,
    details: error,
  };
}

export function truncate(value: string, limit = 140): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  return `${normalized.slice(0, limit - 1)}…`;
}

export function injectFileAttachmentPreamble(
  text: string,
  attachments: readonly SessionAttachment[] | undefined,
): string {
  const files =
    attachments?.filter(
      (attachment): attachment is Extract<SessionAttachment, { readonly kind: "file" }> =>
        attachment.kind === "file",
    ) ?? [];
  if (files.length === 0) {
    return text;
  }

  const payload = JSON.stringify({
    version: 1,
    files: files.map((attachment) => ({
      kind: "file" as const,
      name: attachment.name,
      mimeType: attachment.mimeType,
      fsPath: attachment.fsPath,
      ...(attachment.sizeBytes !== undefined ? { sizeBytes: attachment.sizeBytes } : {}),
    })),
  });
  const block = `${FILE_ATTACHMENT_BLOCK_START}${payload}${FILE_ATTACHMENT_BLOCK_END}`;
  return text ? `${block}\n${text}` : block;
}

/** One thing the transcript draws: a context message, or a custom entry pi itself projects to nothing. */
type DisplaySource =
  | { readonly kind: "message"; readonly message: unknown }
  | {
      readonly kind: "card";
      readonly item: SessionTranscriptCard | SessionTranscriptCustomMessage;
    }
  | { readonly kind: "question"; readonly entry: CustomEntry };

const agentMark = (value: { readonly byAgent?: unknown }) =>
  value.byAgent === true ? { byAgent: true as const } : {};

const typedMark = (value: { readonly note?: string; readonly replied?: true }) =>
  value.replied || value.note ? { typed: true as const } : {};

const userMark = (value: { readonly byUser?: unknown }) =>
  value.byUser === true ? { byUser: true as const } : {};

/** How a question ended, from the response the host sent. */
export function questionOutcome(response: HostUiResponse): QuestionRecordOutcome {
  if ("value" in response) {
    return {
      type: "picked",
      option: response.value,
      ...agentMark(response),
      ...typedMark(response),
    };
  }
  if ("confirmed" in response) {
    return {
      type: "picked",
      option: response.confirmed ? "Confirm" : "Cancel",
      ...typedMark(response),
      ...userMark(response),
    };
  }
  if (response.replied) return { type: "replied" };
  return { type: "closed", ...userMark(response) };
}

export function isQuestionRecordEntry(entry: { readonly type: string }): entry is CustomEntry {
  return (
    entry.type === "custom" &&
    (entry as Partial<CustomEntry>).customType === QUESTION_RECORD_CUSTOM_TYPE
  );
}

/** Rebuilds a saved question from its known fields only. */
export function parseQuestionRecordQuestion(value: unknown): QuestionRecordQuestion | undefined {
  if (!isRecord(value) || typeof value.title !== "string") return undefined;
  if (value.kind === "select") {
    const { options } = value;
    return Array.isArray(options) && options.every((option) => typeof option === "string")
      ? {
          kind: "select",
          title: value.title,
          options: [...(options as string[])],
          ...(value.askUser === true ? { askUser: true as const } : {}),
          ...decisionTypeOf(value.decisionType),
          ...cardLinkOf(value),
        }
      : undefined;
  }
  if (value.kind === "confirm" && typeof value.message === "string") {
    const tabs = confirmTabs({ tabs: value.tabs });
    return {
      kind: "confirm",
      title: value.title,
      message: value.message,
      ...(tabs ? { tabs } : {}),
      ...decisionTypeOf(value.decisionType),
    };
  }
  return undefined;
}

function parseQuestionRecordSubtask(value: unknown): QuestionRecordSubtask | undefined {
  if (!isRecord(value)) return undefined;
  const { taskId, title } = value;
  return typeof taskId === "string" && taskId && typeof title === "string" && title
    ? { taskId, title }
    : undefined;
}

function parseQuestionRecordOutcome(value: unknown): QuestionRecordOutcome | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type === "picked") {
    return typeof value.option === "string"
      ? {
          type: "picked",
          option: value.option,
          ...agentMark(value),
          ...(value.typed === true ? { typed: true as const } : {}),
          ...userMark(value),
        }
      : undefined;
  }
  if (value.type === "closed") return { type: "closed", ...userMark(value) };
  return value.type === "replied" ? { type: "replied" } : undefined;
}

/** One half of a question's record: the question when it was asked, the outcome when it closed. */
export function parseQuestionRecord(entry: { readonly type: string }) {
  if (!isQuestionRecordEntry(entry) || !isRecord(entry.data)) return undefined;
  const { requestId } = entry.data;
  if (typeof requestId !== "string") return undefined;
  return {
    requestId,
    question: parseQuestionRecordQuestion(entry.data.question),
    outcome: parseQuestionRecordOutcome(entry.data.outcome),
  };
}

/** The text of a successful `answer_user` result. */
export function userAnswerText(message: unknown): string | undefined {
  if (
    !isRecord(message) ||
    message.role !== "toolResult" ||
    message.toolName !== "answer_user" ||
    message.isError
  )
    return undefined;
  const { details } = message;
  return isRecord(details) && typeof details.answer === "string" ? details.answer : undefined;
}

/** The agent's answer to a card reply, drawn as its normal message in place of the tool row. */
export function userAnswerItem(
  callId: string,
  output: unknown,
  createdAt: string,
): SessionTranscriptMessage | undefined {
  const details = isRecord(output) ? output.details : undefined;
  if (!isRecord(details) || typeof details.answer !== "string") return undefined;
  return { kind: "message", role: "assistant", id: callId, text: details.answer, createdAt };
}

export function transcriptFromMessages(
  messages: readonly unknown[],
  fallbackTimestamp = nowIso(),
): SessionTranscriptItem[] {
  return transcriptFromSources(
    messages.map((message) => ({ kind: "message", message })),
    fallbackTimestamp,
  );
}

/**
 * The visible transcript of the session's active branch, including extension cards, then the
 * branch's pins. Pins read the whole branch, so a compaction never unpins one.
 */
export function transcriptFromSession(
  sessionManager: Pick<SessionManager, "buildContextEntries" | "getBranch">,
  fallbackTimestamp = nowIso(),
  openQuestionIds: ReadonlySet<string> = new Set(),
): SessionTranscriptItem[] {
  const transcript = transcriptFromSources(
    displaySourcesFromSession(sessionManager),
    fallbackTimestamp,
  );
  // A question with no recorded outcome that is not open ended without one (the app quit).
  for (const [index, item] of transcript.entries()) {
    if (item.kind === "question" && !item.outcome && !openQuestionIds.has(item.requestId)) {
      transcript[index] = { ...item, outcome: { type: "closed" } };
    }
  }
  const branch = sessionManager.getBranch();
  const phoneMessageIds = phoneMessageIdsFromBranch(branch);
  const marked =
    phoneMessageIds.size === 0
      ? transcript
      : transcript.map((item) =>
          item.kind === "message" &&
          item.role === "user" &&
          item.sourceMessageId !== undefined &&
          phoneMessageIds.has(item.sourceMessageId)
            ? { ...item, sentFrom: "phone" as const }
            : item,
        );
  return [...marked, ...pinsFromBranch(branch)];
}

/** Entries whose parent is a "sent from phone" mark: the user messages the phone sent. */
function phoneMessageIdsFromBranch(
  branch: ReturnType<SessionManager["getBranch"]>,
): ReadonlySet<string> {
  const marks = new Set(
    branch.flatMap((entry) =>
      entry.type === "custom" && entry.customType === SENT_FROM_CUSTOM_TYPE ? [entry.id] : [],
    ),
  );
  return new Set(
    branch.flatMap((entry) =>
      entry.parentId !== null && marks.has(entry.parentId) ? [entry.id] : [],
    ),
  );
}

function transcriptFromSources(
  sources: readonly DisplaySource[],
  fallbackTimestamp: string,
): SessionTranscriptItem[] {
  const transcript: SessionTranscriptItem[] = [];
  const toolIndexByCallId = new Map<string, number>();
  const cardIndexById = new Map<string, number>();
  const questionIndexByRequestId = new Map<string, number>();

  for (const [index, source] of sources.entries()) {
    if (source.kind === "question") {
      const { entry } = source;
      const data: unknown = entry.data;
      if (!isRecord(data) || typeof data.requestId !== "string" || !data.requestId) continue;
      const existing = questionIndexByRequestId.get(data.requestId);
      if (existing === undefined) {
        const question = parseQuestionRecordQuestion(data.question);
        if (!question) continue;
        const outcome = parseQuestionRecordOutcome(data.outcome);
        const subtask = parseQuestionRecordSubtask(data.subtask);
        const from = typeof data.from === "string" && data.from ? data.from : undefined;
        questionIndexByRequestId.set(data.requestId, transcript.length);
        const item: SessionTranscriptQuestion = {
          kind: "question",
          id: `question:${data.requestId}`,
          requestId: data.requestId,
          createdAt: entry.timestamp || fallbackTimestamp,
          question,
          ...(subtask ? { subtask } : {}),
          ...(from ? { from } : {}),
          ...(outcome ? { outcome } : {}),
        };
        transcript.push(item);
      } else {
        const outcome = parseQuestionRecordOutcome(data.outcome);
        if (outcome) {
          const item = transcript[existing] as SessionTranscriptQuestion;
          transcript[existing] = { ...item, outcome };
        }
      }
      continue;
    }
    if (source.kind === "card") {
      const { item } = source;
      // A keyed card (or a pin's error row) stays where it first appeared and shows its latest write.
      const existing = cardIndexById.get(item.id);
      if (existing === undefined) {
        cardIndexById.set(item.id, transcript.length);
        transcript.push(item);
      } else {
        transcript[existing] = item;
      }
      continue;
    }
    const { message } = source;
    if (!isRecord(message)) {
      continue;
    }

    const role = message.role;
    const createdAt = messageCreatedAt(message, fallbackTimestamp);

    if (role === "toolResult") {
      applyToolResult(transcript, toolIndexByCallId, message, createdAt);
      continue;
    }

    if (role === "bashExecution") {
      const item = shellTranscriptItem(
        message,
        typeof message.id === "string" ? message.id : `shell-${index}`,
        createdAt,
      );
      if (item) transcript.push(item);
      continue;
    }

    if (role === "custom") {
      const item = customMessageTranscriptItem(
        message,
        typeof message.id === "string" ? message.id : `custom-${index}`,
        createdAt,
      );
      if (item) transcript.push(item);
      continue;
    }

    if (
      role !== "user" &&
      role !== "assistant" &&
      role !== "branchSummary" &&
      role !== "compactionSummary"
    ) {
      continue;
    }

    const text = messageText(message);
    const attachments = messageAttachments(message);
    const messageId = messageIdOf(message);
    if (text || attachments.length > 0) {
      transcript.push({
        kind: "message",
        id: typeof message.id === "string" ? message.id : `${role}-${index}`,
        ...(typeof message.id === "string" ? { sourceMessageId: message.id } : {}),
        role,
        text,
        ...(role === "user" && messageId !== undefined ? { messageId } : {}),
        ...(attachments.length > 0 ? { attachments } : {}),
        createdAt,
      });
    }

    if (role === "assistant") {
      appendToolCalls(transcript, toolIndexByCallId, message, createdAt);
    }
  }

  return transcript;
}

/** A recorded `!` or `!!` command (pi's `bashExecution` message), as the timeline draws it. */
export function shellTranscriptItem(
  message: Record<string, unknown>,
  id: string,
  createdAt: string,
): SessionTranscriptShell | undefined {
  if (message.role !== "bashExecution" || typeof message.command !== "string") return undefined;
  return {
    kind: "shell",
    id,
    sourceMessageId: id,
    createdAt,
    command: message.command,
    output: typeof message.output === "string" ? message.output : "",
    ...(typeof message.exitCode === "number" ? { exitCode: message.exitCode } : {}),
    cancelled: message.cancelled === true,
    truncated: message.truncated === true,
    excludeFromContext: message.excludeFromContext === true,
    status: "done",
    ...(typeof message.fullOutputPath === "string"
      ? { fullOutputPath: message.fullOutputPath }
      : {}),
  };
}

/**
 * Terminal pi draws a custom message only when its sender set `display: true`, as the
 * customType over the markdown text; hidden ones only feed the model.
 */
export function customMessageTranscriptItem(
  message: Record<string, unknown>,
  id: string,
  createdAt: string,
): SessionTranscriptCustomMessage | undefined {
  if (message.role !== "custom" || message.display !== true) return undefined;
  const text = messageText(message);
  if (!text) return undefined;
  const threadMessage =
    message.customType === THREAD_MESSAGE_CUSTOM_TYPE
      ? readThreadMessageDetails(message.details)
      : undefined;
  const decision =
    message.customType === DECISION_CUSTOM_TYPE ? readDecisionDetails(message.details) : undefined;
  const toolCallId =
    message.customType === DECISION_CUSTOM_TYPE || message.customType === "workflow-answer"
      ? (message.details as { toolCallId?: unknown } | undefined)?.toolCallId
      : undefined;
  return {
    kind: "custom",
    id,
    createdAt,
    customType: typeof message.customType === "string" ? message.customType : "custom",
    text,
    ...(threadMessage ? { threadMessage } : {}),
    ...(decision ? { decision } : {}),
    ...(typeof toolCallId === "string" ? { toolCallId } : {}),
  };
}

/**
 * Keep the visible transcript independent from Pi's model-only context edits.
 * Pi still selects the active branch and compaction range; its public entry
 * projector supplies the original message and summary content for that range.
 */
export function displayMessagesFromSession(
  sessionManager: Pick<SessionManager, "buildContextEntries">,
) {
  return displaySourcesFromSession(sessionManager).flatMap((source) =>
    source.kind === "message" ? [source.message] : [],
  );
}

/**
 * The display messages plus extension cards in entry order. pi projects custom entries to no
 * messages, so cards are read from the entries directly.
 */
function displaySourcesFromSession(
  sessionManager: Pick<SessionManager, "buildContextEntries">,
): DisplaySource[] {
  return sessionManager.buildContextEntries().flatMap((entry, index): DisplaySource[] => {
    if (isExtensionCardEntry(entry)) {
      return [{ kind: "card", item: transcriptItemFromCardEntry(entry) }];
    }
    if (isQuestionRecordEntry(entry)) return [{ kind: "question", entry }];
    // A pin is drawn above the composer; only a malformed one leaves a row where it was written.
    if (isExtensionPinEntry(entry)) {
      const item = transcriptItemFromPinEntry(entry);
      return item.kind === "custom" ? [{ kind: "card", item }] : [];
    }
    // A retained range can contain older compactions. Only the latest one,
    // which Pi places first, contributes a summary (matching Pi's projection).
    if (entry.type === "compaction" && index > 0) return [];
    return sessionEntryToContextMessages(entry).map((message) => ({
      kind: "message",
      message: { ...message, id: entry.id },
    }));
  });
}

export function isExtensionCardEntry(entry: { readonly type: string }): entry is CustomEntry {
  return (
    entry.type === "custom" &&
    (entry as Partial<CustomEntry>).customType === EXTENSION_CARD_CUSTOM_TYPE
  );
}

export function isExtensionPinEntry(entry: { readonly type: string }): entry is CustomEntry {
  return (
    entry.type === "custom" &&
    (entry as Partial<CustomEntry>).customType === EXTENSION_PIN_CUSTOM_TYPE
  );
}

/**
 * Each pin's latest valid write on the branch, in first-write order. A pin written again after
 * it was removed counts as written anew. A malformed write leaves the pin as it was.
 */
export function pinsFromBranch(entries: readonly SessionEntry[]): SessionTranscriptPin[] {
  const pins = new Map<string, SessionTranscriptPin>();
  for (const entry of entries) {
    if (!isExtensionPinEntry(entry)) continue;
    const item = transcriptItemFromPinEntry(entry);
    if (item.kind !== "pin") continue;
    if (item.card && pins.get(item.id)?.card === null) pins.delete(item.id);
    pins.set(item.id, item);
  }
  return [...pins.values()];
}

/**
 * The only place a `pi-gui.pin` entry's data becomes a pin: the card fields with a required key,
 * or `{ key, remove: true }`. A malformed pin becomes a custom row saying what is wrong, one row
 * per key so a pin rewritten every step does not flood the transcript.
 */
export function transcriptItemFromPinEntry(
  entry: CustomEntry,
): SessionTranscriptPin | SessionTranscriptCustomMessage {
  const key = isRecord(entry.data) && isCardKey(entry.data.key) ? entry.data.key : undefined;
  const card = parseExtensionPin(entry.data, key);
  if (typeof card === "string") {
    return {
      id: key ? `pin-error:${key}` : entry.id,
      createdAt: entry.timestamp,
      kind: "custom",
      customType: EXTENSION_PIN_CUSTOM_TYPE,
      text: `This pinned card was not shown: ${card}.`,
    };
  }
  return { id: `pin:${key}`, createdAt: entry.timestamp, kind: "pin", card };
}

/**
 * The only place a `pi-gui.card` entry's data becomes a card. Unknown fields are ignored and
 * malformed rows or actions are skipped. A card without a title is not dropped silently: it
 * becomes a custom row saying what is wrong, so the extension author sees it.
 */
export function transcriptItemFromCardEntry(
  entry: CustomEntry,
): SessionTranscriptCard | SessionTranscriptCustomMessage {
  const card = parseExtensionCard(entry.data);
  if (typeof card === "string") {
    return {
      id: entry.id,
      createdAt: entry.timestamp,
      kind: "custom",
      customType: EXTENSION_CARD_CUSTOM_TYPE,
      text: `This card was not shown: ${card}.`,
    };
  }
  return {
    id: card.key ? `card:${card.key}` : entry.id,
    createdAt: entry.timestamp,
    kind: "card",
    card,
  };
}

/** Card keys: 1 to 64 letters, digits, dots, dashes, underscores or colons. */
const CARD_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;
/** More buttons than this on one card are dropped. */
const MAX_CARD_ACTIONS = 8;

function parseExtensionCard(data: unknown): ExtensionCard | string {
  if (!isRecord(data)) return "its data must be an object";
  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (!title) return "it needs a non-empty string `title`";
  if (data.key !== undefined && !isCardKey(data.key)) {
    return "its `key` must be 1 to 64 letters, digits, dots, dashes, underscores or colons";
  }
  const key = data.key as string | undefined;
  const subtitle = typeof data.subtitle === "string" ? data.subtitle.trim() : "";
  const tone =
    data.tone === "success" || data.tone === "warning" || data.tone === "error"
      ? data.tone
      : "neutral";
  const rows = Array.isArray(data.rows)
    ? data.rows.flatMap((row): ExtensionCardRow[] =>
        isRecord(row) && nonEmptyString(row.label) && isCardValue(row.value)
          ? [{ label: row.label, value: String(row.value) }]
          : [],
      )
    : [];
  const actions = Array.isArray(data.actions)
    ? data.actions
        .flatMap((action): ExtensionAction[] => {
          const parsed = parseExtensionAction(action);
          return parsed ? [parsed] : [];
        })
        .slice(0, MAX_CARD_ACTIONS)
    : [];
  return { ...(key ? { key } : {}), title, ...(subtitle ? { subtitle } : {}), tone, rows, actions };
}

/** A pin's card, null for `{ key, remove: true }`, or what is wrong with it. */
function parseExtensionPin(data: unknown, key: string | undefined): ExtensionCard | null | string {
  if (!key) {
    return "it needs a `key` of 1 to 64 letters, digits, dots, dashes, underscores or colons";
  }
  if (isRecord(data) && data.remove === true) return null;
  return parseExtensionCard(data);
}

function isCardKey(value: unknown): value is string {
  return typeof value === "string" && CARD_KEY_PATTERN.test(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isCardValue(value: unknown): value is string | number | boolean {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function messageCreatedAt(message: Record<string, unknown>, fallback: string): string {
  if (typeof message.createdAt === "string") {
    return message.createdAt;
  }
  if (typeof message.timestamp === "number" && Number.isFinite(message.timestamp)) {
    return new Date(message.timestamp).toISOString();
  }
  return fallback;
}

function appendToolCalls(
  transcript: SessionTranscriptItem[],
  toolIndexByCallId: Map<string, number>,
  message: Record<string, unknown>,
  createdAt: string,
): void {
  const { content } = message;
  if (!Array.isArray(content)) {
    return;
  }

  for (const part of content) {
    if (!isRecord(part) || part.type !== "toolCall" || typeof part.id !== "string") {
      continue;
    }
    toolIndexByCallId.set(part.id, transcript.length);
    transcript.push({
      kind: "tool",
      id: part.id,
      callId: part.id,
      toolName: typeof part.name === "string" ? part.name : "tool",
      status: "error",
      ...(part.arguments !== undefined ? { input: part.arguments } : {}),
      createdAt,
    });
  }
}

/** The part of a tool result Pi saves in the session: its content and details. */
export function persistedToolOutput(result: unknown): Record<string, unknown> {
  if (typeof result !== "object" || result === null) {
    return {};
  }
  const { content, details } = result as Record<string, unknown>;
  return {
    ...(content !== undefined ? { content } : {}),
    ...(details !== undefined ? { details } : {}),
  };
}

function applyToolResult(
  transcript: SessionTranscriptItem[],
  toolIndexByCallId: Map<string, number>,
  message: Record<string, unknown>,
  createdAt: string,
): void {
  const callId = typeof message.toolCallId === "string" ? message.toolCallId : undefined;
  if (!callId) {
    return;
  }

  const status = message.isError === true ? ("error" as const) : ("success" as const);
  const output = persistedToolOutput(message);
  const index = toolIndexByCallId.get(callId);
  const existing = index !== undefined ? transcript[index] : undefined;
  const answer =
    message.toolName === "answer_user" && status === "success"
      ? userAnswerItem(callId, output, createdAt)
      : undefined;
  if (answer && index !== undefined) {
    transcript[index] = answer;
    return;
  }
  if (index !== undefined && existing?.kind === "tool") {
    transcript[index] = { ...existing, status, output };
    return;
  }

  transcript.push({
    kind: "tool",
    id: callId,
    callId,
    toolName: typeof message.toolName === "string" ? message.toolName : "tool",
    status,
    output,
    createdAt,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function messageText(message: Record<string, unknown>): string {
  if (message.role === "branchSummary" || message.role === "compactionSummary") {
    return typeof message.summary === "string" ? message.summary.trim() : "";
  }

  const { content } = message;
  if (typeof content === "string") {
    return stripSerializedFileAttachments(content, message.role).text.trim();
  }

  if (Array.isArray(content)) {
    return content
      .map((part) =>
        isRecord(part) && part.type === "text" && typeof part.text === "string"
          ? stripSerializedFileAttachments(part.text, message.role).text
          : "",
      )
      .filter((text) => text.length > 0)
      .join("\n\n")
      .trim();
  }

  return "";
}

function messageAttachments(message: Record<string, unknown>) {
  const { content } = message;
  if (typeof content === "string") {
    return stripSerializedFileAttachments(content, message.role).attachments;
  }

  if (!Array.isArray(content)) {
    return [];
  }

  return content.flatMap((part) => {
    if (isRecord(part) && part.type === "text" && typeof part.text === "string") {
      return stripSerializedFileAttachments(part.text, message.role).attachments;
    }

    if (
      !isRecord(part) ||
      part.type !== "image" ||
      typeof part.data !== "string" ||
      typeof part.mimeType !== "string"
    ) {
      return [];
    }

    return [
      {
        kind: "image" as const,
        data: part.data,
        mimeType: part.mimeType,
        ...(typeof part.name === "string" ? { name: part.name } : {}),
      },
    ];
  });
}

function stripSerializedFileAttachments(
  text: string,
  role: unknown,
): { readonly text: string; readonly attachments: readonly SessionTranscriptAttachment[] } {
  if (role !== "user" || !text.startsWith(FILE_ATTACHMENT_BLOCK_START)) {
    return {
      text,
      attachments: [],
    };
  }

  const endIndex = text.indexOf(FILE_ATTACHMENT_BLOCK_END, FILE_ATTACHMENT_BLOCK_START.length);
  if (endIndex < 0) {
    return {
      text,
      attachments: [],
    };
  }

  const payload = text.slice(FILE_ATTACHMENT_BLOCK_START.length, endIndex);
  const remainder = text.slice(endIndex + FILE_ATTACHMENT_BLOCK_END.length).replace(/^\n+/, "");
  const attachments = parseSerializedFileAttachments(payload);
  if (attachments.length === 0) {
    return {
      text,
      attachments: [],
    };
  }

  return {
    text: remainder,
    attachments,
  };
}

function parseSerializedFileAttachments(payload: string): SessionTranscriptAttachment[] {
  try {
    const parsed = JSON.parse(payload) as {
      readonly version?: unknown;
      readonly files?: readonly unknown[];
    };
    if (parsed.version !== 1 || !Array.isArray(parsed.files)) {
      return [];
    }

    return parsed.files.flatMap((entry) => {
      if (
        !isRecord(entry) ||
        entry.kind !== "file" ||
        typeof entry.name !== "string" ||
        typeof entry.mimeType !== "string" ||
        typeof entry.fsPath !== "string"
      ) {
        return [];
      }

      return [
        {
          kind: "file" as const,
          name: entry.name,
          mimeType: entry.mimeType,
          fsPath: entry.fsPath,
          ...(typeof entry.sizeBytes === "number" ? { sizeBytes: entry.sizeBytes } : {}),
        },
      ];
    });
  } catch {
    return [];
  }
}

/**
 * Chain `work` after the current tail of a per-session serial event queue,
 * returning the new tail. Crucially the returned promise is *error-recovering*:
 * if `work` rejects it is reported via `onError` and swallowed, so the tail
 * resolves and later events still run. Chaining onto a rejected promise would
 * otherwise skip every future `.then`, freezing the session's event stream.
 */
export function chainRecoveringEventQueue(
  queue: Promise<void>,
  work: () => Promise<void>,
  onError: (error: unknown) => void,
): Promise<void> {
  return queue.then(work).catch(onError);
}

/**
 * Decide whether getTranscript should re-read the JSONL from disk instead of
 * serving the in-memory runtime view. We tail from disk only when the session
 * is idle (never mid-stream — the live runtime is authoritative while
 * generating) and the file has grown since we last reconciled it, which means
 * an external writer (e.g. `pi --continue`) appended turns the runtime never
 * saw. For a persisting idle session the file is a superset of memory, so the
 * disk read is safe. A missing baseline (first serve) does not trigger a tail:
 * the baseline is captured at bind time, matching the freshly-opened file.
 */
export function shouldTailFromDisk(input: {
  readonly isStreaming: boolean;
  readonly diskMtimeMs: number | undefined;
  readonly baselineMtimeMs: number | undefined;
}): boolean {
  // `diskMtimeMs` is undefined when there is no session file or the stat failed,
  // so it also covers the "no file" case; the caller passes undefined while
  // streaming too, but we guard isStreaming here to keep the rule explicit.
  if (input.isStreaming || input.diskMtimeMs === undefined || input.baselineMtimeMs === undefined) {
    return false;
  }
  return input.diskMtimeMs > input.baselineMtimeMs;
}

/**
 * Deduplicate concurrent async work by `key`. While a call for `key` is in
 * flight, later callers receive the same promise instead of starting a second
 * `factory` run, so exactly one result is produced. The entry is removed once
 * settled so the next call starts fresh.
 */
export function singleFlight<T>(
  inFlight: Map<string, Promise<T>>,
  key: string,
  factory: () => Promise<T>,
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) {
    return existing;
  }

  const promise = (async () => factory())().finally(() => {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  });
  inFlight.set(key, promise);
  return promise;
}

type BranchEntry = ReturnType<SessionManager["getBranch"]>[number];

/**
 * The marked questions, in transcript order, that no user message follows and that have no
 * outcome entry: the ones a card can be shown for again.
 */
export function restorableQuestionIds(
  branch: readonly BranchEntry[],
  requestIds: readonly string[],
): string[] {
  const answered = new Set<string>();
  const picked: string[] = [];
  let userMessageSeen = false;
  for (let index = branch.length - 1; index >= 0; index -= 1) {
    const entry = branch[index]!;
    if (entry.type === "message") {
      if ((entry.message as { role?: unknown }).role === "user") userMessageSeen = true;
      continue;
    }
    if (!isQuestionRecordEntry(entry)) continue;
    const data: unknown = entry.data;
    if (!isRecord(data) || typeof data.requestId !== "string") continue;
    if (data.outcome !== undefined) {
      answered.add(data.requestId);
      continue;
    }
    if (
      !userMessageSeen &&
      !answered.has(data.requestId) &&
      requestIds.includes(data.requestId) &&
      parseQuestionRecordQuestion(data.question)
    ) {
      picked.unshift(data.requestId);
    }
  }
  return picked;
}

/** The saved asked half of a question, rebuilt, or undefined when the branch has none. */
export function askedQuestionOf(
  branch: readonly BranchEntry[],
  requestId: string,
): QuestionRecordQuestion | undefined {
  for (const entry of branch) {
    if (!isQuestionRecordEntry(entry)) continue;
    const data: unknown = entry.data;
    if (isRecord(data) && data.requestId === requestId && data.question !== undefined) {
      return parseQuestionRecordQuestion(data.question);
    }
  }
  return undefined;
}

/** The parts that decide whether two cards are the same: kind, title, options, message and tabs. */
function normalQuestion(question: QuestionRecordQuestion): QuestionRecordQuestion | undefined {
  const parsed = parseQuestionRecordQuestion(JSON.parse(JSON.stringify(question)));
  if (!parsed) return undefined;
  const {
    decisionType: _type,
    askUser: _ask,
    aboutThread: _about,
    passOn: _pass,
    ...same
  } = parsed as QuestionRecordQuestion & {
    askUser?: true;
    aboutThread?: unknown;
    passOn?: unknown;
  };
  return same as QuestionRecordQuestion;
}

/**
 * The option a user picked on a card shown again that the same card, asked now, takes: the newest
 * such answer that no identical card was asked after. Each answer is taken by one card.
 */
export function restoredAnswerOption(
  branch: readonly BranchEntry[],
  question: QuestionRecordQuestion,
): { option: string; byAgent?: true } | undefined {
  const wanted = normalQuestion(question);
  if (!wanted) return undefined;
  const asked = new Map<string, QuestionRecordQuestion>();
  const askedAt: { question: QuestionRecordQuestion; index: number }[] = [];
  const candidates: {
    question: QuestionRecordQuestion;
    option: string;
    byAgent?: true;
    index: number;
  }[] = [];
  for (const [index, entry] of branch.entries()) {
    if (!isQuestionRecordEntry(entry)) continue;
    const data: unknown = entry.data;
    if (!isRecord(data) || typeof data.requestId !== "string") continue;
    if (data.question !== undefined) {
      const parsed = parseQuestionRecordQuestion(data.question);
      if (parsed && !asked.has(data.requestId)) {
        asked.set(data.requestId, parsed);
        askedAt.push({ question: parsed, index });
      }
      continue;
    }
    const outcome = parseQuestionRecordOutcome(data.outcome);
    const question = asked.get(data.requestId);
    if (data.restored === true && outcome?.type === "picked" && question) {
      candidates.push({ question, option: outcome.option, ...agentMark(outcome), index });
    }
  }
  const same = (a: QuestionRecordQuestion, b: QuestionRecordQuestion) =>
    isDeepStrictEqual(normalQuestion(a), normalQuestion(b));
  for (let c = candidates.length - 1; c >= 0; c -= 1) {
    const candidate = candidates[c]!;
    if (
      askedAt.some(
        (half) => half.index > candidate.index && same(half.question, candidate.question),
      )
    ) {
      continue;
    }
    if (same(candidate.question, wanted)) {
      return { option: candidate.option, ...agentMark(candidate) };
    }
  }
  return undefined;
}

/**
 * The marked questions whose answer, given on a card shown again, is not in the session yet: the
 * last outcome entry is a restored pick and no thread message with that answer follows it.
 */
export function pendingRestoredAnswers(
  branch: readonly BranchEntry[],
  requestIds: readonly string[],
): { requestId: string; title: string; option: string; byAgent?: true }[] {
  const found: { requestId: string; title: string; option: string; byAgent?: true }[] = [];
  for (const requestId of requestIds) {
    let answerAt = -1;
    let option: string | undefined;
    let byAgent: { byAgent?: true } = {};
    for (const [index, entry] of branch.entries()) {
      if (!isQuestionRecordEntry(entry)) continue;
      const data: unknown = entry.data;
      if (!isRecord(data) || data.requestId !== requestId || data.outcome === undefined) continue;
      const outcome = parseQuestionRecordOutcome(data.outcome);
      if (data.restored === true && outcome?.type === "picked") {
        answerAt = index;
        option = outcome.option;
        byAgent = agentMark(outcome);
      } else {
        answerAt = -1;
        option = undefined;
      }
    }
    if (answerAt < 0 || option === undefined) continue;
    const delivered = branch.slice(answerAt + 1).some((entry) => {
      const custom = entry as { type?: string; customType?: string; details?: unknown };
      return (
        custom.type === "custom_message" &&
        custom.customType === THREAD_MESSAGE_CUSTOM_TYPE &&
        readThreadMessageDetails(custom.details)?.restoredAnswer?.requestId === requestId
      );
    });
    if (delivered) continue;
    const question = askedQuestionOf(branch, requestId);
    if (!question) continue;
    found.push({ requestId, title: question.title, option, ...byAgent });
  }
  return found;
}

/**
 * The queue with every answer to a card shown again first: an answer goes before every message
 * that waited behind its card. Order within both groups is kept.
 */
export function answersFirst(messages: readonly SessionQueuedMessage[]): SessionQueuedMessage[] {
  const answers = messages.filter((message) => message.threadMessage?.restoredAnswer);
  const rest = messages.filter((message) => !message.threadMessage?.restoredAnswer);
  return [...answers, ...rest];
}
