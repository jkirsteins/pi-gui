import { isTaskWorkspace } from "../../../contracts/task-threads";
import type {
  ChildThreadLink,
  SessionRecord,
  WorkspaceRecord,
  WorktreeRecord,
} from "../../../contracts/desktop-state";
import type { PullRequestRecord } from "../../../contracts/pull-requests";
import type { SessionUsageSnapshot } from "@pi-gui/session-driver";
import type { TranscriptMessage } from "../../../contracts/timeline-types";
import { usageCostText } from "../../../contracts/client-core";
import { splitStageTitle, type ThreadStage } from "../../../contracts/stage-title";

export interface TaskSummaryInput {
  readonly selectedWorkspace: WorkspaceRecord;
  readonly selectedWorktree: WorktreeRecord | undefined;
  readonly session: SessionRecord;
  readonly workspaces: readonly WorkspaceRecord[];
  readonly childThreadLinks: readonly ChildThreadLink[];
  readonly transcript: readonly TranscriptMessage[];
  readonly usage: SessionUsageSnapshot | undefined;
}

export interface TaskSummary {
  readonly environment: "Local" | "Worktree";
  readonly repository: string | undefined;
  readonly branch: string | undefined;
  readonly worktree: string | undefined;
  readonly cost: string;
  readonly turns: number;
  /** Present for a task thread only. */
  readonly task?: {
    readonly backlogTask: string | undefined;
    readonly stage: ThreadStage | undefined;
    /** Absent means unknown; empty means none. */
    readonly pullRequests: readonly PullRequestRecord[] | undefined;
  };
}

const MAX_LEAD_STEPS = 8;

export function taskFilesLabel(files: number, complete: boolean): string {
  if (!complete) return `More than ${files} files`;
  return files === 1 ? "1 file" : `${files} files`;
}

function costText(usage: SessionUsageSnapshot | undefined): string {
  return usage ? usageCostText(usage) : "Unknown";
}

/** The selected thread or its nearest parent whose title carries a stage. */
function findTaskLead(input: TaskSummaryInput): SessionRecord | undefined {
  const sessions = new Map<string, SessionRecord>();
  for (const workspace of input.workspaces) {
    for (const session of workspace.sessions)
      sessions.set(`${workspace.id}:${session.id}`, session);
  }
  const seen = new Set<string>();
  let key = `${input.selectedWorkspace.id}:${input.session.id}`;
  for (let step = 0; step < MAX_LEAD_STEPS && !seen.has(key); step += 1) {
    seen.add(key);
    const session = sessions.get(key);
    if (!session) return undefined;
    if (splitStageTitle(session.title).stage) return session;
    const link = input.childThreadLinks.find(
      (entry) => `${entry.childWorkspaceId}:${entry.childSessionId}` === key,
    );
    if (!link) return undefined;
    key = `${link.parentWorkspaceId}:${link.parentSessionId}`;
  }
  return undefined;
}

export function deriveTaskSummary(input: TaskSummaryInput): TaskSummary {
  const { selectedWorkspace, selectedWorktree } = input;
  const isWorktree = selectedWorkspace.kind === "worktree";
  const branch = selectedWorktree?.branchName ?? selectedWorkspace.branchName;
  const worktree = isWorktree ? (selectedWorktree?.name ?? selectedWorkspace.name) : undefined;
  const turns = input.transcript.filter(
    (item) => item.kind === "message" && item.role === "user",
  ).length;
  const summary: TaskSummary = {
    environment: isWorktree ? "Worktree" : "Local",
    repository:
      input.workspaces.find(
        (workspace) => workspace.id === (selectedWorkspace.rootWorkspaceId ?? selectedWorkspace.id),
      )?.name ?? selectedWorkspace.name,
    branch,
    worktree,
    cost: costText(input.usage),
    turns,
  };
  if (!isTaskWorkspace(selectedWorkspace)) return summary;
  const lead = findTaskLead(input);
  const parts = lead ? splitStageTitle(lead.title) : undefined;
  return {
    ...summary,
    task: {
      backlogTask: parts?.backlogTask ?? splitStageTitle(input.session.title).backlogTask,
      stage: parts?.stage,
      pullRequests: (lead ?? input.session).pullRequests,
    },
  };
}
