import type {
  ChildThreadLink,
  DesktopAppState,
  SessionRecord,
  ThreadGrouping,
  WorkspaceRecord,
} from "./desktop-state";
import { quickAnswerDialog, type QuickAnswerDialog } from "./question-dialogs";
import {
  compareByRecency,
  RECENCY_BUCKET_LABELS,
  RECENCY_BUCKET_ORDER,
  recencyBucketer,
  sessionLastInteractedAt,
  type RecencyBucketId,
} from "./thread-recency";
import { THREAD_START_TITLE, type ThreadStartRecord } from "./thread-start";
import { scriptRunActivityAt, type ScriptRunRecord } from "./project-runs";
import { threadCards } from "./workflow-cards";
import { isFinishedStage, splitStageTitle } from "./stage-title";
import { mergeStatusByThread, type MergeQueuePlace } from "./merge-queue";
import { workflowCounts, workflowProgressText } from "./workflow-progress";
import { taskLeadOf, WORKER_ROLES, WORKER_ROLE_LABELS, type WorkerRole } from "./task-threads";

export interface ThreadEnvironmentMeta {
  readonly kind: "local" | "worktree";
  readonly label: string;
  readonly branchName?: string;
  readonly detached?: boolean;
}

export interface ThreadListEntry {
  readonly folderId: string;
  readonly workspaceId: string;
  readonly session: SessionRecord;
  readonly environment: ThreadEnvironmentMeta;
  readonly contextLabel: string;
  /** Set when this row is drawn nested under its parent thread's row. */
  readonly parentKey?: string;
  /** Child threads drawn nested under this row, most recent first. */
  readonly children?: readonly ThreadListEntry[];
  /** Set when the thread has a question or prompt open and is waiting for the user. */
  readonly awaitingAnswer?: boolean;
  /** Set when the thread's one open question can be answered from its sidebar row. */
  readonly quickAnswer?: QuickAnswerDialog;
  /** Set on a worker or helper of a task: it has no sidebar row, and its lead's row rolls it up. */
  readonly taskMember?: true;
  /** Set when the thread's worktree was removed after its owner was archived: it is read-only. */
  readonly worktreeRemoved?: true;
  /** Set when the thread is the workflow thread of an epic. */
  readonly isWorkflow?: boolean;
  /** One-line progress of the epic, set on a workflow thread's row. */
  readonly workflowProgress?: string;
  /** "Approved for merge - <what>", set on the row of a lead in the merge queue. */
  readonly mergeStatus?: string;
  /** The place of that row in the queue, for its queue mark. */
  readonly mergePlace?: MergeQueuePlace;
  /** Set while an active scheduled task targets the thread: the earliest next run, as an ISO time. */
  readonly wakeAt?: string;
  /** Set on a child whose link names a worker role. */
  readonly workerRole?: WorkerRole;
  /** Set on a workflow subtask lead: the subtask's backlog ID. */
  readonly workflowTaskId?: string;
  /** Set on a worker or helper of a task whose lead's title carries "[CI]". */
  readonly taskCiPending?: true;
}

export type ThreadIndicator =
  | "waiting"
  | "pausing"
  | "user-paused"
  | "running"
  | "slot"
  | "paused"
  | "ready"
  | "ci"
  | "sleeping"
  | "failed"
  | "unseen"
  | "none";

function isPausedWait(wait: ThreadListEntry["session"]["turnWait"]): boolean {
  return wait === "load" || wait === "disk-low" || wait === "disk-critical";
}

function anyNested(
  thread: ThreadListEntry,
  predicate: (entry: ThreadListEntry) => boolean,
): boolean {
  return (thread.children ?? []).some((child) => predicate(child) || anyNested(child, predicate));
}

function ownCi(entry: ThreadListEntry): boolean {
  return (
    Boolean(splitStageTitle(entry.session.title).ciPending) ||
    (entry.wakeAt !== undefined && entry.taskCiPending === true)
  );
}

/**
 * The one status mark a thread's row shows. First match wins: own question, nested
 * question (not for a "[Done]", "[Merged]" or "[Closed]" row), the thread's own pause state,
 * own run, a start waiting at the turn gate, a "[Ready]" title, nested run, nested turn-gate
 * wait, own CI wait ("[CI]" title, or a sleeping task member whose lead waits on CI), own
 * sleep, nested CI wait, nested sleep, own failure, own unseen update.
 */
