import { expect, test } from "@playwright/test";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  createEmptyDesktopAppState,
  type ChildThreadLink,
  type DesktopAppState,
  type OrchestrationChildThread,
  type SessionRecord,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import { DECISION_TYPES } from "../../contracts/lead-decisions";
import type { MergeQueueLaneView, MergeQueueStep } from "../../contracts/merge-queue";
import type { WorkflowNodeStatus, WorkflowView } from "../../contracts/workflows";
import {
  createSilenceWatch,
  silenceMessage,
  type SilenceRecord,
} from "../../electron/orchestration/silence-watch";
import {
  readSilenceFile,
  writeSilenceFile,
} from "../../electron/orchestration/silence-watch-store";
import { workflowAgentInstructions } from "../../electron/workflows/workflow-agent-prompt";

const START = Date.parse("2026-12-30T12:00:00.000Z");
const MINUTE = 60_000;

const inMain = (sessionId: string): SessionRef => ({ workspaceId: "main", sessionId });
const inTask = (sessionId: string): SessionRef => ({ workspaceId: "task", sessionId });

interface Thread {
  readonly status?: SessionRecord["status"];
  readonly archived?: boolean;
}

function record(id: string, thread: Thread): SessionRecord {
  return {
    id,
    title: id,
    preview: "",
    updatedAt: new Date(START).toISOString(),
    hasUnseenUpdate: false,
    status: thread.status ?? "idle",
    ...(thread.archived ? { archivedAt: new Date(START).toISOString() } : {}),
  };
}

function workspace(
  id: string,
  threads: Record<string, Thread>,
  extra: Partial<WorkspaceRecord> = {},
): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: new Date(START).toISOString(),
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: Object.entries(threads).map(([sessionId, thread]) => record(sessionId, thread)),
    ...extra,
  };
}

interface Child {
  readonly parent: string;
  readonly child: string;
  readonly role?: ChildThreadLink["role"];
  readonly noticeDue?: boolean;
}

interface Scene {
  /** Threads of the task worktree, by session id. */
  readonly threads: Record<string, Thread>;
  readonly children?: readonly Child[];
  /** Workflow subtasks of the thread F: task id -> lead and status. */
  readonly nodes?: Record<string, { lead: string; status: WorkflowNodeStatus }>;
  readonly mcpWaiting?: readonly string[];
  readonly queued?: Record<string, MergeQueueStep>;
}

function stateOf(scene: Scene): DesktopAppState {
  const children = scene.children ?? [];
  const link = ({ parent, child, role }: Child): ChildThreadLink => ({
    id: child,
    parentWorkspaceId: "task",
    parentSessionId: parent,
    childWorkspaceId: "task",
    childSessionId: child,
    title: child,
    status: "running",
    ...(role ? { role } : {}),
  });
  const workflow: WorkflowView = {
    id: "wf",
    workspaceId: "main",
    sessionId: "F",
    projectWorkspaceId: "main",
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 3,
    nodes: Object.entries(scene.nodes ?? {}).map(([taskId, node], index) => ({
      taskId,
      title: "Subtask",
      ordinal: index,
      waitsOn: [],
      status: node.status,
      lead: inTask(node.lead),
    })),
  };
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("main", { F: {} }),
      workspace("task", scene.threads, { kind: "worktree", usesOpenSpec: true }),
    ],
    childThreadLinks: children.map(link),
    orchestrationChildren: children.map(
      (entry) =>
        ({
          ...link(entry),
          ...(entry.noticeDue
            ? { noticeDue: { id: entry.child, requestedAt: "", runSeen: true } }
            : {}),
        }) as unknown as OrchestrationChildThread,
    ),
    workflows: scene.nodes ? [workflow] : [],
    mcpWaitsBySession: Object.fromEntries(
      (scene.mcpWaiting ?? []).map((id) => [
        sessionKey(inTask(id)),
        [{ id: "mcp-wait:1", server: "github", state: "needs-sign-in" as const }],
      ]),
    ),
    mergeQueue: scene.queued
      ? [
          {
            id: "lane",
            label: "lane",
            activity: "active",
            entries: Object.entries(scene.queued).map(([sessionId, step]) => ({
              ...inTask(sessionId),
              step,
            })),
          } as unknown as MergeQueueLaneView,
        ]
      : [],
  };
}

