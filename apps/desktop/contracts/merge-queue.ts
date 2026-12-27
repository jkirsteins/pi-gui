import { splitStageTitle } from "./stage-title";

export const MERGE_QUEUE_FILE_VERSION = 1;

export type MergeQueueStep = "waiting" | "updating" | "checks" | "merging" | "fixing";
export type MergeQueueFix = "ci" | "update" | "merge";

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
  /** Last seen, for waiting and fixing entries. */
  readonly green?: boolean;
  /** At checks and merging. */
  readonly testedHead?: string;
  readonly testedBase?: string;
  /** The tested head whose failed runs were re-run. */
  readonly rerunHead?: string;
  /** The details URLs of the failed jobs the re-run replaced; GitHub may still list them. */
  readonly rerunJobs?: readonly string[];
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
  /** At checks: the failed runs of the tested commit were re-run. */
  readonly rerun: boolean;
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

function stepTextOf(entry: {
  step: MergeQueueStep;
  fix?: MergeQueueFix;
  green: boolean;
  rerun: boolean;
}): string {
  switch (entry.step) {
    case "waiting":
      return entry.green ? "Waiting for its turn" : "Waiting for its checks to pass";
    case "updating":
      return "Updating the branch";
    case "checks":
      return entry.rerun ? "Re-running failed checks" : "Waiting for CI";
    case "merging":
      return "Merging";
    case "fixing":
      return entry.fix === "update"
        ? "Fixing the update with base"
        : entry.fix === "merge"
          ? "Fixing the merge"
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
      return `${APPROVED}${place}${entry.green ? "" : ", checks not passing"}`;
    }
    case "updating":
      return `${APPROVED}updating with base`;
    case "checks":
      return `${APPROVED}${entry.rerun ? "re-running failed checks" : "waiting for CI"}`;
    case "merging":
      return `${APPROVED}merging`;
    case "fixing":
      return `${APPROVED}${
        entry.fix === "update"
          ? "fixing the update with base"
          : entry.fix === "merge"
            ? "fixing the merge"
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
        rerun,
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

export interface MergeQueueMark {
  readonly text: string;
  readonly attention: boolean;
}

/** The merge status line and the short mark of each queued lead, by `workspaceId:sessionId`. */
export function mergeStatusByThread(
  lanes: readonly MergeQueueLaneView[],
): Map<string, { readonly status: string; readonly mark: MergeQueueMark }> {
  const result = new Map<string, { readonly status: string; readonly mark: MergeQueueMark }>();
  for (const lane of lanes) {
    for (const entry of lane.entries) {
      result.set(`${entry.workspaceId}:${entry.sessionId}`, {
        status: entry.statusText,
        mark: mergeQueueMark(entry),
      });
    }
  }
  return result;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** How long ago, as "just now", "<n> min ago", "<n> h ago" or "<n> d ago". */
export function agoText(iso: string, nowMs: number): string {
  const elapsed = Math.max(0, nowMs - Date.parse(iso));
  if (elapsed < MINUTE_MS) return "just now";
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min ago`;
  if (elapsed < 24 * HOUR_MS) return `${Math.floor(elapsed / HOUR_MS)} h ago`;
  return `${Math.floor(elapsed / (24 * HOUR_MS))} d ago`;
}

/** How long a merged task was in the queue, as "<n> s", "<n> min" or "<n> h". */
export function queuedForText(joinedAt: string, mergedAt: string): string {
  const elapsed = Math.max(0, Date.parse(mergedAt) - Date.parse(joinedAt));
  if (elapsed < MINUTE_MS) return `${Math.floor(elapsed / 1000)} s`;
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min`;
  return `${Math.floor(elapsed / HOUR_MS)} h`;
}

export interface MergeQueueSummary {
  readonly text: string;
  /** A lane is paused or a task is being fixed. */
  readonly attention: boolean;
  /** Tasks in the queue. */
  readonly count: number;
}

/** The one line the collapsed Merge queue row shows. */
export function mergeQueueSummary(
  lanes: readonly MergeQueueLaneView[],
  merged: readonly MergeQueueMergedRecord[],
  nowMs: number,
): MergeQueueSummary {
  if (lanes.length === 0) {
    const last = merged[0];
    return {
      text: last ? `Empty - last merge ${agoText(last.mergedAt, nowMs)}` : "Empty",
      attention: false,
      count: 0,
    };
  }
  const entries = lanes.flatMap((lane) => lane.entries);
  const paused = lanes.filter((lane) => lane.activity === "paused").length;
  const merging = entries.filter((entry) => entry.head).length;
  const fixing = entries.filter((entry) => entry.step === "fixing").length;
  const waiting = entries.length - merging - fixing;
  const parts = [
    paused === 1 ? "Lane paused" : paused > 1 ? `${paused} lanes paused` : null,
    merging > 0 ? `${merging} merging` : null,
    waiting > 0 ? `${waiting} waiting` : null,
    fixing > 0 ? `${fixing} fixing` : null,
  ].filter((part) => part !== null);
  return { text: parts.join(", "), attention: paused > 0 || fixing > 0, count: entries.length };
}

/** The short mark on a queued thread's row: its place, "Head" or "Fixing". */
export function mergeQueueMark(entry: MergeQueueEntryView): MergeQueueMark {
  if (entry.step === "fixing") return { text: "Fixing", attention: true };
  if (entry.head) return { text: "Head", attention: false };
  return { text: String(entry.position ?? 1), attention: false };
}
