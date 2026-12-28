import {
  buildThreadList,
  comparePinnedThreads as coreComparePinnedThreads,
  earliestTime,
  flattenRows,
  folderActivity as coreFolderActivity,
  markFacts,
  previewLength,
  rolledUpWorkers as coreRolledUpWorkers,
  shortcutOrder as coreShortcutOrder,
  threadMark,
} from "./client-core";
import type {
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
  sessionLastInteractedAt,
  type RecencyBucketId,
} from "./thread-recency";
import { THREAD_START_TITLE, type ThreadStartRecord } from "./thread-start";
import { scriptRunActivityAt, type ScriptRunRecord } from "./project-runs";
import { isFinishedStage, splitStageTitle } from "./stage-title";
import { mergeStatusByThread, type MergeQueuePlace } from "./merge-queue";
import { WORKER_ROLE_LABELS, type WorkerRole } from "./task-threads";
import {
  cardInput,
  compareTaskIds,
  copyOfLinks,
  folderFacts,
  linkFacts,
  localDayStarts,
  ranksOf,
  threadListCounters,
  WORKER_ROLES,
  workflowFacts,
  type Ref,
} from "./thread-list-facts";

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

/** The marks, in the core's order. */
const INDICATORS: readonly ThreadIndicator[] = [
  "waiting",
  "pausing",
  "user-paused",
  "running",
  "slot",
  "paused",
  "ready",
  "ci",
  "sleeping",
  "failed",
  "unseen",
  "none",
];

// The bit of each fact, as the core reads them.
const QUESTION = 1;
const FINISHED = 1 << 1;
const PAUSE = 1 << 2;
const PAUSE_DISK = 1 << 3;
const PAUSING = 1 << 4;
const RUNNING = 1 << 5;
const PAUSED_WAIT = 1 << 6;
const SLOT_WAIT = 1 << 7;
const READY = 1 << 8;
const IN_MERGE_QUEUE = 1 << 9;
const CI = 1 << 10;
const SLEEPING = 1 << 11;
const FAILED = 1 << 12;
const UNSEEN = 1 << 13;
const TASK_CI = 1 << 14;

function factsOf(entry: ThreadListEntry): number {
  const { session } = entry;
  const { stage, ciPending } = splitStageTitle(session.title);
  const wait = session.turnWait;
  return (
    (entry.awaitingAnswer ? QUESTION : 0) |
    (isFinishedStage(stage) ? FINISHED : 0) |
    (session.pause ? PAUSE : 0) |
    (session.pause?.cause === "disk" ? PAUSE_DISK : 0) |
    (session.pause?.state === "pausing" ? PAUSING : 0) |
    (session.status === "running" ? RUNNING : 0) |
    (wait === "load" || wait === "disk-low" || wait === "disk-critical" ? PAUSED_WAIT : 0) |
    (wait ? SLOT_WAIT : 0) |
    (stage === "Ready" ? READY : 0) |
    (entry.mergeStatus !== undefined ? IN_MERGE_QUEUE : 0) |
    (ciPending ? CI : 0) |
    (entry.wakeAt !== undefined ? SLEEPING : 0) |
    (session.status === "failed" ? FAILED : 0) |
    (session.hasUnseenUpdate ? UNSEEN : 0) |
    (entry.taskCiPending ? TASK_CI : 0)
  );
}

function nestedFacts(thread: ThreadListEntry): number {
  let facts = 0;
  for (const child of thread.children ?? []) {
    facts |= markFacts(factsOf(child)) | nestedFacts(child);
  }
  return facts;
}

/** The mark, and whether only threads under the row give it. */
function rowMark(thread: ThreadListEntry): {
  readonly indicator: ThreadIndicator;
  readonly rolledUp: boolean;
} {
  const found = threadMark(factsOf(thread), nestedFacts(thread));
  return { indicator: INDICATORS[found & 255]!, rolledUp: found >= 256 };
}

/** The one status mark a thread's row shows. The core has the order of the marks. */
export function threadIndicator(thread: ThreadListEntry): ThreadIndicator {
  return rowMark(thread).indicator;
}

export interface SidebarQuietMark {
  readonly kind: "ci" | "sleeping";
  readonly source: "own" | "rolled-up";
  /** The next scheduled wake-up, as an ISO time, when the mark has one. */
  readonly wakeAt?: string;
}