export function threadIndicator(thread: ThreadListEntry): ThreadIndicator {
  const stage = splitStageTitle(thread.session.title).stage;
  const finished = isFinishedStage(stage);
  if (!finished) {
    if (thread.awaitingAnswer) return "waiting";
    if (anyNested(thread, (entry) => Boolean(entry.awaitingAnswer))) return "waiting";
  }
  if (thread.session.pause) {
    if (thread.session.pause.cause === "disk") {
      return thread.session.pause.state === "pausing" ? "pausing" : "paused";
    }
    return thread.session.pause.state === "pausing" ? "pausing" : "user-paused";
  }
  if (thread.session.status === "running") return "running";
  if (thread.session.turnWait) return isPausedWait(thread.session.turnWait) ? "paused" : "slot";
  // A task in the merge queue waits for the queue, not for the user.
  if (stage === "Ready" && thread.mergeStatus === undefined) return "ready";
  if (anyNested(thread, (entry) => entry.session.status === "running")) return "running";
  if (anyNested(thread, (entry) => isPausedWait(entry.session.turnWait))) return "paused";
  if (anyNested(thread, (entry) => Boolean(entry.session.turnWait))) return "slot";
  if (ownCi(thread)) return "ci";
  if (thread.wakeAt !== undefined) return "sleeping";
  if (anyNested(thread, ownCi)) return "ci";
  if (anyNested(thread, (entry) => entry.wakeAt !== undefined)) return "sleeping";
  if (thread.session.status === "failed") return "failed";
  if (thread.session.hasUnseenUpdate) return "unseen";
  return "none";
}

export interface SidebarQuietMark {
  readonly kind: "ci" | "sleeping";
  readonly source: "own" | "rolled-up";
  /** The next scheduled wake-up, as an ISO time, when the mark has one. */
  readonly wakeAt?: string;
}

function earliest(times: readonly string[]): string | undefined {
  return times.length ? times.reduce((a, b) => (a <= b ? a : b)) : undefined;
}

function nestedWakeTimes(thread: ThreadListEntry): string[] {
  return (thread.children ?? []).flatMap((child) => [
    ...(child.wakeAt !== undefined ? [child.wakeAt] : []),
    ...nestedWakeTimes(child),
  ]);
}

/** The CI or sleep mark of a row, when its indicator is "ci" or "sleeping". */
export function quietMark(thread: ThreadListEntry): SidebarQuietMark | undefined {
  const indicator = threadIndicator(thread);
  if (indicator !== "ci" && indicator !== "sleeping") return undefined;
  if (indicator === "ci") {
    return ownCi(thread)
      ? { kind: "ci", source: "own", ...(thread.wakeAt ? { wakeAt: thread.wakeAt } : {}) }
      : { kind: "ci", source: "rolled-up" };
  }
  if (thread.wakeAt !== undefined) {
    return { kind: "sleeping", source: "own", wakeAt: thread.wakeAt };
  }
  const wakeAt = earliest(nestedWakeTimes(thread));
  return { kind: "sleeping", source: "rolled-up", ...(wakeAt ? { wakeAt } : {}) };
}

/** Where a row's CI mark comes from: its own wait, or only threads under it. */
export function ciSource(thread: ThreadListEntry): "own" | "rolled-up" | undefined {
  const mark = quietMark(thread);
  return mark?.kind === "ci" ? mark.source : undefined;
}

/** Where a row's running mark comes from: its own thread, or only threads under it. */
export function runningSource(thread: ThreadListEntry): "own" | "rolled-up" | undefined {
  if (threadIndicator(thread) !== "running") return undefined;
  return thread.session.status === "running" ? "own" : "rolled-up";
}

