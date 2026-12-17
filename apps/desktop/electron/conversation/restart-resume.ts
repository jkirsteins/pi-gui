import { splitQuestionTitle } from "../../contracts/question-dialogs";

/** The saved, shown note that continues a thread whose step pi-gui's stop cut off. */
export const STOPPED_NOTE = {
  customType: "pi-gui:stopped-resumed",
  text: "Resumed after pi-gui stopped: the current step was cut off before it finished.",
} as const;

/** The message that carries the user's answer to a card shown again after pi-gui stopped. */
export function restoredAnswerText(title: string, option: string): string {
  const heading = splitQuestionTitle(title).heading;
  return [
    "The user answered a card that was still open when pi-gui stopped.",
    `Card: ${JSON.stringify(heading)}`,
    `Answer: ${JSON.stringify(option)}`,
    "pi-gui closed the card when it stopped. A tool result that says the user closed, declined or did not approve it is wrong.",
    "If one of your tool calls asked this card, call that tool again with the same input. The same card then takes this answer at once and is not shown to the user again. Otherwise act on the answer.",
  ].join("\n");
}
