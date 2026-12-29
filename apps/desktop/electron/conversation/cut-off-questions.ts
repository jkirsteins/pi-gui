import type { SessionTranscriptQuestion } from "@pi-gui/session-driver";
import { splitQuestionTitle } from "../../contracts/question-dialogs";
import type { TranscriptMessage } from "../../contracts/timeline-types";

/** The marked questions after which no user message follows, in transcript order. */
export function cutOffQuestions(
  transcript: readonly TranscriptMessage[],
  requestIds: readonly string[],
): SessionTranscriptQuestion[] {
  const picked: SessionTranscriptQuestion[] = [];
  let userMessageSeen = false;
  for (let index = transcript.length - 1; index >= 0; index -= 1) {
    const item = transcript[index]!;
    if (item.kind === "message" && item.role === "user") userMessageSeen = true;
    else if (item.kind === "question" && !userMessageSeen && requestIds.includes(item.requestId)) {
      picked.unshift(item);
    }
  }
  return picked;
}

export function cutOffQuestionsNotice(questions: readonly SessionTranscriptQuestion[]): string {
  const lines = questions.map((item) => {
    const heading = JSON.stringify(splitQuestionTitle(item.question.title).heading);
    return item.question.kind === "select"
      ? `- ${heading} (options: ${item.question.options.map((option) => JSON.stringify(option)).join(", ")})`
      : `- ${heading}`;
  });
  return [
    "The app stopped while this thread waited for an answer, so it closed these questions (quoted as the cards showed them):",
    ...lines,
    "The user did not answer them and did not close them. Nothing was approved or chosen. If a tool result said the user closed, declined or did not approve one of them, that result was wrong.",
    "Ask each question again now. If a tool call of yours asked it, call that tool again: ask_user for a question, set_stage for an approval, so the gate runs again and the user sees a new card. If none of your tool calls asked it, end your turn.",
  ].join("\n");
}

/** What a lifecycle lead is told when the app stopped in the middle of its turn. */
export const CUT_OFF_TURN_NOTICE = [
  "The app stopped while this thread was working, so its turn was cut off.",
  "A tool call that was running then has no result. It may have finished, finished in part or not started.",
  "Check the state of the work first, then continue from there. If your last tool call was set_stage, call it again so that its gate runs again.",
].join("\n");

/** The message a thread gets after a launch: its questions to ask again, or else a lead's cut-off turn. */
export function cutOffNotice(
  questions: readonly SessionTranscriptQuestion[],
  leadWasRunning: boolean,
): string | undefined {
  if (questions.length > 0) return cutOffQuestionsNotice(questions);
  return leadWasRunning ? CUT_OFF_TURN_NOTICE : undefined;
}
