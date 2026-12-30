import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { HostUiTab } from "@pi-gui/session-driver";
import type { QuestionRecordQuestion } from "@pi-gui/session-driver";
import { splitQuestionTitle } from "../../../contracts/question-dialogs";
import {
  FoldedOutline,
  hasTextChange,
  OutlinePanes,
  useShowsPanes,
} from "../extensions/tab-outline";
import { MessageMarkdown } from "./message-markdown";

/** The one place a question's content is drawn: its tabs, or its context and message as markdown. */
export function QuestionContent({ question }: { readonly question: QuestionRecordQuestion }) {
  if (question.kind === "confirm" && question.tabs?.length) {
    return <QuestionTabs tabs={question.tabs} />;
  }
  const { context } = splitQuestionTitle(question.title);
  const body = [context, question.kind === "confirm" ? question.message.trim() : ""]
    .filter(Boolean)
    .join("\n\n");
  return body ? (
    <div className="question-content__body" data-testid="question-content-body">
      <MessageMarkdown pathImages text={body} />
    </div>
  ) : null;
}

export function QuestionTabs({ tabs }: { readonly tabs: readonly HostUiTab[] }) {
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
      <div className="question-content__tab-row">
        <div className="question-content__tabs" role="tablist">
          {tabs.map((tab, index) => (
            <button
              aria-controls={`${baseId}-panel`}
              aria-selected={index === selected}
              className={`question-content__tab${index === selected ? " question-content__tab--active" : ""}`}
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
            className="question-content__source-toggle"
            type="button"
            onClick={() => setSource(!source)}
          >
            Source diff
          </button>
        ) : null}
      </div>
      <div
        aria-labelledby={`${baseId}-tab-${selected}`}
        className={`question-content__body${panes ? " question-content__body--panes" : ""}`}
        data-testid="question-content-body"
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
          <MessageMarkdown pathImages text={tabs[selected]?.markdown ?? ""} />
        )}
      </div>
    </>
  );
}
