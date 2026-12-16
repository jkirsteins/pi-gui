import { useMemo } from "react";
import type { TimelineTranscriptItem } from "../../../../contracts/timeline-types";
import type { TurnChangeSummary } from "../../../../contracts/review";
import { buildDisplayTimelineItems } from "../timeline-turns";

/** The timeline's display rows. A question whose card is open is drawn open. */
export function useTimelineRows(input: {
  readonly transcript: readonly TimelineTranscriptItem[];
  readonly running: boolean;
  readonly runningSince: string | undefined;
  readonly turnChanges: readonly TurnChangeSummary[];
  readonly openQuestionIds: ReadonlySet<string>;
}) {
  const { transcript, running, runningSince, turnChanges, openQuestionIds } = input;
  return useMemo(
    () =>
      buildDisplayTimelineItems(transcript, {
        openQuestionIds,
        lastTurnRunning: running,
        runningSince: running ? runningSince : undefined,
        turnChanges,
      }),
    [transcript, openQuestionIds, running, runningSince, turnChanges],
  );
}
