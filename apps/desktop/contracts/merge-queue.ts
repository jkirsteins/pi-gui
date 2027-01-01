import { splitStageTitle } from "./stage-title";

export const MERGE_QUEUE_FILE_VERSION = 1;

export type MergeQueueStep = "waiting" | "updating" | "checks" | "merging" | "fixing";
export type MergeQueueFix = "ci" | "update" | "merge";

/** The checks of a pull request's head commit, as the last pass saw them. */
export interface MergeQueueChecks {
  readonly total: number;
  /** Ended, passed or not. */
  readonly done: number;
  /** The names of the failed ones. */
  readonly failed: readonly string[];
}

export interface MergeQueueEntryRecord {
  readonly id: string;
  /** The lead thread. */
  readonly workspaceId: string;
  readonly sessionId: string;
  /** The lead's worktree, for `readState`. */
  readonly path: string;
  /** `owner/name`. */
  readonly repository: string;
  readonly base: string;
  readonly pr: number;
  readonly url: string;
  /** ISO time of the first join. */
  readonly joinedAt: string;
  readonly step: MergeQueueStep;
  /** ISO time the step started. */
  readonly stepSince: string;
  /** Only at step `fixing`. */
  readonly fix?: MergeQueueFix;
  /** Only at step `fixing`: the head commit that failed. */
  readonly failedHead?: string;
  /** Last seen, for waiting and fixing entries. */
  readonly green?: boolean;
  /** Last seen. */
  readonly checks?: MergeQueueChecks;
  /** At checks and merging. */
  readonly testedHead?: string;
  readonly testedBase?: string;
  /** The tested head whose failed runs were re-run. */
  readonly rerunHead?: string;
  /** The details URLs of the failed jobs the re-run replaced; GitHub may still list them. */
  readonly rerunJobs?: readonly string[];
  /** While waiting: the head commit whose required checks did not end, and when they were first seen. */
  readonly pendingHead?: string;
  readonly pendingSince?: string;
  /** The entry's eject to fixing CI is in its lane's count. */
  readonly ejectCounted?: string;
  /** While fixing CI: the failed checks, when every one of them waits for a new run. */
  readonly retrying?: readonly string[];
}

/** A pull request that merged while it was in the queue. */
export interface MergeQueueMergedRecord {
  readonly id: string;
  /** The lead thread; it may be archived by now. */
  readonly workspaceId: string;
  readonly sessionId: string;
  /** The task's title as its thread row shows it, at the time of the merge. */
  readonly title: string;
  readonly backlogTask?: string;
  readonly repository: string;
  readonly base: string;
  readonly pr: number;
  readonly url: string;
  /** ISO times: when the task joined the queue and when the queue saw it merged. */
  readonly joinedAt: string;
  readonly mergedAt: string;
}

/** The queue keeps this many merges, newest first. */
export const MERGED_HISTORY_MAX = 10;

export interface MergeLaneRecord {
  readonly repository: string;
  readonly base: string;
  readonly ejectsInRow: number;
  readonly pausedAt?: string;
}

/** A ':' cannot be in a branch name. */
export const mergeLaneId = (repository: string, base: string) => `${repository}:${base}`;
export const mergeLaneLabel = (repository: string, base: string) => `${repository} into ${base}`;

export const MERGE_PAUSE_TEXT = "Paused after 3 ejects in a row";
export const EJECTS_TO_PAUSE = 3;

export interface MergeQueueEntryView {
  readonly id: string;
  readonly workspaceId: string;
  readonly sessionId: string;
  /** The thread's title without its stage tag and backlog id, as the thread row shows it. */
  readonly title: string;
  readonly backlogTask?: string;
  readonly pr: number;
  /** 1-based place in the lane's order; none for a fixing entry. */
  readonly position?: number;
  /** Entries in the lane's order. */
  readonly count: number;
  readonly head: boolean;
  readonly step: MergeQueueStep;
  readonly fix?: MergeQueueFix;
  /** Waiting entries are green until a pass sees otherwise. */
  readonly green: boolean;
  readonly checks?: MergeQueueChecks;
  /** At checks: the failed runs of the tested commit were re-run. */
  readonly rerun: boolean;
  readonly retrying?: readonly string[];
  readonly stepText: string;
  readonly statusText: string;
  readonly stepSince: string;
}

