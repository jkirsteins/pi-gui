import { useMemo } from "react";
import type { TimelineTranscriptItem } from "../../../../contracts/timeline-types";
import type { SessionExtensionDialogRecord } from "../../../../contracts/desktop-state";
import { questionRequestIds } from "../../../../contracts/question-dialogs";
import type { TurnChangeSummary } from "../../../../contracts/review";
import { buildDisplayTimelineItems } from "../timeline-turns";

/** The timeline's display rows. A question record waits while its card is open in this render. */
export function useTimelineRows(input: {
  readonly transcript: readonly TimelineTranscriptItem[];
  readonly running: boolean;
  readonly runningSince: string | undefined;
  readonly turnChanges: readonly TurnChangeSummary[];
  readonly dialogs: readonly SessionExtensionDialogRecord[] | undefined;
}) {
  const { transcript, running, runningSince, turnChanges, dialogs } = input;
  const openQuestionIds = useMemo(() => questionRequestIds(dialogs), [dialogs]);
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
