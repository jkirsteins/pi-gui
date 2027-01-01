import { isFinishedStage as coreIsFinishedStage } from "./client-core";
import type { PullRequestRecord } from "./pull-requests";

/** Stages the lifecycle plugin puts in front of a lead thread's title, as `[Stage] title`. */
const STAGES = [
  "Discuss",
  "Design",
  "Build",
  "PR",
  "Review",
  "Merge",
  "Ready",
  "Done",
  "Merged",
  "Closed",
] as const;
export type ThreadStage = (typeof STAGES)[number];

const LEGACY: Record<string, ThreadStage> = { Monitor: "Merge" };

export const STAGE_TAG_NAMES = [...STAGES, ...Object.keys(LEGACY), "CI"];

const TAGGED = new RegExp(`^\\[(${STAGE_TAG_NAMES.join("|")})\\] (.+)$`);
const BACKLOG_TASK = /^(?:([^:]+): )?([A-Z][A-Z0-9]*-\d+(?:\.\d+)*): (.+)$/;

/**
 * Splits `[Stage] <ID>: title` or `Label: <ID>: title` so the sidebar can draw the stage as a badge
 * and the backlog task ID as a subtitle instead of text.
 */
export function splitStageTitle(title: string): {
  stage?: ThreadStage;
  ciPending?: true;
  backlogTask?: string;
  title: string;
} {
  const tagged = TAGGED.exec(title);
  const [, stage, afterStage] = tagged ?? [];
  const rest = stage && afterStage ? afterStage : title;
  const withTask = BACKLOG_TASK.exec(rest);
  const [, label, backlogTask, task] = withTask ?? [];
  const ciPending = stage === "CI" && Boolean(afterStage);
  return {
    ...(stage && afterStage
      ? { stage: ciPending ? ("Merge" as const) : (LEGACY[stage] ?? (stage as ThreadStage)) }
      : {}),
    ...(ciPending ? { ciPending: true as const } : {}),
    ...(backlogTask && task ? { backlogTask } : {}),
    title: backlogTask && task ? (label ? `${label}: ${task}` : task) : rest,
  };
}

// The stages are a handful, and rows ask on every render.
const finished = new Map<ThreadStage, boolean>();

export function isFinishedStage(stage: ThreadStage | undefined): boolean {
  if (!stage) return false;
  const known = finished.get(stage);
  if (known !== undefined) return known;
  const result = coreIsFinishedStage(stage);
  finished.set(stage, result);
  return result;
}

/** A stage as a row shows it: a title tag, or "Queued" while the task is in the merge queue. */
export type ShownStage = ThreadStage | "Queued";

/**
 * The stage a thread's row shows. A merged pull request shows "Merged"; a task in the merge queue
 * shows "Queued", because "Ready" would say that it waits for the user. A workflow row shows only a
 * finished stage: each subtask has its own stage.
 */
export function shownStage(
  stage: ThreadStage | undefined,
  pullRequests: readonly PullRequestRecord[] | undefined,
  queued = false,
  isWorkflow = false,
): ShownStage | undefined {
  if (!stage || isFinishedStage(stage)) return stage;
  if (isWorkflow) return undefined;
  if (pullRequests?.some((pullRequest) => pullRequest.state === "merged")) return "Merged";
  return queued ? "Queued" : stage;
}