async function rig() {
  const file = join(await mkdtemp(join(tmpdir(), "silence-watch-")), "silence-watch.json");
  const world = {
    minute: 0,
    state: stateOf({ threads: {} }),
    writes: new Map<string, number>(),
    cards: new Set<string>(),
    paused: new Set<string>(),
    sent: [] as { minute: number; to: SessionRef; text: string; saved: SilenceRecord[] }[],
    notified: [] as {
      minute: number;
      label: string;
      silentMs: number;
      recipient: SessionRef;
      saved: SilenceRecord[];
    }[],
    failDeliveries: 0,
    unreadable: undefined as string | undefined,
    hangToWorkflow: undefined as Promise<never> | undefined,
    failSaves: false,
  };
  const savedNow = (): SilenceRecord[] =>
    existsSync(file)
      ? (JSON.parse(readFileSync(file, "utf8")) as { records: SilenceRecord[] }).records
      : [];
  const watch = () =>
    createSilenceWatch({
      now: () => START + world.minute * MINUTE,
      facts: () => ({
        state: world.state,
        hasOpenCard: (ref) => world.cards.has(ref.sessionId),
        isPaused: (ref) => world.paused.has(ref.sessionId),
      }),
      lastOwnWrite: async (ref) => {
        if (ref.sessionId === world.unreadable) throw new Error("EACCES");
        return world.writes.get(ref.sessionId);
      },
      read: () => readSilenceFile(file),
      save: async (records) => {
        if (world.failSaves) throw new Error("ENOSPC");
        await writeSilenceFile(file, records);
      },
      deliver: async (to, text) => {
        world.sent.push({ minute: world.minute, to, text, saved: savedNow() });
        if (to.sessionId === "F") await world.hangToWorkflow;
        if (world.failDeliveries-- > 0) throw new Error("not delivered");
      },
      notifyStalled: (work, silentMs) => {
        world.notified.push({
          minute: world.minute,
          label: work.label,
          silentMs,
          recipient: work.recipient,
          saved: savedNow(),
        });
      },
      changed: () => undefined,
    });
  /** The watch after an app start on the same saved file. */
  const restart = async () => {
    const started = watch();
    await started.load();
    return started;
  };
  /** One check a minute. `at` changes the world before the check of that minute. */
  const run = async (
    target: ReturnType<typeof watch>,
    from: number,
    to: number,
    at?: (minute: number) => void,
  ) => {
    for (let minute = from; minute <= to; minute += 1) {
      world.minute = minute;
      at?.(minute);
      await target.check();
    }
  };
  const write = (sessionId: string, minute = world.minute) =>
    world.writes.set(sessionId, START + minute * MINUTE);
  return { world, watch, restart, run, write };
}

const minutesOf = (entries: readonly { minute: number }[]) => entries.map((entry) => entry.minute);

test("a subtask is silent only when its whole group is", async () => {
  const { world, watch, run, write } = await rig();
  const running: Thread = { status: "running" };
  const scene = stateOf({
    threads: {
      L2: running,
      I2: running,
      H2: { status: "running", archived: true },
      L3: running,
      L4: running,
      L5: running,
    },
    children: [
      { parent: "L2", child: "I2", role: "implementer" },
      { parent: "L2", child: "H2" },
    ],
    nodes: {
      "TASK-2": { lead: "L2", status: "running" },
      "TASK-3": { lead: "L3", status: "merged" },
      "TASK-4": { lead: "L4", status: "failed" },
      "TASK-5": { lead: "L5", status: "skipped" },
    },
  });

  await run(watch(), -11, 100, (minute) => {
    if (minute === 0) world.state = scene;
    if (minute === 0) write("L2");
    if (minute === 30) write("I2");
    if (minute === 40) write("H2");
  });

  expect(world.sent.map(({ minute, to }) => ({ minute, to }))).toEqual([
    { minute: 75, to: inMain("F") },
  ]);
  expect(world.sent[0]?.text).toContain("TASK-2");
});

