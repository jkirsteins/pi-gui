import { useState } from "react";
import type { SessionTranscriptQuestion } from "@pi-gui/session-driver";
import {
  questionLabelLines,
  questionOutcomeLabel,
  splitQuestionTitle,
} from "../../../contracts/question-dialogs";
import { EventBox } from "./event-box";
import { QuestionContent } from "./question-content";

/**
 * A question kept where it was asked. While it waits it is drawn open, with its content; once
 * closed it collapses to its outcome and expands to the content and every option.
 */
export function QuestionRecord({ item }: { readonly item: SessionTranscriptQuestion }) {
  const [expanded, setExpanded] = useState(false);
  const { outcome, question, subtask, from } = item;
  const { heading } = splitQuestionTitle(question.title);
  const labelLines = questionLabelLines(subtask, from).map((line) => (
    <div
      key={line.kind}
      className={`question-record__${line.kind}`}
      data-testid={`question-record-${line.kind}`}
    >
      {line.text}
    </div>
  ));

  const headingText = (
    <span className="question-record__heading" data-testid="question-record-heading">
      {heading}
    </span>
  );

  if (!outcome) {
    return (
      <EventBox
        kind="question"
        label="Question"
        className="question-record"
        intro={labelLines}
        attributes={{ "data-testid": "question-record", "data-open": "true" }}
        preview={
          <>
            {headingText}
            <span className="question-record__waiting" data-testid="question-record-waiting">
              Waiting for your answer
            </span>
          </>
        }
      >
        <div className="event-box__body question-record__body" data-testid="question-record-body">
          <QuestionContent question={question} />
        </div>
      </EventBox>
    );
  }

  const options = question.kind === "confirm" ? ["Confirm", "Cancel"] : question.options;
  const picked = outcome.type === "picked" ? outcome.option : undefined;

  return (
    <EventBox
      kind="question"
      label="Question"
      className="question-record"
      intro={labelLines}
      attributes={{ "data-testid": "question-record", "data-outcome": outcome.type }}
      expanded={expanded}
      onToggle={() => setExpanded((current) => !current)}
      toggleTestId="question-record-toggle"
      preview={
        <>
          {headingText}
          <span className="question-record__outcome" data-testid="question-record-outcome">
            {questionOutcomeLabel(outcome)}
          </span>
        </>
      }
    >
      <div className="event-box__body question-record__body" data-testid="question-record-body">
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
    </EventBox>
  );
}
