/** A repository (root workspace) as the Backlog view's picker lists it. Worktrees map to their repository. */
export interface BacklogRepository {
  readonly id: string;
  readonly name: string;
  readonly hasBacklog: boolean;
  /** Set when counts were requested and the repository's task list could be read. */
  readonly taskCount?: number;
  readonly inProgressCount?: number;
}

export interface BacklogTaskSummary {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  /** Lower case, as Backlog.md prints it: usually "high", "medium" or "low". */
  readonly priority?: string;
  readonly type?: string;
  readonly labels: readonly string[];
  readonly milestone?: string;
  readonly dependencies: readonly string[];
  readonly parentTaskId?: string;
  readonly acceptanceCriteriaCompleted: number;
  readonly acceptanceCriteriaCount: number;
  /** Backlog.md's own readiness: not done and no unfinished dependency. */
  readonly isReady: boolean;
  readonly ordinal?: number;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export interface BacklogTaskCriterion {
  readonly text: string;
  readonly checked: boolean;
}

export interface BacklogTaskComment {
  readonly body: string;
  readonly createdAt?: string;
  readonly author?: string;
}

export interface BacklogTaskFull extends BacklogTaskSummary {
  readonly description?: string;
  readonly acceptanceCriteria: readonly BacklogTaskCriterion[];
  readonly implementationPlan?: string;
  readonly implementationNotes?: string;
  readonly finalSummary?: string;
  readonly comments: readonly BacklogTaskComment[];
  readonly references: readonly string[];
}

export interface BacklogTaskList {
  /** The repository's configured statuses in order; the last one means done. */
  readonly statuses: readonly string[];
  readonly tasks: readonly BacklogTaskSummary[];
}

export type BacklogErrorKind = "cli-missing" | "cli-error" | "schema" | "not-found";

export type BacklogResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly kind: BacklogErrorKind; readonly message: string };

export interface BacklogChange {
  readonly repositoryId: string;
}

/** `schemaVersion` of the Backlog.md CLI JSON this app understands. */
export const BACKLOG_SCHEMA_VERSION = 1;

export const BACKLOG_TASK_ID = /^[A-Za-z][A-Za-z0-9]*-\d+(\.\d+)*$/;
