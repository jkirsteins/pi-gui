/** What a lifecycle lead is told when the app stopped in the middle of its turn. */
export const CUT_OFF_TURN_NOTICE = [
  "The app stopped while this thread was working, so its turn was cut off.",
  "A tool call that was running then has no result. It may have finished, finished in part or not started.",
  "Check the state of the work first, then continue from there. If your last tool call was set_stage, call it again so that its gate runs again.",
].join("\n");

/**
 * The message a thread gets after a launch: a lead cut off mid-turn is told to continue, unless it
 * shows a card again, whose answer then starts its next run.
 */
export function cutOffNotice(leadWasRunning: boolean, showsCard: boolean): string | undefined {
  return leadWasRunning && !showsCard ? CUT_OFF_TURN_NOTICE : undefined;
}
