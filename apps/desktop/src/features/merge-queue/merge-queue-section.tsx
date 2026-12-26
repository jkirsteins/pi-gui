import type { MergeQueueLaneView } from "../../../contracts/merge-queue";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { mergeLaneResumeKey, mergeQueueLeaveKey } from "../../app/actions/action-keys";
import { ActionErrorAlert } from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";

const ACTIVITY_LABEL = { active: "Active", waiting: "Waiting", paused: "Paused" } as const;

interface SectionProps {
  readonly lanes: readonly MergeQueueLaneView[];
  readonly api: Pick<PiDesktopApi, "leaveMergeQueue" | "resumeMergeLane">;
  readonly runStateAction: RunStateAction;
  readonly onSelectSession: (target: { workspaceId: string; sessionId: string }) => void;
}

/** One section for every project: each lane of the merge queue, with its tasks in order. */
export function MergeQueueSection({ lanes, api, runStateAction, onSelectSession }: SectionProps) {
  if (lanes.length === 0) return null;
  return (
    <section className="merge-queue" aria-label="Merge queue" data-testid="merge-queue">
      <h3 className="merge-queue__heading">Merge queue</h3>
      {lanes.map((lane) => (
        <MergeLane
          key={lane.id}
          lane={lane}
          api={api}
          runStateAction={runStateAction}
          onSelectSession={onSelectSession}
        />
      ))}
    </section>
  );
}

function MergeLane({
  lane,
  api,
  runStateAction,
  onSelectSession,
}: Omit<SectionProps, "lanes"> & { readonly lane: MergeQueueLaneView }) {
  const resumeStatuses = useActionStatuses([mergeLaneResumeKey(lane.id)]);
  return (
    <div className="merge-lane" role="group" aria-label={lane.label} data-testid="merge-lane">
      <div className="merge-lane__head">
        <span className="merge-lane__label">{lane.label}</span>
        <span
          className={`merge-lane__activity merge-lane__activity--${lane.activity}`}
          data-testid="merge-lane-activity"
          data-activity={lane.activity}
        >
          {ACTIVITY_LABEL[lane.activity]}
        </span>
      </div>
      {lane.pausedText ? (
        <div className="merge-lane__paused">
          <span>{lane.pausedText}</span>
          <button
            className="paused-threads__button"
            type="button"
            onClick={() => {
              void runStateAction({
                key: mergeLaneResumeKey(lane.id),
                label: "Resuming the merge lane...",
                run: () => api.resumeMergeLane(lane.id),
              }).catch(logUnexpectedActionError);
            }}
          >
            Resume
          </button>
        </div>
      ) : null}
      <ActionErrorAlert statuses={resumeStatuses} className="merge-lane__error" />
      {lane.entries.map((entry) => (
        <MergeEntryRow
          key={entry.id}
          entry={entry}
          api={api}
          runStateAction={runStateAction}
          onSelectSession={onSelectSession}
        />
      ))}
    </div>
  );
}

function MergeEntryRow({
  entry,
  api,
  runStateAction,
  onSelectSession,
}: Omit<SectionProps, "lanes"> & { readonly entry: MergeQueueLaneView["entries"][number] }) {
  const statuses = useActionStatuses([mergeQueueLeaveKey(entry.workspaceId, entry.sessionId)]);
  return (
    <div className="merge-queue-entry">
      <button
        className="merge-queue-entry__open"
        data-testid="merge-queue-row"
        type="button"
        onClick={() =>
          onSelectSession({ workspaceId: entry.workspaceId, sessionId: entry.sessionId })
        }
      >
        <span className="merge-queue-entry__title">{entry.title}</span>
        <span className="merge-queue-entry__step">{entry.stepText}</span>
      </button>
      <button
        className="paused-threads__button merge-queue-entry__leave"
        type="button"
        aria-label={`Leave queue ${entry.title}`}
        onClick={() => {
          void runStateAction({
            key: mergeQueueLeaveKey(entry.workspaceId, entry.sessionId),
            label: "Leaving the merge queue...",
            run: () =>
              api.leaveMergeQueue({ workspaceId: entry.workspaceId, sessionId: entry.sessionId }),
          }).catch(logUnexpectedActionError);
        }}
      >
        Leave queue
      </button>
      <ActionErrorAlert statuses={statuses} className="merge-queue-entry__error" />
    </div>
  );
}
