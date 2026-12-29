import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "./desktop-state";
import {
  copyOfLinks,
  isTaskWorkspace,
  refsFrom,
  threadTree,
  WORKER_ROLES,
} from "./thread-list-facts";
import type { WorkflowNodeView, WorkflowView } from "./workflows";

export { isTaskWorkspace, WORKER_ROLES };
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
type ChildLinks = DesktopAppState["childThreadLinks"];

/** The workflow and subtask a thread leads, or undefined. Any node whose lead is `ref` counts, whatever its status. */
export function workflowLeadOf(
  workflows: readonly WorkflowView[],
  ref: SessionRef,
): { readonly workflow: WorkflowView; readonly node: WorkflowNodeView } | undefined {
  if (!workflows.length) return undefined;
  const found = threadTree({ workflows }).workflowLeadOf(ref.workspaceId, ref.sessionId);
  if (!found) return undefined;
  const workflow = workflows[found[0]!]!;
  return { workflow, node: workflow.nodes[found[1]!]! };
}

/** The thread at the top of `ref`'s child links: `ref` itself when it has no parent. */
export function topThreadOf(links: ChildLinks, ref: SessionRef): SessionRef {
  return refsFrom(threadTree({ links }).topThreadOf(ref.workspaceId, ref.sessionId))[0]!;
}

/** The task's lead, or undefined when the thread is not a task thread. */
export function taskLeadOf(input: TaskThreadsInput, ref: SessionRef): SessionRef | undefined {
  const lead = threadTree({
    workspaces: input.workspaces,
    links: input.childThreadLinks,
  }).taskLeadOf(ref.workspaceId, ref.sessionId);
  return lead ? refsFrom(lead)[0] : undefined;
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
  const found = threadTree({
    workspaces: input.workspaces,
    links: input.childThreadLinks,
    workflows: input.workflows,
  }).readOnlyEntryOf(ref.workspaceId, ref.sessionId);
  if (!found) return undefined;
  const [kind, ...thread] = found;
  return { kind: kind as ReadOnlyEntry["kind"], thread: refsFrom(thread)[0]! };
}

/** The pill list: the lead, then unarchived workers in WORKER_ROLES order, then unarchived helpers oldest first (childThreadLinks lists the newest child first). Undefined outside a task, empty when the lead's session is missing. */
export function taskThreadsOf(
  input: TaskThreadsInput,
  ref: SessionRef,
): readonly TaskThreadEntry[] | undefined {
  const tree = threadTree({ workspaces: input.workspaces, links: input.childThreadLinks });
  const found = tree.taskThreadsOf(ref.workspaceId, ref.sessionId);
  if (found === undefined) return undefined;
  const members = JSON.parse(found) as {
    readonly link: number | null;
    readonly role: number | null;
  }[];
  return members.map(({ link: place, role }): TaskThreadEntry => {
    if (place === undefined || place === null) {
      const lead = taskLeadOf(input, ref)!;
      return {
        workspaceId: lead.workspaceId,
        sessionId: lead.sessionId,
        role: "lead",
        label: "Lead",
      };
    }
    const link = copyOfLinks(input.childThreadLinks)[place]!;
    const thread = { workspaceId: link.childWorkspaceId, sessionId: link.childSessionId };
    const workerRole = role === undefined || role === null ? undefined : WORKER_ROLES[role];
    return workerRole
      ? { ...thread, role: workerRole, label: WORKER_ROLE_LABELS[workerRole] }
      : {
          ...thread,
          role: "helper",
          label:
            input.workspaces
              .find((workspace) => workspace.id === thread.workspaceId)
              ?.sessions.find((session) => session.id === thread.sessionId)?.title ?? link.title,
        };
  });
}