function nestedWakeTimes(thread: ThreadListEntry): string[] {
  return (thread.children ?? []).flatMap((child) => [
    ...(child.wakeAt !== undefined ? [child.wakeAt] : []),
    ...nestedWakeTimes(child),
  ]);
}

/** The CI or sleep mark of a row, when its indicator is "ci" or "sleeping". */
export function quietMark(thread: ThreadListEntry): SidebarQuietMark | undefined {
  const { indicator, rolledUp } = rowMark(thread);
  if (indicator !== "ci" && indicator !== "sleeping") return undefined;
  const source = rolledUp ? "rolled-up" : "own";
  if (indicator === "ci") {
    return !rolledUp && thread.wakeAt
      ? { kind: "ci", source, wakeAt: thread.wakeAt }
      : { kind: "ci", source };
  }
  const wakeAt = rolledUp ? earliestTime(JSON.stringify(nestedWakeTimes(thread))) : thread.wakeAt;
  return { kind: "sleeping", source, ...(wakeAt !== undefined ? { wakeAt } : {}) };
}

/** Where a row's CI mark comes from: its own wait, or only threads under it. */
export function ciSource(thread: ThreadListEntry): "own" | "rolled-up" | undefined {
  const mark = quietMark(thread);
  return mark?.kind === "ci" ? mark.source : undefined;
}

/** Where a row's running mark comes from: its own thread, or only threads under it. */
export function runningSource(thread: ThreadListEntry): "own" | "rolled-up" | undefined {
  const { indicator, rolledUp } = rowMark(thread);
  if (indicator !== "running") return undefined;
  return rolledUp ? "rolled-up" : "own";
}

