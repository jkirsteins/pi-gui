import { useEffect, useSyncExternalStore } from "react";
import { windowCore } from "../../../contracts/client-core";
import {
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
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  MergeQueueIcon,
  PauseIcon,
  WrenchIcon,
} from "../../ui/icons";

const ACTIVITY_LABEL = { active: "Active", waiting: "Waiting", paused: "Paused" } as const;

const MINUTE_MS = 60_000;

const CHEVRON = { open: ChevronDownIcon, closed: ChevronRightIcon } as const;

const CHIP_ICON = {
  paused: PauseIcon,
  merging: MergeQueueIcon,
  waiting: ClockIcon,
  fixing: WrenchIcon,
} as const;

interface ThreadTarget {
  readonly workspaceId: string;
  readonly sessionId: string;
}

interface SectionProps {
  readonly lanes: readonly MergeQueueLaneView[];
  /** The last merges that went through the queue, newest first. */
  readonly merged: readonly MergeQueueMergedRecord[];
  /** The `workspaceId:sessionId` of every thread the sidebar lists. A merged row of another thread opens nothing. */
  readonly listedThreads: ReadonlySet<string>;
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
  listedThreads,
  api,
  runStateAction,
  onSelectSession,
}: SectionProps) {
  useSyncExternalStore(windowCore.subscribeMergeQueueRow, windowCore.mergeQueueRevision);
  useEffect(() => {
    const tick = () => windowCore.mergeQueueTick(Date.now());
    tick();
    const timer = setInterval(tick, MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  const view = windowCore.mergeQueueRowView(lanes, merged, listedThreads);
  // A failed Resume or Leave queue stays visible when the details are closed.
  const alertLanes = view.alertLanes.map((index) => lanes[index]!);
  const statuses = useActionStatuses([
    ...alertLanes.map((lane) => mergeLaneResumeKey(lane.id)),
    ...alertLanes.flatMap((lane) =>
      lane.entries.map((entry) => mergeQueueLeaveKey(entry.workspaceId, entry.sessionId)),
    ),
  ]);
  const Chevron = CHEVRON[view.state];
  return (
    <section className="merge-queue" aria-label="Merge queue" data-testid="merge-queue">
      <h3 className="merge-queue__heading">
        <button
          aria-expanded={view.state === "open"}
          aria-label={`Merge queue, ${view.summary.text}`}
          className="merge-queue__toggle"
          data-testid="merge-queue-toggle"
          type="button"
          onClick={() => windowCore.mergeQueueToggle()}
        >
          <span className="merge-queue__chevron" aria-hidden="true">
            <Chevron />
          </span>
          <span className="merge-queue__title">Merge queue</span>
          <span
            className="merge-queue__summary"
            data-attention={String(view.summary.attention)}
            data-testid="merge-queue-summary"
          >
            {view.summary.chips.map((chip) => {
              const ChipIcon = CHIP_ICON[chip.kind];
              return (
                <span
                  key={chip.kind}
                  className="merge-queue__chip"
                  data-kind={chip.kind}
                  data-testid={`merge-queue-chip-${chip.kind}`}
                >
                  <ChipIcon />
                  {chip.count}
                </span>
              );
            })}
            {view.summary.emptyText}
          </span>
        </button>
      </h3>
      {view.shownLanes.map((index) => (
        <MergeLane
          key={lanes[index]!.id}
          lane={lanes[index]!}
          api={api}
          runStateAction={runStateAction}
          onSelectSession={onSelectSession}
        />
      ))}
      {view.mergedGroups.map((group) => (
        <div
          key="merged"
          className="merge-lane"
          role="group"
          aria-label="Recently merged"
          data-testid="merge-queue-merged"
        >
          <div className="merge-lane__head">
            <span className="merge-lane__label">Recently merged</span>
          </div>
          {group.rows.map((row) => {
            const Row = MERGED_ROW[row.kind];
            const record = merged[row.index]!;
            return (
              <Row
                key={record.id}
                record={record}
                queuedFor={row.queuedFor}
                onOpen={onSelectSession}
              />
            );
          })}
        </div>
      ))}
      <ActionErrorAlert statuses={statuses} className="merge-lane__error" />
    </section>
  );
}

interface MergedRowProps {
  readonly record: MergeQueueMergedRecord;
  readonly queuedFor: string;
  readonly onOpen: (target: ThreadTarget) => void;
}

function MergedRowContent({ record, queuedFor }: Pick<MergedRowProps, "record" | "queuedFor">) {
  const time = new Date(record.mergedAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return (
    <>
      <span className="merge-queue-entry__title">
        {record.title}
        <TaskSuffix task={record.backlogTask} />
      </span>
      <span className="merge-queue-entry__step">
        #{record.pr} - {time} - {queuedFor} in queue
      </span>
    </>
  );
}

function OpenMergedRow({ record, queuedFor, onOpen }: MergedRowProps) {
  return (
    <button
      className="merge-queue-entry__open"
      data-testid="merge-queue-merged-row"
      type="button"
      onClick={() => onOpen({ workspaceId: record.workspaceId, sessionId: record.sessionId })}
    >
      <MergedRowContent record={record} queuedFor={queuedFor} />
    </button>
  );
}

function GoneMergedRow({ record, queuedFor }: MergedRowProps) {
  return (
    <div
      className="merge-queue-entry__open merge-queue-entry__open--gone"
      data-testid="merge-queue-merged-row"
    >
      <MergedRowContent record={record} queuedFor={queuedFor} />
    </div>
  );
}

const MERGED_ROW = { open: OpenMergedRow, gone: GoneMergedRow } as const;

function TaskSuffix({ task }: { readonly task: string | undefined }) {
  return task ? <span className="merge-queue-entry__task"> {task}</span> : null;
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
          <TaskSuffix task={entry.backlogTask} />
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
