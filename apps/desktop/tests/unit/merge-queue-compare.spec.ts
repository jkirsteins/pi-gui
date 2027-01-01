/**
 * Plays the same events through the old and the new head rule and compares the results, in
 * simulated time. A task without `failedHead` follows the old rule, so the old rule is the same
 * owner on a file that has `failedHead` removed when it loads.
 */
import { expect, test } from "@playwright/test";
import {
  createMergeQueueOwner,
  type MergeQueueHost,
} from "../../electron/merge-queue/merge-queue-owner";
import type { MergeQueueFile } from "../../electron/merge-queue/merge-queue-store";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";

const MIN = 60_000;
const T0 = Date.parse("2027-01-01T09:00:00Z");
const CI = 11;

type Rule = "old" | "new";

interface Commit {
  sha: string;
  base: number;
  ends: number;
  ok: boolean;
}

interface Task {
  name: string;
  pr: number;
  joins: number;
  /** The commit at the join: finished checks. */
  first: { holds: boolean; ok: boolean };
  fixes?: { at: number; ok: boolean; ci?: number }[];
  /** CI minutes of the commits the queue's updates make; 11 when not set. */
  ci?: number;
}

interface Scene {
  tasks: Task[];
  until: number;
}

interface Result {
  merged: number | undefined;
  ciMinutes: number;
  ciRuns: number;
}

async function play(scene: Scene, rule: Rule): Promise<Record<string, Result>> {
  let clock = 0;
  let tip = 1;
  let commits = 0;
  const states = new Map(
    scene.tasks.map((task) => [
      task.pr,
      {
        task,
        head: undefined as Commit | undefined,
        runs: 0,
        minutes: 0,
        merged: undefined as number | undefined,
        later: [] as { at: number; run: () => void }[],
      },
    ]),
  );
  const stateOf = (pr: number) => states.get(pr)!;
  const push = (pr: number, base: number, ok: boolean, ci = stateOf(pr).task.ci ?? CI) => {
    const state = stateOf(pr);
    // A push cancels the run of the older commit.
    if (state.head) state.minutes -= Math.max(0, state.head.ends - clock);
    state.minutes += ci;
    state.runs++;
    state.head = { sha: `c${pr}-${++commits}`, base, ends: clock + ci, ok };
  };

  let file: MergeQueueFile = { entries: [], lanes: [] };
  const host: MergeQueueHost = {
    load: async () => {
      const loaded = structuredClone(file);
      if (rule === "new") return loaded;
      return {
        ...loaded,
        entries: loaded.entries.map(({ failedHead: _failed, ...entry }) => entry),
      };
    },
    save: async (next) => {
      file = JSON.parse(JSON.stringify(next)) as MergeQueueFile;
    },
    publish: () => undefined,
    threadTitle: (ref) => ref.sessionId,
    workspacePath: (workspaceId) => `/wt/${workspaceId}`,
    isArchived: () => false,
    isArchiving: () => false,
    taskOf: (path) => ({
      stage: "monitor",
      approvedPr: scene.tasks.find((task) => `/wt/${task.name}` === path)!.pr,
    }),
    retriesOf: () => new Map(),
    runCommand: async () => undefined,
    notifyEject: () => undefined,
    deliver: async (ref, text) => {
      const state = [...states.values()].find((other) => other.task.name === ref.sessionId)!;
      // The lead acts one simulated minute later.
      if (text.includes("Merge it now"))
        state.later.push({
          at: clock + 1,
          run: () => {
            state.merged = clock;
            tip++;
          },
        });
      else if (text.includes("Bring it up to date"))
        state.later.push({
          at: clock + 1,
          run: () => push(state.task.pr, tip, state.head!.ok),
        });
    },
  };

  const gh = async (args: readonly string[]) => {
    if (args[1] === "graphql") {
      const pr = Number(args.find((arg) => arg.startsWith("number="))!.slice("number=".length));
      const state = stateOf(pr);
      const head = state.head!;
      const done = clock >= head.ends;
      return graphqlAnswer(
        JSON.stringify({
          state: state.merged === undefined ? "OPEN" : "MERGED",
          isDraft: false,
          mergeable: "MERGEABLE",
          baseRefName: "jk",
          headRefOid: head.sha,
          statusCheckRollup: [
            {
              __typename: "StatusContext",
              context: "ci",
              state: done ? (head.ok ? "SUCCESS" : "FAILURE") : "PENDING",
            },
          ],
        }),
      );
    }
    if (args[1]!.includes("/branches/")) return String(tip);
    const sha = args[1]!.split("...")[1]!;
    const head = [...states.values()].find((state) => state.head?.sha === sha)!.head!;
    return String(tip - head.base);
  };

  const createOwner = async () => {
    const owner = createMergeQueueOwner(host, { gh, now: () => T0 + clock * MIN });
    await owner.initialize();
    return owner;
  };
  let owner = await createOwner();
  for (; clock <= scene.until; clock += 0.5) {
    for (const task of scene.tasks) {
      const state = stateOf(task.pr);
      if (task.joins === clock) {
        const base = task.first.holds ? tip : tip - 1;
        state.head = { sha: `c${task.pr}-${++commits}`, base, ends: clock, ok: task.first.ok };
      }
      for (const fix of task.fixes ?? [])
        if (fix.at === clock) push(task.pr, state.head!.base, fix.ok, fix.ci ?? CI);
      for (const action of state.later.splice(0))
        if (action.at <= clock) action.run();
        else state.later.push(action);
      if (task.joins === clock)
        await owner.join(
          { workspaceId: task.name, sessionId: task.name },
          { pr: task.pr, url: `https://github.com/a/b/pull/${task.pr}`, base: "jk" },
        );
    }
    await owner.tick();
    // The old rule: a new owner after each eject loads the file without `failedHead`.
    if (rule === "old" && file.entries.some((entry) => entry.failedHead))
      owner = await createOwner();
  }
  return Object.fromEntries(
    [...states.values()].map((state) => [
      state.task.name,
      { merged: state.merged, ciMinutes: state.minutes, ciRuns: state.runs },
    ]),
  );
}