/** Names who is working under a row whose running mark is rolled up. */
export function rolledUpWorkers(thread: ThreadListEntry): string | undefined {
  if (runningSource(thread) !== "rolled-up") return undefined;
  const taskIds = new Set<string>();
  const roles = new Set<WorkerRole>();
  let helpers = 0;
  const visit = (entry: ThreadListEntry) => {
    if (entry.workflowTaskId !== undefined) {
      if (
        entry.session.status === "running" ||
        anyNested(entry, (nested) => nested.session.status === "running")
      ) {
        taskIds.add(entry.workflowTaskId);
      }
      return;
    }
    if (entry.session.status === "running") {
      if (entry.workerRole) roles.add(entry.workerRole);
      else helpers += 1;
    }
    for (const child of entry.children ?? []) visit(child);
  };
  for (const child of thread.children ?? []) visit(child);
  const parts = [
    ...[...taskIds].sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    ...WORKER_ROLES.filter((role) => roles.has(role)).map((role) => WORKER_ROLE_LABELS[role]),
    ...(helpers ? [helpers === 1 ? "1 helper" : `${helpers} helpers`] : []),
  ];
  return parts.length ? parts.join(", ") : undefined;
}

export interface ScriptRunListEntry {
  readonly kind: "run";
  readonly folderId: string;
  readonly run: ScriptRunRecord;
}

export interface ThreadStartListEntry {
  readonly kind: "start";
  readonly folderId: string;
  readonly start: ThreadStartRecord;
}

export type SidebarListRow =
  | { readonly kind: "thread"; readonly entry: ThreadListEntry }
  | ScriptRunListEntry
  | ThreadStartListEntry;

export interface FolderActivity {
  readonly waiting: boolean;
  readonly running: boolean;
  readonly count: number;
}

export function folderActivity(threads: readonly ThreadListEntry[]): FolderActivity {
  let waiting = false;
  let running = false;
  let count = 0;
  for (const thread of threads) {
    const indicator = threadIndicator(thread);
    if (indicator === "waiting") waiting = true;
    else if (indicator === "running") running = true;
    else continue;
    count += 1;
  }
  return { waiting, running, count };
}

export interface WorkspaceThreadGroup {
  readonly workspace: WorkspaceRecord;
  readonly threads: readonly ThreadListEntry[];
  /** The unarchived top-level threads and runs of the folder, newest activity first. */
  readonly rows: readonly SidebarListRow[];
}

export function sidebarRowKey(row: SidebarListRow): string {
  if (row.kind === "start") return `start:${row.start.id}`;
  return row.kind === "run" ? `run:${row.run.id}` : sessionThreadKey(row.entry);
}

function rowActivityAt(row: SidebarListRow): string {
  if (row.kind === "start") return row.start.createdAt;
  return row.kind === "run"
    ? scriptRunActivityAt(row.run)
    : sessionLastInteractedAt(row.entry.session);
}

function rowTitle(row: SidebarListRow): string {
  if (row.kind === "start") return THREAD_START_TITLE;
  return row.kind === "run" ? row.run.scriptName : row.entry.session.title;
}

function compareRows(left: SidebarListRow, right: SidebarListRow): number {
  const leftAt = rowActivityAt(left);
  const rightAt = rowActivityAt(right);
  if (leftAt !== rightAt) return rightAt.localeCompare(leftAt);
  return rowTitle(left).localeCompare(rowTitle(right));
}

export const THREAD_HISTORY_PREVIEW_LIMIT = 5;

export function threadHistoryPreview<T>(
  threads: readonly T[],
  expanded: boolean,
): { readonly visible: readonly T[]; readonly overflow: boolean } {
  const overflow = threads.length > THREAD_HISTORY_PREVIEW_LIMIT;
  return {
    visible: overflow && !expanded ? threads.slice(0, THREAD_HISTORY_PREVIEW_LIMIT) : threads,
    overflow,
  };
}

export interface RecencyThreadSection {
  readonly bucket: RecencyBucketId;
  readonly label: string;
  readonly threads: readonly ThreadListEntry[];
  readonly rows: readonly SidebarListRow[];
}

export interface ThreadSidebarModel {
  readonly folders: readonly WorkspaceRecord[];
  readonly workspaceGroups: readonly WorkspaceThreadGroup[];
  readonly pinnedThreads: readonly ThreadListEntry[];
  readonly recencySections: readonly RecencyThreadSection[];
  readonly archivedThreads: readonly ThreadListEntry[];
  readonly archivedRuns: readonly ScriptRunListEntry[];
  readonly recencyOrder: readonly ThreadListEntry[];
}

