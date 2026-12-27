import { useState } from "react";
import type { SessionTranscriptQuestion } from "@pi-gui/session-driver";
import { questionOutcomeLabel, splitQuestionTitle } from "../../../contracts/question-dialogs";
import { QuestionContent } from "./question-content";

/**
 * A question kept where it was asked. While it waits it is drawn open, with its content; once
 * closed it collapses to its outcome and expands to the content and every option.
 */
export function QuestionRecord({ item }: { readonly item: SessionTranscriptQuestion }) {
  const [expanded, setExpanded] = useState(false);
  const { outcome, question, subtask, from } = item;
  const { heading } = splitQuestionTitle(question.title);
  const subtaskLine = subtask ? (
    <div className="question-record__subtask" data-testid="question-record-subtask">
      {subtask.taskId} {subtask.title}
    </div>
  ) : null;
  const fromLine = from ? (
    <div className="question-record__from" data-testid="question-record-from">
      {from}
    </div>
  ) : null;

  if (!outcome) {
    return (
      <article
        className="timeline-item question-record"
        data-testid="question-record"
        data-open="true"
      >
        {subtaskLine}
        {fromLine}
        {fromLine}
        <div className="question-record__header">
          <span className="question-record__heading" data-testid="question-record-heading">
            {heading}
          </span>
          <span className="question-record__waiting" data-testid="question-record-waiting">
            Waiting for your answer
          </span>
        </div>
        <div className="question-record__body" data-testid="question-record-body">
          <QuestionContent question={question} />
        </div>
      </article>
    );
  }

  const options = question.kind === "confirm" ? ["Confirm", "Cancel"] : question.options;
  const picked = outcome.type === "picked" ? outcome.option : undefined;

  return (
    <article
      className="timeline-item question-record"
      data-testid="question-record"
      data-outcome={outcome.type}
    >
      {subtaskLine}
      {fromLine}
      <button
        aria-expanded={expanded}
        className="question-record__toggle"
        data-testid="question-record-toggle"
        type="button"
        onClick={() => setExpanded((current) => !current)}
      >
        <span className="question-record__heading" data-testid="question-record-heading">
          {heading}
        </span>
        <span className="question-record__outcome" data-testid="question-record-outcome">
          {questionOutcomeLabel(outcome)}
        </span>
      </button>
      {expanded ? (
        <div className="question-record__body" data-testid="question-record-body">
          <QuestionContent question={question} />
          <ul className="question-record__options" data-testid="question-record-options">
            {options.map((option) => (
              <li
                aria-current={option === picked ? "true" : undefined}
                className="question-record__option"
                key={option}
              >
                {option}
                {option === picked ? <span className="question-record__chosen">Chosen</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