test("a stuck worker is reported, and an idle worker and the lead are not", async () => {
  const { world, watch, run, write } = await rig();
  write("D", -180);
  write("I", -180);
  const scene = stateOf({
    threads: {
      A: { status: "running" },
      I: { status: "running" },
      R: {},
      D: {},
      H: { status: "running", archived: true },
    },
    children: [
      { parent: "A", child: "I", role: "implementer" },
      { parent: "A", child: "R", role: "reviewer", noticeDue: true },
      { parent: "A", child: "D", role: "designer" },
      { parent: "A", child: "H" },
    ],
  });

  await run(watch(), -11, 80, (minute) => {
    if (minute === 0) world.state = scene;
  });

  expect(world.sent.map(({ minute, to }) => ({ minute, to }))).toEqual([
    { minute: 45, to: inTask("A") },
    { minute: 45, to: inTask("A") },
  ]);
  const texts = world.sent.map((entry) => entry.text).sort();
  expect(texts[0]).toContain("Implementer (thread I)");
  expect(texts[1]).toContain("Reviewer (thread R)");
  expect(texts.join()).not.toMatch(/thread (A|D|H)\)/);
});

const bothKinds: Scene = {
  threads: {
    L: {},
    I: { status: "running" },
    A: { status: "running" },
    W: { status: "running" },
  },
  children: [
    { parent: "L", child: "I", role: "implementer" },
    { parent: "A", child: "W", role: "implementer" },
  ],
  nodes: { "TASK-2": { lead: "L", status: "running" } },
};

test("each kind of wait keeps the watch quiet", async () => {
  type Rig = Awaited<ReturnType<typeof rig>>["world"];
  const waits: Record<string, { start: (world: Rig) => void; end: (world: Rig) => void }> = {
    card: {
      start: (world) => ["I", "W"].forEach((id) => world.cards.add(id)),
      end: (world) => world.cards.clear(),
    },
    mcp: {
      start: (world) => (world.state = stateOf({ ...bothKinds, mcpWaiting: ["I", "W"] })),
      end: (world) => (world.state = stateOf(bothKinds)),
    },
    pause: {
      start: (world) => ["I", "W"].forEach((id) => world.paused.add(id)),
      end: (world) => world.paused.clear(),
    },
    queue: {
      start: (world) =>
        (world.state = stateOf({ ...bothKinds, queued: { L: "checks", A: "checks" } })),
      end: (world) => (world.state = stateOf(bothKinds)),
    },
  };
  for (const [name, wait] of Object.entries(waits)) {
    const { world, watch, run } = await rig();
    await run(watch(), -11, 250, (minute) => {
      if (minute === 0) world.state = stateOf(bothKinds);
      if (minute === 10) wait.start(world);
      if (minute === 200) wait.end(world);
    });
    expect(minutesOf(world.sent), name).toEqual([245, 245]);
  }

  const { world, watch, run } = await rig();
  await run(watch(), -11, 50, (minute) => {
    if (minute === 0) world.state = stateOf({ ...bothKinds, queued: { L: "fixing", A: "fixing" } });
  });
  expect(minutesOf(world.sent)).toEqual([45, 45]);
});

const oneWorker: Scene = {
  threads: { A: { status: "running" }, W: { status: "running" } },
  children: [{ parent: "A", child: "W", role: "implementer" }],
};

test("the count runs up, stops, and starts again after activity", async () => {
  const { world, watch, run, write } = await rig();
  world.failDeliveries = 1;
  const target = watch();
  const marked: number[] = [];
  for (let minute = -11; minute <= 345; minute += 1) {
    await run(target, minute, minute, () => {
      if (minute === 0) world.state = stateOf(oneWorker);
      if (minute === 60) write("A");
      if (minute === 300) write("W");
    });
    if (target.stalledLeads().has(sessionKey(inTask("A")))) marked.push(minute);
  }

  expect(minutesOf(world.sent)).toEqual([45, 90, 345]);
  expect(minutesOf(world.notified)).toEqual([135]);
  expect(marked).toEqual(Array.from({ length: 165 }, (_, index) => 135 + index));
});

test("work that ends loses its stalled mark", async () => {
  const both: Scene = {
    ...bothKinds,
    threads: { ...bothKinds.threads, I: {}, W: { status: "running" } },
  };
  const ended: Record<string, Scene> = {
    finished: {
      ...both,
      threads: { ...both.threads, W: {} },
      nodes: { "TASK-2": { lead: "L", status: "merged" } },
    },
    archived: {
      ...both,
      threads: { ...both.threads, L: { archived: true }, A: { archived: true } },
    },
  };
  for (const [name, scene] of Object.entries(ended)) {
    const { world, watch, run } = await rig();
    const target = watch();
    await run(target, -11, 140, (minute) => {
      if (minute === 0) world.state = stateOf(both);
    });
    expect([...target.stalledLeads()].sort(), name).toEqual(
      [sessionKey(inTask("A")), sessionKey(inTask("L"))].sort(),
    );
    world.state = stateOf(scene);
    await run(target, 141, 141);
    expect([...target.stalledLeads()], name).toEqual([]);
  }
});