/** The `workspaceId:sessionId` of every thread the sidebar lists, at any depth; archived threads are not listed. */
export function listedThreadKeys(model: ThreadSidebarModel): ReadonlySet<string> {
  const keys = new Set<string>();
  const add = (entries: readonly ThreadListEntry[]) => {
    for (const entry of entries) {
      keys.add(`${entry.workspaceId}:${entry.session.id}`);
      if (entry.children) add(entry.children);
    }
  };
  add(model.pinnedThreads);
  for (const group of model.workspaceGroups) add(group.threads);
  for (const section of model.recencySections) add(section.threads);
  return keys;
}

export function buildThreadSidebarModel(
  state: DesktopAppState,
  nowMs: number = Date.now(),
  previous?: ThreadSidebarModel,
): ThreadSidebarModel {
  const workflowKeys = new Set(
    state.workflows.map((workflow) => `${workflow.workspaceId}:${workflow.sessionId}`),
  );
  const progressByKey = new Map(
    state.workflows.map((workflow) => [
      `${workflow.workspaceId}:${workflow.sessionId}`,
      workflowProgressText(
        workflowCounts(workflow, state.sessionExtensionUiBySession, state.leadDecisions),
      ),
    ]),
  );
  const mergeStatusByKey = mergeStatusByThread(state.mergeQueue);
  const wakeByKey = new Map<string, string>();
  for (const task of state.scheduledTasks) {
    if (task.status !== "active" || task.target.kind !== "existing-thread" || !task.nextRunAt) {
      continue;
    }
    const key = `${task.target.workspaceId}:${task.target.sessionId}`;
    const known = wakeByKey.get(key);
    if (known === undefined || task.nextRunAt < known) wakeByKey.set(key, task.nextRunAt);
  }
  const titleByKey = new Map(
    state.workspaces.flatMap((workspace) =>
      workspace.sessions.map(
        (session) => [`${workspace.id}:${session.id}`, session.title] as const,
      ),
    ),
  );
  // Leads are top-level threads; a workflow only nests them in this view.
  const workflowLinks = state.workflows.flatMap((workflow) =>
    workflow.nodes.flatMap((node) =>
      node.lead
        ? [
            {
              parentWorkspaceId: workflow.workspaceId,
              parentSessionId: workflow.sessionId,
              childWorkspaceId: node.lead.workspaceId,
              childSessionId: node.lead.sessionId,
            },
          ]
        : [],
    ),
  );
  const roleByKey = new Map<string, WorkerRole>(
    state.childThreadLinks.flatMap((link) =>
      link.role ? [[`${link.childWorkspaceId}:${link.childSessionId}`, link.role] as const] : [],
    ),
  );
  const workflowTaskByKey = new Map<string, string>(
    state.workflows.flatMap((workflow) =>
      workflow.nodes.flatMap((node) =>
        node.lead
          ? [[`${node.lead.workspaceId}:${node.lead.sessionId}`, node.taskId] as const]
          : [],
      ),
    ),
  );
  // While a start exists, its session shows only as the start.
  const startKeys = new Set(state.threadStarts.map((start) => start.id));
  const entries = nestThreads(
    collectThreadEntries(state)
      .filter(
        (entry) =>
          !startKeys.has(`${entry.workspaceId}:${entry.session.id}`) &&
          !entry.session.archivePending,
      )
      .map((entry) => {
        const key = `${entry.workspaceId}:${entry.session.id}`;
        const cards = threadCards(state, {
          workspaceId: entry.workspaceId,
          sessionId: entry.session.id,
        });
        const awaiting = cards.length > 0 || state.mcpWaitsBySession[key] !== undefined;
        // The row answers for its own thread, so another thread's card never counts as its quick answer.
        const quickAnswer = cards.every((card) => card.owner.sessionId === entry.session.id)
          ? quickAnswerDialog(cards.map((card) => card.dialog))
          : undefined;
        const lead = taskLeadOf(state, {
          workspaceId: entry.workspaceId,
          sessionId: entry.session.id,
        });
        const taskMember = lead !== undefined && `${lead.workspaceId}:${lead.sessionId}` !== key;
        const leadTitle = lead
          ? titleByKey.get(`${lead.workspaceId}:${lead.sessionId}`)
          : undefined;
        const wakeAt = wakeByKey.get(key);
        const workerRole = roleByKey.get(key);
        const workflowTaskId = workflowTaskByKey.get(key);
        return {
          ...entry,
          ...(taskMember ? { taskMember: true as const } : {}),
          ...(taskMember && leadTitle !== undefined && splitStageTitle(leadTitle).ciPending
            ? { taskCiPending: true as const }
            : {}),
          ...(wakeAt ? { wakeAt } : {}),
          ...(mergeStatusByKey.has(key) && !taskMember
            ? {
                mergeStatus: mergeStatusByKey.get(key)!.status,
                mergePlace: mergeStatusByKey.get(key)!.place,
              }
            : {}),
          ...(workerRole ? { workerRole } : {}),
          ...(workflowTaskId !== undefined ? { workflowTaskId } : {}),
          ...(awaiting ? { awaitingAnswer: true } : {}),
          ...(quickAnswer ? { quickAnswer } : {}),
          ...(workflowKeys.has(key)
            ? { isWorkflow: true, workflowProgress: progressByKey.get(key) }
            : {}),
        };
      }),
    [...state.childThreadLinks, ...workflowLinks],
    previous
      ? new Map(
          [...previous.recencyOrder, ...previous.archivedThreads].map(
            (entry) => [sessionThreadKey(entry), entry] as const,
          ),
        )
      : undefined,
  );
  const pinnedThreads = entries
    .filter(
      (entry) => !entry.taskMember && !entry.session.archivedAt && Boolean(entry.session.pinnedAt),
    )
    .sort((left, right) => comparePinnedThreads(left, right, state.pinnedSessionOrder));
  const historyThreads = entries
    .filter(
      (entry) =>
        !entry.session.archivedAt &&
        !entry.session.pinnedAt &&
        !entry.parentKey &&
        !entry.taskMember,
    )
    .sort((left, right) => compareByRecency(left.session, right.session));
  const archivedThreads = entries
    .filter((entry) => !entry.taskMember && Boolean(entry.session.archivedAt))
    .sort((left, right) => compareByRecency(left.session, right.session));
  const recencyOrder = entries
    .filter((entry) => !entry.session.archivedAt)
    .sort((left, right) => compareByRecency(left.session, right.session));

  const folders = listFolders(state);
  const folderIds = new Set(folders.map((folder) => folder.id));
  const runEntries = state.scriptRuns
    .filter((run) => folderIds.has(run.workspaceId))
    .map((run): ScriptRunListEntry => ({ kind: "run", folderId: run.workspaceId, run }));
  const liveRuns = runEntries.filter((entry) => !entry.run.archivedAt);
  const archivedRuns = runEntries
    .filter((entry) => Boolean(entry.run.archivedAt))
    .sort((left, right) => compareRows(left, right));
  const startEntries = state.threadStarts
    .filter((start) => folderIds.has(start.rootWorkspaceId))
    .map((start): ThreadStartListEntry => ({
      kind: "start",
      folderId: start.rootWorkspaceId,
      start,
    }));
  const rowsOf = (
    threads: readonly ThreadListEntry[],
    others: readonly (ScriptRunListEntry | ThreadStartListEntry)[],
  ) =>
    [...threads.map((entry): SidebarListRow => ({ kind: "thread", entry })), ...others].sort(
      compareRows,
    );

  // Bucket each row once, in recency order, instead of re-checking every row per bucket.
  const bucketOf = recencyBucketer(nowMs);
  const historyByBucket = new Map<
    RecencyBucketId,
    { threads: ThreadListEntry[]; runs: (ScriptRunListEntry | ThreadStartListEntry)[] }
  >();
  const bucketHolder = (bucket: RecencyBucketId) => {
    let holder = historyByBucket.get(bucket);
    if (!holder) {
      holder = { threads: [], runs: [] };
      historyByBucket.set(bucket, holder);
    }
    return holder;
  };
  for (const entry of historyThreads) {
    bucketHolder(bucketOf(sessionLastInteractedAt(entry.session))).threads.push(entry);
  }
  for (const entry of liveRuns) {
    bucketHolder(bucketOf(scriptRunActivityAt(entry.run))).runs.push(entry);
  }
  for (const entry of startEntries) {
    bucketHolder(bucketOf(entry.start.createdAt)).runs.push(entry);
  }

  return {
    folders,
    workspaceGroups: folders.map((workspace) => {
      const threads = historyThreads.filter((entry) => entry.folderId === workspace.id);
      return {
        workspace,
        threads,
        rows: rowsOf(
          threads,
          [...liveRuns, ...startEntries].filter((entry) => entry.folderId === workspace.id),
        ),
      };
    }),
    pinnedThreads,
    recencySections: RECENCY_BUCKET_ORDER.flatMap((bucket) => {
      const holder = historyByBucket.get(bucket);
      return holder
        ? [
            {
              bucket,
              label: RECENCY_BUCKET_LABELS[bucket],
              threads: holder.threads,
              rows: rowsOf(holder.threads, holder.runs),
            },
          ]
        : [];
    }),
    archivedThreads,
    archivedRuns,
    recencyOrder,
  };
}

