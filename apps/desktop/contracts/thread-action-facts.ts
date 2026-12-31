/**
 * What the thread and project actions send to the client core, and what it answers. The core
 * decides; the app's own objects stay here. See design decisions 1 and 5.
 */
import {
  changeOf as coreChangeOf,
  edit as coreEdit,
  pauseAction as corePauseAction,
  removal as coreRemoval,
  rowButton as coreRowButton,
  selectionAfterArchive as coreSelectionAfterArchive,
  selectionAfterArchiving as coreSelectionAfterArchiving,
  selectionAfterFamily as coreSelectionAfterFamily,
  selectionAfterHeldArchive as coreSelectionAfterHeldArchive,
  threadMenu as coreThreadMenu,
} from "./client-core";
import type {
  AppView,
  DesktopAppState,
  SessionRecord,
  WorkspaceSessionTarget,
} from "./desktop-state";
import { ranksOf, refOf, type Ref } from "./thread-list-facts";

/** The pause action a thread offers, as the core names it. */
export type PauseActionName = "pause" | "resume" | "resumeAnyway";

type PauseSource = Pick<SessionRecord, "pause" | "pauseAvailable">;

/** The order of the core's bits. */
const bitsOf = (flags: readonly boolean[]) =>
  flags.reduce((all, flag, bit) => all | (Number(flag) << bit), 0);

/** The pause facts of a thread, as the core reads them: available, paused, pausing, child, disk. */
const pauseBits = ({ pause, pauseAvailable }: PauseSource) =>
  bitsOf([
    Boolean(pauseAvailable),
    pause?.state === "paused",
    pause?.state === "pausing",
    Boolean(pause?.root),
    pause?.cause === "disk",
  ]);

/** The pause action a thread offers; undefined for none. */
export function pauseAction(session: PauseSource): PauseActionName | undefined {
  return corePauseAction(pauseBits(session)) as PauseActionName | undefined;
}

/** The names of the menu's entries, as the core gives them. */
export type ThreadMenuName =
  | "rename"
  | "restore"
  | "pin"
  | "unpin"
  | "archive"
  | PauseActionName
  | "markRead"
  | "addScheduledTask"
  | "editScheduledTask"
  | "copyId";

export interface ThreadMenuFlags {
  readonly archived: boolean;
  readonly pinned: boolean;
  readonly unseen: boolean;
  readonly taskMember: boolean;
  readonly worktreeRemoved: boolean;
  readonly scheduled: boolean;
  /** The thread, for its pause facts. */
  readonly session: PauseSource;
}

/** The entries of a thread's menu, in order. */
export function threadMenu(flags: ThreadMenuFlags): ThreadMenuName[] {
  const facts = [
    flags.archived,
    flags.pinned,
    flags.unseen,
    flags.taskMember,
    flags.worktreeRemoved,
    flags.scheduled,
  ];
  const bits = bitsOf(facts) | (pauseBits(flags.session) << facts.length);
  return coreThreadMenu(bits) as ThreadMenuName[];
}

/** The archive or restore button of a thread's row; undefined for none. */
export function rowButton(archived: boolean, worktreeRemoved: boolean | undefined) {
  return coreRowButton(archived, Boolean(worktreeRemoved)) as "archive" | "restore" | undefined;
}

/** Counts of the calls made for actions, read by the cost test. */
export const threadActionCounters = { coreCalls: 0, sentBytes: 0, largestCallBytes: 0 };

export interface ActionSelection {
  readonly selectedWorkspaceId?: string;
  readonly selectedSessionId?: string;
  readonly activeView?: AppView;
}

export interface ArchiveSelection {
  readonly selectedWorkspaceId: string;
  readonly selectedSessionId: string;
  readonly activeView: AppView;
}

type Threaded<Kind> = { readonly kind: Kind; readonly thread: Ref };
type Tasked<Kind> = { readonly kind: Kind; readonly task: string };

/** The workspaces a removal takes out and where the window goes, as the core worked it out. */
export interface Removal {
  readonly folders: readonly string[];
  readonly before: ActionSelection;
  readonly next: ActionSelection;
}

export type ListAction =
  | {
      readonly kind: "archive";
      readonly threads: readonly Ref[];
      readonly before?: ActionSelection;
      readonly next?: ActionSelection;
    }
  | (Threaded<"pin"> & { readonly pinned: boolean })
  | Threaded<"restore" | "markRead" | "fork" | "renameThread" | "stop">
  | { readonly kind: "renameProject"; readonly project: string }
  | { readonly kind: "removeProject" | "removeWorktree"; readonly removal: Removal }
  | { readonly kind: "archiveRun"; readonly run: string; readonly archived: boolean }
  | Tasked<"pauseTask" | "resumeTask" | "deleteTask">;

export interface ThreadChange {
  readonly threads: readonly Ref[];
  readonly project?: string;
  /** The script run or scheduled task. */
  readonly item?: string;
  /** The workspaces a removal takes out. */
  readonly folders?: readonly string[];
  readonly field:
    | "title"
    | "projectName"
    | "pin"
    | "unpin"
    | "archivePending"
    | "notArchived"
    | "read"
    | "removed"
    | "runArchived"
    | "runRestored"
    | "taskPaused"
    | "taskResumed"
    | "taskGone";
  readonly follow?:
    | { readonly kind: "move"; readonly before: ActionSelection; readonly next: ActionSelection }
    | { readonly kind: "open"; readonly thread: Ref };
}

export interface OrderEdit {
  readonly drop: string;
  readonly at: number;
  readonly insert: readonly string[];
}