const oneSubtask: Scene = {
  threads: { L: { status: "running" } },
  nodes: { "TASK-2": { lead: "L", status: "running" } },
};

test("the watch goes on after a restart", async () => {
  const { world, watch, restart, run } = await rig();
  const appear = (minute: number) => {
    if (minute === 0) world.state = stateOf(oneSubtask);
  };
  await run(watch(), -11, 50, appear);
  await run(await restart(), 60, 140);
  expect(minutesOf(world.sent)).toEqual([45, 90]);
  expect(minutesOf(world.notified)).toEqual([135]);
  expect(world.sent.map((entry) => entry.saved[0]?.sent)).toEqual([1, 2]);
  expect(world.notified[0]?.saved[0]?.stalled).toBe(true);

  const restarted = await restart();
  expect([...restarted.stalledLeads()]).toEqual([sessionKey(inTask("L"))]);
  await run(restarted, 200, 400);
  expect(minutesOf(world.sent)).toEqual([45, 90]);
  expect(minutesOf(world.notified)).toEqual([135]);
});

test("threads that go on by themselves get time after a start or a sleep", async () => {
  for (const restarts of [true, false]) {
    for (const writesAgain of [false, true]) {
      const { world, watch, restart, run, write } = await rig();
      const first = watch();
      await run(first, -11, 20, (minute) => {
        if (minute === 0) {
          world.state = stateOf(oneSubtask);
          write("L");
        }
      });
      const second = restarts ? await restart() : first;
      await run(second, 100, 109);
      expect(world.sent).toEqual([]);
      await run(second, 110, 120, (minute) => {
        if (writesAgain && minute === 110) write("L", 105);
      });
      expect(minutesOf(world.sent)).toEqual(writesAgain ? [] : [110]);
    }
  }
});

test("one failing part does not stop the watch", async () => {
  const { world, watch, restart, run } = await rig();
  world.unreadable = "L";
  world.hangToWorkflow = new Promise<never>(() => undefined);
  await run(watch(), -11, 199, (minute) => {
    if (minute === 0) world.state = stateOf(bothKinds);
    world.failSaves = minute === 45 || minute === 135;
  });
  const restarted = await restart();
  expect([...restarted.stalledLeads()].sort()).toEqual(
    [sessionKey(inTask("A")), sessionKey(inTask("L"))].sort(),
  );
  await run(restarted, 200, 400);

  for (const to of [inMain("F"), inTask("A")]) {
    const sent = world.sent.filter((entry) => entry.to.sessionId === to.sessionId);
    expect(minutesOf(sent), to.sessionId).toEqual([45, 90]);
    const notified = world.notified.filter((entry) => entry.recipient.sessionId === to.sessionId);
    expect(minutesOf(notified), to.sessionId).toEqual([135]);
  }
  expect(world.sent).toHaveLength(4);
  expect(world.notified).toHaveLength(2);
});

test("the message and both instructions ask for a check", async () => {
  const now = START + 60 * MINUTE;
  const threads = [
    { ref: inTask("L"), label: "Lead" },
    { ref: inTask("I"), label: "Implementer" },
  ];
  const message = silenceMessage(
    {
      key: "subtask:wf:TASK-2",
      label: "TASK-2 (Fix the list)",
      lead: inTask("L"),
      recipient: inMain("F"),
      threads,
      waiting: false,
    },
    [now - 50 * MINUTE, undefined],
    now,
    1,
  );
  for (const text of [
    "TASK-2",
    "Lead (thread L)",
    "Implementer (thread I)",
    "50 minutes ago",
    "has not written yet",
  ]) {
    expect(message).toContain(text);
  }

  const lead = await readFile(
    resolve(__dirname, "../../../../plugins/lifecycle/prompts/lead.md"),
    "utf8",
  );
  const workflow = workflowAgentInstructions(
    { parentTask: "TASK-1", parentTitle: "Epic" },
    Object.fromEntries(DECISION_TYPES.map((type) => [type, "ask" as const])) as Parameters<
      typeof workflowAgentInstructions
    >[1],
    false,
  );
  for (const text of [message, lead, workflow]) {
    expect(text).toContain("may be a false alarm");
    expect(text).toContain("read_thread");
    expect(text).toContain("do nothing");
  }
});
