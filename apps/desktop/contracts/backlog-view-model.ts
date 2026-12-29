import type { BacklogTaskSummary } from "./backlog";
import { splitStageTitle } from "./stage-title";

export type BacklogSort = "manual" | "priority" | "updated" | "newest" | "id";
export type BacklogGrouping = "status" | "priority" | "milestone" | "type" | "epic" | "none";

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
  { id: "type", label: "Type" },
  { id: "epic", label: "Epic" },
  { id: "none", label: "No grouping" },
];

export type BacklogReadiness = "ready" | "blocked";

export interface BacklogFilters {
  readonly epics: boolean;
  readonly types: readonly string[];
  readonly priorities: readonly string[];
  readonly labels: readonly string[];
  readonly milestones: readonly string[];
  readonly readiness: readonly BacklogReadiness[];
}

export const NO_FILTERS: BacklogFilters = {
  epics: false,
  types: [],
  priorities: [],
  labels: [],
  milestones: [],
  readiness: [],
};

export interface BacklogFilterOptions {
  readonly types: readonly string[];
  readonly priorities: readonly string[];
  readonly labels: readonly string[];
  readonly milestones: readonly string[];
}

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

export function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Menu labels for type values, in the same order: title-cased, never "Epic" (the epic filter) and never the same twice. */
export function typeChoiceLabels(types: readonly string[]): string[] {
  const used = new Set<string>(["Epic"]);
  return types.map((type) => {
    let label = titleCase(type);
    while (used.has(label)) label += " (type)";
    used.add(label);
    return label;
  });
}

function sameId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

/** An epic is a task that another task names as its parent. */
export function isEpic(task: BacklogTaskSummary, allTasks: readonly BacklogTaskSummary[]): boolean {
  return allTasks.some(
    (entry) => entry.parentTaskId !== undefined && sameId(entry.parentTaskId, task.id),
  );
}

export function subtaskProgress(
  task: BacklogTaskSummary,
  allTasks: readonly BacklogTaskSummary[],
  statuses: readonly string[],
): { readonly done: number; readonly total: number } | undefined {
  const done = doneStatus(statuses);
  const subtasks = allTasks.filter(
    (entry) => entry.parentTaskId !== undefined && sameId(entry.parentTaskId, task.id),
  );
  if (subtasks.length === 0) return undefined;
  return { done: subtasks.filter((entry) => entry.status === done).length, total: subtasks.length };
}

export function applyFilters(
  tasks: readonly BacklogTaskSummary[],
  filters: BacklogFilters,
  allTasks: readonly BacklogTaskSummary[],
  statuses: readonly string[],
): readonly BacklogTaskSummary[] {
  const typeActive = filters.epics || filters.types.length > 0;
  return tasks.filter((task) => {
    if (
      typeActive &&
      !(filters.epics && isEpic(task, allTasks)) &&
      !(task.type !== undefined && filters.types.includes(task.type))
    ) {
      return false;
    }
    if (filters.priorities.length > 0 && !filters.priorities.includes(task.priority ?? "")) {
      return false;
    }
    if (filters.labels.length > 0 && !task.labels.some((label) => filters.labels.includes(label))) {
      return false;
    }
    if (filters.milestones.length > 0 && !filters.milestones.includes(task.milestone ?? "")) {
      return false;
    }
    if (filters.readiness.length > 0) {
      const matches =
        (filters.readiness.includes("ready") && task.isReady) ||
        (filters.readiness.includes("blocked") && isBlocked(task, allTasks, statuses));
      if (!matches) return false;
    }
    return true;
  });
}

