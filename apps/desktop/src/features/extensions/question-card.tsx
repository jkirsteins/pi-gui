import { useId } from "react";
import type { HostUiResponse } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../../contracts/desktop-state";
import {
  pendingModalDialog,
  pendingQuestion,
  splitQuestionTitle,
} from "../../../contracts/question-dialogs";
import { MessageMarkdown } from "../conversation/message-markdown";
import { ExtensionDialog } from "./extension-session-ui";

interface PendingDialogsProps {
  readonly dialogs: readonly SessionExtensionDialogRecord[] | undefined;
  readonly onRespond: (response: HostUiResponse) => void;
  /** The thread is running, so a typed reply answers its question. */
  readonly canReply?: boolean;
}

/** The thread's oldest open question, as a card. Nothing when there is none. */
export function PendingQuestionCard({ dialogs, onRespond, canReply }: PendingDialogsProps) {
  const dialog = pendingQuestion(dialogs);
  return dialog ? <QuestionCard dialog={dialog} onRespond={onRespond} canReply={canReply} /> : null;
}

/** The thread's oldest open text prompt, as a modal. Nothing when there is none. */
export function ModalPrompt({ dialogs, onRespond }: PendingDialogsProps) {
  const dialog = pendingModalDialog(dialogs);
  return dialog ? <ExtensionDialog dialog={dialog} onRespond={onRespond} /> : null;
}

/**
 * A question from the thread's agent or an extension, drawn above the composer. It does not take
 * focus or cover the thread: the user can read on, switch threads, or type a reply instead.
 */
export function QuestionCard({
  dialog,
  onRespond,
  canReply = false,
}: {
  readonly dialog: SessionExtensionDialogRecord;
  readonly onRespond: (response: HostUiResponse) => void;
  readonly canReply?: boolean;
}) {
  const titleId = useId();
  if (dialog.kind !== "confirm" && dialog.kind !== "select") {
    return null;
  }
  const { heading, context } = splitQuestionTitle(dialog.title);
  const body = [context, dialog.kind === "confirm" ? dialog.message?.trim() : ""]
    .filter(Boolean)
    .join("\n\n");

  return (
    <section
      aria-labelledby={titleId}
      className="question-card"
      data-testid="extension-dialog"
      data-question-card={dialog.kind}
    >
      <div className="question-card__title" id={titleId}>
        {heading}
      </div>
      {body ? (
        <div className="question-card__body" data-testid="question-card-body" tabIndex={0}>
          <MessageMarkdown text={body} />
        </div>
      ) : null}
      {dialog.kind === "select" ? (
        <div className="question-card__options" data-testid="question-card-options">
          {dialog.options.map((option) => (
            <button
              className="button button--secondary question-card__option"
              key={option}
              type="button"
              onClick={() => onRespond({ requestId: dialog.requestId, value: option })}
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
      <div className="question-card__actions">
        {dialog.kind === "confirm" ? (
          <button
            className="button button--primary"
            data-testid="extension-dialog-confirm"
            type="button"
            onClick={() => onRespond({ requestId: dialog.requestId, confirmed: true })}
          >
            Confirm
          </button>
        ) : null}
        <button
          className="button button--ghost question-card__dismiss"
          data-testid="extension-dialog-cancel"
          type="button"
          onClick={() => onRespond({ requestId: dialog.requestId, cancelled: true })}
        >
          {dialog.kind === "confirm" ? "Cancel" : "Dismiss"}
        </button>
        {canReply ? <span className="question-card__hint">or type a reply below</span> : null}
      </div>
    </section>
  );
}
