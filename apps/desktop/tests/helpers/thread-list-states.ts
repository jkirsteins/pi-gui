// Seeded, messy desktop states for the thread-list parity test. The same seed gives the same state.
import type {
  ChildThreadLink,
  DesktopAppState,
  SessionExtensionDialogRecord,
  SessionRecord,
  WorkspaceRecord,
  WorktreeRecord,
} from "../../contracts/desktop-state";
import { createEmptyDesktopAppState } from "../../contracts/desktop-state";
import { DECISION_TYPES, type DecisionValues } from "../../contracts/lead-decisions";
import type { MergeQueueLaneView } from "../../contracts/merge-queue";
import type { ScriptRunRecord } from "../../contracts/project-runs";
import type { ScheduledTaskRecord } from "../../contracts/scheduled-tasks";
import type { ThreadStartRecord } from "../../contracts/thread-start";
import type { WorkflowNodeView, WorkflowView } from "../../contracts/workflows";

export const NOW = new Date(2026, 8, 21, 15, 0, 0);
export const NOW_MS = NOW.getTime();

export interface Random {
  int(max: number): number;
  chance(probability: number): boolean;
  pick<T>(list: readonly T[]): T;
  sample<T>(list: readonly T[], count: number): T[];
}

export function seeded(seed: number): Random {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const random: Random = {
    int: (max) => Math.floor(next() * max),
    chance: (probability) => next() < probability,
    pick: (list) => list[Math.floor(next() * list.length)]!,
    sample: (list, count) => {
      const pool = [...list];
      const result = [];
      while (result.length < count && pool.length) {
        result.push(pool.splice(Math.floor(next() * pool.length), 1)[0]!);
      }
      return result;
    },
  };
  return random;
}

export interface GeneratedState {
  readonly state: DesktopAppState;
  /** Each time string back to the local date it was built from, so digests ignore the time zone. */
  readonly times: ReadonlyMap<string, string>;
}

// No characters whose order differs between ICU versions.
const TITLES = [
  "Alpha",
  "alpha",
  "Alpha",
  "beta",
  "Beta 2",
  "Beta 10",
  "Beta 9",
  "éclair",
  "eclair",
  "Zeta",
  "zeta 100",
  "Āda",
  "ada",
  "1 first",
  "10 tenth",
  "2 second",
  "New thread",
];
const TAGS = [
  "",
  "",
  "",
  "",
  "",
  "[Ready] ",
  "[CI] ",
  "[Done] ",
  "[Merged] ",
  "[Closed] ",
  "[Build] ",
  "[Monitor] ",
  "[Merge] ",
  "[Review] ",
  "[Nope] ",
];