/** Applies a change to an ordered list that the core decided. */
export function applyOrderEdit(order: readonly string[], edit: OrderEdit): string[] {
  const kept = order.filter((entry) => entry !== edit.drop);
  return [...kept.slice(0, edit.at), ...edit.insert, ...kept.slice(edit.at)];
}

export interface ThreadEdit {
  readonly set:
    | "title"
    | "projectName"
    | "pin"
    | "archivePending"
    | "notArchived"
    | "read"
    | "removed"
    | "runArchived"
    | "runRestored"
    | "taskPaused"
    | "taskResumed"
    | "taskGone";
  readonly time?: "keep" | "new" | "clear";
  readonly order?: OrderEdit;
  readonly selection?: ActionSelection;
  readonly clearComposer: boolean;
}

/** The facts as the text the core reads, counted. */
function sent(facts: object): string {
  const input = JSON.stringify(facts);
  threadActionCounters.coreCalls += 1;
  threadActionCounters.sentBytes += input.length;
  threadActionCounters.largestCallBytes = Math.max(
    threadActionCounters.largestCallBytes,
    input.length,
  );
  return input;
}

const answered = <Answer>(answer: string) => JSON.parse(answer) as Answer;

const selectionFacts = ({
  selectedWorkspaceId,
  selectedSessionId,
  activeView,
}: ActionSelection): ActionSelection => ({ selectedWorkspaceId, selectedSessionId, activeView });

/** What an action shows before the desktop answers; null for nothing. */
export function changeOf(action: ListAction): ThreadChange | null {
  return answered(coreChangeOf(sent(action)));
}

/** The threads a removal can select, so the call does not grow with the threads. */
function removalCandidates(sessions: readonly SessionRecord[], selected: string | undefined) {
  const picked = new Set([
    sessions[0],
    sessions.find((session) => !isGone(session)),
    sessions.find((session) => session.id === selected),
  ]);
  return [...picked]
    .filter((session) => session !== undefined)
    .map((session) => ({ id: session.id, gone: isGone(session) }));
}

/** What removing a project or worktree takes out; null when nothing shows early. */
export function removalOf(
  state: ArchiveFactsState,
  remove: "project" | "worktree",
  folder: string,
): Removal | null {
  const folders = state.workspaces.map((workspace) => ({
    id: workspace.id,
    worktree: workspace.kind === "worktree",
    root: workspace.rootWorkspaceId,
    removed: Boolean(workspace.worktreeRemoved),
    sessions: removalCandidates(workspace.sessions, state.selectedSessionId),
  }));
  const facts = { remove, folder, folders, current: selectionFacts(state) };
  return answered(coreRemoval(sent(facts)));
}

/** What a pending change does to a pushed state; null leaves it. The call names one touched thread at most. */
export function editOf(
  change: ThreadChange,
  live: ActionSelection,
  target: {
    readonly present: boolean;
    readonly pinned?: boolean;
  },
): ThreadEdit | null {
  const facts = {
    field: change.field,
    follow: change.follow,
    thread: change.threads[0],
    ...selectionFacts(live),
    ...target,
  };
  return answered(coreEdit(sent(facts)));
}

export interface ArchiveFactsState extends ActionSelection {
  readonly selectedStartId?: string;
  readonly workspaces: DesktopAppState["workspaces"];
}

/** Archived, or being archived. */
const isGone = (session: SessionRecord) => Boolean(session.archivedAt || session.archivePending);

/** The folders of the target's project, with the places of their threads' times and titles. */
function folderCandidates(state: ArchiveFactsState, target: WorkspaceSessionTarget) {
  const own = state.workspaces.find((workspace) => workspace.id === target.workspaceId);
  const root = own?.kind === "worktree" ? (own.rootWorkspaceId ?? own.id) : own?.id;
  const folders = state.workspaces.filter(
    (workspace) => workspace === own || workspace.id === root || workspace.rootWorkspaceId === root,
  );
  const sessions = folders.flatMap((workspace) => workspace.sessions);
  const updated = ranksOf(sessions.map((session) => session.updatedAt));
  const title = ranksOf(sessions.map((session) => session.title));
  return folders.map((workspace) => ({
    id: workspace.id,
    worktree: workspace.kind === "worktree",
    root: workspace.rootWorkspaceId,
    sessions: workspace.sessions.map((session) => ({
      id: session.id,
      gone: isGone(session),
      updated: updated(session.updatedAt),
      title: title(session.title),
    })),
  }));
}

const archiveFacts = (
  state: ArchiveFactsState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
) => ({
  current: selectionFacts(state),
  currentStart: state.selectedStartId,
  folders: folderCandidates(state, target),
  target: refOf(target),
  family: family.map(refOf),
});

export function familySelection(
  current: ActionSelection,
  archived: readonly WorkspaceSessionTarget[],
  root: string,
): ArchiveSelection {
  const facts = { current: selectionFacts(current), threads: archived.map(refOf), root };
  return answered(coreSelectionAfterFamily(sent(facts)));
}

export function nextThreadSelection(
  state: ArchiveFactsState,
  target: WorkspaceSessionTarget,
): ArchiveSelection {
  return answered(coreSelectionAfterArchiving(sent(archiveFacts(state, target, []))));
}

export function archiveSelection(
  state: ArchiveFactsState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
): ArchiveSelection {
  return answered(coreSelectionAfterArchive(sent(archiveFacts(state, target, family))));
}

export function heldArchiveSelection(
  before: ActionSelection & { readonly selectedStartId?: string },
  state: ArchiveFactsState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
): ArchiveSelection | undefined {
  const facts = {
    ...archiveFacts(state, target, family),
    before: selectionFacts(before),
    beforeStart: before.selectedStartId,
  };
  return answered<ArchiveSelection | null>(coreSelectionAfterHeldArchive(sent(facts))) ?? undefined;
}
