import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState, WorkspaceRecord } from "./desktop-state";
import type { WorkflowNodeView, WorkflowView } from "./workflows";

export const WORKER_ROLES = ["designer", "implementer", "reviewer", "babysitter"] as const;
export type WorkerRole = (typeof WORKER_ROLES)[number];
export type TaskThreadRole = "lead" | WorkerRole | "helper";

/** Mirrors roleLabel in plugins/lifecycle/src/roles.ts; the renderer cannot import that file. */
export const WORKER_ROLE_LABELS: Readonly<Record<WorkerRole, string>> = {
  designer: "Designer",
  implementer: "Implementer",
  reviewer: "Reviewer",
  babysitter: "PR Babysitter",
};

export interface TaskThreadEntry {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly role: TaskThreadRole;
  /** "Lead", the worker's role label, or the helper's thread title. */
  readonly label: string;
}

type TaskThreadsInput = Pick<DesktopAppState, "workspaces" | "childThreadLinks">;

export function isTaskWorkspace(
  workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec" | "freeform">,
): boolean {
  return (
    workspace.kind === "worktree" && workspace.usesOpenSpec === true && workspace.freeform !== true
  );
}

const keyOf = (workspaceId: string, sessionId: string) => `${workspaceId}:${sessionId}`;

function workspaceOf(input: TaskThreadsInput, ref: SessionRef): WorkspaceRecord | undefined {
  return input.workspaces.find((workspace) => workspace.id === ref.workspaceId);
}

type ChildLinks = DesktopAppState["childThreadLinks"];

interface LinkIndex {
  readonly parentByChild: ReadonlyMap<string, SessionRef>;
  readonly childrenByParent: ReadonlyMap<string, readonly ChildLinks[number][]>;
  /** Each link's position in the list. */
  readonly order: ReadonlyMap<string, number>;
}

const linkIndexes = new WeakMap<ChildLinks, LinkIndex>();

/** Built once for a list of links: the lookups below run for every thread on every state change. */
function linkIndexOf(links: ChildLinks): LinkIndex {
  const known = linkIndexes.get(links);
  if (known) return known;
  const parentByChild = new Map<string, SessionRef>();
  const childrenByParent = new Map<string, ChildLinks[number][]>();
  const order = new Map<string, number>();
  let position = 0;
  for (const link of links) {
    parentByChild.set(keyOf(link.childWorkspaceId, link.childSessionId), {
      workspaceId: link.parentWorkspaceId,
      sessionId: link.parentSessionId,
    });
    const parentKey = keyOf(link.parentWorkspaceId, link.parentSessionId);
    const children = childrenByParent.get(parentKey);
    if (children) children.push(link);
    else childrenByParent.set(parentKey, [link]);
    order.set(link.id, position);
    position += 1;
  }
  const index = { parentByChild, childrenByParent, order };
  linkIndexes.set(links, index);
  return index;
}

const sameThread = (left: SessionRef, right: SessionRef) =>
  left.workspaceId === right.workspaceId && left.sessionId === right.sessionId;

/** The workflow and subtask a thread leads, or undefined. Any node whose lead is `ref` counts, whatever its status. */
export function workflowLeadOf(
  workflows: readonly WorkflowView[],
  ref: SessionRef,
): { readonly workflow: WorkflowView; readonly node: WorkflowNodeView } | undefined {
  for (const workflow of workflows) {
    const node = workflow.nodes.find((entry) => entry.lead && sameThread(entry.lead, ref));
    if (node) return { workflow, node };
  }
  return undefined;
}

/** The thread at the top of `ref`'s child links: `ref` itself when it has no parent. */
export function topThreadOf(links: ChildLinks, ref: SessionRef): SessionRef {
  const { parentByChild } = linkIndexOf(links);
  const seen = new Set<string>([keyOf(ref.workspaceId, ref.sessionId)]);
  let current: SessionRef = { workspaceId: ref.workspaceId, sessionId: ref.sessionId };
  for (;;) {
    const parent = parentByChild.get(keyOf(current.workspaceId, current.sessionId));
    if (!parent) return current;
    const parentKey = keyOf(parent.workspaceId, parent.sessionId);
    if (seen.has(parentKey)) return current;
    seen.add(parentKey);
    current = parent;
  }
}