export function generateState(seed: number): GeneratedState {
  const random = seeded(seed * 7919 + 17);
  const times = new Map<string, string>();
  const time = (days: number, hour: number, minute: number) => {
    const iso = new Date(2026, 8, 21 - days, hour, minute, 0).toISOString();
    times.set(iso, `d${days} ${hour}:${minute}`);
    return iso;
  };
  const anyTime = (): string => {
    if (random.chance(0.04)) return random.pick(["zzz-no-time", "not a time"]);
    const days = random.pick([0, 0, 0, 1, 2, 6, 7, 8, 12, 29, 30, 31, 45]);
    return random.chance(0.15)
      ? time(days, 0, 0)
      : time(days, random.pick([0, 9, 12, 14]), random.pick([0, 0, 30]));
  };
  const title = () => {
    const tag = random.pick(TAGS);
    const backlog = random.chance(0.1) ? "TASK-3: " : "";
    return `${tag}${backlog}${random.pick(TITLES)}`;
  };

  const sessionCounts = { next: 0 };
  const session = (busy: number): SessionRecord => {
    const id = `s${sessionCounts.next++}`;
    const status = random.chance(busy) ? "running" : random.chance(0.08) ? "failed" : "idle";
    return {
      id,
      title: title(),
      preview: "",
      status,
      updatedAt: anyTime(),
      hasUnseenUpdate: random.chance(0.2),
      ...(random.chance(0.5) ? { lastInteractedAt: anyTime() } : {}),
      ...(random.chance(0.1) ? { pinnedAt: anyTime() } : {}),
      ...(random.chance(0.08) ? { archivedAt: anyTime() } : {}),
      ...(random.chance(0.03) ? { archivePending: true as const } : {}),
      ...(random.chance(0.07)
        ? {
            pause: {
              state: random.pick(["pausing", "paused"] as const),
              ...(random.chance(0.5)
                ? { cause: random.pick(["disk", "disk-cleared"] as const) }
                : {}),
            },
          }
        : {}),
      ...(random.chance(0.08)
        ? { turnWait: random.pick(["slot", "load", "disk-low", "disk-critical"] as const) }
        : {}),
    };
  };

  const workspaces: WorkspaceRecord[] = [];
  const worktreesByWorkspace: Record<string, WorktreeRecord[]> = {};
  const busy = random.pick([0.05, 0.2, 0.4]);
  const sessionList = (max: number) => Array.from({ length: random.int(max) }, () => session(busy));
  const workspace = (
    id: string,
    name: string,
    extra: Partial<WorkspaceRecord>,
    max: number,
  ): WorkspaceRecord => {
    const record: WorkspaceRecord = {
      id,
      name,
      path: `/x/${id}`,
      lastOpenedAt: "2026-01-01T00:00:00.000Z",
      kind: "primary",
      isGitRepository: true,
      usesOpenSpec: false,
      sessions: sessionList(max),
      ...extra,
    };
    workspaces.push(record);
    return record;
  };

  const roots = 1 + random.int(3);
  for (let root = 0; root < roots; root++) {
    const rootId = `p${root}`;
    workspace(
      rootId,
      `proj${root}`,
      { ...(random.chance(0.05) ? { worktreeRemoved: true as const } : {}) },
      7,
    );
    const links: WorktreeRecord[] = [];
    const worktrees = random.int(5);
    for (let index = 0; index < worktrees; index++) {
      const id = `p${root}w${index}`;
      const removed = random.chance(0.12);
      const branch = random.chance(0.8) ? { branchName: `b/${id}` } : {};
      workspace(
        id,
        `wt${root}-${index}`,
        {
          kind: "worktree",
          rootWorkspaceId: rootId,
          usesOpenSpec: random.chance(0.75),
          ...(random.chance(0.2) ? { freeform: true as const } : {}),
          ...(removed ? { worktreeRemoved: true as const } : {}),
        },
        6,
      );
      if (!removed || random.chance(0.2)) {
        links.push({
          id: `wt-${id}`,
          rootWorkspaceId: rootId,
          linkedWorkspaceId: random.chance(0.93) ? id : "gone",
          name: `tree-${id}`,
          path: `/x/${id}`,
          status: "ready",
          updatedAt: "2026-01-01T00:00:00.000Z",
          ...branch,
        });
      }
    }
    if (links.length) worktreesByWorkspace[rootId] = links;
  }
  if (random.chance(0.25)) {
    workspace("orphan", "orphan", { kind: "worktree", rootWorkspaceId: "gone" }, 4);
  }

  const all = workspaces.flatMap((entry) =>
    entry.sessions.map((s) => ({ workspaceId: entry.id, sessionId: s.id })),
  );
  const refs = all.length ? all : [{ workspaceId: "p0", sessionId: "none" }];
  const anyRef = () =>
    random.chance(0.03) ? { workspaceId: "p0", sessionId: "missing" } : random.pick(refs);

  const links: ChildThreadLink[] = [];
  const addLink = (parent: (typeof refs)[number], child: (typeof refs)[number]) => {
    const role = random.chance(0.6)
      ? random.pick(["designer", "implementer", "reviewer", "babysitter"] as const)
      : undefined;
    links.push({
      id: `l${links.length}`,
      parentWorkspaceId: parent.workspaceId,
      parentSessionId: parent.sessionId,
      childWorkspaceId: child.workspaceId,
      childSessionId: child.sessionId,
      title: title(),
      status: "running",
      ...(role ? { role } : {}),
    });
  };
  // Task trees: the workers sit in the lead's worktree.
  for (const entry of workspaces) {
    if (!entry.sessions.length || !random.chance(0.6)) continue;
    const [lead, ...rest] = entry.sessions;
    const leadRef = { workspaceId: entry.id, sessionId: lead!.id };
    for (const member of rest) {
      if (!random.chance(0.75)) continue;
      const parent = random.chance(0.8)
        ? leadRef
        : { workspaceId: entry.id, sessionId: random.pick(entry.sessions).id };
      addLink(parent, { workspaceId: entry.id, sessionId: member.id });
    }
  }
  for (let extra = random.int(6); extra > 0; extra--) addLink(anyRef(), anyRef());

  const workflows: WorkflowView[] = [];
  const workflowCount = random.pick([0, 1, 1, 2, 3]);
  for (let index = 0; index < workflowCount; index++) {
    const thread = anyRef();
    const ids = random.sample(
      [
        "TASK-2",
        "TASK-10",
        "TASK-9",
        "TASK-3.1",
        "TASK-3.10",
        "TASK-3.2",
        "TASK-11",
        "TASK-1",
        "task-4",
      ],
      random.int(8),
    );
    // Several waiting subtasks on one unmerged subtask give steps with shared blockers.
    const hub = random.chance(0.4) ? ids[0] : undefined;
    const nodes: WorkflowNodeView[] = ids.map((taskId) => ({
      taskId,
      title: random.pick(TITLES),
      ordinal: random.int(4),
      waitsOn: [
        ...random.sample(
          ids.filter((id) => id !== taskId || random.chance(0.05)),
          random.pick([0, 0, 1, 1, 2, 3]),
        ),
        ...(random.chance(0.04) ? ["TASK-99"] : []),
        ...(hub && taskId !== hub ? [hub] : []),
      ],
      status:
        hub && taskId !== hub
          ? "waiting"
          : random.pick([
              "waiting",
              "waiting",
              "waiting",
              "running",
              "running",
              "merged",
              "failed",
            ] as const),
      ...(random.chance(0.65) ? { lead: anyRef() } : {}),
    }));
    workflows.push({
      id: `wf${index}`,
      workspaceId: thread.workspaceId,
      sessionId: thread.sessionId,
      projectWorkspaceId: thread.workspaceId.slice(0, 2),
      parentTask: "TASK-50",
      parentTitle: "Epic",
      concurrency: 3,
      ...(random.chance(0.5)
        ? { milestones: Array.from({ length: random.int(4) }, (_, i) => `M${i}`) }
        : {}),
      nodes,
    });
  }

  const dialog = (index: number): SessionExtensionDialogRecord => {
    const requestId = `q${index}`;
    const decisionType = random.chance(0.4)
      ? { decisionType: random.pick([...DECISION_TYPES, "bogus"]) }
      : {};
    const kind = random.pick(["confirm", "select", "select", "select", "input", "editor"] as const);
    if (kind === "confirm") {
      return { kind, requestId, title: "Sure?", message: "m", ...decisionType };
    }
    if (kind === "select") {
      return {
        kind,
        requestId,
        title: "Pick",
        options: Array.from({ length: 1 + random.int(4) }, (_, i) => `o${i}`),
        ...(random.chance(0.7) ? { quickAnswer: true } : {}),
        ...decisionType,
      };
    }
    return { kind, requestId, title: "Type" } as SessionExtensionDialogRecord;
  };
  const sessionExtensionUiBySession: Record<string, unknown> = {};
  let dialogs = 0;
  const askRate = random.pick([0.05, 0.15, 0.3]);
  const leadKeys = new Set(
    workflows.flatMap((workflow) =>
      workflow.nodes.flatMap((node) =>
        node.lead ? [`${node.lead.workspaceId}:${node.lead.sessionId}`] : [],
      ),
    ),
  );
  for (const ref of [...all, { workspaceId: "p0", sessionId: "missing" }]) {
    const rate = leadKeys.has(`${ref.workspaceId}:${ref.sessionId}`) ? 0.5 : askRate;
    if (!random.chance(rate)) continue;
    sessionExtensionUiBySession[`${ref.workspaceId}:${ref.sessionId}`] = {
      instanceId: "i",
      statuses: [],
      widgets: [],
      notices: [],
      pendingDialogs: Array.from({ length: random.pick([1, 1, 1, 2, 3, 0]) }, () =>
        dialog(dialogs++),
      ),
    };
  }

  const values = (): DecisionValues =>
    Object.fromEntries(
      random
        .sample(DECISION_TYPES, random.int(5))
        .map((type) => [type, random.pick(["ask", "lead", "lead", "lead"] as const)]),
    );
  // Workflow threads often leave the questions to their agent.
  const threadPins = workflows
    .filter(() => random.chance(0.6))
    .map((workflow): [string, DecisionValues] => [
      `${workflow.workspaceId}:${workflow.sessionId}`,
      { ...values(), question: "lead" },
    ]);
  const leadDecisions = {
    defaultsByWorkspace: Object.fromEntries(
      workspaces.filter(() => random.chance(0.6)).map((entry) => [entry.id, values()]),
    ),
    pinsBySession: Object.fromEntries([
      ...all
        .filter(() => random.chance(0.35))
        .map((ref): [string, DecisionValues] => [`${ref.workspaceId}:${ref.sessionId}`, values()]),
      ...threadPins,
    ]),
  };

  const scheduledTasks: ScheduledTaskRecord[] = Array.from(
    { length: random.int(8) },
    (_, index) => {
      const target = random.chance(0.85)
        ? { kind: "existing-thread" as const, ...anyRef() }
        : { kind: "new-thread" as const, workspaceId: "p0" };
      return {
        id: `sch${index}`,
        title: "t",
        instruction: "i",
        status: random.pick(["active", "active", "active", "paused", "completed"] as const),
        schedule: { kind: "once", at: anyTime() },
        target,
        createdAt: anyTime(),
        updatedAt: anyTime(),
        ...(random.chance(0.85) ? { nextRunAt: anyTime() } : {}),
        runs: [],
      };
    },
  );

  const scriptRuns: ScriptRunRecord[] = Array.from({ length: random.int(5) }, (_, index) => ({
    id: `run-${index}`,
    workspaceId: random.chance(0.9) ? random.pick(workspaces).id : "gone",
    folderPath: "/x",
    scriptId: "root:t",
    scriptName: random.pick(TITLES),
    argv: ["pnpm"],
    startedAt: anyTime(),
    state: "running",
    ...(random.chance(0.6) ? { endedAt: anyTime() } : {}),
    ...(random.chance(0.2) ? { archivedAt: anyTime() } : {}),
  }));

  const threadStarts: ThreadStartRecord[] = Array.from(
    { length: random.pick([0, 0, 1, 2]) },
    (_, index) => {
      const reuse = random.chance(0.4) && all.length ? random.pick(all) : undefined;
      const ref = reuse ?? { workspaceId: "p0", sessionId: `new${index}` };
      return {
        id: `${ref.workspaceId}:${ref.sessionId}`,
        ...ref,
        rootWorkspaceId: random.chance(0.9) ? "p0" : "gone",
        environment: "local",
        prompt: "p",
        createdAt: anyTime(),
        status: "running",
        steps: [],
      } as ThreadStartRecord;
    },
  );

  const queued = all.filter(() => random.chance(0.06));
  const mergeQueue: MergeQueueLaneView[] = queued.length
    ? [
        {
          id: "lane",
          label: "o/r jk",
          activity: "active",
          entries: queued.map((ref, index) => ({
            id: `e${index}`,
            ...ref,
            title: "t",
            pr: index,
            ...(random.chance(0.7) ? { position: index + 1 } : {}),
            count: queued.length,
            head: index === 0,
            step: random.pick(["waiting", "updating", "checks", "merging", "fixing"] as const),
            green: true,
            rerun: false,
            stepText: "s",
            statusText: `Approved for merge - ${index}`,
            stepSince: "2026-09-21T00:00:00.000Z",
          })),
        },
      ]
    : [];

  const keys = all.map((ref) => `${ref.workspaceId}:${ref.sessionId}`);
  const rootIds = workspaces.filter((entry) => entry.kind === "primary").map((entry) => entry.id);
  return {
    times,
    state: {
      ...createEmptyDesktopAppState(),
      workspaces,
      worktreesByWorkspace,
      workspaceOrder: [...random.sample(rootIds, random.int(rootIds.length + 1)), "gone"],
      pinnedSessionOrder: [
        ...random.sample(keys, random.int(6)),
        "gone:x",
        ...random.sample(keys, random.int(2)),
      ],
      childThreadLinks: links,
      workflows,
      sessionExtensionUiBySession:
        sessionExtensionUiBySession as DesktopAppState["sessionExtensionUiBySession"],
      leadDecisions,
      scheduledTasks,
      scriptRuns,
      threadStarts,
      mergeQueue,
    },
  };
}