export interface MergeQueueLaneView {
  readonly id: string;
  readonly label: string;
  readonly activity: "active" | "waiting" | "paused";
  readonly pausedText?: string;
  readonly entries: readonly MergeQueueEntryView[];
}

const APPROVED = "Approved for merge - ";
const isHeadStep = (step: MergeQueueStep) =>
  step === "updating" || step === "checks" || step === "merging";

const progressOf = (checks: MergeQueueChecks | undefined): string | undefined =>
  checks && checks.total > 0 ? `${checks.done} of ${checks.total}` : undefined;

function stepTextOf(entry: {
  step: MergeQueueStep;
  fix?: MergeQueueFix;
  green: boolean;
  checks?: MergeQueueChecks;
  rerun: boolean;
  retrying?: readonly string[];
}): string {
  const progress = progressOf(entry.checks);
  switch (entry.step) {
    case "waiting": {
      if (entry.green) return "Waiting for its turn";
      if (entry.checks?.failed.length) {
        const running = entry.checks.done < entry.checks.total ? ` - ${progress} done` : "";
        return `Checks failing: ${entry.checks.failed.join(", ")}${running}`;
      }
      return progress ? `Checks running - ${progress} done` : "Waiting for its checks to pass";
    }
    case "updating":
      return "Updating the branch";
    case "checks":
      if (entry.rerun) return "Re-running failed checks";
      return progress ? `Waiting for CI - ${progress} checks done` : "Waiting for CI";
    case "merging":
      return "Merging";
    case "fixing":
      return entry.fix === "update"
        ? "Fixing the update with base"
        : entry.fix === "merge"
          ? "Fixing the merge"
          : entry.retrying?.length
            ? `Waiting to retry ${entry.retrying.join(", ")}`
            : "Fixing CI";
  }
}

/** The line a task's row and thread show, "Approved for merge - <what>". */
export function mergeStatusText(
  entry: MergeQueueEntryView,
  lane: Pick<MergeQueueLaneView, "activity">,
): string {
  switch (entry.step) {
    case "waiting": {
      const place = `${entry.position ?? 1} of ${entry.count} in queue`;
      if (lane.activity === "paused") return `${APPROVED}${place}, lane paused`;
      if (entry.green) return `${APPROVED}${place}`;
      const progress = progressOf(entry.checks);
      const checks = entry.checks?.failed.length
        ? `failing: ${entry.checks.failed.join(", ")}`
        : progress
          ? `checks running, ${progress} done`
          : "checks not passing";
      return `${APPROVED}${place}, ${checks}`;
    }
    case "updating":
      return `${APPROVED}updating with base`;
    case "checks": {
      if (entry.rerun) return `${APPROVED}re-running failed checks`;
      const progress = progressOf(entry.checks);
      return `${APPROVED}waiting for CI${progress ? `, ${progress} checks done` : ""}`;
    }
    case "merging":
      return `${APPROVED}merging`;
    case "fixing":
      return `${APPROVED}${
        entry.fix === "update"
          ? "fixing the update with base"
          : entry.fix === "merge"
            ? "fixing the merge"
            : entry.retrying?.length
              ? `waiting to retry ${entry.retrying.join(", ")}`
              : "fixing CI"
      }`;
  }
}

/** A thread title as the queue shows it: the same split as the thread row. */
export function shownTitle(threadTitle: string): { title: string; backlogTask?: string } {
  const { title, backlogTask } = splitStageTitle(threadTitle);
  return { title, ...(backlogTask ? { backlogTask } : {}) };
}

/**
 * The lanes as the window shows them. Entries keep their order in one list: a lane's order is its
 * non-fixing entries, followed in the view by its fixing entries.
 */
