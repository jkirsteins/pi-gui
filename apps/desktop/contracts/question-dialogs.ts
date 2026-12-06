import type { SessionExtensionDialogRecord } from "./desktop-state";

type Dialogs = readonly SessionExtensionDialogRecord[] | undefined;

/**
 * A yes/no or pick-one prompt. It is drawn as a card above the composer instead of a modal, and
 * it stays open until it is answered: leaving the thread does not close it.
 */
export function isQuestionDialog(dialog: SessionExtensionDialogRecord): boolean {
  return dialog.kind === "confirm" || dialog.kind === "select";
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
