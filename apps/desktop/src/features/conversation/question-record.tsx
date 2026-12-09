import { useState } from "react";
import type { SessionTranscriptQuestion } from "@pi-gui/session-driver";
import { questionOutcomeLabel, splitQuestionTitle } from "../../../contracts/question-dialogs";
import { QuestionTabs } from "../extensions/question-card";
import { MessageMarkdown } from "./message-markdown";

/**
 * A question card that has closed, kept where it was asked. Read-only: it names the question and
 * how it ended, and expands to the context and every option with the chosen one marked.
 */
export function QuestionRecord({ item }: { readonly item: SessionTranscriptQuestion }) {
  const [expanded, setExpanded] = useState(false);
  const { outcome, question } = item;
  if (!outcome) {
    return null;
  }
  const { heading, context } = splitQuestionTitle(question.title);
  const tabs = question.kind === "confirm" && question.tabs?.length ? question.tabs : undefined;
  const body = [context, question.kind === "confirm" && !tabs ? question.message.trim() : ""]
    .filter(Boolean)
    .join("\n\n");
  const options = question.kind === "confirm" ? ["Confirm", "Cancel"] : question.options;
  const picked = outcome.type === "picked" ? outcome.option : undefined;

  return (
    <article
      className="timeline-item question-record"
      data-testid="question-record"
      data-outcome={outcome.type}
    >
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
          {tabs ? <QuestionTabs tabs={tabs} /> : null}
          {body ? <MessageMarkdown text={body} /> : null}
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
