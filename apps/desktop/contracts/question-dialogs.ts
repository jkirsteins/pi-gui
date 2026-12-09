import { questionOf, type QuestionRecordOutcome } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "./desktop-state";

type Dialogs = readonly SessionExtensionDialogRecord[] | undefined;

/**
 * A yes/no or pick-one prompt. It is drawn as a card above the composer instead of a modal, and
 * it stays open until it is answered: leaving the thread does not close it.
 */
export function isQuestionDialog(dialog: SessionExtensionDialogRecord): boolean {
  return questionOf(dialog) !== undefined;
}

/** Pi reports a dialog by its title's first line; the lines after it are the question's context. */
export function splitQuestionTitle(title: string): {
  readonly heading: string;
  readonly context: string;
} {
  const [heading = "", ...rest] = title.trim().split("\n");
  return { heading: heading.trim(), context: rest.join("\n").trim() };
}

/** One line of text: every run of whitespace, newlines included, becomes one space. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** How a recorded question ended, as the timeline and `read_thread` word it. */
export function questionOutcomeLabel(outcome: QuestionRecordOutcome): string {
  switch (outcome.type) {
    case "picked":
      return outcome.option;
    case "dismissed":
      return "Dismissed";
    case "reply":
      return "Answered by typed reply";
    case "stopped":
      return "Closed because the run stopped";
    case "closed":
      return "Closed without an answer";
  }
}

/** The request ids of the open question cards, which the timeline leaves out of its records. */
export function questionRequestIds(dialogs: Dialogs): ReadonlySet<string> {
  return new Set((dialogs ?? []).filter(isQuestionDialog).map((dialog) => dialog.requestId));
}

export function pendingQuestion(dialogs: Dialogs): SessionExtensionDialogRecord | undefined {
  return dialogs?.find(isQuestionDialog);
}

export function pendingModalDialog(dialogs: Dialogs): SessionExtensionDialogRecord | undefined {
  return dialogs?.find((dialog) => !isQuestionDialog(dialog));
}

export function splitDialogsOnLeave(dialogs: readonly SessionExtensionDialogRecord[]): {
  readonly kept: SessionExtensionDialogRecord[];
  readonly cancelled: SessionExtensionDialogRecord[];
} {
  return {
    kept: dialogs.filter(isQuestionDialog),
    cancelled: dialogs.filter((dialog) => !isQuestionDialog(dialog)),
  };
}

type DeliveryMode = "steer" | "followUp";

/**
 * How a message sent to a running thread is queued. The user's own reply to an open question
 * answers it: the question closes and the reply steers the turn, so the agent reads it with the
 * closed question instead of after the turn. A message from another agent never closes a
 * question the user has not answered.
 */
export function composerDelivery(input: {
  readonly requested: DeliveryMode | undefined;
  readonly userSubmit: boolean;
  readonly hasQuestion: boolean;
}): { readonly deliverAs: DeliveryMode; readonly closesQuestions: boolean } {
  if (input.userSubmit && input.hasQuestion) {
    return { deliverAs: "steer", closesQuestions: true };
  }
  return { deliverAs: input.requested ?? "followUp", closesQuestions: false };
}