export function mergeQueueViews(
  entries: readonly MergeQueueEntryRecord[],
  lanes: readonly MergeLaneRecord[],
  titleOf: (entry: MergeQueueEntryRecord) => string,
): MergeQueueLaneView[] {
  const laneIds: string[] = [];
  const firstJoin = new Map<string, string>();
  for (const entry of entries) {
    const id = mergeLaneId(entry.repository, entry.base);
    const known = firstJoin.get(id);
    if (known === undefined) laneIds.push(id);
    if (known === undefined || entry.joinedAt < known) firstJoin.set(id, entry.joinedAt);
  }
  laneIds.sort((a, b) => {
    const left = firstJoin.get(a)!;
    const right = firstJoin.get(b)!;
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const records = new Map(lanes.map((lane) => [mergeLaneId(lane.repository, lane.base), lane]));
  for (const lane of lanes) {
    const id = mergeLaneId(lane.repository, lane.base);
    if (!firstJoin.has(id)) laneIds.push(id);
  }
  return laneIds.map((id) => {
    const laneEntries = entries.filter((entry) => mergeLaneId(entry.repository, entry.base) === id);
    const record = records.get(id);
    const first = laneEntries[0] ?? record!;
    const ordered = laneEntries.filter((entry) => entry.step !== "fixing");
    const fixing = laneEntries.filter((entry) => entry.step === "fixing");
    const paused = record?.pausedAt !== undefined;
    const activity: MergeQueueLaneView["activity"] = paused
      ? "paused"
      : ordered.some((entry) => isHeadStep(entry.step))
        ? "active"
        : "waiting";
    const viewOf = (entry: MergeQueueEntryRecord, position?: number): MergeQueueEntryView => {
      const green = entry.green !== false;
      const rerun =
        entry.step === "checks" &&
        entry.rerunHead !== undefined &&
        entry.rerunHead === entry.testedHead;
      const partial: Omit<MergeQueueEntryView, "stepText" | "statusText"> = {
        id: entry.id,
        workspaceId: entry.workspaceId,
        sessionId: entry.sessionId,
        ...shownTitle(titleOf(entry)),
        pr: entry.pr,
        ...(position === undefined ? {} : { position }),
        count: ordered.length,
        head: isHeadStep(entry.step),
        step: entry.step,
        ...(entry.fix ? { fix: entry.fix } : {}),
        green,
        ...(entry.checks ? { checks: entry.checks } : {}),
        rerun,
        ...(entry.retrying ? { retrying: entry.retrying } : {}),
        stepSince: entry.stepSince,
      };
      const view: MergeQueueEntryView = {
        ...partial,
        stepText: stepTextOf(partial),
        statusText: "",
      };
      return { ...view, statusText: mergeStatusText(view, { activity }) };
    };
    return {
      id,
      label: mergeLaneLabel(first.repository, first.base),
      activity,
      ...(paused ? { pausedText: MERGE_PAUSE_TEXT } : {}),
      entries: [
        ...ordered.map((entry, index) => viewOf(entry, index + 1)),
        ...fixing.map((entry) => viewOf(entry)),
      ],
    };
  });
}

/** Minutes the step has run, as "<n> min". */
export function stepElapsedText(stepSince: string, nowMs: number): string {
  return `${Math.max(0, Math.floor((nowMs - Date.parse(stepSince)) / 60000))} min`;
}

/** What the queue mark of a thread row is made from. */
export type MergeQueuePlace = Pick<MergeQueueEntryView, "step" | "head" | "position">;

/** The merge status line and the place of each queued lead, by `workspaceId:sessionId`. */
export function mergeStatusByThread(
  lanes: readonly MergeQueueLaneView[],
): Map<string, { readonly status: string; readonly place: MergeQueuePlace }> {
  const result = new Map<string, { readonly status: string; readonly place: MergeQueuePlace }>();
  for (const lane of lanes) {
    for (const entry of lane.entries) {
      result.set(`${entry.workspaceId}:${entry.sessionId}`, {
        status: entry.statusText,
        place: { step: entry.step, head: entry.head, position: entry.position },
      });
    }
  }
  return result;
}
