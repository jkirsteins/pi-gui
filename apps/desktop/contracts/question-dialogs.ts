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

/** How a recorded question ended, as the timeline words it. */
export function questionOutcomeLabel(outcome: QuestionRecordOutcome): string {
  if (outcome.type === "picked") return outcome.option;
  return outcome.type === "replied" ? "Answered in text" : "Not answered";
}

/** The request ids of the open question cards, which the timeline leaves out of its records. */
export function questionRequestIds(dialogs: Dialogs): ReadonlySet<string> {
  return new Set((dialogs ?? []).filter(isQuestionDialog).map((dialog) => dialog.requestId));
}

export function pendingQuestion(dialogs: Dialogs): SessionExtensionDialogRecord | undefined {
  return dialogs?.find(isQuestionDialog);
}

export type QuickAnswerDialog = Extract<SessionExtensionDialogRecord, { kind: "select" }>;

/** The one card a thread's sidebar row may answer: the thread's only pending dialog, a marked select with two or three options. */
export function quickAnswerDialog(dialogs: Dialogs): QuickAnswerDialog | undefined {
  const [only] = dialogs ?? [];
  return dialogs?.length === 1 &&
    only?.kind === "select" &&
    only.quickAnswer === true &&
    (only.options.length === 2 || only.options.length === 3)
    ? only
    : undefined;
}

/** The sender's progress text for an option; only the map's own entries count. */
export function quickAnswerProgressText(
  dialog: QuickAnswerDialog,
  option: string,
): string | undefined {
  const progress = dialog.quickAnswerProgress;
  return progress && Object.hasOwn(progress, option) ? progress[option] : undefined;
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

export interface QuestionLabelLine {
  readonly kind: "subtask" | "from";
  readonly text: string;
}

/** The label lines over a card or a question record: the subtask, then the raising thread. */
export function questionLabelLines(
  subtask: { readonly taskId: string; readonly title: string } | undefined,
  from: string | undefined,
): QuestionLabelLine[] {
  const lines: QuestionLabelLine[] = [];
  if (subtask) lines.push({ kind: "subtask", text: `${subtask.taskId} ${subtask.title}` });
  if (from) lines.push({ kind: "from", text: from });
  return lines;
}
