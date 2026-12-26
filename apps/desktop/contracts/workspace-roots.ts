import type { DesktopAppState, WorktreeRecord } from "./desktop-state";

export interface RepoRootWorkspaceLike {
  readonly id: string;
  readonly path: string;
  readonly rootWorkspaceId?: string;
}

interface RepoIndex {
  readonly workspacesById: ReadonlyMap<string, RepoRootWorkspaceLike>;
  readonly linkedChildrenByRootId: ReadonlyMap<string, readonly string[]>;
  /** The answer for each workspace asked about so far. */
  readonly repoById: Map<string, string | undefined>;
}

const repoIndexes = new WeakMap<readonly RepoRootWorkspaceLike[], RepoIndex>();

/** Built once for a list of workspaces: the window asks for every workspace on every state change. */
function repoIndexOf(workspaces: readonly RepoRootWorkspaceLike[]): RepoIndex {
  const known = repoIndexes.get(workspaces);
  if (known) return known;
  const workspacesById = new Map<string, RepoRootWorkspaceLike>();
  const linkedChildrenByRootId = new Map<string, string[]>();
  for (const workspace of workspaces) {
    workspacesById.set(workspace.id, workspace);
    if (!workspace.rootWorkspaceId) {
      continue;
    }
    const existing = linkedChildrenByRootId.get(workspace.rootWorkspaceId);
    if (existing) {
      existing.push(workspace.id);
    } else {
      linkedChildrenByRootId.set(workspace.rootWorkspaceId, [workspace.id]);
    }
  }
  const index = { workspacesById, linkedChildrenByRootId, repoById: new Map() };
  repoIndexes.set(workspaces, index);
  return index;
}

export function resolveRepoWorkspaceId(
  workspaces: readonly RepoRootWorkspaceLike[],
  workspaceId: string | undefined,
): string | undefined {
  if (!workspaceId) {
    return undefined;
  }
  const { workspacesById, linkedChildrenByRootId, repoById } = repoIndexOf(workspaces);
  if (!workspacesById.has(workspaceId)) {
    return workspaceId;
  }
  if (repoById.has(workspaceId)) {
    return repoById.get(workspaceId);
  }

  const componentIds = new Set<string>();
  const pendingIds = [workspaceId];
  while (pendingIds.length > 0) {
    const currentId = pendingIds.pop();
    if (!currentId || componentIds.has(currentId)) {
      continue;
    }
    componentIds.add(currentId);
    const workspace = workspacesById.get(currentId);
    if (!workspace) {
      continue;
    }
    if (workspace.rootWorkspaceId && !componentIds.has(workspace.rootWorkspaceId)) {
      pendingIds.push(workspace.rootWorkspaceId);
    }
    for (const childId of linkedChildrenByRootId.get(currentId) ?? []) {
      if (!componentIds.has(childId)) {
        pendingIds.push(childId);
      }
    }
  }

  const members = [...componentIds]
    .map((id) => workspacesById.get(id))
    .filter((workspace): workspace is RepoRootWorkspaceLike => Boolean(workspace));
  const repoId = [...members].sort((left, right) => {
    const leftIsPrimary = !left.rootWorkspaceId;
    const rightIsPrimary = !right.rootWorkspaceId;
    if (leftIsPrimary !== rightIsPrimary) {
      return leftIsPrimary ? -1 : 1;
    }
    if (left.path.length !== right.path.length) {
      return left.path.length - right.path.length;
    }
    return left.path.localeCompare(right.path);
  })[0]?.id;
  // Every workspace found here belongs to the same repository, so they share the answer.
  for (const member of members) {
    repoById.set(member.id, repoId);
  }
  return repoId;
}

/** The worktree record whose linked workspace is this workspace, as the sidebar's Remove worktree uses it. */
export function linkedWorktreeOf(
  state: DesktopAppState,
  workspaceId: string,
): WorktreeRecord | undefined {
  return Object.values(state.worktreesByWorkspace)
    .flat()
    .find((worktree) => worktree.linkedWorkspaceId === workspaceId);
}
