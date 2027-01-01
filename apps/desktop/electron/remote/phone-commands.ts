import type { BillingType } from "@pi-gui/session-driver/billing";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type {
  McpWaitAction,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type {
  ComposerAttachment,
  DesktopAppState,
  QueuedComposerMessage,
} from "../../contracts/desktop-state";
import { archiveFamilyOf } from "../../contracts/archive-family";
import { THINKING_OPTIONS, pickerModels } from "../../contracts/model-options";
import { getEffectiveModelRuntime } from "../../contracts/model-runtime";
import { hasDecisionsControl } from "../../contracts/decisions-control";
import { isMessageId } from "../../contracts/message-id";
import { pauseAction } from "../../contracts/thread-action-facts";
import type { LeadDecisionPick, LeadDecisionType } from "../../contracts/lead-decisions";
import { readOnlyEntryOf } from "../../contracts/task-threads";
import { expectPhoneCommand } from "../ipc/request-validation";
import { findSessionByKey } from "./phone-projection";
import { phoneQueueFlags } from "./phone-queue-rules";
import { cutChars } from "./phone-questions";
import type { TakeResult } from "./phone-uploads";

/** Why a queued archive must not run: the thread is gone or already archived in the live state. */
export function archiveRefusal(state: DesktopAppState, ref: SessionRef): string | undefined {
  const session = state.workspaces
    .find((workspace) => workspace.id === ref.workspaceId)
    ?.sessions.find((candidate) => candidate.id === ref.sessionId);
  if (!session) return "Unknown thread";
  return session.archivedAt ? "The thread is archived" : undefined;
}

/**
 * The queued part of a phone archive. It checks the live state again and throws a refusal,
 * so the refusal reaches only the phone and never the desktop's own error state.
 */
export function archiveIfLive(
  store: {
    snapshot(): DesktopAppState;
    archivingThreads(): readonly SessionRef[];
    archiveSession(ref: SessionRef): Promise<DesktopAppState>;
  },
  ref: SessionRef,
): Promise<DesktopAppState> {
  const state = store.snapshot();
  const sameThread = (a: SessionRef) =>
    a.workspaceId === ref.workspaceId && a.sessionId === ref.sessionId;
  const archiving = store
    .archivingThreads()
    .some((thread) => sameThread(thread) || archiveFamilyOf(state, thread).some(sameThread));
  const refusal = archiving ? "The thread is archived" : archiveRefusal(state, ref);
  return refusal ? Promise.reject(new Error(refusal)) : store.archiveSession(ref);
}

export interface PhoneCommandHost {
  snapshot(): DesktopAppState;
  submit(
    sessionRef: SessionRef,
    text: string,
    deliverAs: "steer" | "followUp" | undefined,
    attachments: readonly ComposerAttachment[],
    messageId?: string,
  ): Promise<unknown>;
  /** True when the thread is sending, has queued or has saved the message. */
  hasMessage(sessionRef: SessionRef, messageId: string): Promise<boolean>;
  dropAttachments(command: string): void;
  queuedMessages(sessionRef: SessionRef): readonly QueuedComposerMessage[];
  steerQueued(sessionRef: SessionRef, messageId: string): Promise<unknown>;
  removeQueued(sessionRef: SessionRef, messageId: string): Promise<unknown>;
  /** Replaces a queued message's text in place; the desktop composer stays as it is. */
  editQueued(sessionRef: SessionRef, messageId: string, text: string): Promise<unknown>;
  takeAttachments(command: string, thread: string, ids: readonly string[]): Promise<TakeResult>;
  /** Stops the thread and the threads below it, inside an action error scope. */
  stop(sessionRef: SessionRef): Promise<DesktopAppState>;
  /** The sidebar's Pause, inside an action error scope. */
  pause(sessionRef: SessionRef): Promise<DesktopAppState>;
  /** The sidebar's Resume, inside an action error scope. */
  resume(sessionRef: SessionRef): Promise<DesktopAppState>;
  /** Archives a thread like the sidebar's Archive, in the window action queue, inside an action error scope. */
  archive(sessionRef: SessionRef): Promise<DesktopAppState>;
  /** Takes the task out of the merge queue, like the desktop's Leave queue. */
  leaveMergeQueue(sessionRef: SessionRef): Promise<unknown>;
  /** True when main's thread links make this thread a sub-thread (not top-level). */
  isSubThread(sessionRef: SessionRef): boolean;
  answerCard(sessionRef: SessionRef, answer: PhoneCardAnswer): Promise<CardAnswerResult>;
  /** One button of the phone's card for a run that waits for an MCP server. */
  mcpWait(sessionRef: SessionRef, server: string, action: McpWaitAction): Promise<unknown>;
  setModel(
    sessionRef: SessionRef,
    provider: string,
    modelId: string,
    billing?: BillingType,
  ): Promise<unknown>;
  setThinkingLevel(sessionRef: SessionRef, level: string): Promise<unknown>;
  /** Pins or resets one lead decision type of a thread, like the Decisions control. */
  setThreadDecision(
    sessionRef: SessionRef,
    type: LeadDecisionType,
    pick: LeadDecisionPick,
  ): Promise<unknown>;
}

export type PhoneCardAnswer =
  | {
      readonly requestId: string;
      readonly option?: number;
      readonly text?: string;
      /** The command id from protocol version 20, so a repeat is the same answer. */
      readonly messageId?: string;
    }
  | { readonly requestId: string; readonly dismiss: true };
export type CardAnswerResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

/** The options a message from the phone gives the composer path. */
export function phoneSubmitOptions(
  deliverAs: "steer" | "followUp" | undefined,
  messageId?: string,
) {
  return {
    ...(deliverAs ? { deliverAs } : {}),
    ...(messageId ? { messageId } : {}),
    userSubmit: true,
    allowCommands: false,
    sentFrom: "phone",
  } as const;
}

export const MAX_COMMAND_ID_CHARS = 128;
export const ERROR_MAX_CHARS = 1000;

export function commandResult(
  id: string,
  error?: string,
  extra: { readonly thread?: string; readonly run?: string } = {},
): Message {
  return {
    type: "command_result",
    content:
      error === undefined
        ? {
            id,
            ok: true,
            ...(extra.thread !== undefined ? { thread: extra.thread } : {}),
            ...(extra.run !== undefined ? { run: extra.run } : {}),
          }
        : { id, ok: false, error: cutChars(error, ERROR_MAX_CHARS) },
  };
}

/** The messages still being answered, by thread and message id, so a repeat shares the answer. */
const answering = new Map<string, Promise<Message>>();

function answerOnce(
  ref: SessionRef,
  messageId: string,
  host: PhoneCommandHost,
  act: () => Message | Promise<Message>,
): Promise<Message> {
  const key = `${sessionKey(ref)}\n${messageId}`;
  const running = answering.get(key);
  if (running) return running;
  const answer = host
    .hasMessage(ref, messageId)
    .then((has) => {
      if (!has) return act();
      host.dropAttachments(messageId);
      return commandResult(messageId);
    })
    .catch((error: unknown) => {
      console.error("[phone] message failed", error);
      return commandResult(messageId, "The message was not sent.");
    })
    .finally(() => answering.delete(key));
  answering.set(key, answer);
  return answer;
}

/** Checks one command from the phone like the matching window request, then hands it on. */
export function handlePhoneCommand(
  raw: unknown,
  host: PhoneCommandHost,
): Message | Promise<Message> | undefined {
  const id = (raw as { id?: unknown } | null | undefined)?.id;
  if (typeof id !== "string" || id === "" || Array.from(id).length > MAX_COMMAND_ID_CHARS) {
    return undefined;
  }
  let command: ReturnType<typeof expectPhoneCommand>;
  try {
    command = expectPhoneCommand(raw);
  } catch (error) {
    return commandResult(id, error instanceof TypeError ? error.message : "Invalid command");
  }
  const { type } = command.action;
  if ((type === "send" || type === "steer" || type === "queue") && isMessageId(id)) {
    const target = findSessionByKey(host.snapshot(), command.thread);
    if (target) {
      return answerOnce(target.ref, id, host, () => actOnCommand(command, host, id));
    }
  }
  return actOnCommand(command, host);
}

function actOnCommand(
  command: ReturnType<typeof expectPhoneCommand>,
  host: PhoneCommandHost,
  messageId?: string,
): Message | Promise<Message> {
  const { id } = command;
  const state = host.snapshot();
  if (state.threadStarts.some((start) => start.id === command.thread)) {
    return commandResult(id, "The thread is still being set up");
  }
  const found = findSessionByKey(state, command.thread);
  if (!found) return commandResult(id, "Unknown thread");
  if (found.session.archivedAt) return commandResult(id, "The thread is archived");

  const { action } = command;
  const answerWith = (
    done: Promise<DesktopAppState>,
    what: "archive" | "stop" | "pause" | "resume",
  ) =>
    done.then(
      (state) => commandResult(id, state.actionError),
      (error: unknown) => {
        console.error(`[phone] ${what} failed`, error);
        return commandResult(id, error instanceof Error ? error.message : `The ${what} failed.`);
      },
    );
  if (action.type === "archive") return answerWith(host.archive(found.ref), "archive");
  if (action.type === "pause" || action.type === "resume") {
    const offered = pauseAction(found.session);
    if (action.type === "pause") {
      if (offered !== "pause") return commandResult(id, "This thread cannot be paused now.");
      return answerWith(host.pause(found.ref), "pause");
    }
    if (offered !== "resume" && offered !== "resumeAnyway") {
      return commandResult(id, "This thread cannot be resumed now.");
    }
    return answerWith(host.resume(found.ref), "resume");
  }
  if (action.type === "leave_merge_queue") {
    const queued = state.mergeQueue.some((lane) =>
      lane.entries.some(
        (entry) =>
          entry.workspaceId === found.ref.workspaceId && entry.sessionId === found.ref.sessionId,
      ),
    );
    if (!queued) return commandResult(id, "This task is not in the merge queue.");
    return host.leaveMergeQueue(found.ref).then(
      () => commandResult(id),
      (error: unknown) =>
        commandResult(id, error instanceof Error ? error.message : "The change failed."),
    );
  }
  if (action.type === "stop") {
    if (host.isSubThread(found.ref))
      return commandResult(id, "Stop works only on a top-level thread.");
    return answerWith(host.stop(found.ref), "stop");
  }
  if (action.type === "answer" || action.type === "dismiss") {
    const answer: PhoneCardAnswer =
      action.type === "dismiss"
        ? { requestId: action.content.card, dismiss: true }
        : {
            requestId: action.content.card,
            ...(action.content.option !== undefined ? { option: action.content.option } : {}),
            ...(action.content.text !== undefined ? { text: action.content.text } : {}),
            ...(isMessageId(id) ? { messageId: id } : {}),
          };
    return host.answerCard(found.ref, answer).then(
      (outcome) => commandResult(id, outcome.ok ? undefined : outcome.error),
      (error: unknown) => {
        console.error("[phone] card answer failed", error);
        return commandResult(id, error instanceof Error ? error.message : "The answer failed.");
      },
    );
  }
  if (action.type === "mcp") {
    const wait = state.mcpWaitsBySession[sessionKey(found.ref)]?.find(
      (entry) => entry.id === action.content.wait,
    );
    if (!wait) return commandResult(id, "This card is closed.");
    // Nothing is logged here: the action and a failure's cause can hold the authorization code.
    return host.mcpWait(found.ref, wait.server, action.content.action).then(
      () => commandResult(id),
      (error: unknown) =>
        commandResult(id, error instanceof Error ? error.message : "The change failed."),
    );
  }
  if (action.type === "set_decision") {
    if (!hasDecisionsControl(state, found.ref))
      return commandResult(id, "This thread has no Decisions control.");
    const { decision_type: type, value } = action.content;
    return host
      .setThreadDecision(found.ref, type as LeadDecisionType, value as LeadDecisionPick)
      .then(
        () => commandResult(id),
        (error: unknown) =>
          commandResult(id, error instanceof Error ? error.message : "The change failed."),
      );
  }
  if (readOnlyEntryOf(host.snapshot(), found.ref)) {
    return commandResult(id, "This thread is read-only.");
  }
  if (
    action.type === "steer_queued" ||
    action.type === "edit_queued" ||
    action.type === "remove_queued"
  ) {
    const queued = host
      .queuedMessages(found.ref)
      .find((message) => message.id === action.content.message);
    if (!queued) return commandResult(id, "The queued message is gone.");
    let change: () => Promise<unknown>;
    if (action.type === "steer_queued") {
      if (!phoneQueueFlags(queued).canSteer) return commandResult(id, "This message cannot steer.");
      change = () => host.steerQueued(found.ref, queued.id);
    } else if (action.type === "remove_queued") {
      change = () => host.removeQueued(found.ref, queued.id);
    } else {
      const text = action.content.text;
      if (!phoneQueueFlags(queued).canEdit) {
        return commandResult(id, "This message cannot be edited on the phone.");
      }
      if (text.trim() === "") return commandResult(id, "The message is empty");
      if (/^[/!]/.test(text.trimStart()))
        return commandResult(id, "Commands cannot be sent from the phone");
      change = () => host.editQueued(found.ref, queued.id, text);
    }
    return change().then(
      () => commandResult(id),
      (error: unknown) =>
        commandResult(id, error instanceof Error ? error.message : "The change failed."),
    );
  }
  if (action.type === "set_model" || action.type === "set_thinking_level") {
    if (found.session.status === "running") return commandResult(id, "The thread is running.");
    const workspace = state.workspaces.find((entry) => entry.id === found.ref.workspaceId);
    let change: (() => Promise<unknown>) | undefined;
    if (action.type === "set_model") {
      const { provider, model } = action.content;
      const runtime = getEffectiveModelRuntime(state, workspace);
      const offered = pickerModels(runtime, found.session.config).find(
        (entry) => entry.providerId === provider && entry.modelId === model,
      );
      if (offered) change = () => host.setModel(found.ref, provider, model, offered.billing);
    } else {
      const { level } = action.content;
      if (THINKING_OPTIONS.some((option) => option.value === level)) {
        change = () => host.setThinkingLevel(found.ref, level);
      }
    }
    if (!change) {
      return commandResult(
        id,
        action.type === "set_model"
          ? "This model is not enabled on the desktop."
          : "Unknown thinking level.",
      );
    }
    return change().then(
      () => commandResult(id),
      (error: unknown) =>
        commandResult(id, error instanceof Error ? error.message : "The change failed."),
    );
  }
  const text = action.content.text;
  const ids = action.content.attachments ?? [];
  if (text.trim() === "" && ids.length === 0) return commandResult(id, "The message is empty");
  if (/^[/!]/.test(text.trimStart()))
    return commandResult(id, "Commands cannot be sent from the phone");
  const deliverAs =
    action.type === "steer" ? "steer" : action.type === "queue" ? "followUp" : undefined;
  const submit = (attachments: readonly ComposerAttachment[]) =>
    host.submit(found.ref, text, deliverAs, attachments, messageId).then(
      () => commandResult(id),
      (error: unknown) =>
        commandResult(id, error instanceof Error ? error.message : "The message was not sent."),
    );
  if (ids.length === 0) return submit([]);
  return host.takeAttachments(id, command.thread, ids).then(
    (taken) => {
      if ("error" in taken) return commandResult(id, taken.error);
      return submit(taken.attachments);
    },
    (error: unknown) => {
      console.error("[phone] attachments failed", error);
      return commandResult(id, "An attachment could not be saved.");
    },
  );
}
