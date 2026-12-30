import type { SessionTranscriptQuestion } from "@pi-gui/session-driver";
import { sessionKey } from "@pi-gui/session-driver";
import {
  CardClose,
  type Card,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { questionRequestIds, splitQuestionTitle } from "../../contracts/question-dialogs";
import { threadCards, type ThreadCard, type ThreadRef } from "../../contracts/workflow-cards";

export const HEADING_MAX_CHARS = 500;
export const LABEL_MAX_CHARS = 200;
export const CARD_MAX_BYTES = 16384;

export interface QuestionSection {
  readonly label: string;
  readonly markdown: string;
}

export interface QuestionContent {
  readonly heading: string;
  readonly subtask?: string;
  readonly from?: string;
  readonly sections: readonly QuestionSection[];
}

export function cutChars(text: string, max: number): string {
  return Array.from(text).slice(0, max).join("");
}

function subtaskLabel(subtask: { readonly taskId: string; readonly title: string } | undefined) {
  return subtask ? cutChars(`${subtask.taskId} ${subtask.title}`, LABEL_MAX_CHARS) : undefined;
}

/** The card the window draws for a dialog: the heading, the options and the way to close it. */
export function phoneCard(card: ThreadCard): Card {
  const { dialog } = card;
  const select = dialog.kind === "select";
  const subtask = subtaskLabel(card.subtask);
  const from = card.from ? cutChars(card.from, LABEL_MAX_CHARS) : undefined;
  const labels = select
    ? dialog.options.map((option) => cutChars(option, LABEL_MAX_CHARS))
    : ["Confirm"];
  const base: Card = {
    id: dialog.requestId,
    thread: sessionKey(card.owner),
    ...(subtask ? { subtask } : {}),
    ...(from ? { from } : {}),
    heading: cutChars(splitQuestionTitle(dialog.title).heading, HEADING_MAX_CHARS),
    options: [],
    close: select ? CardClose.Dismiss : CardClose.Cancel,
  };
  const options: string[] = [];
  for (const label of labels) {
    if (
      Buffer.byteLength(JSON.stringify({ ...base, options: [...options, label] }), "utf8") >
      CARD_MAX_BYTES
    ) {
      break;
    }
    options.push(label);
  }
  return { ...base, options };
}

/** What the window's record shows of a question: its heading, its subtask and its sections. */
export function questionContent(item: SessionTranscriptQuestion): QuestionContent {
  const { question } = item;
  const { heading, context } = splitQuestionTitle(question.title);
  const subtask = subtaskLabel(item.subtask);
  const from = item.from ? cutChars(item.from, LABEL_MAX_CHARS) : undefined;
  const text = [context, question.kind === "confirm" ? question.message : ""]
    .filter(Boolean)
    .join("\n\n");
  const sections: QuestionSection[] =
    question.kind === "confirm" && question.tabs && question.tabs.length > 0
      ? question.tabs.map((tab) => ({ label: tab.label, markdown: tab.markdown }))
      : text
        ? [{ label: "", markdown: text }]
        : [];
  return { heading, ...(subtask ? { subtask } : {}), ...(from ? { from } : {}), sections };
}

export function openQuestionIds(state: DesktopAppState, ref: ThreadRef): ReadonlySet<string> {
  return questionRequestIds(threadCards(state, ref).map((card) => card.dialog));
}
