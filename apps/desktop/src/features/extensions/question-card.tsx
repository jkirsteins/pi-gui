import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { HostUiResponse, HostUiTab } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../../contracts/desktop-state";
import { isQuestionDialog, splitQuestionTitle } from "../../../contracts/question-dialogs";
import type { ThreadCard } from "../../../contracts/workflow-cards";
import { MessageMarkdown } from "../conversation/message-markdown";
import { FoldedOutline, hasTextChange, OutlinePanes, useShowsPanes } from "./tab-outline";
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
  readonly ticked?: string;
  readonly onTick?: (option: string | undefined) => void;
}

export interface CardAnswer {
  readonly option?: string;
  readonly text?: string;
  readonly withAttachments?: true;
}

/** The thread's oldest open question, as a card. Nothing when there is none. */
export function PendingQuestionCard({
  cards,
  onRespond,
  ticked,
  onTick,
}: PendingDialogsProps & QuestionTickProps) {
  const card = cards.find((entry) => isQuestionDialog(entry.dialog));
  const statuses = useCardStatuses(card);
  return card ? (
    <QuestionCard
      statuses={statuses}
      key={card.dialog.requestId}
      dialog={card.dialog}
      subtask={card.subtask}
      onRespond={(response) => onRespond(card, response)}
      ticked={ticked}
      onTick={onTick}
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
 * A question from the thread's agent or an extension, drawn inside the message box. It does not
 * take focus or cover the thread. Options tick like checkboxes (one at a time) and nothing is
 * answered until the message box sends.
 */
export function QuestionCard({
  dialog,
  subtask,
  onRespond,
  ticked,
  onTick,
  statuses = [],
}: QuestionTickProps & {
  readonly statuses?: readonly ActionStatus[];
  readonly dialog: SessionExtensionDialogRecord;
  readonly subtask?: ThreadCard["subtask"];
  readonly onRespond: (response: HostUiResponse) => void;
}) {
  const titleId = useId();
  const busy = isActionBusy(statuses);
  if (dialog.kind !== "confirm" && dialog.kind !== "select") {
    return null;
  }
  const { heading, context } = splitQuestionTitle(dialog.title);
  const body = [context, dialog.kind === "confirm" ? dialog.message?.trim() : ""]
    .filter(Boolean)
    .join("\n\n");
  const options = dialog.kind === "select" ? dialog.options : [CONFIRM_OPTION];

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
      <div className="question-card__title" id={titleId}>
        {heading}
      </div>
      {dialog.kind === "confirm" && dialog.tabs?.length ? (
        <QuestionTabs tabs={dialog.tabs} />
      ) : body ? (
        <div className="question-card__body" data-testid="question-card-body" tabIndex={0}>
          <MessageMarkdown text={body} />
        </div>
      ) : null}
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

function QuestionTabs({ tabs }: { readonly tabs: readonly HostUiTab[] }) {
  const baseId = useId();
  const [selected, setSelected] = useState(0);
  const [source, setSource] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const outline = tabs[selected]?.outline;
  const { bodyRef, panes } = useShowsPanes(outline !== undefined);

  const select = (index: number) => {
    setSelected(index);
    tabRefs.current[index]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % tabs.length
        : event.key === "ArrowLeft"
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };

  return (
    <>
      <div className="question-card__tab-row">
        <div className="question-card__tabs" role="tablist">
          {tabs.map((tab, index) => (
            <button
              aria-controls={`${baseId}-panel`}
              aria-selected={index === selected}
              className={`question-card__tab${index === selected ? " question-card__tab--active" : ""}`}
              id={`${baseId}-tab-${index}`}
              key={index}
              onClick={() => select(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
              ref={(button) => {
                tabRefs.current[index] = button;
              }}
              role="tab"
              tabIndex={index === selected ? 0 : -1}
              type="button"
            >
              {tab.label}
            </button>
          ))}
        </div>
        {outline && hasTextChange(outline) ? (
          <button
            aria-pressed={source}
            className="question-card__source-toggle"
            type="button"
            onClick={() => setSource(!source)}
          >
            Source diff
          </button>
        ) : null}
      </div>
      <div
        aria-labelledby={`${baseId}-tab-${selected}`}
        className={`question-card__body${panes ? " question-card__body--panes" : ""}`}
        data-testid="question-card-body"
        id={`${baseId}-panel`}
        key={selected}
        ref={bodyRef}
        role="tabpanel"
      >
        {outline ? (
          panes ? (
            <OutlinePanes outline={outline} source={source} />
          ) : (
            <FoldedOutline outline={outline} source={source} />
          )
        ) : (
          <MessageMarkdown text={tabs[selected]?.markdown ?? ""} />
        )}
      </div>
    </>
  );
}
