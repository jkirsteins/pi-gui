import { useEffect, useState } from "react";
import { stepElapsedText, type MergeQueueLaneView } from "../../../contracts/merge-queue";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { mergeQueueLeaveKey } from "../../app/actions/action-keys";
import { ActionErrorAlert } from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";

const MINUTE_MS = 60_000;

/** The place of a queued task, above the composer of its lead thread. */
export function MergeQueueStatus({
  lanes,
  thread: { workspaceId, sessionId },
  api,
  runStateAction,
}: {
  readonly lanes: readonly MergeQueueLaneView[];
  readonly thread: { readonly workspaceId: string; readonly sessionId: string };
  readonly api: Pick<PiDesktopApi, "leaveMergeQueue">;
  readonly runStateAction: RunStateAction;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  const statuses = useActionStatuses([mergeQueueLeaveKey(workspaceId, sessionId)]);
  const lane = lanes.find((candidate) =>
    candidate.entries.some(
      (entry) => entry.workspaceId === workspaceId && entry.sessionId === sessionId,
    ),
  );
  const entry = lane?.entries.find(
    (candidate) => candidate.workspaceId === workspaceId && candidate.sessionId === sessionId,
  );
  if (!lane || !entry) return null;
  return (
    <>
      <div className="merge-queue-status" data-testid="merge-queue-status">
        <span className="merge-queue-status__lane">{lane.label}</span>
        <span className="merge-queue-status__text">{entry.statusText}</span>
        {entry.head ? <span className="merge-queue-status__head">Head</span> : null}
        <span className="merge-queue-status__elapsed">{stepElapsedText(entry.stepSince, now)}</span>
        <button
          className="button button--secondary"
          type="button"
          onClick={() => {
            void runStateAction({
              key: mergeQueueLeaveKey(workspaceId, sessionId),
              label: "Leaving the merge queue...",
              run: () => api.leaveMergeQueue({ workspaceId, sessionId }),
            }).catch(logUnexpectedActionError);
          }}
        >
          Leave queue
        </button>
      </div>
      <ActionErrorAlert statuses={statuses} className="merge-queue-status__error" />
    </>
  );
}