function distinctSorted(values: readonly (string | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export function filterOptions(tasks: readonly BacklogTaskSummary[]): BacklogFilterOptions {
  const known = Object.keys(PRIORITY_RANK);
  const priorities = distinctSorted(tasks.map((task) => task.priority));
  return {
    types: distinctSorted(tasks.map((task) => task.type)),
    priorities: [
      ...known.filter((priority) => priorities.includes(priority)),
      ...priorities.filter((priority) => !known.includes(priority)),
    ],
    labels: distinctSorted(tasks.flatMap((task) => task.labels)),
    milestones: distinctSorted(tasks.map((task) => task.milestone)),
  };
}

/** Drops saved choices the shown repository does not offer, so nothing hides tasks without a chip. */
export function activeFilters(
  filters: BacklogFilters,
  options: BacklogFilterOptions,
): BacklogFilters {
  return {
    ...filters,
    types: filters.types.filter((value) => options.types.includes(value)),
    priorities: filters.priorities.filter((value) => options.priorities.includes(value)),
    labels: filters.labels.filter((value) => options.labels.includes(value)),
    milestones: filters.milestones.filter((value) => options.milestones.includes(value)),
  };
}

function groupByEpic(
  tasks: readonly BacklogTaskSummary[],
  sorted: readonly BacklogTaskSummary[],
  allTasks: readonly BacklogTaskSummary[],
): BacklogGroup[] {
  const epicKey = (task: BacklogTaskSummary): string | undefined =>
    task.parentTaskId !== undefined
      ? task.parentTaskId.toLowerCase()
      : isEpic(task, allTasks)
        ? task.id.toLowerCase()
        : undefined;
  const keys = new Map<string, string>();
  for (const task of tasks) {
    const key = epicKey(task);
    if (key !== undefined && !keys.has(key)) keys.set(key, task.parentTaskId ?? task.id);
  }
  const groups = [...keys.entries()]
    .sort(([, left], [, right]) => compareIdNumbers(left, right))
    .map(([key, rawId]) => {
      const epic = allTasks.find((entry) => entry.id.toLowerCase() === key);
      const members = sorted.filter((task) => epicKey(task) === key);
      const epicRow = members.filter((task) => task.id.toLowerCase() === key);
      return {
        key,
        label: epic ? `${epic.id}: ${epic.title}` : rawId,
        tasks: [...epicRow, ...members.filter((task) => task.id.toLowerCase() !== key)],
      };
    });
  const rest = sorted.filter((task) => epicKey(task) === undefined);
  return rest.length > 0 ? [...groups, { key: "no-epic", label: "No epic", tasks: rest }] : groups;
}

export function groupTasks(
  tasks: readonly BacklogTaskSummary[],
  grouping: BacklogGrouping,
  statuses: readonly string[],
  sort: BacklogSort,
  allTasks: readonly BacklogTaskSummary[] = tasks,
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
    case "type": {
      const types = distinctSorted(tasks.map((task) => task.type));
      return [
        ...types.map((type) => ({
          key: `type:${type}`,
          label: titleCase(type),
          tasks: sorted.filter((task) => task.type === type),
        })),
        { key: "no-type", label: "No type", tasks: sorted.filter((task) => !task.type) },
      ].filter((group) => group.tasks.length > 0);
    }
    case "epic":
      return groupByEpic(tasks, sorted, allTasks);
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

export type FilterGroup = "Type" | "Priority" | "Label" | "Milestone" | "Readiness";

export interface FilterChoice {
  readonly key: string;
  readonly group: FilterGroup;
  readonly label: string;
  readonly active: boolean;
  readonly toggle: (filters: BacklogFilters) => BacklogFilters;
}

export const READINESS_CHOICES: readonly {
  readonly value: BacklogReadiness;
  readonly label: string;
}[] = [
  { value: "ready", label: "Ready" },
  { value: "blocked", label: "Blocked" },
];

export function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

export function filterChoices(
  filters: BacklogFilters,
  options: ReturnType<typeof filterOptions>,
): FilterChoice[] {
  const typeLabels = typeChoiceLabels(options.types);
  return [
    {
      key: "type-flag:epic",
      group: "Type",
      label: "Epic",
      active: filters.epics,
      toggle: (current) => ({ ...current, epics: !current.epics }),
    },
    ...options.types.map((value, index) => ({
      key: `Type:${value}`,
      group: "Type" as const,
      label: typeLabels[index]!,
      active: filters.types.includes(value),
      toggle: (current: BacklogFilters) => ({ ...current, types: toggled(current.types, value) }),
    })),
    ...options.priorities.map((value) => ({
      key: `Priority:${value}`,
      group: "Priority" as const,
      label: titleCase(value),
      active: filters.priorities.includes(value),
      toggle: (current: BacklogFilters) => ({
        ...current,
        priorities: toggled(current.priorities, value),
      }),
    })),
    ...options.labels.map((value) => ({
      key: `Label:${value}`,
      group: "Label" as const,
      label: value,
      active: filters.labels.includes(value),
      toggle: (current: BacklogFilters) => ({ ...current, labels: toggled(current.labels, value) }),
    })),
    ...options.milestones.map((value) => ({
      key: `Milestone:${value}`,
      group: "Milestone" as const,
      label: value,
      active: filters.milestones.includes(value),
      toggle: (current: BacklogFilters) => ({
        ...current,
        milestones: toggled(current.milestones, value),
      }),
    })),
    ...READINESS_CHOICES.map(({ value, label }) => ({
      key: `Readiness:${value}`,
      group: "Readiness" as const,
      label,
      active: filters.readiness.includes(value),
      toggle: (current: BacklogFilters) => ({
        ...current,
        readiness: toggled(current.readiness, value),
      }),
    })),
  ];
}

export const FILTER_GROUPS: readonly FilterGroup[] = [
  "Type",
  "Priority",
  "Label",
  "Milestone",
  "Readiness",
];