const ready = (name: string, pr: number, joins: number, ci?: number): Task => ({
  name,
  pr,
  joins,
  first: { holds: false, ok: true },
  ...(ci ? { ci } : {}),
});
/** Task A, whose commit fails and gets a fix at `fix`, and more fixes after that. */
const failing = (fix: number, more: { at: number; ok: boolean }[] = [], ci?: number): Task => ({
  name: "A",
  pr: 1,
  joins: 0,
  first: { holds: true, ok: false },
  fixes: [{ at: fix, ok: more.length === 0, ...(ci ? { ci } : {}) }, ...more],
});

/** `[merge time, CI minutes, CI runs]` of one task. */
type Numbers = readonly [number, number, number];

const scenes: {
  name: string;
  scene: Scene;
  expected: Record<string, { old: Numbers; new: Numbers }>;
}[] = [
  {
    name: "quiet, base moved",
    scene: { until: 90, tasks: [failing(20), ready("B", 2, 1)] },
    expected: {
      A: { old: [44, 22, 2], new: [33, 12, 2] },
      B: { old: [14, 11, 1], new: [14, 11, 1] },
    },
  },
  {
    name: "quiet, base not moved",
    scene: { until: 90, tasks: [failing(20)] },
    expected: {
      A: { old: [32.5, 11, 1], new: [32, 11, 1] },
    },
  },
  {
    name: "busy, 4 ready tasks",
    scene: {
      until: 120,
      tasks: [failing(20), ready("B", 2, 1), ready("C", 3, 2), ready("D", 4, 3), ready("E", 5, 4)],
    },
    expected: {
      A: { old: [66, 22, 2], new: [66, 22, 2] },
      B: { old: [14, 11, 1], new: [14, 11, 1] },
      C: { old: [27, 11, 1], new: [27, 11, 1] },
      D: { old: [40, 11, 1], new: [40, 11, 1] },
      E: { old: [53, 11, 1], new: [53, 11, 1] },
    },
  },
  {
    name: "2027-01-01",
    scene: {
      until: 120,
      tasks: [
        failing(49, [], 13.5),
        ready("#344", 344, 1, 13),
        ready("#334", 334, 2, 14.5),
        ready("#336", 336, 33.5, 17),
      ],
    },
    expected: {
      A: { old: [75.5, 24.5, 2], new: [65.5, 15.5, 2] },
      "#344": { old: [16, 13, 1], new: [16, 13, 1] },
      "#334": { old: [32.5, 14.5, 1], new: [32.5, 14.5, 1] },
      "#336": { old: [52.5, 17, 1], new: [52.5, 17, 1] },
    },
  },
  {
    name: "a task gets ready 1 minute after the fix",
    scene: { until: 90, tasks: [failing(20), ready("B", 2, 1), ready("C", 3, 21)] },
    expected: {
      A: { old: [47, 22, 2], new: [33, 12, 2] },
      B: { old: [14, 11, 1], new: [14, 11, 1] },
      C: { old: [34, 11, 1], new: [46, 11, 1] },
    },
  },
  {
    name: "the same, and the first fix fails",
    scene: {
      until: 120,
      tasks: [failing(20, [{ at: 45, ok: true }]), ready("B", 2, 1), ready("C", 3, 21)],
    },
    expected: {
      A: { old: [69, 33, 3], new: [58, 24, 4] },
      B: { old: [14, 11, 1], new: [14, 11, 1] },
      C: { old: [34, 11, 1], new: [45, 11, 1] },
    },
  },
];

const table: string[] = [
  "| Scene | Task | Merged, old -> new | CI minutes, old -> new | CI runs, old -> new |",
  "| --- | --- | --- | --- | --- |",
];

test.describe.configure({ mode: "serial" });

for (const { name, scene, expected } of scenes)
  test(name, async () => {
    const old = await play(scene, "old");
    const fresh = await play(scene, "new");
    const numbers = (result: Result): Numbers => [result.merged!, result.ciMinutes, result.ciRuns];
    const actual = Object.fromEntries(
      scene.tasks.map((task) => [
        task.name,
        { old: numbers(old[task.name]!), new: numbers(fresh[task.name]!) },
      ]),
    );
    for (const [task, row] of Object.entries(actual))
      table.push(
        `| ${name} | ${task} | ${row.old[0]} -> ${row.new[0]} | ${row.old[1]} -> ${row.new[1]} | ${row.old[2]} -> ${row.new[2]} |`,
      );
    expect(actual).toEqual(expected);
  });

test.afterAll(() => console.log(table.join("\n")));
