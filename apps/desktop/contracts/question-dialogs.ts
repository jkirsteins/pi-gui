import type { SessionExtensionDialogRecord } from "./desktop-state";

type Dialogs = readonly SessionExtensionDialogRecord[] | undefined;

/**
 * A yes/no or pick-one prompt. It is drawn as a card above the composer instead of a modal, and
 * it stays open until it is answered: leaving the thread does not close it.
 */
export function isQuestionDialog(dialog: SessionExtensionDialogRecord): boolean {
  return dialog.kind === "confirm" || dialog.kind === "select";
}

/** Pi reports a dialog by its title's first line; the lines after it are the question's context. */
export function splitQuestionTitle(title: string): {
  readonly heading: string;
  readonly context: string;
} {
  const [heading = "", ...rest] = title.trim().split("\n");
  return { heading: heading.trim(), context: rest.join("\n").trim() };
}

export function pendingQuestion(dialogs: Dialogs): SessionExtensionDialogRecord | undefined {
  return dialogs?.find(isQuestionDialog);
}

export type QuickAnswerDialog = Extract<SessionExtensionDialogRecord, { kind: "select" }>;

/** The one card a thread's sidebar row may answer: the thread's only pending dialog, a marked two-option select. */
export function quickAnswerDialog(dialogs: Dialogs): QuickAnswerDialog | undefined {
  const [only] = dialogs ?? [];
  return dialogs?.length === 1 &&
    only?.kind === "select" &&
    only.quickAnswer === true &&
    only.options.length === 2
    ? only
    : undefined;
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
