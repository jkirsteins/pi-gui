import { useId, useState } from "react";
import type { SessionExtensionDialogRecord } from "../../../contracts/desktop-state";
import { splitQuestionTitle } from "../../../contracts/question-dialogs";
import { MessageMarkdown } from "../conversation/message-markdown";

/** The new-thread prompt-refine question: a click on an option, or a typed answer, answers at once. */
export function RefineQuestionCard({
  dialog,
  onPick,
  onAnswerText,
  onSkip,
}: {
  readonly dialog: SessionExtensionDialogRecord;
  readonly onPick: (option: string) => void;
  readonly onAnswerText: (text: string) => void;
  readonly onSkip: () => void;
}) {
  const titleId = useId();
  const [text, setText] = useState("");
  if (dialog.kind !== "select") {
    return null;
  }
  const { heading, context } = splitQuestionTitle(dialog.title);
  const answer = text.trim();
  return (
    <section
      aria-labelledby={titleId}
      className="question-card"
      data-testid="extension-dialog"
      data-question-card="select"
    >
      <div className="question-card__title" id={titleId}>
        {heading}
      </div>
      {context ? (
        <div className="question-card__body" data-testid="question-card-body" tabIndex={0}>
          <MessageMarkdown text={context} />
        </div>
      ) : null}
      <div className="question-card__options" data-testid="question-card-options">
        {dialog.options.map((option) => (
          <button
            className="button button--secondary question-card__option"
            key={option}
            type="button"
            onClick={() => onPick(option)}
          >
            {option}
          </button>
        ))}
      </div>
      <form
        className="question-card__answer"
        onSubmit={(event) => {
          event.preventDefault();
          if (answer) onAnswerText(answer);
        }}
      >
        <input
          aria-label="Your answer"
          className="question-card__answer-input"
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button className="button button--secondary" type="submit" disabled={!answer}>
          Use answer
        </button>
      </form>
      <div className="question-card__actions">
        <button
          className="button button--ghost question-card__dismiss"
          data-testid="extension-dialog-cancel"
          type="button"
          onClick={onSkip}
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