function sameEntry(a: ThreadListEntry, b: ThreadListEntry): boolean {
  const aChildren = a.children ?? [];
  const bChildren = b.children ?? [];
  return (
    a.folderId === b.folderId &&
    a.workspaceId === b.workspaceId &&
    a.session === b.session &&
    a.environment.kind === b.environment.kind &&
    a.environment.label === b.environment.label &&
    a.environment.branchName === b.environment.branchName &&
    a.environment.detached === b.environment.detached &&
    a.contextLabel === b.contextLabel &&
    a.parentKey === b.parentKey &&
    a.awaitingAnswer === b.awaitingAnswer &&
    a.quickAnswer === b.quickAnswer &&
    a.taskMember === b.taskMember &&
    a.worktreeRemoved === b.worktreeRemoved &&
    a.isWorkflow === b.isWorkflow &&
    a.workflowProgress === b.workflowProgress &&
    a.mergeStatus === b.mergeStatus &&
    a.mergePlace?.step === b.mergePlace?.step &&
    a.mergePlace?.head === b.mergePlace?.head &&
    a.mergePlace?.position === b.mergePlace?.position &&
    a.wakeAt === b.wakeAt &&
    a.workerRole === b.workerRole &&
    a.workflowTaskId === b.workflowTaskId &&
    a.taskCiPending === b.taskCiPending &&
    aChildren.length === bChildren.length &&
    aChildren.every((child, index) => child === bChildren[index])
  );
}