/** Names who is working under a row whose running mark is rolled up. */
export function rolledUpWorkers(thread: ThreadListEntry): string | undefined {
  if (runningSource(thread) !== "rolled-up") return undefined;
  const taskIds: string[] = [];
  const collect = (entry: ThreadListEntry) => {
    if (entry.workflowTaskId !== undefined) taskIds.push(entry.workflowTaskId);
    entry.children?.forEach(collect);
  };
  thread.children?.forEach(collect);
  const taskRank = ranksOf(taskIds, compareTaskIds);
  const worker = (entry: ThreadListEntry): object => ({
    running: entry.session.status === "running",
    task:
      entry.workflowTaskId === undefined
        ? undefined
        : [taskRank(entry.workflowTaskId), entry.workflowTaskId],
    role: entry.workerRole ? WORKER_ROLES.indexOf(entry.workerRole) : undefined,
    children: (entry.children ?? []).map(worker),
  });
  return coreRolledUpWorkers(
    JSON.stringify({
      workers: (thread.children ?? []).map(worker),
      roleLabels: WORKER_ROLES.map((role) => WORKER_ROLE_LABELS[role]),
    }),
  );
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
  const [waiting, running, count] = coreFolderActivity(
    Uint8Array.from(threads, (thread) => INDICATORS.indexOf(threadIndicator(thread))),
  );
  return { waiting: waiting === 1, running: running === 1, count: count! };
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

function rowActivityAt(row: ScriptRunListEntry | ThreadStartListEntry): string {
  return row.kind === "start" ? row.start.createdAt : scriptRunActivityAt(row.run);
}

function rowTitle(row: ScriptRunListEntry | ThreadStartListEntry): string {
  return row.kind === "start" ? THREAD_START_TITLE : row.run.scriptName;
}

export const THREAD_HISTORY_PREVIEW_LIMIT = 5;

export function threadHistoryPreview<T>(
  threads: readonly T[],
  expanded: boolean,
): { readonly visible: readonly T[]; readonly overflow: boolean } {
  const length = previewLength(threads.length, expanded);
  return {
    visible: length < threads.length ? threads.slice(0, length) : threads,
    overflow: threads.length > THREAD_HISTORY_PREVIEW_LIMIT,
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

/** What the core answers for the list: places in the app's lists and in `entries`. */
interface ListAnswer {
  readonly entries: readonly {
    readonly workspace: number;
    readonly session: number;
    readonly folder: number;
    readonly environment: "folder" | "local" | "linked" | "removed";
    readonly linked?: number;
    readonly parent?: number | null;
    readonly children: readonly number[];
    readonly taskMember: boolean;
    readonly taskCiPending: boolean;
    readonly wake?: number;
    readonly merging: boolean;
    readonly role?: number;
    readonly subtask?: { readonly workflow: number; readonly node: number };
    readonly awaiting: boolean;
    readonly ownCards: readonly { readonly owner: Ref; readonly dialog: number }[];
    readonly progress?: string;
  }[];
  readonly groups: readonly AnswerRows<"folder">[];
  readonly pinned: readonly number[];
  readonly sections: readonly AnswerRows<"bucket">[];
  readonly archived: readonly number[];
  readonly archivedRuns: readonly number[];
  readonly recency: readonly number[];
}

type AnswerRows<Name extends string> = Readonly<Record<Name, number>> & {
  readonly threads: readonly number[];
  readonly rows: readonly (readonly ["thread" | "run" | "start", number])[];
};

function listFacts(state: DesktopAppState, nowMs: number): string {
  const sessions = state.workspaces.flatMap((workspace) => workspace.sessions);
  const runs = state.scriptRuns;
  const times = ranksOf([
    ...sessions.map(sessionLastInteractedAt),
    ...runs.map(scriptRunActivityAt),
    ...state.threadStarts.map((start) => start.createdAt),
  ]);
  const pinTimes = ranksOf(sessions.flatMap((session) => session.pinnedAt || []));
  const titles = ranksOf([
    ...sessions.map((session) => session.title),
    ...runs.map((run) => run.scriptName),
    THREAD_START_TITLE,
  ]);
  const item = (folder: string, at: string, title: string, archived: boolean) => ({
    folder,
    at: times(at),
    titleRank: titles(title),
    atMs: Date.parse(at),
    archived,
  });
  const cards = cardInput(state.sessionExtensionUiBySession, state.leadDecisions);
  return JSON.stringify({
    workspaces: state.workspaces.map((workspace) => ({
      ...folderFacts(workspace),
      primary: workspace.kind === "primary",
      worktree: workspace.kind === "worktree",
      removed: workspace.worktreeRemoved === true,
      linked: (state.worktreesByWorkspace[workspace.id] ?? []).map(
        (worktree) => worktree.linkedWorkspaceId ?? null,
      ),
      // A flag that is off is left out: the facts of 1,000 threads stay small.
      sessions: workspace.sessions.map((session) => {
        const at = sessionLastInteractedAt(session);
        return {
          id: session.id,
          archived: session.archivedAt ? true : undefined,
          at: times(at),
          titleRank: titles(session.title),
          atMs: Date.parse(at),
          pinnedAt: session.pinnedAt ? pinTimes(session.pinnedAt) : undefined,
          archivePending: session.archivePending ? true : undefined,
          ciPending: splitStageTitle(session.title).ciPending ? true : undefined,
        };
      }),
    })),
    // The list build names no thread by its title.
    links: linkFacts(copyOfLinks(state.childThreadLinks), WORKER_ROLES).map(
      ({ parent, child, role }) => ({ parent, child, role }),
    ),
    workflows: workflowFacts(state.workflows).map(({ nodes, ...workflow }) => ({
      ...workflow,
      nodes: nodes.map(({ title: _title, ...node }) => node),
    })),
    dialogs: cards.dialogs,
    settings: state.leadDecisions ?? {},
    workspaceOrder: state.workspaceOrder,
    pinnedOrder: state.pinnedSessionOrder,
    wakes: state.scheduledTasks.map((task) => ({
      active: task.status === "active",
      thread:
        task.target.kind === "existing-thread"
          ? [task.target.workspaceId, task.target.sessionId]
          : undefined,
      nextRun: task.nextRunAt,
    })),
    merging: [...mergeStatusByThread(state.mergeQueue).keys()],
    starting: state.threadStarts.map((start) => start.id),
    runs: runs.map((run) =>
      item(run.workspaceId, scriptRunActivityAt(run), run.scriptName, Boolean(run.archivedAt)),
    ),
    starts: state.threadStarts.map((start) =>
      item(start.rootWorkspaceId, start.createdAt, THREAD_START_TITLE, false),
    ),
    days: localDayStarts(nowMs),
  });
}

let lastList: { readonly facts: string; readonly answer: ListAnswer } | undefined;

/** The core's list for the state. Unchanged facts reuse the last answer without a call. */
function listAnswer(state: DesktopAppState, nowMs: number): ListAnswer {
  const facts = listFacts(state, nowMs);
  if (lastList?.facts !== facts) {
    threadListCounters.coreCalls += 1;
    threadListCounters.factsBytes = facts.length;
    lastList = { facts, answer: JSON.parse(buildThreadList(facts)) as ListAnswer };
  }
  return lastList.answer;
}

/** The app's own objects at the places of one answered row. */
function entryAt(
  state: DesktopAppState,
  answer: ListAnswer["entries"][number],
  mergeStatusByKey: ReturnType<typeof mergeStatusByThread>,
): ThreadListEntry {
  const workspace = state.workspaces[answer.workspace]!;
  const folder = state.workspaces[answer.folder]!;
  const session = workspace.sessions[answer.session]!;
  const worktree =
    answer.environment === "linked"
      ? state.worktreesByWorkspace[folder.id]![answer.linked!]!
      : undefined;
  const environment: ThreadEnvironmentMeta =
    answer.environment === "local"
      ? { kind: "local", label: "Local" }
      : answer.environment === "removed"
        ? { kind: "worktree", label: workspace.name, detached: true }
        : {
            kind: "worktree",
            label: (worktree ?? folder).name,
            branchName: (worktree ?? folder).branchName,
            detached: !(worktree ?? folder).branchName,
          };
  const removed = answer.environment === "removed" || workspace.worktreeRemoved === true;
  const merge = answer.merging ? mergeStatusByKey.get(`${workspace.id}:${session.id}`) : undefined;
  const wakeAt =
    answer.wake === undefined ? undefined : state.scheduledTasks[answer.wake]!.nextRunAt;
  const workerRole = answer.role === undefined ? undefined : WORKER_ROLES[answer.role];
  const quickAnswer = quickAnswerDialog(
    answer.ownCards.map(
      ({ owner, dialog }) =>
        state.sessionExtensionUiBySession[`${owner[0]}:${owner[1]}`]!.pendingDialogs[dialog]!,
    ),
  );
  return {
    folderId: folder.id,
    workspaceId: workspace.id,
    session,
    environment,
    contextLabel:
      answer.environment === "linked"
        ? `${folder.name} / ${worktree!.name}`
        : answer.environment === "removed"
          ? `${folder.name} / ${workspace.name}`
          : folder.name,
    ...(removed ? { worktreeRemoved: true as const } : {}),
    ...(answer.taskMember ? { taskMember: true as const } : {}),
    ...(answer.taskCiPending ? { taskCiPending: true as const } : {}),
    ...(wakeAt ? { wakeAt } : {}),
    ...(merge ? { mergeStatus: merge.status, mergePlace: merge.place } : {}),
    ...(workerRole ? { workerRole } : {}),
    ...(answer.subtask
      ? {
          workflowTaskId:
            state.workflows[answer.subtask.workflow]!.nodes[answer.subtask.node]!.taskId,
        }
      : {}),
    ...(answer.awaiting ? { awaitingAnswer: true } : {}),
    ...(quickAnswer ? { quickAnswer } : {}),
    ...(answer.progress !== undefined
      ? { isWorkflow: true, workflowProgress: answer.progress }
      : {}),
  };
}

export function buildThreadSidebarModel(
  state: DesktopAppState,
  nowMs: number = Date.now(),
  previous?: ThreadSidebarModel,
): ThreadSidebarModel {
  const answer = listAnswer(state, nowMs);
  const mergeStatusByKey = mergeStatusByThread(state.mergeQueue);
  const reusable = previous
    ? new Map(
        [...previous.recencyOrder, ...previous.archivedThreads].map(
          (entry) => [sessionThreadKey(entry), entry] as const,
        ),
      )
    : undefined;
  const built = new Map<number, ThreadListEntry>();
  const build = (place: number): ThreadListEntry => {
    const done = built.get(place);
    if (done) return done;
    const found = answer.entries[place]!;
    const entry = entryAt(state, found, mergeStatusByKey);
    const children = found.children.map(build);
    const parent =
      found.parent === undefined || found.parent === null
        ? undefined
        : answer.entries[found.parent]!;
    const next: ThreadListEntry = {
      ...entry,
      ...(parent
        ? {
            parentKey: `${state.workspaces[parent.workspace]!.id}:${
              state.workspaces[parent.workspace]!.sessions[parent.session]!.id
            }`,
          }
        : {}),
      ...(children.length ? { children } : {}),
    };
    const reused = reusable?.get(sessionThreadKey(next));
    const result = reused && sameEntry(reused, next) ? reused : next;
    built.set(place, result);
    return result;
  };

  const run = (place: number): ScriptRunListEntry => {
    const record = state.scriptRuns[place]!;
    return { kind: "run", folderId: record.workspaceId, run: record };
  };
  const row = ([kind, place]: AnswerRows<"folder">["rows"][number]): SidebarListRow => {
    if (kind === "thread") return { kind, entry: build(place) };
    if (kind === "run") return run(place);
    const start = state.threadStarts[place]!;
    return { kind, folderId: start.rootWorkspaceId, start };
  };
  const folders = answer.groups.map((group) => state.workspaces[group.folder]!);
  return {
    folders,
    workspaceGroups: answer.groups.map((group) => ({
      workspace: state.workspaces[group.folder]!,
      threads: group.threads.map(build),
      rows: group.rows.map(row),
    })),
    pinnedThreads: answer.pinned.map(build),
    recencySections: answer.sections.map((section) => {
      const bucket = RECENCY_BUCKET_ORDER[section.bucket]!;
      return {
        bucket,
        label: RECENCY_BUCKET_LABELS[bucket],
        threads: section.threads.map(build),
        rows: section.rows.map(row),
      };
    }),
    archivedThreads: answer.archived.map(build),
    archivedRuns: answer.archivedRuns.map(run),
    recencyOrder: answer.recency.map(build),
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

/** The rows under these roots as the core reads them, with the place of each. */
function drawnRows(roots: readonly ThreadListEntry[], expanded: ReadonlySet<string> | undefined) {
  const entries: ThreadListEntry[] = [];
  const places = new Map<ThreadListEntry, number>();
  const rows: { children: number[]; taskMember: boolean; open: boolean }[] = [];
  const add = (entry: ThreadListEntry): number => {
    const known = places.get(entry);
    if (known !== undefined) return known;
    const place = entries.push(entry) - 1;
    places.set(entry, place);
    const row = {
      children: [] as number[],
      taskMember: Boolean(entry.taskMember),
      open: Boolean(expanded?.has(sessionThreadKey(entry))),
    };
    rows.push(row);
    row.children = (entry.children ?? []).map(add);
    return place;
  };
  return { entries, rows, add, roots: roots.map(add) };
}

/** Lists the rows a tree shows. With no `expanded` set it lists every row, hidden or not. */
export function flattenThreadTrees(
  roots: readonly ThreadListEntry[],
  expanded?: ReadonlySet<string>,
): ThreadListEntry[] {
  const drawn = drawnRows(roots, expanded);
  const places = flattenRows(
    JSON.stringify({ rows: drawn.rows, roots: drawn.roots, all: !expanded }),
  );
  return Array.from(places, (place) => drawn.entries[place]!);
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
  const drawn = drawnRows([], options.expandedThreadKeys);
  const listed = (rows: readonly SidebarListRow[]) =>
    rows.map((row) => (row.kind === "thread" ? drawn.add(row.entry) : null));
  const shown =
    options.grouping === "workspace"
      ? options.model.workspaceGroups.map((group) => ({
          collapsed: collapsedWorkspaceIds.has(group.workspace.id),
          expanded: expandedHistory.has(workspaceHistoryExpansionKey(group.workspace.id)),
          rows: listed(group.rows),
        }))
      : options.model.recencySections.map((section) => ({
          expanded: expandedHistory.has(recencyHistoryExpansionKey(section.bucket)),
          rows: listed(section.rows),
        }));
  const pinned = options.model.pinnedThreads.map(drawn.add);
  const archived = options.archivedOpen ? options.model.archivedThreads.map(drawn.add) : [];
  const places = coreShortcutOrder(JSON.stringify({ rows: drawn.rows, pinned, shown, archived }));
  return Array.from(places, (place) => drawn.entries[place]!);
}

export function comparePinnedThreads(
  left: ThreadListEntry,
  right: ThreadListEntry,
  pinnedSessionOrder: readonly string[] = [],
): number {
  const order = new Map(pinnedSessionOrder.map((key, index) => [key, index] as const));
  const leftPinnedAt = left.session.pinnedAt ?? "";
  const rightPinnedAt = right.session.pinnedAt ?? "";
  return coreComparePinnedThreads(
    order.get(sessionThreadKey(left)) ?? -1,
    order.get(sessionThreadKey(right)) ?? -1,
    leftPinnedAt === rightPinnedAt ? 0 : Math.sign(rightPinnedAt.localeCompare(leftPinnedAt)),
    compareByRecency(left.session, right.session),
  );
}
