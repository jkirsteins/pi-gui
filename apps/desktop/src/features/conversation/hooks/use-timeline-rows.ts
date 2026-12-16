import { useMemo } from "react";
import type { DesktopAppState } from "../../../../contracts/desktop-state";
import { openQuestionIds as openQuestions } from "../../../../contracts/workflow-cards";
import type { TimelineTranscriptItem } from "../../../../contracts/timeline-types";
import type { TurnChangeSummary } from "../../../../contracts/review";
import { buildDisplayTimelineItems } from "../timeline-turns";

const NO_QUESTIONS: ReadonlySet<string> = new Set();

/** The timeline's display rows. A question whose card is open is drawn open. */
export function useTimelineRows(input: {
  readonly transcript: readonly TimelineTranscriptItem[];
  readonly running: boolean;
  readonly runningSince: string | undefined;
  readonly turnChanges: readonly TurnChangeSummary[];
  readonly snapshot: DesktopAppState | null | undefined;
  readonly workspaceId: string | undefined;
  readonly sessionId: string | undefined;
}) {
  const { transcript, running, runningSince, turnChanges, snapshot, workspaceId, sessionId } =
    input;
  const openQuestionIds = useMemo(
    () =>
      snapshot && workspaceId && sessionId
        ? openQuestions(snapshot, { workspaceId, sessionId })
        : NO_QUESTIONS,
    [snapshot, workspaceId, sessionId],
  );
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
