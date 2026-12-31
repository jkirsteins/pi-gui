import type { AppView, DesktopAppState, WorkspaceSessionTarget } from "./desktop-state";
import {
  archiveSelection,
  familySelection,
  heldArchiveSelection,
  nextThreadSelection,
  type ArchiveSelection,
} from "./thread-action-facts";
import { refsFrom, threadTree } from "./thread-list-facts";

export type { ArchiveSelection };

export interface ArchiveFamilyState {
  readonly selectedWorkspaceId?: string;
  readonly selectedSessionId?: string;
  readonly selectedStartId?: string;
  readonly activeView?: DesktopAppState["activeView"];
  readonly workspaces: DesktopAppState["workspaces"];
  readonly childThreadLinks?: DesktopAppState["childThreadLinks"];
  readonly workflows?: DesktopAppState["workflows"];
}

interface ThreadLink {
  readonly parentWorkspaceId: string;
  readonly parentSessionId: string;
  readonly childWorkspaceId: string;
  readonly childSessionId: string;
}

/**
 * Every thread started, directly or through its children, by `target`: breadth first, each once.
 * Archiving a thread archives these with it, so finished workers do not linger as loose rows.
 */
export function descendantThreads(
  links: readonly ThreadLink[],
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  return refsFrom(threadTree({ links }).descendants(target.workspaceId, target.sessionId));
}

type WorkflowTreeState = {
  readonly workflows?: readonly {
    readonly workspaceId: string;
    readonly sessionId: string;
    readonly nodes: readonly { readonly lead?: WorkspaceSessionTarget }[];
  }[];
  readonly childThreadLinks?: readonly ThreadLink[];
};

const NO_LINKS: readonly ThreadLink[] = [];
const NO_WORKFLOWS: NonNullable<WorkflowTreeState["workflows"]> = [];

const treeOf = (state: WorkflowTreeState) =>
  threadTree({
    links: state.childThreadLinks ?? NO_LINKS,
    workflows: state.workflows ?? NO_WORKFLOWS,
  });

/** A workflow thread's subtask leads, each followed by its descendants. Empty when `target` runs no workflow. */
export function workflowTreeOf(
  state: WorkflowTreeState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  return refsFrom(treeOf(state).workflowTreeOf(target.workspaceId, target.sessionId));
}

/** Every thread under `target`, each after the threads under it; `target` itself is left out. */
export function archiveOrderUnder(
  state: WorkflowTreeState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  return refsFrom(treeOf(state).archiveOrderUnder(target.workspaceId, target.sessionId));
}

/**
 * Where the window goes after the user archives a thread and its descendants. If the thread on
 * screen was one of them, show the New thread screen for that project instead of jumping to
 * some other thread; otherwise leave the selection alone.
 */
export function selectionAfterArchivingFamily(
  state: { readonly selectedWorkspaceId?: string; readonly selectedSessionId?: string },
  archived: readonly WorkspaceSessionTarget[],
  rootWorkspaceId: string,
): ArchiveSelection {
  return familySelection(state, archived, rootWorkspaceId);
}

/**
 * Where the window goes after one thread, with no descendants, is archived: the next thread of its
 * project, or the New thread screen of the root project when none is left.
 */
export function selectionAfterArchiving(
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
): ArchiveSelection {
  return nextThreadSelection(state, target);
}

/** The open threads archived with `target`: its descendants, then a workflow's leads and their workers. */
export function archiveFamilyOf(
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  const tree = threadTree({
    links: state.childThreadLinks ?? NO_LINKS,
    workflows: state.workflows ?? NO_WORKFLOWS,
    workspaces: state.workspaces,
  });
  return refsFrom(tree.archiveFamily(target.workspaceId, target.sessionId));
}

/** Like selectionAfterArchive, but undefined when the window moved while the archive was held. */
export function selectionAfterHeldArchive(
  before: Omit<ArchiveSelection, "activeView"> & {
    readonly activeView?: AppView;
    readonly selectedStartId?: string;
  },
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
): ArchiveSelection | undefined {
  return heldArchiveSelection(before, state, target, family);
}

/** Where the window goes when `target` and `family` are archived. */
export function selectionAfterArchive(
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
): ArchiveSelection {
  return archiveSelection(state, target, family);
}
