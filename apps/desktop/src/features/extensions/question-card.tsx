import { useId, useState } from "react";
import type { HostUiResponse } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../../contracts/desktop-state";
import { isQuestionDialog, splitQuestionTitle } from "../../../contracts/question-dialogs";
import type { ThreadCard } from "../../../contracts/workflow-cards";
import { ExtensionDialog } from "./extension-session-ui";
import { hostUiResponseKey } from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import type { ActionStatus } from "../../app/actions/action-tracker";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";

function useCardStatuses(card: ThreadCard | undefined): readonly ActionStatus[] {
  return useActionStatuses(
    card
      ? [hostUiResponseKey(card.owner.workspaceId, card.owner.sessionId, card.dialog.requestId)]
      : [],
  );
}

interface PendingDialogsProps {
  readonly cards: readonly ThreadCard[];
  readonly onRespond: (card: ThreadCard, response: HostUiResponse) => void;
  /** Sends a card: its ticked option, its typed text, or both. */
  readonly onSend?: (card: ThreadCard, answer: CardAnswer) => void;
  /** The thread is running, so a typed reply answers its question. */
  readonly canReply?: boolean;
  /** Scrolls the transcript to the question's record. */
  readonly onShow?: (card: ThreadCard) => void;
}

export interface CardAnswer {
  readonly option?: string;
  readonly text?: string;
}

/** The thread's oldest open question, as a card. Nothing when there is none. */
export function PendingQuestionCard({
  cards,
  onRespond,
  onSend,
  canReply,
  onShow,
}: PendingDialogsProps) {
  const card = cards.find((entry) => isQuestionDialog(entry.dialog));
  const statuses = useCardStatuses(card);
  return card ? (
    <QuestionCard
      statuses={statuses}
      key={card.dialog.requestId}
      dialog={card.dialog}
      subtask={card.subtask}
      onRespond={(response) => onRespond(card, response)}
      onSend={(answer) => onSend?.(card, answer)}
      canReply={canReply}
      onShow={onShow ? () => onShow(card) : undefined}
    />
  ) : null;
}

/** The thread's oldest open text prompt, as a modal. Nothing when there is none. */
export function ModalPrompt({ cards, onRespond }: PendingDialogsProps) {
  const card = cards.find((entry) => !isQuestionDialog(entry.dialog));
  const statuses = useCardStatuses(card);
  return card ? (
    // One instance per request: a state update hands over a new but equal dialog, which must keep the typed text.
    <ExtensionDialog
      statuses={statuses}
      key={`${card.owner.workspaceId}:${card.owner.sessionId}:${card.dialog.requestId}`}
      dialog={card.dialog}
      subtask={card.subtask}
      onRespond={(response) => onRespond(card, response)}
    />
  ) : null;
}

const CONFIRM_OPTION = "Confirm";

/**
 * A question from the thread's agent or an extension, drawn above the composer. It does not take
 * focus or cover the thread: the user can read on, switch threads, or type a reply instead.
 * Options tick like checkboxes (one at a time) and nothing is answered until Send.
 */
export function QuestionCard({
  dialog,
  subtask,
  onRespond,
  onSend,
  canReply = false,
  statuses = [],
  onShow,
}: {
  readonly onShow?: () => void;
  readonly statuses?: readonly ActionStatus[];
  readonly dialog: SessionExtensionDialogRecord;
  readonly subtask?: ThreadCard["subtask"];
  readonly onRespond: (response: HostUiResponse) => void;
  readonly onSend: (answer: CardAnswer) => void;
  readonly canReply?: boolean;
}) {
  const titleId = useId();
  const [ticked, setTicked] = useState<string | undefined>();
  const [text, setText] = useState("");
  const busy = isActionBusy(statuses);
  if (dialog.kind !== "confirm" && dialog.kind !== "select") {
    return null;
  }
  const { heading } = splitQuestionTitle(dialog.title);
  const options = dialog.kind === "select" ? dialog.options : [CONFIRM_OPTION];
  const typed = text.trim();
  const canSend = !busy && (ticked !== undefined || typed !== "");
  const send = () => {
    if (!canSend) return;
    onSend({
      ...(ticked !== undefined ? { option: ticked } : {}),
      ...(typed ? { text: typed } : {}),
    });
  };

  return (
    <section
      aria-labelledby={titleId}
      className="question-card"
      aria-busy={busy || undefined}
      data-testid="extension-dialog"
      data-question-card={dialog.kind}
    >
      {subtask ? (
        <div className="question-card__subtask" data-testid="question-card-subtask">
          {subtask.taskId} {subtask.title}
        </div>
      ) : null}
      <div className="question-card__title-row">
        <div className="question-card__title" id={titleId}>
          {heading}
        </div>
        {onShow ? (
          <button
            className="button button--ghost"
            data-testid="question-card-show"
            type="button"
            onClick={onShow}
          >
            Show in transcript
          </button>
        ) : null}
      </div>
      <div className="question-card__options" data-testid="question-card-options">
        {options.map((option) => {
          const isTicked = ticked === option;
          return (
            <button
              aria-checked={isTicked}
              className={`question-card__option${isTicked ? " question-card__option--ticked" : ""}`}
              key={option}
              role="checkbox"
              type="button"
              disabled={busy}
              onClick={() => setTicked(isTicked ? undefined : option)}
            >
              <span className="question-card__mark" aria-hidden="true" />
              <span className="question-card__option-label">{option}</span>
            </button>
          );
        })}
      </div>
      <div className="question-card__answer">
        <textarea
          aria-label="Add more context"
          className="question-card__answer-input"
          data-testid="question-card-text"
          placeholder="Add more context, if you want..."
          rows={1}
          value={text}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }}
        />
        <button
          className="button button--primary"
          data-testid="question-card-send"
          disabled={!canSend}
          type="button"
          onClick={send}
        >
          Send
        </button>
      </div>
      <div className="question-card__actions">
        <ActionPendingIndicator statuses={statuses} />
        <button
          className="button button--ghost question-card__dismiss"
          data-testid="extension-dialog-cancel"
          disabled={busy}
          type="button"
          // Cancel is the "no" answer, which the record shows as "Cancel".
          onClick={() =>
            onRespond(
              dialog.kind === "confirm"
                ? { requestId: dialog.requestId, confirmed: false }
                : { requestId: dialog.requestId, cancelled: true },
            )
          }
        >
          {dialog.kind === "confirm" ? "Cancel" : "Dismiss"}
        </button>
        {canReply ? <span className="question-card__hint">or type a reply below</span> : null}
      </div>
      <ActionErrorAlert statuses={statuses} />
    </section>
  );
}