/** The task's lead, or undefined when the thread is not a task thread. */
export function taskLeadOf(input: TaskThreadsInput, ref: SessionRef): SessionRef | undefined {
  const workspace = workspaceOf(input, ref);
  if (!workspace || !isTaskWorkspace(workspace)) return undefined;
  return topThreadOf(input.childThreadLinks, ref);
}

export interface ReadOnlyEntry {
  readonly kind: "workflow" | "lead";
  /** The thread the user chats with instead. */
  readonly thread: SessionRef;
}

/** Whether a task or workflow thread is read-only, and the thread to chat with instead. Undefined means writable. */
export function readOnlyEntryOf(
  input: Pick<DesktopAppState, "workspaces" | "childThreadLinks" | "workflows">,
  ref: SessionRef,
): ReadOnlyEntry | undefined {
  const match = workflowLeadOf(input.workflows, topThreadOf(input.childThreadLinks, ref));
  if (match) {
    return {
      kind: "workflow",
      thread: { workspaceId: match.workflow.workspaceId, sessionId: match.workflow.sessionId },
    };
  }
  const lead = taskLeadOf(input, ref);
  if (
    lead &&
    keyOf(lead.workspaceId, lead.sessionId) !== keyOf(ref.workspaceId, ref.sessionId) &&
    workspaceOf(input, lead)?.sessions.some((session) => session.id === lead.sessionId)
  ) {
    return { kind: "lead", thread: lead };
  }
  return undefined;
}

/** The pill list: the lead, then unarchived workers in WORKER_ROLES order, then unarchived helpers oldest first (childThreadLinks lists the newest child first). Undefined outside a task, empty when the lead's session is missing. */
export function taskThreadsOf(
  input: TaskThreadsInput,
  ref: SessionRef,
): readonly TaskThreadEntry[] | undefined {
  const lead = taskLeadOf(input, ref);
  if (!lead) return undefined;
  const sessionOf = (workspaceId: string, sessionId: string) =>
    input.workspaces
      .find((workspace) => workspace.id === workspaceId)
      ?.sessions.find((session) => session.id === sessionId);
  const selectedKey = keyOf(ref.workspaceId, ref.sessionId);
  const leadKey = keyOf(lead.workspaceId, lead.sessionId);

  const { childrenByParent, order } = linkIndexOf(input.childThreadLinks);
  const members: (typeof input.childThreadLinks)[number][] = [];
  const visited = new Set<string>([leadKey]);
  const queue = [leadKey];
  while (queue.length > 0) {
    for (const link of childrenByParent.get(queue.shift()!) ?? []) {
      const childKey = keyOf(link.childWorkspaceId, link.childSessionId);
      if (visited.has(childKey)) continue;
      visited.add(childKey);
      members.push(link);
      queue.push(childKey);
    }
  }
  // childThreadLinks lists the newest child first, so reverse it to get creation order.
  members.sort((a, b) => order.get(b.id)! - order.get(a.id)!);

  const live = members.filter((link) => {
    const session = sessionOf(link.childWorkspaceId, link.childSessionId);
    if (!session) return false;
    return !session.archivedAt || keyOf(link.childWorkspaceId, link.childSessionId) === selectedKey;
  });
  const entry = (
    link: (typeof live)[number],
    role: TaskThreadRole,
    label: string,
  ): TaskThreadEntry => ({
    workspaceId: link.childWorkspaceId,
    sessionId: link.childSessionId,
    role,
    label,
  });
  const workers = WORKER_ROLES.flatMap((role) =>
    live
      .filter((link) => link.role === role)
      .map((link) => entry(link, role, WORKER_ROLE_LABELS[role])),
  );
  const helpers = live
    .filter((link) => !link.role)
    .map((link) =>
      entry(
        link,
        "helper",
        sessionOf(link.childWorkspaceId, link.childSessionId)?.title ?? link.title,
      ),
    );
  if (!sessionOf(lead.workspaceId, lead.sessionId)) return [];
  return [
    { workspaceId: lead.workspaceId, sessionId: lead.sessionId, role: "lead", label: "Lead" },
    ...workers,
    ...helpers,
  ];
}