/**
 * Nests each child thread under its parent's row. A child stays a top-level row when
 * it is pinned or archived, its parent is archived or missing, or the saved
 * links form a cycle, so every thread stays reachable. View-only: no transcript reads.
 */
function nestThreads(
  entries: readonly ThreadListEntry[],
  links: readonly Pick<
    ChildThreadLink,
    "parentWorkspaceId" | "parentSessionId" | "childWorkspaceId" | "childSessionId"
  >[],
  previous?: ReadonlyMap<string, ThreadListEntry>,
): ThreadListEntry[] {
  const byKey = new Map(entries.map((entry) => [sessionThreadKey(entry), entry]));
  const parentOf = new Map<string, string>();
  for (const link of links) {
    const key = `${link.childWorkspaceId}:${link.childSessionId}`;
    const parentKey = `${link.parentWorkspaceId}:${link.parentSessionId}`;
    const child = byKey.get(key);
    const parent = byKey.get(parentKey);
    if (!child || !parent || key === parentKey || parentOf.has(key)) continue;
    if (child.session.archivedAt) continue;
    if (child.session.pinnedAt && !child.taskMember) continue;
    if (parent.session.archivedAt) continue;
    parentOf.set(key, parentKey);
  }
  for (const start of [...parentOf.keys()]) {
    const path = new Set<string>();
    for (let cursor: string | undefined = start; cursor; cursor = parentOf.get(cursor)) {
      if (path.has(cursor)) {
        parentOf.delete(cursor);
        break;
      }
      path.add(cursor);
    }
  }
  const childKeys = new Map<string, string[]>();
  for (const [key, parentKey] of parentOf) {
    const siblings = childKeys.get(parentKey);
    if (siblings) siblings.push(key);
    else childKeys.set(parentKey, [key]);
  }
  const built = new Map<string, ThreadListEntry>();
  const build = (key: string): ThreadListEntry => {
    const done = built.get(key);
    if (done) return done;
    const entry = byKey.get(key)!;
    const children = (childKeys.get(key) ?? [])
      .map(build)
      .sort((left, right) => compareByRecency(left.session, right.session));
    const parentKey = parentOf.get(key);
    const next: ThreadListEntry = {
      ...entry,
      ...(parentKey ? { parentKey } : {}),
      ...(children.length ? { children } : {}),
    };
    const reused = previous?.get(key);
    const result = reused && sameEntry(reused, next) ? reused : next;
    built.set(key, result);
    return result;
  };
  return entries.map((entry) => build(sessionThreadKey(entry)));
}

