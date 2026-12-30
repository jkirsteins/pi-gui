/**
 * What the thread list sends to the client core. The platform's part stays here: text order,
 * local days and the app's own objects. The core returns places and marks; see design decision 1.
 */
import type { ChildThreadLink, DesktopAppState, WorkspaceRecord } from "./desktop-state";
import { isTaskWorkspace as coreIsTaskWorkspace, ThreadTree, Plan } from "./client-core";
import type { LeadDecisionSettings } from "./lead-decisions";
import type { WorkflowNodeView } from "./workflows";

/** Counts of the work done for the list, read by the cost test. */
export const threadListCounters = { coreCalls: 0, treeBuilds: 0, factsBytes: 0 };

export type Ref = readonly [workspaceId: string, sessionId: string];

export interface ThreadRefLike {
  readonly workspaceId: string;
  readonly sessionId: string;
}

export const refOf = (ref: ThreadRefLike): Ref => [ref.workspaceId, ref.sessionId];

/** The threads of a flat `[workspace, session, ...]` answer. */
export function refsFrom(flat: readonly string[]): { workspaceId: string; sessionId: string }[] {
  const refs = [];
  for (let index = 0; index + 1 < flat.length; index += 2) {
    refs.push({ workspaceId: flat[index]!, sessionId: flat[index + 1]! });
  }
  return refs;
}

/** The place of each text in the platform's order; texts that compare equal share a place. */
export function ranksOf(
  texts: Iterable<string>,
  compare: (left: string, right: string) => number = (left, right) => left.localeCompare(right),
): (text: string) => number {
  const sorted = [...new Set(texts)].sort(compare);
  const ranks = new Map<string, number>();
  let rank = 0;
  sorted.forEach((text, index) => {
    if (index > 0 && compare(sorted[index - 1]!, text) !== 0) rank += 1;
    ranks.set(text, rank);
  });
  return (text) => ranks.get(text) ?? 0;
}

export const compareTaskIds = (left: string, right: string) =>
  left.localeCompare(right, "en", { numeric: true });

interface NodeInput {
  readonly taskId: string;
  readonly status: string;
  readonly title?: string;
  readonly ordinal?: number;
  readonly waitsOn?: readonly string[];
  readonly lead?: ThreadRefLike;
}

/** The facts of subtasks, with their places in ID order and plan order. */
export function nodeFacts(
  nodes: readonly NodeInput[],
  /** Other subtasks whose order the same call compares. */
  alongside: readonly NodeInput[] = [],
) {
  const all = alongside.length ? [...nodes, ...alongside] : nodes;
  const idRank = ranksOf(
    all.map((node) => node.taskId),
    compareTaskIds,
  );
  const ordinals = [...new Set(all.map((node) => node.ordinal ?? 0))].sort((a, b) => a - b);
  const ordinalRank = new Map(ordinals.map((ordinal, index) => [ordinal, index] as const));
  return nodes.map((node) => ({
    taskId: node.taskId,
    rank: idRank(node.taskId),
    ordinal: ordinalRank.get(node.ordinal ?? 0) ?? 0,
    waitsOn: node.waitsOn ?? [],
    status: node.status,
    lead: node.lead ? refOf(node.lead) : undefined,
  }));
}

export interface TreeWorkflow {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly projectWorkspaceId?: string;
  readonly nodes: readonly { readonly lead?: ThreadRefLike }[];
}

type TreeLink = Pick<
  ChildThreadLink,
  "parentWorkspaceId" | "parentSessionId" | "childWorkspaceId" | "childSessionId"
> &
  Partial<Pick<ChildThreadLink, "role" | "title">>;

export function workflowFacts(workflows: readonly TreeWorkflow[]) {
  return workflows.map((workflow) => ({
    thread: refOf(workflow),
    project: workflow.projectWorkspaceId,
    nodes: nodeFacts(
      workflow.nodes.map((node) => {
        const view = node as Partial<WorkflowNodeView>;
        return { ...view, taskId: view.taskId ?? "", status: view.status ?? "waiting" };
      }),
    ),
  }));
}

export function isTaskWorkspace(
  workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec" | "freeform">,
): boolean {
  return coreIsTaskWorkspace(
    workspace.kind === "worktree",
    workspace.usesOpenSpec === true,
    workspace.freeform === true,
  );
}

export function folderFacts(workspace: WorkspaceRecord) {
  return {
    id: workspace.id,
    task: isTaskWorkspace(workspace),
    root: workspace.rootWorkspaceId,
  };
}

export function workspaceFacts(workspace: WorkspaceRecord) {
  return {
    ...folderFacts(workspace),
    sessions: workspace.sessions.map((session) => ({
      id: session.id,
      archived: Boolean(session.archivedAt),
    })),
  };
}

export function linkFacts(links: readonly TreeLink[], roles: readonly string[]) {
  return links.map((link) => {
    const role = link.role ? roles.indexOf(link.role) : -1;
    return {
      parent: [link.parentWorkspaceId, link.parentSessionId],
      child: [link.childWorkspaceId, link.childSessionId],
      role: role < 0 ? undefined : role,
    };
  });
}

