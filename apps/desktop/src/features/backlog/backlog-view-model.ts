import type { BacklogTaskSummary } from "../../../contracts/backlog";
import { splitStageTitle } from "../threads/stage-title";

export type BacklogSort = "manual" | "priority" | "updated" | "newest" | "id";
export type BacklogGrouping = "status" | "priority" | "milestone" | "none";

export const BACKLOG_SORTS: readonly { readonly id: BacklogSort; readonly label: string }[] = [
  { id: "manual", label: "Manual order" },
  { id: "priority", label: "Priority" },
  { id: "updated", label: "Recently updated" },
  { id: "newest", label: "Newest" },
  { id: "id", label: "ID" },
];

export const BACKLOG_GROUPINGS: readonly {
  readonly id: BacklogGrouping;
  readonly label: string;
}[] = [
  { id: "status", label: "Status" },
  { id: "priority", label: "Priority" },
  { id: "milestone", label: "Milestone" },
  { id: "none", label: "No grouping" },
];

export interface BacklogGroup {
  readonly key: string;
  readonly label: string;
  readonly tasks: readonly BacklogTaskSummary[];
}

const PRIORITY_RANK: Readonly<Record<string, number>> = { high: 0, medium: 1, low: 2 };
const PRIORITY_LABELS = ["High", "Medium", "Low", "No priority"] as const;

function priorityRank(task: BacklogTaskSummary): number {
  return PRIORITY_RANK[task.priority ?? ""] ?? 3;
}

function idNumbers(id: string): number[] {
  const tail = id.slice(id.indexOf("-") + 1);
  return tail.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

function compareIdNumbers(left: string, right: string): number {
  const a = idNumbers(left);
  const b = idNumbers(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? -1) - (b[index] ?? -1);
    if (difference !== 0) return difference;
  }
  return left.localeCompare(right);
}

function compareManual(left: BacklogTaskSummary, right: BacklogTaskSummary): number {
  const leftOrdinal = left.ordinal ?? Number.POSITIVE_INFINITY;
  const rightOrdinal = right.ordinal ?? Number.POSITIVE_INFINITY;
  if (leftOrdinal !== rightOrdinal) return leftOrdinal < rightOrdinal ? -1 : 1;
  return compareIdNumbers(left.id, right.id);
}

function time(value: string | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

function newestFirst(left: number, right: number): number {
  if (left === right) return 0;
  return left > right ? -1 : 1;
}

export function sortTasks(
  tasks: readonly BacklogTaskSummary[],
  sort: BacklogSort,
): BacklogTaskSummary[] {
  const compare = (left: BacklogTaskSummary, right: BacklogTaskSummary): number => {
    switch (sort) {
      case "priority":
        return priorityRank(left) - priorityRank(right);
      case "updated":
        return newestFirst(
          time(left.updatedAt ?? left.createdAt),
          time(right.updatedAt ?? right.createdAt),
        );
      case "newest":
        return newestFirst(time(left.createdAt), time(right.createdAt));
      case "id":
        return compareIdNumbers(left.id, right.id);
      case "manual":
        return 0;
    }
  };
  return [...tasks].sort((left, right) => compare(left, right) || compareManual(left, right));
}

export function filterTasks(
  tasks: readonly BacklogTaskSummary[],
  query: string,
): readonly BacklogTaskSummary[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return tasks;
  return tasks.filter(
    (task) =>
      task.id.toLowerCase().includes(needle) ||
      task.title.toLowerCase().includes(needle) ||
      task.labels.some((label) => label.toLowerCase().includes(needle)),
  );
}

/** The last configured status means done. */
export function doneStatus(statuses: readonly string[]): string | undefined {
  return statuses.at(-1);
}

export function hideDone(
  tasks: readonly BacklogTaskSummary[],
  statuses: readonly string[],
  showDone: boolean,
): readonly BacklogTaskSummary[] {
  const done = doneStatus(statuses);
  return showDone || done === undefined ? tasks : tasks.filter((task) => task.status !== done);
}

/** Configured statuses first, then others in the order they are first seen. */
export function orderedStatuses(
  tasks: readonly BacklogTaskSummary[],
  statuses: readonly string[],
): string[] {
  const result = [...statuses];
  for (const task of tasks) {
    if (!result.includes(task.status)) result.push(task.status);
  }
  return result;
}

export function groupTasks(
  tasks: readonly BacklogTaskSummary[],
  grouping: BacklogGrouping,
  statuses: readonly string[],
  sort: BacklogSort,
): BacklogGroup[] {
  const sorted = sortTasks(tasks, sort);
  const build = (labels: readonly string[], keyOf: (task: BacklogTaskSummary) => string) =>
    labels
      .map((label) => ({
        key: label,
        label,
        tasks: sorted.filter((task) => keyOf(task) === label),
      }))
      .filter((group) => group.tasks.length > 0);
  switch (grouping) {
    case "status":
      return build(orderedStatuses(tasks, statuses), (task) => task.status);
    case "priority":
      return build(PRIORITY_LABELS, (task) => PRIORITY_LABELS[priorityRank(task)]!);
    case "milestone": {
      const milestones = [
        ...new Set(tasks.flatMap((task) => (task.milestone ? [task.milestone] : []))),
      ];
      return build([...milestones, "No milestone"], (task) => task.milestone ?? "No milestone");
    }
    case "none":
      return sorted.length > 0 ? [{ key: "all", label: "All tasks", tasks: sorted }] : [];
  }
}

/** One column per status, empty ones included; the done column only when `showDone`. */
export function boardColumns(
  tasks: readonly BacklogTaskSummary[],
  statuses: readonly string[],
  sort: BacklogSort,
  showDone: boolean,
): BacklogGroup[] {
  const done = doneStatus(statuses);
  return orderedStatuses(tasks, statuses)
    .filter((status) => showDone || status !== done)
    .map((status) => ({
      key: status,
      label: status,
      tasks: sortTasks(
        tasks.filter((task) => task.status === status),
        sort,
      ),
    }));
}

/** A task is blocked while a dependency that exists in the list is not done. */
export function isBlocked(
  task: BacklogTaskSummary,
  tasks: readonly BacklogTaskSummary[],
  statuses: readonly string[],
): boolean {
  const done = doneStatus(statuses);
  return task.dependencies.some((dependency) => {
    const found = tasks.find((entry) => entry.id.toLowerCase() === dependency.toLowerCase());
    return found !== undefined && found.status !== done;
  });
}

/** Threads whose title carries the task ID, as the sidebar reads it. */
export function linkedThreads<T extends { readonly title: string }>(
  taskId: string,
  threads: readonly T[],
): T[] {
  const wanted = taskId.toLowerCase();
  return threads.filter(
    (thread) => splitStageTitle(thread.title).backlogTask?.toLowerCase() === wanted,
  );
}

/** Threads grouped by the task ID in their title (lower case), each list newest first. */
export function threadsByTaskId<
  T extends { readonly title: string; readonly lastActiveAt: string },
>(threads: readonly T[]): Map<string, T[]> {
  const byTask = new Map<string, T[]>();
  for (const thread of threads) {
    const id = splitStageTitle(thread.title).backlogTask?.toLowerCase();
    if (!id) continue;
    byTask.set(id, [...(byTask.get(id) ?? []), thread]);
  }
  for (const list of byTask.values()) {
    list.sort((left, right) => right.lastActiveAt.localeCompare(left.lastActiveAt));
  }
  return byTask;
}
