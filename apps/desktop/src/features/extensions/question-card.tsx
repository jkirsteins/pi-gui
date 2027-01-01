import { useId } from "react";
import type { HostUiResponse } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../../contracts/desktop-state";
import {
  isQuestionDialog,
  questionLabelLines,
  splitQuestionTitle,
} from "../../../contracts/question-dialogs";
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
}

interface QuestionTickProps {
  /** Scrolls the transcript to the question's record. */
  readonly onShow?: (card: ThreadCard) => void;
  readonly ticked?: string;
  readonly onTick?: (option: string | undefined) => void;
}

export interface CardAnswer {
  readonly option?: string;
  readonly text?: string;
  readonly withAttachments?: true;
  /** The message id of the answer's text. */
  readonly messageId?: string;
}

/** How main answered a card answer. */
export interface CardSettled {
  readonly error: string | undefined;
  readonly cardOpen: boolean;
  /** The ids of the failed messages main keeps. */
  readonly failedIds: string[] | undefined;
}

/** The thread's oldest open question, as a card. Nothing when there is none. */
export function PendingQuestionCard({
  cards,
  onRespond,
  ticked,
  onTick,
  onShow,
}: PendingDialogsProps & QuestionTickProps) {
  const card = cards.find((entry) => isQuestionDialog(entry.dialog));
  const statuses = useCardStatuses(card);
  return card ? (
    <QuestionCard
      statuses={statuses}
      key={card.dialog.requestId}
      dialog={card.dialog}
      subtask={card.subtask}
      from={card.from}
      onRespond={(response) => onRespond(card, response)}
      ticked={ticked}
      onTick={onTick}
      onShow={onShow ? () => onShow(card) : undefined}
    />
  ) : null;
}

/** A question of a read-only thread: there is no message box to send from, so picking an option answers it. */
export function PendingQuestionCardAnswerOnPick({
  cards,
  onRespond,
  onShow,
}: PendingDialogsProps & QuestionTickProps) {
  const card = cards.find((entry) => isQuestionDialog(entry.dialog));
  return (
    <PendingQuestionCard
      cards={cards}
      onRespond={onRespond}
      onShow={onShow}
      onTick={(option) => {
        if (!card || option === undefined) return;
        onRespond(
          card,
          card.dialog.kind === "confirm"
            ? { requestId: card.dialog.requestId, confirmed: true }
            : { requestId: card.dialog.requestId, value: option },
        );
      }}
    />
  );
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
      from={card.from}
      onRespond={(response) => onRespond(card, response)}
    />
  ) : null;
}

const CONFIRM_OPTION = "Confirm";

/**
 * A question from the thread's agent or an extension, drawn inside the message box. It does not
 * take focus or cover the thread. Options tick like checkboxes (one at a time) and nothing is
 * answered until the message box sends.
 */
export function QuestionCard({
  dialog,
  subtask,
  from,
  onRespond,
  ticked,
  onTick,
  statuses = [],
  onShow,
}: QuestionTickProps & {
  readonly onShow?: () => void;
  readonly statuses?: readonly ActionStatus[];
  readonly dialog: SessionExtensionDialogRecord;
  readonly subtask?: ThreadCard["subtask"];
  readonly from?: string;
  readonly onRespond: (response: HostUiResponse) => void;
}) {
  const titleId = useId();
  const busy = isActionBusy(statuses);
  if (dialog.kind !== "confirm" && dialog.kind !== "select") {
    return null;
  }
  const { heading } = splitQuestionTitle(dialog.title);
  const options = dialog.kind === "select" ? dialog.options : [CONFIRM_OPTION];

  return (
    <section
      aria-labelledby={titleId}
      className="question-card"
      aria-busy={busy || undefined}
      data-testid="extension-dialog"
      data-question-card={dialog.kind}
    >
      {questionLabelLines(subtask, from).map((line) => (
        <div
          key={line.kind}
          className={`question-card__${line.kind}`}
          data-testid={`question-card-${line.kind}`}
        >
          {line.text}
        </div>
      ))}
      <div className="question-card__title-row">
        <div className="question-card__title" id={titleId}>
          {heading}
        </div>
        {onShow ? (
          <button
            className="button button--ghost question-card__show"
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
              onClick={() => onTick?.(isTicked ? undefined : option)}
            >
              <span className="question-card__mark" aria-hidden="true" />
              <span className="question-card__option-label">{option}</span>
            </button>
          );
        })}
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
      </div>
      <ActionErrorAlert statuses={statuses} />
    </section>
  );
}