export interface TreeSource {
  readonly links?: readonly TreeLink[];
  readonly workflows?: readonly TreeWorkflow[];
  readonly workspaces?: DesktopAppState["workspaces"];
}

/** The order of the worker roles, which the core knows only by place. */
export const WORKER_ROLES = ["designer", "implementer", "reviewer", "babysitter"] as const;

const KEPT_TREES = 4;
interface KeptTree {
  readonly source: TreeSource;
  readonly tree: ThreadTree;
  titles?: readonly string[];
}
const trees: KeptTree[] = [];

const linkCopies = new WeakMap<readonly TreeLink[], readonly TreeLink[]>();

/** A plain copy of a link list, made once, so the lookups walk each list one time. */
export function copyOfLinks<Link extends TreeLink>(links: readonly Link[]): readonly Link[] {
  let copy = linkCopies.get(links);
  if (!copy) {
    copy = [...links];
    linkCopies.set(links, copy);
  }
  return copy as readonly Link[];
}

/**
 * The indexed tree for these lists. App state is replaced, never changed in place, so a list's
 * identity says whether its tree is still right. A list that a lookup does not read is left out.
 */
export function threadTree(source: TreeSource): ThreadTree {
  return keptTree(source).tree;
}

/** The titles of a tree's own lists, in the order of the title places the core answers with. */
export function treeTitles(source: TreeSource): readonly string[] {
  const kept = keptTree(source);
  const { workspaces = [], links = [] } = kept.source;
  kept.titles ??= [
    ...workspaces.flatMap((workspace) => workspace.sessions.map((session) => session.title)),
    ...copyOfLinks(links).map((link) => link.title ?? ""),
  ];
  return kept.titles;
}

function keptTree(source: TreeSource): KeptTree {
  const known = trees.find(
    ({ source: kept }) =>
      (!source.links || kept.links === source.links) &&
      (!source.workflows || kept.workflows === source.workflows) &&
      (!source.workspaces || kept.workspaces === source.workspaces),
  );
  if (known) return known;
  threadListCounters.treeBuilds += 1;
  const tree = new ThreadTree(
    JSON.stringify({
      workspaces: (source.workspaces ?? []).map(workspaceFacts),
      links: linkFacts(source.links ? copyOfLinks(source.links) : [], WORKER_ROLES),
      workflows: workflowFacts(source.workflows ?? []),
    }),
  );
  const kept: KeptTree = { source, tree };
  trees.unshift(kept);
  while (trees.length > KEPT_TREES) trees.pop()!.tree.free();
  return kept;
}

let lastDecisionInput:
  | {
      readonly ui: DesktopAppState["sessionExtensionUiBySession"];
      readonly settings: LeadDecisionSettings | undefined;
      readonly dialogs: Record<string, { kind: string; decisionType?: unknown }[]>;
      readonly text: string;
    }
  | undefined;

/** The open cards of every thread that has one, and the saved decisions. */
export function cardInput(
  ui: DesktopAppState["sessionExtensionUiBySession"],
  settings: LeadDecisionSettings | undefined,
) {
  if (lastDecisionInput?.ui === ui && lastDecisionInput.settings === settings) {
    return lastDecisionInput;
  }
  const dialogs: Record<string, { kind: string; decisionType?: unknown }[]> = {};
  for (const [key, state] of Object.entries(ui)) {
    if (state.pendingDialogs.length) dialogs[key] = state.pendingDialogs.map(dialogFacts);
  }
  const text = JSON.stringify({ dialogs, settings: settings ?? {} });
  lastDecisionInput = { ui, settings, dialogs, text };
  return lastDecisionInput;
}

export function dialogFacts(dialog: { readonly kind: string }) {
  const { decisionType, aboutThread } = dialog as {
    readonly decisionType?: unknown;
    readonly aboutThread?: unknown;
  };
  return {
    kind: dialog.kind,
    ...(typeof decisionType === "string" ? { decisionType } : {}),
    // Left out of the JSON when the card names no thread.
    aboutThread,
  };
}

/** The starts of today, of 7 days ago and of 30 days ago, in local time. */
export function localDayStarts(nowMs: number): readonly [number, number, number] {
  const now = new Date(nowMs);
  const day = (back: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime();
  return [day(0), day(7), day(30)];
}

const plans = new WeakMap<readonly NodeInput[], Plan>();

/** The core's plan for a subtask list, read once: plan changes replace the list. */
export function planOf(nodes: readonly NodeInput[]): Plan {
  const known = plans.get(nodes);
  if (known) return known;
  const plan = new Plan(JSON.stringify(nodeFacts(nodes)));
  plans.set(nodes, plan);
  return plan;
}

/** One subtask as a plan lookup reads it. */
export const subtaskText = ({ taskId, status, waitsOn }: Partial<NodeInput>): string =>
  JSON.stringify({ taskId, status, waitsOn: waitsOn ?? [] });
