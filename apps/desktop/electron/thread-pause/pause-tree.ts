import { sessionKey } from "@pi-gui/session-driver";

export interface ThreadRef {
  readonly workspaceId: string;
  readonly sessionId: string;
}

/** The parts of the app state that say which threads belong together. */
export interface PauseTopology {
  /** A thread that a parent started: its parent is the pause tree's owner above it. */
  readonly childLinks: readonly {
    readonly parentWorkspaceId: string;
    readonly parentSessionId: string;
    readonly childWorkspaceId: string;
    readonly childSessionId: string;
  }[];
  /** An epic workflow's thread and the subtask leads it started. */
  readonly workflows: readonly {
    readonly workspaceId: string;
    readonly sessionId: string;
    readonly nodes: readonly { readonly lead?: ThreadRef }[];
  }[];
}

const same = (a: ThreadRef, b: ThreadRef) =>
  a.workspaceId === b.workspaceId && a.sessionId === b.sessionId;

function parentsOf(topology: PauseTopology, ref: ThreadRef): ThreadRef[] {
  const parents: ThreadRef[] = [];
  for (const link of topology.childLinks) {
    if (same({ workspaceId: link.childWorkspaceId, sessionId: link.childSessionId }, ref)) {
      parents.push({ workspaceId: link.parentWorkspaceId, sessionId: link.parentSessionId });
    }
  }
  for (const workflow of topology.workflows) {
    if (workflow.nodes.some((node) => node.lead && same(node.lead, ref))) {
      parents.push({ workspaceId: workflow.workspaceId, sessionId: workflow.sessionId });
    }
  }
  return parents;
}

function childrenOf(topology: PauseTopology, ref: ThreadRef): ThreadRef[] {
  const children: ThreadRef[] = [];
  for (const link of topology.childLinks) {
    if (same({ workspaceId: link.parentWorkspaceId, sessionId: link.parentSessionId }, ref)) {
      children.push({ workspaceId: link.childWorkspaceId, sessionId: link.childSessionId });
    }
  }
  for (const workflow of topology.workflows) {
    if (!same(workflow, ref)) continue;
    for (const node of workflow.nodes) {
      if (node.lead) {
        children.push({ workspaceId: node.lead.workspaceId, sessionId: node.lead.sessionId });
      }
    }
  }
  return children;
}

/** The top-level thread above `ref`: the thread with no parent that is no workflow's lead. */
export function pauseRootOf(topology: PauseTopology, ref: ThreadRef): ThreadRef {
  const seen = new Set([sessionKey(ref)]);
  let current: ThreadRef = { workspaceId: ref.workspaceId, sessionId: ref.sessionId };
  for (;;) {
    const parent = parentsOf(topology, current).find((entry) => !seen.has(sessionKey(entry)));
    if (!parent) return current;
    seen.add(sessionKey(parent));
    current = { workspaceId: parent.workspaceId, sessionId: parent.sessionId };
  }
}

export function isTopLevel(topology: PauseTopology, ref: ThreadRef): boolean {
  return same(pauseRootOf(topology, ref), ref);
}

/** `root` and, recursively, its child threads and its workflow's leads; the root comes first. */
export function pauseTreeOf(topology: PauseTopology, root: ThreadRef): ThreadRef[] {
  const found: ThreadRef[] = [{ workspaceId: root.workspaceId, sessionId: root.sessionId }];
  const seen = new Set([sessionKey(root)]);
  for (let index = 0; index < found.length; index += 1) {
    for (const child of childrenOf(topology, found[index]!)) {
      if (seen.has(sessionKey(child))) continue;
      seen.add(sessionKey(child));
      found.push(child);
    }
  }
  return found;
}

/** Keys of every thread that is not top-level: it has a parent link or is a workflow's lead. */
export function subThreadKeys(topology: PauseTopology): ReadonlySet<string> {
  const candidates = new Map<string, ThreadRef>();
  for (const link of topology.childLinks) {
    const child = { workspaceId: link.childWorkspaceId, sessionId: link.childSessionId };
    candidates.set(sessionKey(child), child);
  }
  for (const workflow of topology.workflows) {
    for (const node of workflow.nodes) {
      if (node.lead) candidates.set(sessionKey(node.lead), node.lead);
    }
  }
  const keys = new Set<string>();
  for (const [key, ref] of candidates) {
    if (!isTopLevel(topology, ref)) keys.add(key);
  }
  return keys;
}
