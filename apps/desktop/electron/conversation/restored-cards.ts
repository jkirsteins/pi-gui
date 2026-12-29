import { splitQuestionTitle } from "../../contracts/question-dialogs";

/** The message that carries the user's answer to a card shown again after the app stopped. */
export function restoredAnswerText(title: string, option: string): string {
  const heading = splitQuestionTitle(title).heading;
  return [
    "The user answered a card that was still open when the app stopped.",
    `Card: ${JSON.stringify(heading)}`,
    `Answer: ${JSON.stringify(option)}`,
    "The app closed the card when it stopped. A tool result that says the user closed, declined or did not approve it is wrong.",
    "If an ask_user call of yours asked it, this is its answer: act on it and do not ask it again. If another tool call asked it, for example set_stage, call that tool again with the same input: the same card then takes this answer at once and is not shown again.",
  ].join("\n");
}
