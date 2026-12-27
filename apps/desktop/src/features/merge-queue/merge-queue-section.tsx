import { useEffect, useState } from "react";
import {
  mergeQueueSummary,
  queuedForText,
  type MergeQueueLaneView,
  type MergeQueueMergedRecord,
} from "../../../contracts/merge-queue";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { mergeLaneResumeKey, mergeQueueLeaveKey } from "../../app/actions/action-keys";
import { ActionErrorAlert } from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { ChevronDownIcon, ChevronRightIcon } from "../../ui/icons";

const ACTIVITY_LABEL = { active: "Active", waiting: "Waiting", paused: "Paused" } as const;

const MINUTE_MS = 60_000;

interface ThreadTarget {
  readonly workspaceId: string;
  readonly sessionId: string;
}

interface SectionProps {
  readonly lanes: readonly MergeQueueLaneView[];
  /** The last merges that went through the queue, newest first. */
  readonly merged: readonly MergeQueueMergedRecord[];
  /** False for a thread that is archived or gone: its merged row opens nothing. */
  readonly threadExists: (target: ThreadTarget) => boolean;
  readonly api: Pick<PiDesktopApi, "leaveMergeQueue" | "resumeMergeLane">;
  readonly runStateAction: RunStateAction;
  readonly onSelectSession: (target: ThreadTarget) => void;
}

type RowProps = Pick<SectionProps, "api" | "runStateAction" | "onSelectSession">;

/**
 * One row for every project, always shown: a summary of the merge queue. Open, it lists each lane
 * with its tasks in order and the last merges.
 */
export function MergeQueueSection({
  lanes,
  merged,
  threadExists,
  api,
  runStateAction,
  onSelectSession,
}: SectionProps) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  // A failed Resume or Leave queue stays visible when the details are closed.
  const statuses = useActionStatuses([
    ...lanes.map((lane) => mergeLaneResumeKey(lane.id)),
    ...lanes.flatMap((lane) =>
      lane.entries.map((entry) => mergeQueueLeaveKey(entry.workspaceId, entry.sessionId)),
    ),
  ]);
  const summary = mergeQueueSummary(lanes, merged, now);
  return (
    <section className="merge-queue" aria-label="Merge queue" data-testid="merge-queue">
      <h3 className="merge-queue__heading">
        <button
          aria-expanded={open}
          className="merge-queue__toggle"
          data-testid="merge-queue-toggle"
          type="button"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="merge-queue__chevron" aria-hidden="true">
            {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          </span>
          <span className="merge-queue__title">Merge queue</span>
          <span
            className="merge-queue__summary"
            data-attention={summary.attention ? "true" : "false"}
            data-testid="merge-queue-summary"
          >
            {summary.text}
          </span>
        </button>
      </h3>
      {open ? (
        <>
          {lanes.map((lane) => (
            <MergeLane
              key={lane.id}
              lane={lane}
              api={api}
              runStateAction={runStateAction}
              onSelectSession={onSelectSession}
            />
          ))}
          {merged.length > 0 ? (
            <div
              className="merge-lane"
              role="group"
              aria-label="Recently merged"
              data-testid="merge-queue-merged"
            >
              <div className="merge-lane__head">
                <span className="merge-lane__label">Recently merged</span>
              </div>
              {merged.map((record) => (
                <MergedRow
                  key={record.id}
                  record={record}
                  onOpen={threadExists(record) ? onSelectSession : undefined}
                />
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <ActionErrorAlert statuses={statuses} className="merge-lane__error" />
      )}
    </section>
  );
}

function MergedRow({
  record,
  onOpen,
}: {
  readonly record: MergeQueueMergedRecord;
  /** Absent when the thread is archived or gone. */
  readonly onOpen: ((target: ThreadTarget) => void) | undefined;
}) {
  const time = new Date(record.mergedAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const content = (
    <>
      <span className="merge-queue-entry__title">
        {record.title}
        {record.backlogTask ? (
          <span className="merge-queue-entry__task"> {record.backlogTask}</span>
        ) : null}
      </span>
      <span className="merge-queue-entry__step">
        #{record.pr} - {time} - {queuedForText(record.joinedAt, record.mergedAt)} in queue
      </span>
    </>
  );
  return onOpen ? (
    <button
      className="merge-queue-entry__open"
      data-testid="merge-queue-merged-row"
      type="button"
      onClick={() => onOpen({ workspaceId: record.workspaceId, sessionId: record.sessionId })}
    >
      {content}
    </button>
  ) : (
    <div
      className="merge-queue-entry__open merge-queue-entry__open--gone"
      data-testid="merge-queue-merged-row"
    >
      {content}
    </div>
  );
}

function MergeLane({
  lane,
  api,
  runStateAction,
  onSelectSession,
}: RowProps & { readonly lane: MergeQueueLaneView }) {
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
}: RowProps & { readonly entry: MergeQueueLaneView["entries"][number] }) {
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
        <span className="merge-queue-entry__title">
          {entry.title}
          {entry.backlogTask ? (
            <span className="merge-queue-entry__task"> {entry.backlogTask}</span>
          ) : null}
        </span>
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
