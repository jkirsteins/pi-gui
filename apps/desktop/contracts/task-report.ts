import { formatDiskSize } from "./disk-size";

/** The start of a stage of a task, as the app saw it. */
export interface TaskStageEntry {
  readonly stage: string;
  readonly at: string;
}

/** What the app measured about a task when it closed, just before its folders were removed. */
export interface TaskReport {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly title: string;
  /** The folder name of the project the task was made from. */
  readonly project: string;
  readonly startedAt: string;
  readonly closedAt: string;
  /** Clock time in each stage, in the order first entered. Empty when the stages were not recorded. */
  readonly stages: readonly { readonly stage: string; readonly ms: number }[];
  /** The models of the task's threads, as far as the app knows them. */
  readonly models: readonly string[];
  readonly threads: number;
  /** Bytes in the task's folders when it closed; absent when they were not measured. */
  readonly bytes?: number;
  /** The thread's own account of its cleanup, word for word; absent when it had no closing turn. */
  readonly cleanup?: string;
}

/**
 * Time per stage from the starts of the stages: each lasts until the next start, the last until
 * `closedAt`. A stage entered twice counts once, with both times.
 */
export function stageDurations(
  log: readonly TaskStageEntry[],
  closedAt: string,
): { stage: string; ms: number }[] {
  const total = new Map<string, number>();
  log.forEach((entry, index) => {
    const end = Date.parse(log[index + 1]?.at ?? closedAt);
    const ms = Math.max(0, end - Date.parse(entry.at));
    total.set(entry.stage, (total.get(entry.stage) ?? 0) + ms);
  });
  return [...total].map(([stage, ms]) => ({ stage, ms }));
}

/** A record of stages that starts later than this after the task did is not the whole task. */
const LATE_START_MS = 15 * 60_000;

/**
 * The time per stage when the app saw the task's stages from its start. A task that was already
 * under way when the record began has no stage times: they would not add up to its length.
 */
export function recordedStages(
  log: readonly TaskStageEntry[],
  startedAt: string,
  closedAt: string,
): { stage: string; ms: number }[] {
  const first = log[0];
  if (!first || Date.parse(first.at) - Date.parse(startedAt) > LATE_START_MS) return [];
  return stageDurations(log, closedAt);
}

/** A length of time in its two largest units: "47 min", "11 h 48 min", "2 d 3 h". */
export function formatSpan(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "under 1 min";
  const parts = [
    [Math.floor(minutes / 1440), "d"],
    [Math.floor((minutes % 1440) / 60), "h"],
    [minutes % 60, "min"],
  ] as const;
  const first = parts.findIndex(([value]) => value > 0);
  return parts
    .slice(first, first + 2)
    .filter(([value]) => value > 0)
    .map(([value, unit]) => `${value} ${unit}`)
    .join(" ");
}

/** A task's length and, when it was measured, its disk space: the few words of its row. */
export function taskReportSummary(report: TaskReport): string {
  const span = formatSpan(Date.parse(report.closedAt) - Date.parse(report.startedAt));
  return report.bytes === undefined ? span : `${span} - ${formatDiskSize(report.bytes)}`;
}

/** The note a task's thread gets when the task closes. */
export function taskReportText(report: TaskReport): string {
  const span = Date.parse(report.closedAt) - Date.parse(report.startedAt);
  return [
    `Task closed after ${formatSpan(span)}.`,
    ...(report.stages.length > 0
      ? [
          `- Time per stage, by the clock and with waiting: ${report.stages
            .map((entry) => `${entry.stage} ${formatSpan(entry.ms)}`)
            .join(", ")}`,
        ]
      : []),
    ...(report.models.length > 0
      ? [
          `- Models: ${report.models.join(", ")}, in ${report.threads} ${report.threads === 1 ? "thread" : "threads"}`,
        ]
      : []),
    `- Disk space freed: ${report.bytes === undefined ? "not measured" : formatDiskSize(report.bytes)}`,
  ].join("\n");
}