/** Lists the rows a tree shows. With no `expanded` set it lists every row, hidden or not. */
export function flattenThreadTrees(
  roots: readonly ThreadListEntry[],
  expanded?: ReadonlySet<string>,
): ThreadListEntry[] {
  const result: ThreadListEntry[] = [];
  const pending = [...roots].reverse();
  while (pending.length) {
    const entry = pending.pop()!;
    result.push(entry);
    if (!expanded || expanded.has(sessionThreadKey(entry))) {
      const children = entry.children ?? [];
      for (let i = children.length - 1; i >= 0; i--) {
        if (!(expanded && children[i]!.taskMember)) pending.push(children[i]!);
      }
    }
  }
  return result;
}

function listFolders(state: DesktopAppState): readonly WorkspaceRecord[] {
  const workspacesById = new Map(
    state.workspaces.map((workspace) => [workspace.id, workspace] as const),
  );
  const rootWorkspaces = state.workspaces.filter((workspace) => workspace.kind === "primary");
  const orphanWorktrees = state.workspaces.filter(
    (workspace) =>
      workspace.kind === "worktree" && !workspacesById.has(workspace.rootWorkspaceId ?? ""),
  );
  const order = state.workspaceOrder;
  const sortedRoots = [...rootWorkspaces].sort((a, b) => {
    const ai = order.indexOf(a.id);
    const bi = order.indexOf(b.id);
    if (ai === -1 && bi === -1) return 0;
    if (ai === -1) return -1;
    if (bi === -1) return 1;
    return ai - bi;
  });
  return [...sortedRoots, ...orphanWorktrees];
}

function collectThreadEntries(state: DesktopAppState): ThreadListEntry[] {
  const workspacesById = new Map(
    state.workspaces.map((workspace) => [workspace.id, workspace] as const),
  );
  const folders = listFolders(state);
  return folders.flatMap((folder) => {
    if (folder.kind !== "primary") {
      return folder.sessions.map((session) => ({
        folderId: folder.id,
        workspaceId: folder.id,
        session,
        environment: {
          kind: "worktree" as const,
          label: folder.name,
          branchName: folder.branchName,
          detached: !folder.branchName,
        },
        contextLabel: folder.name,
        ...(folder.worktreeRemoved ? { worktreeRemoved: true as const } : {}),
      }));
    }

    const linkedWorkspaces = (state.worktreesByWorkspace[folder.id] ?? [])
      .map((worktree) => ({
        worktree,
        workspace: worktree.linkedWorkspaceId
          ? workspacesById.get(worktree.linkedWorkspaceId)
          : undefined,
      }))
      .filter(
        (
          entry,
        ): entry is {
          worktree: NonNullable<(typeof state.worktreesByWorkspace)[string][number]>;
          workspace: WorkspaceRecord;
        } => Boolean(entry.workspace),
      );

    return [
      ...folder.sessions.map((session) => ({
        folderId: folder.id,
        workspaceId: folder.id,
        session,
        environment: {
          kind: "local" as const,
          label: "Local",
        },
        contextLabel: folder.name,
        ...(folder.worktreeRemoved ? { worktreeRemoved: true as const } : {}),
      })),
      ...linkedWorkspaces.flatMap(({ workspace, worktree }) =>
        workspace.sessions.map((session) => ({
          folderId: folder.id,
          workspaceId: workspace.id,
          session,
          environment: {
            kind: "worktree" as const,
            label: worktree.name,
            branchName: worktree.branchName,
            detached: !worktree.branchName,
          },
          contextLabel: `${folder.name} / ${worktree.name}`,
          ...(workspace.worktreeRemoved ? { worktreeRemoved: true as const } : {}),
        })),
      ),
      // A removed worktree is gone from git, but its threads stay listed, read-only.
      ...state.workspaces
        .filter(
          (workspace) =>
            workspace.worktreeRemoved === true &&
            workspace.rootWorkspaceId === folder.id &&
            !linkedWorkspaces.some((entry) => entry.workspace.id === workspace.id),
        )
        .flatMap((workspace) =>
          workspace.sessions.map((session) => ({
            folderId: folder.id,
            workspaceId: workspace.id,
            session,
            environment: {
              kind: "worktree" as const,
              label: workspace.name,
              detached: true,
            },
            contextLabel: `${folder.name} / ${workspace.name}`,
            worktreeRemoved: true as const,
          })),
        ),
    ];
  });
}

export function sessionThreadKey(thread: ThreadListEntry): string {
  return `${thread.workspaceId}:${thread.session.id}`;
}

const EMPTY_EXPANDED_HISTORY: ReadonlySet<string> = new Set();

export function workspaceHistoryExpansionKey(workspaceId: string): string {
  return `workspace:${workspaceId}`;
}

export function recencyHistoryExpansionKey(bucket: RecencyBucketId): string {
  return `bucket:${bucket}`;
}

export interface VisibleThreadShortcutOptions {
  readonly grouping: ThreadGrouping;
  readonly model: ThreadSidebarModel;
  readonly expandedHistory?: ReadonlySet<string>;
  readonly archivedOpen?: boolean;
  /** Folder groups folded shut in the sidebar; their rows are not on screen. */
  readonly collapsedWorkspaceIds?: readonly string[];
  /** Parents the sidebar shows open; the children of any other parent have no slot. */
  readonly expandedThreadKeys: ReadonlySet<string>;
}

export function visibleThreadShortcutOrder(
  options: VisibleThreadShortcutOptions,
): readonly ThreadListEntry[] {
  const expandedHistory = options.expandedHistory ?? EMPTY_EXPANDED_HISTORY;
  const collapsedWorkspaceIds = new Set(options.collapsedWorkspaceIds ?? []);
  const previewThreads = (rows: readonly SidebarListRow[], expanded: boolean) =>
    threadHistoryPreview(rows, expanded).visible.flatMap((row) =>
      row.kind === "thread" ? [row.entry] : [],
    );
  const unpinned =
    options.grouping === "workspace"
      ? options.model.workspaceGroups
          .filter((group) => !collapsedWorkspaceIds.has(group.workspace.id))
          .flatMap((group) =>
            previewThreads(
              group.rows,
              expandedHistory.has(workspaceHistoryExpansionKey(group.workspace.id)),
            ),
          )
      : options.model.recencySections.flatMap((section) =>
          previewThreads(
            section.rows,
            expandedHistory.has(recencyHistoryExpansionKey(section.bucket)),
          ),
        );
  return flattenThreadTrees(
    [
      ...options.model.pinnedThreads,
      ...unpinned,
      ...(options.archivedOpen ? options.model.archivedThreads : []),
    ],
    options.expandedThreadKeys,
  );
}

export function comparePinnedThreads(
  left: ThreadListEntry,
  right: ThreadListEntry,
  pinnedSessionOrder: readonly string[] = [],
): number {
  const order = new Map(pinnedSessionOrder.map((key, index) => [key, index] as const));
  const leftIndex = order.get(sessionThreadKey(left));
  const rightIndex = order.get(sessionThreadKey(right));
  if (leftIndex !== undefined || rightIndex !== undefined) {
    if (leftIndex === undefined) return 1;
    if (rightIndex === undefined) return -1;
    if (leftIndex !== rightIndex) return leftIndex - rightIndex;
  }
  const leftPinnedAt = left.session.pinnedAt ?? "";
  const rightPinnedAt = right.session.pinnedAt ?? "";
  if (leftPinnedAt !== rightPinnedAt) {
    return rightPinnedAt.localeCompare(leftPinnedAt);
  }
  return compareByRecency(left.session, right.session);
}
