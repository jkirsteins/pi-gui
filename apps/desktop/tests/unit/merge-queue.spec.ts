import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, join as joinPath } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type {
  MergeQueueEntryRecord,
  MergeQueueLaneView,
  MergeQueueMergedRecord,
} from "../../contracts/merge-queue";
import {
  createMergeQueueOwner,
  type MergeQueueHost,
} from "../../electron/merge-queue/merge-queue-owner";
import {
  readMergeQueueFile,
  writeMergeQueueFile,
  type MergeQueueFile,
} from "../../electron/merge-queue/merge-queue-store";
import { readCheckRetries } from "../../../../plugins/lifecycle/src/check-retries";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";

const WIDGETS = "acme/widgets";
const MIN = 60_000;
const T0 = Date.parse("2026-12-26T10:00:00.000Z");

const passed = { __typename: "CheckRun", name: "ci", status: "COMPLETED", conclusion: "SUCCESS" };
const running = { __typename: "CheckRun", name: "ci", status: "IN_PROGRESS", conclusion: "" };
const failedRun = (name: string, run: number) => ({
  __typename: "CheckRun",
  name,
  status: "COMPLETED",
  conclusion: "FAILURE",
  detailsUrl: `https://github.com/acme/widgets/actions/runs/${run}/job/1`,
});
const failedJob = (name: string, run: number, job: number) => ({
  __typename: "CheckRun",
  name,
  status: "COMPLETED",
  conclusion: "FAILURE",
  detailsUrl: `https://github.com/acme/widgets/actions/runs/${run}/job/${job}`,
});
const failedStatus = (context: string) => ({
  __typename: "StatusContext",
  context,
  state: "FAILURE",
});

interface FakePr {
  base?: string;
  state: string;
  head: string;
  checks: unknown[];
  mergeable: string;
  /** The names the base branch requires; by default those of the checks. */
  required?: string[];
}

function rec(
  name: string,
  repository: string,
  pr: number,
  extra: Partial<MergeQueueEntryRecord> = {},
): MergeQueueEntryRecord {
  return {
    id: name,
    workspaceId: name,
    sessionId: name,
    path: `/wt/${name}`,
    repository,
    base: "jk",
    pr,
    url: `https://github.com/${repository}/pull/${pr}`,
    joinedAt: new Date(T0).toISOString(),
    step: "waiting",
    stepSince: new Date(T0).toISOString(),
    ...extra,
  };
}

class FakeGh {
  readonly calls: string[] = [];
  readonly prs = new Map<string, FakePr>();
  readonly tips = new Map<string, string>();
  /** The base branch of each pull request, by `repository#number`; "jk" when not set. */
  readonly bases = new Map<string, string>();
  /** Pull requests whose checks `gh` fails to read. */
  readonly unreadable = new Set<string>();
  readonly holding = new Set<string>();
  holdsAll = true;
  failing = false;
  /** Run ids whose re-run `gh` refuses. */
  readonly refuseRerun = new Set<string>();
  /** While set, `compare` answers only after it resolves. */
  holdCompare: Promise<void> | undefined;

  pr(repository: string, number: number): FakePr {
    const key = `${repository}#${number}`;
    let known = this.prs.get(key);
    if (!known) {
      known = { state: "OPEN", head: `h${number}`, checks: [passed], mergeable: "MERGEABLE" };
      this.prs.set(key, known);
    }
    return known;
  }
  hold(head: string, tip: string) {
    this.holding.add(`${head}@${tip}`);
  }
  readonly run = async (args: readonly string[]): Promise<string> => {
    this.calls.push(args.join(" "));
    if (this.failing) throw new Error("gh failed");
    const [command, second, third] = args;
    if (command === "api" && second === "graphql") {
      const field = (key: string) =>
        args.find((arg) => arg.startsWith(`${key}=`))!.slice(key.length + 1);
      const repository = `${field("owner")}/${field("name")}`;
      const key = `${repository}#${field("number")}`;
      if (this.unreadable.has(key)) throw new Error("gh: GraphQL error");
      const pr = this.pr(repository, Number(field("number")));
      return graphqlAnswer(
        JSON.stringify({
          state: pr.state,
          isDraft: false,
          mergeable: pr.mergeable,
          baseRefName: pr.base ?? this.bases.get(key) ?? "jk",
          headRefOid: pr.head,
          statusCheckRollup: pr.checks,
        }),
        pr.required,
      );
    }
    if (command === "api" && second?.includes("/branches/")) {
      const [, repository, base] = /^repos\/(.+)\/branches\/(.+)$/.exec(second)!;
      return `${this.tips.get(`${repository}:${base}`) ?? "tip0"}\n`;
    }
    if (command === "api" && second?.includes("/compare/")) {
      const [, tip, head] = /\/compare\/(.+)\.\.\.(.+)$/.exec(second)!;
      await this.holdCompare;
      return this.holdsAll || this.holding.has(`${head}@${tip}`) ? "0\n" : "3\n";
    }
    if (command === "run" && second === "rerun") {
      if (this.refuseRerun.has(third!))
        throw new Error("HTTP 403: rerun not permitted\nsecond line");
      return "";
    }
    throw new Error(`unexpected gh ${args.join(" ")}`);
  };
  reruns() {
    return this.calls.filter((call) => call.startsWith("run rerun"));
  }
}

function setUp(
  options: {
    file?: MergeQueueFile;
    load?: () => Promise<MergeQueueFile>;
    save?: (file: MergeQueueFile) => Promise<void>;
    runCommand?: (ref: SessionRef, command: string) => Promise<void>;
    threadTitle?: (ref: SessionRef) => string;
    deliver?: (ref: SessionRef, text: string) => Promise<void>;
  } = {},
) {
  const prOfPath = new Map<string, number>(
    (options.file?.entries ?? []).map((entry) => [entry.path, entry.pr]),
  );
  /** For entries a `load` brings, which `file` does not list. */
  const approve = (path: string, pr: number) => prOfPath.set(path, pr);
  /** Paths whose task state has no merge approval any more. */
  const unapproved = new Set<string>();
  let clock = T0;
  const gh = new FakeGh();
  for (const entry of options.file?.entries ?? [])
    gh.bases.set(`${entry.repository}#${entry.pr}`, entry.base);
  /** Holds the task worktrees, for the retry records. */
  const root = mkdtempSync(joinPath(tmpdir(), "merge-queue-tasks-"));
  const writeRetries = (name: string, content: unknown) => {
    const dir = joinPath(root, "wt", name, ".pi-gui", "bundled-plugins", "lifecycle");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      joinPath(dir, "check-retries.json"),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  };
  const sent: { to: string; text: string }[] = [];
  const commands: { to: string; command: string }[] = [];
  const ejects: { to: string; reason: string }[] = [];
  const archived = new Set<string>();
  const stages = new Map<string, string>();
  const saved: MergeQueueFile[] = [];
  let published: readonly MergeQueueLaneView[] = [];
  let publishedMerged: readonly MergeQueueMergedRecord[] = [];
  const key = (ref: SessionRef) => ref.sessionId;
  const host: MergeQueueHost = {
    load: options.load ?? (async () => options.file ?? { entries: [], lanes: [] }),
    save: async (file) => {
      await options.save?.(file);
      saved.push(file);
    },
    publish: (lanes, merged) => {
      published = lanes;
      publishedMerged = merged;
    },
    threadTitle: options.threadTitle ?? ((ref) => `Task ${ref.sessionId}`),
    workspacePath: (workspaceId) => `/wt/${workspaceId}`,
    isArchived: (ref) => archived.has(key(ref)),
    isArchiving: () => false,
    taskOf: (path) => ({
      stage: stages.get(path) ?? "monitor",
      approvedPr: unapproved.has(path) ? undefined : prOfPath.get(path),
    }),
    deliver: async (ref, text) => {
      await options.deliver?.(ref, text);
      sent.push({ to: key(ref), text });
    },
    runCommand: async (ref, command) => {
      await options.runCommand?.(ref, command);
      commands.push({ to: key(ref), command });
    },
    retriesOf: (path) => readCheckRetries(joinPath(root, path)),
    notifyEject: (ref, reason) => {
      ejects.push({ to: key(ref), reason });
    },
  };
  const owner = createMergeQueueOwner(host, { gh: gh.run, now: () => clock });
  const ref = (name: string): SessionRef => ({ workspaceId: name, sessionId: name });
  const join = (name: string, repository: string, base: string, pr: number) => {
    prOfPath.set(`/wt/${name}`, pr);
    gh.bases.set(`${repository}#${pr}`, base);
    return owner.join(ref(name), {
      pr,
      url: `https://github.com/${repository}/pull/${pr}`,
      base,
    });
  };
  const lane = (label: string) => owner.views().find((entry) => entry.label === label);
  const entry = (name: string) =>
    owner
      .views()
      .flatMap((view) => view.entries)
      .find((candidate) => candidate.sessionId === name);
  const messages = (name: string) =>
    sent.filter((message) => message.to === name).map((m) => m.text);
  return {
    owner,
    gh,
    sent,
    commands,
    ejects,
    archived,
    stages,
    unapproved,
    saved,
    published: () => published,
    merged: () => publishedMerged,
    ref,
    join,
    lane,
    entry,
    messages,
    advance: (ms: number) => {
      clock += ms;
    },
    setClock: (ms: number) => {
      clock = ms;
    },
    clock: () => clock,
    writeRetries,
    approve,
  };
}

test("joins go to the back of their lane, and lanes work in parallel", async () => {
  const t = setUp();
  await t.owner.initialize();
  await t.join("A", "acme/widgets", "jk", 21);
  await t.join("B", "acme/widgets", "jk", 22);
  await t.join("C", "acme/widgets", "main", 23);
  await t.join("D", "acme/tools", "jk", 24);
  await t.join("A", "acme/widgets", "jk", 21);
  await t.owner.tick();

  const views = t.owner.views();
  expect(views.map((view) => view.label)).toEqual([
    "acme/widgets into jk",
    "acme/widgets into main",
    "acme/tools into jk",
  ]);
  expect(views[0]!.entries.map((entry) => entry.sessionId)).toEqual(["A", "B"]);
  for (const name of ["A", "C", "D"]) {
    expect(t.entry(name)).toMatchObject({ head: true, step: "checks" });
  }
  expect(t.entry("B")).toMatchObject({
    head: false,
    step: "waiting",
    position: 2,
    count: 2,
    stepText: "Waiting for its turn",
  });
});

test("two tasks in one lane merge one after the other, and the second updates once", async () => {
  const t = setUp();
  await t.owner.initialize();
  const widgets = "acme/widgets";
  t.gh.holdsAll = false;
  t.gh.tips.set(`${widgets}:jk`, "b1");
  const a = t.gh.pr(widgets, 21);
  const b = t.gh.pr(widgets, 22);
  a.head = "a1";
  b.head = "b-1";
  await t.join("A", widgets, "jk", 21);
  await t.join("B", widgets, "jk", 22);

  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "updating", head: true });

  a.head = "a2";
  t.gh.hold("a2", "b1");
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("checks");

  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("merging");

  a.state = "MERGED";
  t.gh.tips.set(`${widgets}:jk`, "b2");
  await t.owner.tick();
  expect(t.entry("A")).toBeUndefined();
  expect(t.entry("B")).toMatchObject({ step: "updating", head: true });

  b.head = "b3";
  t.gh.hold("b3", "b2");
  await t.owner.tick();
  expect(t.entry("B")?.step).toBe("checks");
  await t.owner.tick();
  expect(t.entry("B")?.step).toBe("merging");
  b.state = "MERGED";
  await t.owner.tick();

  const forA = t.messages("A");
  expect(forA).toHaveLength(2);
  expect(forA[0]).toContain("at the head of the merge queue");
  expect(forA[0]).toContain("merge origin/jk into the branch");
  expect(forA[1]).toContain("git ls-remote origin refs/heads/jk");
  expect(forA[1]).toContain("b1");
  expect(forA[1]).toContain("gh pr merge 21 --merge --match-head-commit a2");
  const forB = t.messages("B");
  expect(forB).toHaveLength(2);
  expect(forB[0]).toContain("merge origin/jk into the branch");
  expect(forB[1]).toContain("b2");
  expect(forB[1]).toContain("gh pr merge 22 --merge --match-head-commit b3");
  for (const call of t.gh.calls) {
    expect(call).not.toContain("pr merge");
    expect(call).not.toContain("push");
    expect(call).not.toMatch(/^git /);
  }
  expect(t.owner.views()).toEqual([]);
});

test("a head that conflicts with its base is updated at the head", async () => {
  const t = setUp();
  await t.owner.initialize();
  const widgets = "acme/widgets";
  t.gh.holdsAll = false;
  t.gh.tips.set(`${widgets}:jk`, "b1");
  const a = t.gh.pr(widgets, 21);
  a.head = "a1";
  a.mergeable = "CONFLICTING";
  await t.join("A", widgets, "jk", 21);

  await t.owner.tick();

  expect(t.entry("A")).toMatchObject({ step: "updating", head: true });
  const forA = t.messages("A");
  expect(forA).toHaveLength(1);
  for (const text of [
    "at the head of the merge queue",
    "merge origin/jk into the branch",
    "never rebase, never force-push",
    "Run no local checks: CI on the pushed commit is the check.",
  ])
    expect(forA[0]).toContain(text);
});

test("a conflicting task behind the head keeps its place and is not asked to update", async () => {
  const t = setUp();
  await t.owner.initialize();
  const widgets = "acme/widgets";
  t.gh.holdsAll = false;
  t.gh.tips.set(`${widgets}:jk`, "b1");
  const a = t.gh.pr(widgets, 21);
  const b = t.gh.pr(widgets, 22);
  a.head = "a1";
  b.head = "b-1";
  b.mergeable = "CONFLICTING";
  await t.join("A", widgets, "jk", 21);
  await t.join("B", widgets, "jk", 22);

  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "updating", head: true });
  expect(t.entry("B")).toMatchObject({
    step: "waiting",
    position: 2,
    count: 2,
    stepText: "Waiting for its turn",
  });
  expect(t.messages("B")).toEqual([]);

  a.state = "MERGED";
  t.gh.tips.set(`${widgets}:jk`, "b2");
  await t.owner.tick();
  expect(t.entry("B")).toMatchObject({ step: "updating", head: true });
  expect(t.messages("B")).toHaveLength(1);
  expect(t.messages("B")[0]).toContain("merge origin/jk into the branch");
});

test("a new push or a base move resets the head, and a red waiting task keeps its place", async () => {
  const t = setUp();
  await t.owner.initialize();
  const widgets = "acme/widgets";
  t.gh.tips.set(`${widgets}:jk`, "b1");
  const a = t.gh.pr(widgets, 21);
  const b = t.gh.pr(widgets, 22);
  const c = t.gh.pr(widgets, 23);
  a.head = "a2";
  b.checks = [running];
  t.gh.holdsAll = false;
  t.gh.hold("a2", "b1");
  t.gh.hold("a3", "b1");
  c.head = "c1";
  await t.join("A", widgets, "jk", 21);
  await t.join("B", widgets, "jk", 22);
  await t.join("C", widgets, "jk", 23);
  await t.owner.tick();
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "merging" });
  const before = t.messages("A").length;
  expect(before).toBe(1);

  a.head = "a3";
  a.checks = [running];
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("checks");
  expect(t.messages("A")).toHaveLength(before);

  a.checks = [passed];
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("merging");
  expect(t.messages("A")).toHaveLength(before + 1);
  expect(t.messages("A").at(-1)).toContain("--match-head-commit a3");

  t.gh.tips.set(`${widgets}:jk`, "b2");
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("updating");
  expect(t.messages("A")).toHaveLength(before + 2);
  const moved = t.messages("A").at(-1)!;
  expect(moved).toContain("The base branch moved");
  expect(moved).toContain("Do not merge");

  a.state = "MERGED";
  await t.owner.tick();
  expect(t.entry("C")).toMatchObject({ head: true });
  expect(t.messages("C")).toHaveLength(1);
  expect(t.messages("C")[0]).toContain("at the head of the merge queue");
  expect(t.entry("B")).toMatchObject({
    step: "waiting",
    position: 1,
    count: 2,
    stepText: "Checks running - 0 of 1 done",
    statusText: "Approved for merge - 1 of 2 in queue, checks running, 0 of 1 done",
  });
  expect(t.messages("B")).toEqual([]);
});

test("a task with red checks that is behind its base is updated when no green task waits", async () => {
  const t = setUp();
  await t.owner.initialize();
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  t.gh.holdsAll = false;
  const a = t.gh.pr(WIDGETS, 21);
  const b = t.gh.pr(WIDGETS, 22);
  a.head = "a1";
  a.checks = [failedRun("pnpm check", 7), passed];
  b.head = "b1head";
  b.checks = [failedRun("lint", 8), failedRun("unit", 9)];
  // B holds the base tip: an update cannot change its checks.
  t.gh.hold("b1head", "b1");
  await t.join("B", WIDGETS, "jk", 22);
  await t.join("A", WIDGETS, "jk", 21);
  await t.owner.tick();

  expect(t.entry("B")).toMatchObject({ step: "fixing", head: false, stepText: "Fixing CI" });
  expect(t.messages("B")).toHaveLength(1);
  expect(t.messages("B")[0]).toContain("lint, unit");
  expect(t.entry("A")).toMatchObject({ step: "updating", head: true });
  expect(t.messages("A")).toHaveLength(1);
  expect(t.messages("A")[0]).toContain("merge origin/jk into the branch");
  expect(t.gh.reruns()).toEqual([]);

  // The update is pushed and its checks pass: the task merges without a green wait first.
  a.head = "a2";
  a.checks = [running];
  t.gh.hold("a2", "b1");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({
    step: "checks",
    stepText: "Waiting for CI - 0 of 1 checks done",
    statusText: "Approved for merge - waiting for CI, 0 of 1 checks done",
  });
  a.checks = [passed];
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("merging");
});

test("a green task goes before a red task that is behind its base", async () => {
  const t = setUp();
  await t.owner.initialize();
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  t.gh.holdsAll = false;
  t.gh.pr(WIDGETS, 21).checks = [failedRun("pnpm check", 7)];
  await t.join("A", WIDGETS, "jk", 21);
  await t.join("B", WIDGETS, "jk", 22);
  await t.owner.tick();

  expect(t.entry("B")).toMatchObject({ step: "updating", head: true });
  expect(t.entry("A")).toMatchObject({ step: "waiting", stepText: "Checks failing: pnpm check" });
  expect(t.messages("A")).toEqual([]);
});

test("failed checks are re-run once, then the head is ejected to fixing and the next task starts", async () => {
  const tools = "acme/tools";
  const site = "acme/site";
  const t = setUp({
    file: {
      lanes: [],
      entries: [
        rec("A", WIDGETS, 21, { step: "checks", testedHead: "a2", testedBase: "tip0" }),
        rec("B", WIDGETS, 22, { green: true }),
        rec("D", tools, 24, { step: "checks", testedHead: "d2", testedBase: "tip0" }),
        rec("E", site, 26, { step: "checks", testedHead: "e2", testedBase: "tip0" }),
      ],
    },
  });
  await t.owner.initialize();
  const a = t.gh.pr(WIDGETS, 21);
  a.head = "a2";
  a.checks = [failedJob("lint", 555, 1)];
  const d = t.gh.pr(tools, 24);
  d.head = "d2";
  d.checks = [failedStatus("deploy")];
  const e = t.gh.pr(site, 26);
  e.head = "e2";
  e.checks = [
    {
      __typename: "CheckRun",
      name: "test",
      status: "COMPLETED",
      conclusion: "FAILURE",
      detailsUrl: "https://github.com/acme/site/actions/runs/777/job/1",
    },
  ];
  t.gh.refuseRerun.add("777");

  await t.owner.tick();
  expect(t.gh.reruns()).toEqual([
    "run rerun 555 --failed --repo acme/widgets",
    "run rerun 777 --failed --repo acme/site",
  ]);
  expect(t.entry("A")).toMatchObject({ head: true, stepText: "Re-running failed checks" });
  expect(t.entry("D")).toMatchObject({ step: "fixing", stepText: "Fixing CI" });
  expect(t.messages("D").at(-1)).toContain("deploy");
  expect(t.entry("E")).toMatchObject({ step: "fixing", stepText: "Fixing CI" });
  expect(t.messages("E").at(-1)).toContain("test");
  expect(t.messages("E").at(-1)).toContain("re-run refused");

  // The same failed job is still listed: GitHub has not shown the new attempt yet.
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true, stepText: "Re-running failed checks" });
  expect(t.ejects.filter((eject) => eject.to === "A")).toHaveLength(0);
  expect(t.messages("A")).toEqual([]);

  a.checks = [running];
  await t.owner.tick();
  a.checks = [failedJob("lint", 555, 2)];
  await t.owner.tick();

  const view = t.entry("A")!;
  expect(view).toMatchObject({ step: "fixing", stepText: "Fixing CI" });
  expect(view.position).toBeUndefined();
  const last = t.messages("A").at(-1)!;
  expect(last).toContain("lint");
  expect(last).toContain("a2");
  expect(last).toContain("stays approved");
  expect(last).toContain("Do not merge");
  expect(last).toContain("fix the cause, or re-run the check when its cause is outside the code");
  expect(t.commands).toEqual([]);
  expect(t.ejects.filter((eject) => eject.to === "A")).toHaveLength(1);
  expect(t.entry("B")).toMatchObject({ head: true });
  expect(t.gh.reruns().filter((call) => call.includes("555"))).toHaveLength(1);
  expect(t.gh.reruns().filter((call) => call.includes("777"))).toHaveLength(1);
  const widgetsLane = t.owner.views().find((entry) => entry.label === "acme/widgets into jk")!;
  expect(widgetsLane.entries.map((entry) => entry.sessionId)).toEqual(["B", "A"]);
  expect(t.saved.at(-1)!.lanes.find((lane) => lane.repository === WIDGETS)?.ejectsInRow).toBe(1);
});

test("a head that passes a time limit is ejected", async () => {
  const names = ["U", "C", "M", "E", "F"];
  const repositories = ["acme/u", "acme/c", "acme/m", "acme/e", "acme/f"];
  const steps = ["updating", "checks", "merging", "checks", "checks"] as const;
  const t = setUp({
    file: {
      lanes: [],
      entries: repositories.map((repository, index) =>
        rec(names[index]!, repository, 30 + index, {
          step: steps[index]!,
          ...(index > 0 ? { testedHead: `h${30 + index}`, testedBase: "tip" } : {}),
        }),
      ),
    },
  });
  await t.owner.initialize();
  t.gh.holdsAll = false;
  for (const [index, repository] of repositories.entries()) {
    t.gh.tips.set(`${repository}:jk`, "tip");
    if (index > 0) t.gh.hold(`h${30 + index}`, "tip");
  }
  t.gh.pr("acme/c", 31).checks = [running];
  t.gh.pr("acme/m", 32).checks = [passed];
  Object.assign(t.gh.pr("acme/e", 33), { checks: [], required: ["build"] });
  t.gh.pr("acme/f", 34).checks = [];
  const start = T0;
  const view = (name: string) => t.entry(name)!;

  t.setClock(start + MIN);
  await t.owner.tick();
  expect(view("F").step).toBe("merging");

  t.setClock(start + 29 * MIN);
  await t.owner.tick();
  for (const name of names) expect(view(name).step).not.toBe("fixing");
  expect(t.ejects).toEqual([]);

  t.setClock(start + 30 * MIN);
  await t.owner.tick();
  expect(view("U")).toMatchObject({ step: "fixing", stepText: "Fixing the update with base" });
  expect(t.messages("U").at(-1)).toContain("30 minutes");
  expect(view("M")).toMatchObject({ step: "fixing", stepText: "Fixing the merge" });
  expect(t.messages("M").at(-1)).toContain("30 minutes");
  expect(view("C").step).toBe("checks");
  expect(view("E").step).toBe("checks");

  t.setClock(start + 60 * MIN);
  await t.owner.tick();
  expect(view("C")).toMatchObject({ step: "fixing", stepText: "Fixing CI" });
  expect(t.messages("C").at(-1)).toContain("60 minutes");
  expect(view("E")).toMatchObject({ step: "fixing", stepText: "Fixing CI" });
  expect(t.messages("E").at(-1)).toContain("60 minutes");
  expect(t.messages("E").at(-1)).toContain("build");
});

test("a head ejected for its update rejoins only when its branch no longer conflicts", async () => {
  const t = setUp();
  await t.owner.initialize();
  const widgets = "acme/widgets";
  t.gh.holdsAll = false;
  t.gh.tips.set(`${widgets}:jk`, "b1");
  const a = t.gh.pr(widgets, 21);
  a.head = "a1";
  a.mergeable = "CONFLICTING";
  await t.join("A", widgets, "jk", 21);
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("updating");
  expect(t.messages("A")[0]).toContain("you finish this update outside the lane's order");
  expect(t.messages("A")[0]).not.toContain("fixed outside the queue");

  t.advance(30 * MIN);
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing", stepText: "Fixing the update with base" });
  const eject = t.messages("A").at(-1)!;
  for (const text of [
    "It stays approved for merge",
    "finish the update the queue asked for",
    "merge origin/jk into the branch",
    "Run no local checks",
    "when the branch no longer conflicts with jk and its checks pass",
  ])
    expect(eject).toContain(text);
  expect(eject).not.toContain("fix the cause");

  // Still conflicting: its old checks passed, but it does not go back to the head.
  for (let pass = 0; pass < 3; pass++) {
    t.advance(MIN);
    await t.owner.tick();
  }
  expect(t.entry("A")?.step).toBe("fixing");
  expect(t.messages("A")).toHaveLength(2);
  expect(t.ejects).toHaveLength(1);

  a.head = "a2";
  a.mergeable = "MERGEABLE";
  t.gh.hold("a2", "b1");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "checks", head: true });
  expect(t.messages("A")).toHaveLength(2);
});

test("a fixing task rejoins at the back by itself", async () => {
  const t = setUp({
    file: {
      lanes: [],
      entries: [
        rec("B", WIDGETS, 22, { step: "updating" }),
        rec("C", WIDGETS, 23, { green: true }),
        rec("A", WIDGETS, 21, { step: "fixing", fix: "ci", green: false }),
      ],
    },
  });
  await t.owner.initialize();
  t.gh.holdsAll = false;
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  t.gh.pr(WIDGETS, 21).checks = [failedStatus("deploy")];
  t.gh.pr(WIDGETS, 22).checks = [running];

  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing" });
  expect(t.entry("A")?.position).toBeUndefined();

  t.gh.pr(WIDGETS, 21).checks = [passed];
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({
    step: "waiting",
    position: 3,
    count: 3,
    stepText: "Waiting for its turn",
  });
  expect(t.owner.views()[0]!.entries.map((entry) => entry.sessionId)).toEqual(["B", "C", "A"]);
  expect(t.messages("A")).toEqual([]);
});

test("three ejects in a row pause the lane until it is resumed", async () => {
  const names = ["A", "B", "C", "D", "E", "F"];
  const t = setUp();
  await t.owner.initialize();
  for (const [index, name] of names.entries()) await t.join(name, WIDGETS, "jk", 21 + index);
  const pr = (name: string) => t.gh.pr(WIDGETS, 21 + names.indexOf(name));
  const laneState = () => t.owner.views().find((entry) => entry.label === "acme/widgets into jk")!;

  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("checks");
  pr("A").checks = [failedStatus("deploy")];
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("fixing");
  expect(t.entry("B")?.step).toBe("checks");
  await t.owner.tick();
  expect(t.entry("B")?.step).toBe("merging");
  pr("B").state = "MERGED";
  await t.owner.tick();
  expect(t.entry("B")).toBeUndefined();
  expect(t.entry("C")?.step).toBe("checks");
  expect(t.saved.at(-1)!.lanes[0]!.ejectsInRow).toBe(0);

  for (const name of ["C", "D", "E"]) {
    pr(name).checks = [failedStatus("deploy")];
    await t.owner.tick();
    expect(t.entry(name)?.step).toBe("fixing");
  }
  expect(laneState()).toMatchObject({
    activity: "paused",
    pausedText: "Paused after 3 ejects in a row",
  });
  expect(laneState().entries.some((entry) => entry.head)).toBe(false);
  expect(t.entry("F")).toMatchObject({ step: "waiting" });
  expect(t.messages("F")).toEqual([]);

  await t.owner.tick();
  expect(laneState().activity).toBe("paused");
  expect(t.entry("F")?.step).toBe("waiting");
  expect(t.messages("F")).toEqual([]);

  expect(await t.owner.resume("acme/widgets:jk")).toEqual({ ok: true });
  expect(laneState().activity).not.toBe("paused");
  expect(t.saved.at(-1)!.lanes[0]).toMatchObject({ ejectsInRow: 0 });
  await t.owner.tick();
  expect(t.entry("F")).toMatchObject({ head: true });
  expect(await t.owner.resume("acme/widgets:jk")).toEqual({
    ok: false,
    reason: "This lane is not paused.",
  });
});

test("each way out removes the task and the lane goes on", async () => {
  const TOOLS = "acme/tools";
  const t = setUp({
    file: {
      lanes: [{ repository: TOOLS, base: "jk", ejectsInRow: 2 }],
      entries: [
        rec("A", WIDGETS, 21, { step: "updating" }),
        rec("B", WIDGETS, 22, { green: true }),
        rec("C", WIDGETS, 23, { green: true }),
        rec("D", WIDGETS, 24, { green: true }),
        rec("G", WIDGETS, 27, { green: true }),
        rec("E", WIDGETS, 25, { step: "fixing", fix: "ci", green: false }),
        rec("F", WIDGETS, 26, { step: "fixing", fix: "ci", green: false }),
        rec("H", TOOLS, 28, { step: "merging", testedHead: "h1", testedBase: "tip0" }),
      ],
    },
  });
  await t.owner.initialize();
  t.gh.holdsAll = false;
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  t.gh.pr(WIDGETS, 21).checks = [running];

  expect(await t.owner.leave(t.ref("A"))).toEqual({ ok: true });
  await t.owner.tick();
  expect(t.entry("A")).toBeUndefined();
  expect(t.commands.filter((entry) => entry.to === "A")).toEqual([
    { to: "A", command: "/lifecycle-merge-queue-left removed" },
  ]);
  expect(t.entry("B")).toMatchObject({ head: true, step: "updating" });
  expect(t.messages("B")).toHaveLength(1);

  expect(await t.owner.leave(t.ref("F"))).toEqual({ ok: true });
  expect(t.entry("F")).toBeUndefined();
  expect(t.commands.filter((entry) => entry.to === "F")).toHaveLength(1);
  expect(await t.owner.leave(t.ref("Z"))).toEqual({
    ok: false,
    reason: "This task is not in the merge queue.",
  });

  t.gh.pr(WIDGETS, 23).state = "CLOSED";
  t.stages.set("/wt/D", "review");
  t.unapproved.add("/wt/G");
  t.archived.add("E");
  t.gh.pr(TOOLS, 28).state = "MERGED";
  t.stages.set("/wt/H", "done");
  const before = t.commands.length;
  await t.owner.tick();
  expect(
    t.owner
      .views()
      .flatMap((view) => view.entries)
      .map((entry) => entry.sessionId),
  ).toEqual(["B"]);
  expect(t.entry("B")).toMatchObject({ head: true });
  expect(t.commands).toHaveLength(before);
  expect(t.saved.at(-1)!.lanes.some((lane) => lane.repository === TOOLS)).toBe(false);
  expect(t.entry("H")).toBeUndefined();
});

test("a leave or a stage change during a pass sends no go-ahead", async () => {
  for (const mode of ["leave", "stage"] as const) {
    const t = setUp({
      file: {
        lanes: [],
        entries: [rec("A", WIDGETS, 21, { step: "checks", testedHead: "h21", testedBase: "tip0" })],
      },
    });
    await t.owner.initialize();
    let release!: () => void;
    t.gh.holdCompare = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tick = t.owner.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (mode === "leave") await t.owner.leave(t.ref("A"));
    else t.stages.set("/wt/A", "review");
    release();
    await tick;
    expect(t.messages("A").filter((text) => text.includes("--match-head-commit"))).toEqual([]);
  }
});

test("a head that is being left keeps its lane until the leave ends", async () => {
  let reject!: (error: Error) => void;
  const t = setUp({
    file: {
      lanes: [],
      entries: [
        rec("s21", WIDGETS, 21, { step: "merging", testedHead: "h21", testedBase: "tip0" }),
        rec("s22", WIDGETS, 22, { green: true }),
      ],
    },
    runCommand: () =>
      new Promise<void>((_resolve, fail) => {
        reject = fail;
      }),
  });
  await t.owner.initialize();
  const heads = () =>
    t.owner
      .views()
      .flatMap((view) => view.entries)
      .filter((entry) => entry.head)
      .map((entry) => entry.sessionId);
  const leaving = t.owner.leave(t.ref("s21"));
  await t.owner.tick();
  await t.owner.tick();
  expect(heads()).toEqual(["s21"]);
  expect(t.entry("s22")).toMatchObject({ step: "waiting" });
  expect(t.sent).toEqual([]);
  reject(new Error("runtime gone"));
  expect((await leaving).ok).toBe(false);
  expect(heads()).toEqual(["s21"]);
  expect(t.messages("s22")).toEqual([]);
});

test("a pass does not act on a join or a resume before its save ends", async () => {
  for (const mode of ["join", "resume"] as const) {
    let failSave!: (error: Error) => void;
    let armed = false;
    const t = setUp({
      file: {
        lanes:
          mode === "resume"
            ? [
                {
                  repository: WIDGETS,
                  base: "jk",
                  ejectsInRow: 3,
                  pausedAt: new Date(T0).toISOString(),
                },
              ]
            : [],
        entries: mode === "resume" ? [rec("A", WIDGETS, 21, { green: true })] : [],
      },
      save: () =>
        armed
          ? new Promise<void>((_resolve, fail) => {
              failSave = fail;
              armed = false;
            })
          : Promise.resolve(),
    });
    await t.owner.initialize();
    armed = true;
    const action =
      mode === "join" ? t.join("A", WIDGETS, "jk", 21) : t.owner.resume("acme/widgets:jk");
    const ticks = [t.owner.tick(), t.owner.tick()];
    await new Promise((resolve) => setTimeout(resolve, 20));
    failSave(new Error("disk write failed"));
    await Promise.all([action, ...ticks]);
    expect(t.sent).toEqual([]);
  }
});

test("a retargeted pull request moves to the back of its new base's lane", async () => {
  const t = setUp({
    file: {
      lanes: [],
      entries: [
        rec("A", WIDGETS, 21, { step: "merging", testedHead: "h21", testedBase: "tip0" }),
        rec("B", WIDGETS, 22, { green: true }),
        { ...rec("C", WIDGETS, 23, { green: true }), base: "main" },
      ],
    },
  });
  await t.owner.initialize();
  t.gh.pr(WIDGETS, 21).base = "main";
  await t.owner.tick();
  const main = t.owner.views().find((view) => view.label === "acme/widgets into main")!;
  expect(main.entries.map((entry) => [entry.sessionId, entry.position])).toEqual([
    ["C", 1],
    ["A", 2],
  ]);
  expect(t.entry("A")).toMatchObject({ step: "waiting", count: 2 });
  expect(t.entry("B")).toMatchObject({ head: true });
  expect(t.messages("A")).toEqual([]);
  expect(t.commands).toEqual([]);
});

test("a leave whose lead command fails keeps the task queued and reports the error", async () => {
  const t = setUp({
    file: { lanes: [], entries: [rec("A", WIDGETS, 21, { green: true })] },
    runCommand: async () => {
      throw new Error("runtime gone");
    },
  });
  await t.owner.initialize();
  await t.owner.tick();
  const result = await t.owner.leave(t.ref("A"));
  expect(result.ok).toBe(false);
  expect(JSON.stringify(result)).toContain("runtime gone");
  expect(t.entry("A")).toBeDefined();
  expect(t.saved.at(-1)!.entries.map((entry) => entry.sessionId)).toEqual(["A"]);
});

test("a join or a resume whose save fails is turned away", async () => {
  let failing = false;
  const t = setUp({
    file: {
      lanes: [
        {
          repository: "acme/old",
          base: "jk",
          ejectsInRow: 3,
          pausedAt: new Date(T0).toISOString(),
        },
      ],
      entries: [],
    },
    save: async () => {
      if (failing) throw new Error("disk full");
    },
  });
  await t.owner.initialize();
  failing = true;
  await t.join("A", WIDGETS, "jk", 21);
  expect(t.entry("A")).toBeUndefined();
  expect(t.commands.at(-1)?.command).toContain("/lifecycle-merge-queue-left off");
  expect(t.commands.at(-1)?.command).toContain("could not save");
  const result = await t.owner.resume("acme/old:jk");
  expect(result.ok).toBe(false);
  expect(t.owner.views().find((view) => view.id === "acme/old:jk")?.activity).toBe("paused");
});

test("a new owner picks up the saved queue, and a bad file turns the queue off", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-"));
  const file = join(dir, "merge-queue.json");
  await writeMergeQueueFile(file, {
    lanes: [
      { repository: WIDGETS, base: "jk", ejectsInRow: 1 },
      { repository: "acme/old", base: "jk", ejectsInRow: 3, pausedAt: new Date(T0).toISOString() },
    ],
    entries: [
      rec("A", WIDGETS, 21, {
        step: "checks",
        testedHead: "a2",
        testedBase: "b1",
        rerunHead: "a2",
      }),
      rec("B", WIDGETS, 22, { green: true }),
      rec("E", WIDGETS, 25, { step: "fixing", fix: "ci", green: false }),
    ],
  });
  let clock = T0;
  const gh = new FakeGh();
  const commands: string[] = [];
  const hostOf = (): MergeQueueHost => ({
    load: () => readMergeQueueFile(file),
    save: (data) => writeMergeQueueFile(file, data),
    publish: () => undefined,
    threadTitle: (ref) => ref.sessionId,
    workspacePath: (workspaceId) => `/wt/${workspaceId}`,
    isArchived: () => false,
    isArchiving: () => false,
    taskOf: (path) => ({
      stage: "monitor",
      approvedPr: (
        { "/wt/A": 21, "/wt/B": 22, "/wt/C": 23, "/wt/E": 25 } as Record<string, number>
      )[path],
    }),
    deliver: async () => undefined,
    runCommand: async (ref, command) => {
      commands.push(`${ref.sessionId}: ${command}`);
    },
    retriesOf: () => new Map(),
    notifyEject: () => undefined,
  });
  gh.tips.set(`${WIDGETS}:jk`, "b1");
  gh.holdsAll = true;
  const a = gh.pr(WIDGETS, 21);
  a.head = "a2";
  a.checks = [running];
  gh.pr(WIDGETS, 25).checks = [failedStatus("deploy")];
  const first = createMergeQueueOwner(hostOf(), { gh: gh.run, now: () => clock });
  await first.initialize();
  await first.tick();
  expect(first.views().map((view) => view.id)).toEqual(["acme/widgets:jk", "acme/old:jk"]);

  clock += 120 * MIN;
  const second = createMergeQueueOwner(hostOf(), { gh: gh.run, now: () => clock });
  await second.initialize();
  await second.tick();
  const views = second.views();
  expect(views.map((view) => view.label)).toEqual(["acme/widgets into jk", "acme/old into jk"]);
  expect(views[0]!.entries.map((entry) => entry.sessionId)).toEqual(["A", "B", "E"]);
  expect(views[0]!.entries[0]).toMatchObject({ step: "checks", head: true, rerun: true });
  expect(views[0]!.entries[2]).toMatchObject({ step: "fixing", stepText: "Fixing CI" });
  expect(views[1]).toMatchObject({ activity: "paused", entries: [] });

  const bad = '{"version":1,"entries":"x"}';
  await writeFile(file, bad);
  const off = createMergeQueueOwner(hostOf(), { gh: gh.run, now: () => clock });
  await off.initialize();
  await off.join(
    { workspaceId: "C", sessionId: "C" },
    { pr: 23, url: `https://github.com/${WIDGETS}/pull/23`, base: "jk" },
  );
  await off.tick();
  expect(await readFile(file, "utf8")).toBe(bad);
  expect(off.views()).toEqual([]);
  expect(commands).toHaveLength(1);
  expect(commands[0]).toMatch(/^C: \/lifecycle-merge-queue-left off .*merge-queue\.json/);
});

test("a merged task joins the recently merged list", async () => {
  const t = setUp();
  await t.owner.initialize();
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  await t.join("A", WIDGETS, "jk", 21);
  await t.owner.tick();
  expect(t.entry("A")?.head).toBe(true);
  expect(t.merged()).toEqual([]);

  t.gh.pr(WIDGETS, 21).state = "MERGED";
  t.advance(23_000);
  await t.owner.tick();

  expect(t.published()).toEqual([]);
  const record = {
    workspaceId: "A",
    sessionId: "A",
    title: "Task A",
    repository: WIDGETS,
    base: "jk",
    pr: 21,
    url: `https://github.com/${WIDGETS}/pull/21`,
    joinedAt: new Date(T0).toISOString(),
    mergedAt: new Date(T0 + 23_000).toISOString(),
  };
  expect(t.merged()).toMatchObject([record]);
  expect(t.saved.at(-1)!.merged).toMatchObject([record]);
});

test("a task merged by hand while it waits is listed", async () => {
  const t = setUp();
  await t.owner.initialize();
  t.gh.holdsAll = false;
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  await t.join("A", WIDGETS, "jk", 21);
  await t.join("B", WIDGETS, "jk", 22);
  await t.owner.tick();
  expect(t.entry("B")?.step).toBe("waiting");

  t.gh.pr(WIDGETS, 22).state = "MERGED";
  await t.owner.tick();

  expect(t.entry("B")).toBeUndefined();
  expect(t.merged().map((record) => record.pr)).toEqual([22]);
});

test("the recently merged list keeps the newest 10", async () => {
  const t = setUp();
  await t.owner.initialize();
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  for (let pr = 101; pr <= 111; pr++) {
    await t.join(`T${pr}`, WIDGETS, "jk", pr);
    t.gh.pr(WIDGETS, pr).state = "MERGED";
    t.advance(MIN);
    await t.owner.tick();
  }
  expect(t.merged().map((record) => record.pr)).toEqual([
    111, 110, 109, 108, 107, 106, 105, 104, 103, 102,
  ]);
});

test("the recently merged list survives a restart, and a file without it loads", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-merged-"));
  const file = join(dir, "merge-queue.json");
  const record: MergeQueueMergedRecord = {
    id: "m1",
    workspaceId: "A",
    sessionId: "A",
    title: "Task A",
    backlogTask: "TASK-7",
    repository: WIDGETS,
    base: "jk",
    pr: 21,
    url: `https://github.com/${WIDGETS}/pull/21`,
    joinedAt: new Date(T0).toISOString(),
    mergedAt: new Date(T0 + 23_000).toISOString(),
  };
  await writeMergeQueueFile(file, { entries: [], lanes: [], merged: [record] });
  expect((await readMergeQueueFile(file)).merged).toEqual([record]);

  let merged: readonly MergeQueueMergedRecord[] = [];
  const t = setUp({ load: () => readMergeQueueFile(file) });
  await t.owner.initialize();
  merged = t.merged();
  expect(merged).toEqual([record]);

  const old = join(dir, "old.json");
  await writeFile(old, JSON.stringify({ version: 1, entries: [], lanes: [] }));
  expect(await readMergeQueueFile(old)).toEqual({ entries: [], lanes: [], merged: [] });
});

test("a malformed recently merged list fails to load and the file is left alone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-bad-merged-"));
  const file = join(dir, "merge-queue.json");
  const bytes = JSON.stringify({
    version: 1,
    entries: [],
    lanes: [],
    merged: [{ id: "m1", title: "No pull request number" }],
  });
  await writeFile(file, bytes);

  await expect(readMergeQueueFile(file)).rejects.toThrow("merge-queue.json");
  expect(await readFile(file, "utf8")).toBe(bytes);
});

test("a merged task whose thread is gone is recorded under its pull request number", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-gone-"));
  const file = join(dir, "merge-queue.json");
  const t = setUp({
    threadTitle: () => "",
    load: () => readMergeQueueFile(file),
    save: (data) => writeMergeQueueFile(file, data),
  });
  await t.owner.initialize();
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  await t.join("A", WIDGETS, "jk", 21);
  t.gh.pr(WIDGETS, 21).state = "MERGED";
  await t.owner.tick();

  expect(t.merged().map((record) => record.title)).toEqual(["PR #21"]);
  // The file this wrote loads again, and the queue can save after it.
  expect((await readMergeQueueFile(file)).merged.map((record) => record.title)).toEqual(["PR #21"]);
  await t.join("B", WIDGETS, "jk", 22);
  expect(t.entry("B")).toBeDefined();
  expect((await readMergeQueueFile(file)).entries.map((entry) => entry.pr)).toEqual([22]);
});

test("the queue file is not written with a record that would not load", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-write-"));
  const file = join(dir, "merge-queue.json");
  await writeMergeQueueFile(file, { entries: [], lanes: [] });
  const before = await readFile(file, "utf8");
  const bad = { id: "m", title: "" } as unknown as MergeQueueMergedRecord;

  await expect(
    writeMergeQueueFile(file, { entries: [], lanes: [], merged: [bad] }),
  ).rejects.toThrow("merge-queue.json");
  expect(await readFile(file, "utf8")).toBe(before);
});

test("the last seen checks of a task survive a restart, and malformed ones do not load", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-checks-"));
  const file = join(dir, "merge-queue.json");
  const checks = { total: 4, done: 3, failed: ["pnpm check"] };
  const entry = rec("A", WIDGETS, 21, { green: false, checks });
  await writeMergeQueueFile(file, { entries: [entry], lanes: [] });
  expect((await readMergeQueueFile(file)).entries[0]?.checks).toEqual(checks);

  const bad = { ...entry, checks: { total: 4, done: -1, failed: [] } };
  await expect(writeMergeQueueFile(file, { entries: [bad], lanes: [] })).rejects.toThrow(
    "merge-queue.json",
  );

  const t = setUp({ file: { entries: [entry], lanes: [] } });
  await t.owner.initialize();
  expect(t.entry("A")).toMatchObject({
    stepText: "Checks failing: pnpm check - 3 of 4 done",
    statusText: "Approved for merge - 1 of 1 in queue, failing: pnpm check",
  });
});

const vercel = (isRequired = true) => ({
  __typename: "StatusContext",
  context: "Vercel",
  state: "FAILURE",
  description: "Deployment rate limited — retry in 24 hours.",
  isRequired,
});
const record = (head: string, tries = 0) => ({
  head,
  retryAt: "2026-12-29T15:29:48Z",
  tries,
  reason: "rate limit",
});

test("PR #16 merges with a failed optional Vercel status, and not with a required one", async () => {
  for (const required of [false, true]) {
    const t = setUp();
    await t.owner.initialize();
    Object.assign(t.gh.pr(WIDGETS, 16), { head: "h16", checks: [vercel(required)] });
    await t.join("A", WIDGETS, "main", 16);

    await t.owner.tick();
    if (required) expect(t.entry("A")?.step).not.toBe("merging");
    else expect(t.entry("A")).toMatchObject({ step: "checks", head: true });
    await t.owner.tick();
    const merges = t.messages("A").filter((text) => text.includes("gh pr merge"));
    if (required) {
      expect(t.entry("A")?.step).not.toBe("merging");
      expect(merges).toEqual([]);
      continue;
    }
    expect(t.entry("A")?.step).toBe("merging");
    expect(t.messages("A")).toHaveLength(1);
    expect(merges[0]).toContain("gh pr merge 16 --merge --match-head-commit h16");
    expect(merges[0]).toContain("the required checks passed on commit h16");
    expect(t.gh.reruns()).toEqual([]);
    expect(t.ejects).toEqual([]);
  }
});

test("missing or unreadable required checks never pass", async () => {
  const t = setUp();
  await t.owner.initialize();
  Object.assign(t.gh.pr("acme/a", 1), {
    checks: [{ ...passed, name: "build" }],
    required: ["build", "lint"],
  });
  t.gh.unreadable.add("acme/b#2");
  Object.assign(t.gh.pr("acme/c", 3), { checks: [], required: ["build"] });
  await t.join("A", "acme/a", "jk", 1);
  await t.join("B", "acme/b", "jk", 2);
  await t.join("C", "acme/c", "jk", 3);

  for (const minutes of [0, 3, 10]) {
    t.setClock(T0 + minutes * MIN);
    await t.owner.tick();
    for (const name of ["A", "B", "C"]) expect(t.entry(name)?.step).not.toBe("merging");
    expect(t.entry("B")?.head).toBe(false);
    expect(t.sent).toEqual([]);
    expect(t.entry("A")?.stepText).toBe("Checks running - 1 of 2 done");
  }
});

test("a red waiting task is sent to fixing while a green task is the head", async () => {
  const t = setUp({
    file: {
      lanes: [{ repository: WIDGETS, base: "jk", ejectsInRow: 1 }],
      entries: [
        rec("A", WIDGETS, 21, { step: "checks", testedHead: "h21", testedBase: "tip0" }),
        rec("B", WIDGETS, 22),
        rec("C", WIDGETS, 23),
        rec("D", WIDGETS, 24),
        rec("F", WIDGETS, 25),
      ],
    },
  });
  await t.owner.initialize();
  t.gh.pr(WIDGETS, 21).checks = [running];
  for (const pr of [22, 23, 24]) t.gh.pr(WIDGETS, pr).checks = [failedRun("unit", pr)];

  await t.owner.tick();
  for (const name of ["B", "C", "D"]) {
    expect(t.entry(name)).toMatchObject({ step: "fixing", fix: "ci" });
    expect(t.messages(name)).toHaveLength(1);
    for (const text of ["left the line of the merge queue", "unit", "stays approved"])
      expect(t.messages(name)[0]).toContain(text);
    expect(t.messages(name)[0]).not.toContain("no run to re-run");
  }
  expect(t.ejects.map((eject) => eject.to)).toEqual(["B", "C", "D"]);
  expect(t.entry("A")).toMatchObject({ step: "checks", head: true });
  expect(t.entry("F")).toMatchObject({ step: "waiting", position: 2, count: 2 });
  expect(t.lane("acme/widgets into jk")?.activity).toBe("active");
  expect(t.saved.at(-1)!.lanes[0]).toMatchObject({ ejectsInRow: 1 });

  await t.owner.tick();
  expect(t.sent).toHaveLength(3);
  expect(t.gh.reruns()).toEqual([]);
});

test("a waiting task whose required check never ends is sent to fixing", async () => {
  for (const moves of [false, true]) {
    const t = setUp();
    await t.owner.initialize();
    const pr = t.gh.pr(WIDGETS, 21);
    Object.assign(pr, { checks: [{ ...passed, name: "build" }], required: ["build", "lint"] });
    await t.join("A", WIDGETS, "jk", 21);
    await t.owner.tick();
    if (moves) {
      pr.head = "moved";
      t.setClock(T0 + 30 * MIN);
      await t.owner.tick();
    }
    t.setClock(T0 + 59 * MIN);
    await t.owner.tick();
    expect(t.entry("A")?.step).toBe("waiting");
    t.setClock(T0 + 60 * MIN);
    await t.owner.tick();
    if (moves) {
      expect(t.entry("A")?.step).toBe("waiting");
      expect(t.sent).toEqual([]);
      continue;
    }
    expect(t.entry("A")).toMatchObject({ step: "fixing", fix: "ci" });
    expect(t.messages("A")).toHaveLength(1);
    expect(t.messages("A")[0]).toContain("lint");
    expect(t.messages("A")[0]).toContain("60 minutes");
  }
});

test("only a valid retry record changes the row", async () => {
  const t = setUp({
    file: {
      lanes: [],
      entries: [rec("A", WIDGETS, 21, { step: "fixing", fix: "ci", green: false })],
    },
  });
  await t.owner.initialize();
  const pr = Object.assign(t.gh.pr(WIDGETS, 21), { head: "a2", checks: [vercel()] });
  const stepText = async () => {
    await t.owner.tick();
    expect(t.entry("A")?.step).toBe("fixing");
    return t.entry("A")?.stepText;
  };

  expect(await stepText()).toBe("Fixing CI");
  t.writeRetries("A", { Vercel: record("a2") });
  expect(await stepText()).toBe("Waiting to retry Vercel");
  expect(t.entry("A")?.statusText).toBe("Approved for merge - waiting to retry Vercel");
  for (const content of [{ Vercel: record("a1") }, { Vercel: record("a2", 3) }, "not json"]) {
    t.writeRetries("A", content);
    expect(await stepText()).toBe("Fixing CI");
  }
  t.writeRetries("A", { Vercel: record("a2") });
  pr.checks = [vercel(), failedStatus("unit")];
  expect(await stepText()).toBe("Fixing CI");
  expect(t.sent).toEqual([]);
});

test("a queue file from an older version loads", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-old-"));
  const file = join(dir, "merge-queue.json");
  const entries = [
    rec("A", WIDGETS, 21, { step: "checks", testedHead: "h21", testedBase: "tip0" }),
    rec("B", WIDGETS, 22),
    rec("E", WIDGETS, 25, { step: "fixing", fix: "ci", green: false }),
  ];
  const lanes = [{ repository: WIDGETS, base: "jk", ejectsInRow: 1 }];
  await writeFile(file, JSON.stringify({ version: 1, entries, lanes }));
  const t = setUp({
    load: () => readMergeQueueFile(file),
    save: (data) => writeMergeQueueFile(file, data),
  });
  for (const entry of entries) t.gh.pr(WIDGETS, entry.pr).checks = [running];
  t.gh.pr(WIDGETS, 25).checks = [failedStatus("deploy")];
  await t.owner.initialize();
  for (const entry of entries) t.approve(entry.path, entry.pr);
  await t.owner.tick();
  const written = JSON.parse(await readFile(file, "utf8")) as { version: number };
  expect(written.version).toBe(1);
  const read = await readMergeQueueFile(file);
  expect(read.entries.map((entry) => [entry.id, entry.step])).toEqual([
    ["A", "checks"],
    ["B", "waiting"],
    ["E", "fixing"],
  ]);
  expect(read.lanes).toEqual(lanes);

  for (const wrong of [
    { pendingHead: 5 },
    { pendingSince: 5 },
    { ejectCounted: 7 },
    { retrying: "Vercel" },
  ]) {
    const bytes = JSON.stringify({
      version: 1,
      entries: [{ ...entries[1], ...wrong }],
      lanes,
    });
    await writeFile(file, bytes);
    await expect(readMergeQueueFile(file)).rejects.toThrow("merge-queue.json");
    expect(await readFile(file, "utf8")).toBe(bytes);
  }
});

test("ejects that need only a later re-run do not pause the lane", async () => {
  for (const mode of ["late", "early", "resumed"] as const) {
    const t = setUp();
    await t.owner.initialize();
    const names = ["A", "B", "C", "D"];
    for (const [index, name] of names.entries()) await t.join(name, WIDGETS, "jk", 21 + index);
    const count = () => t.saved.at(-1)!.lanes[0]!.ejectsInRow;
    const retries = (name: string) =>
      t.writeRetries(name, { Vercel: record(`h${21 + names.indexOf(name)}`) });
    await t.owner.tick();
    expect(t.entry("A")?.step).toBe("checks");

    if (mode === "early") {
      retries("A");
      t.gh.pr(WIDGETS, 21).checks = [vercel()];
      await t.owner.tick();
      expect(t.entry("A")).toMatchObject({ stepText: "Waiting to retry Vercel" });
      expect(count()).toBe(0);
      continue;
    }
    for (const [index, name] of names.slice(0, 3).entries()) {
      t.gh.pr(WIDGETS, 21 + index).checks = [vercel()];
      await t.owner.tick();
      expect(t.entry(name)?.step).toBe("fixing");
    }
    expect(t.lane("acme/widgets into jk")?.activity).toBe("paused");
    expect(count()).toBe(3);
    if (mode === "resumed") await t.owner.resume("acme/widgets:jk");
    retries("A");
    retries("B");
    await t.owner.tick();
    expect(t.lane("acme/widgets into jk")?.activity).not.toBe("paused");
    expect(t.entry("D")?.head).toBe(true);
    expect(count()).toBe(mode === "resumed" ? 0 : 1);
    await t.owner.tick();
    expect(count()).toBe(mode === "resumed" ? 0 : 1);
  }
});

test("a retry record of a later commit does not take a code failure's eject off the count", async () => {
  const t = setUp();
  await t.owner.initialize();
  await t.join("A", WIDGETS, "jk", 21);
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("checks");

  const pr = t.gh.pr(WIDGETS, 21);
  pr.checks = [failedStatus("test")];
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("fixing");
  expect(t.saved.at(-1)!.lanes[0]!.ejectsInRow).toBe(1);

  pr.head = "a2";
  pr.checks = [vercel()];
  t.writeRetries("A", { Vercel: record("a2") });
  await t.owner.tick();
  expect(t.saved.at(-1)!.lanes[0]!.ejectsInRow).toBe(1);
  expect(t.entry("A")?.stepText).toBe("Waiting to retry Vercel");
});

test("a waiting task whose lead message fails stays waiting and is sent to fixing on the next pass", async () => {
  let rejected = false;
  const t = setUp({
    file: { entries: [rec("B", WIDGETS, 22)], lanes: [] },
    deliver: async (ref) => {
      if (ref.sessionId !== "B" || rejected) return;
      rejected = true;
      throw new Error("driver down");
    },
  });
  t.gh.pr(WIDGETS, 22).checks = [failedStatus("unit")];
  await t.owner.initialize();

  await t.owner.tick();
  expect(t.entry("B")?.step).toBe("waiting");
  expect(t.ejects).toHaveLength(0);
  expect(t.messages("B")).toHaveLength(0);

  await t.owner.tick();
  expect(t.entry("B")?.step).toBe("fixing");
  expect(t.ejects).toHaveLength(1);
  expect(t.messages("B")).toHaveLength(1);
  expect(t.messages("B")[0]).toContain("left the line of the merge queue");
  expect(t.messages("B")[0]).toContain("unit");
});

test("a head whose re-run never replaces the failed job is ejected with its name", async () => {
  const t = setUp({
    file: {
      entries: [rec("A", WIDGETS, 21, { step: "checks", testedHead: "a2", testedBase: "tip0" })],
      lanes: [],
    },
  });
  const pr = t.gh.pr(WIDGETS, 21);
  pr.head = "a2";
  pr.checks = [failedJob("lint", 555, 1)];
  await t.owner.initialize();

  await t.owner.tick();
  expect(t.gh.reruns()).toHaveLength(1);
  t.advance(59 * MIN);
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("checks");
  t.advance(MIN);
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("fixing");
  expect(t.messages("A").at(-1)).toContain("60 minutes");
  expect(t.messages("A").at(-1)).toContain("lint");
});

const widgetsQueued = (name: string, pr: number, t: ReturnType<typeof setUp>) =>
  t.join(name, WIDGETS, "jk", pr);

/** Puts a new commit on a task's pull request. */
function push(
  t: ReturnType<typeof setUp>,
  pr: number,
  head: string,
  checks: unknown[] = [running],
) {
  Object.assign(t.gh.pr(WIDGETS, pr), { head, checks });
}

/**
 * A (PR #21) is ejected for failed checks on "a1", which holds the base tip "b1".
 * No later commit holds the tip until the test says so.
 */
async function ejectedForChecks(options: Parameters<typeof setUp>[0] = {}) {
  const t = setUp(options);
  await t.owner.initialize();
  t.gh.holdsAll = false;
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  t.gh.hold("a1", "b1");
  push(t, 21, "a1", [passed]);
  await widgetsQueued("A", 21, t);
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true, step: "checks" });
  t.gh.pr(WIDGETS, 21).checks = [failedStatus("unit tests")];
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("fixing");
  expect(t.messages("A")).toHaveLength(1);
  return t;
}

/** A is ejected because it did not take in the base within 30 minutes. */
async function ejectedForUpdate() {
  const t = setUp();
  await t.owner.initialize();
  t.gh.holdsAll = false;
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  push(t, 21, "a1", [passed]);
  t.gh.pr(WIDGETS, 21).mergeable = "CONFLICTING";
  await widgetsQueued("A", 21, t);
  await t.owner.tick();
  t.advance(30 * MIN);
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("fixing");
  return t;
}

test("a fix takes the free head before its own checks end", async () => {
  const t = await ejectedForChecks();
  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true, step: "updating" });
  expect(t.messages("A")).toHaveLength(2);
  expect(t.messages("A")[1]).toContain("merge origin/jk into the branch");
});

test("a fix that holds the latest base keeps its running checks", async () => {
  const t = await ejectedForChecks();
  t.gh.hold("a2", "b1");
  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true, step: "checks" });
  expect(t.saved.at(-1)!.entries[0]).toMatchObject({ testedHead: "a2" });
  expect(t.messages("A")).toHaveLength(1);
  expect(t.gh.reruns()).toEqual([]);
});

test("a current head stays when a fix is pushed", async () => {
  const t = await ejectedForChecks();
  t.gh.hold("h22", "b1");
  push(t, 22, "h22", [passed]);
  await widgetsQueued("B", 22, t);
  await t.owner.tick();
  expect(t.entry("B")).toMatchObject({ head: true, step: "checks" });
  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("B")).toMatchObject({ head: true });
  expect(t.entry("A")).toMatchObject({ head: false, step: "fixing" });
});

test("a ready task goes before a fix", async () => {
  const t = await ejectedForChecks();
  await widgetsQueued("B", 22, t);
  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("B")).toMatchObject({ head: true });
  expect(t.entry("A")).toMatchObject({ step: "fixing" });
});

test("a fix goes before a waiting task that is not ready", async () => {
  const t = await ejectedForChecks();
  push(t, 22, "h22");
  push(t, 23, "h23", [failedStatus("unit tests")]);
  await widgetsQueued("B", 22, t);
  await widgetsQueued("C", 23, t);
  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true });
  expect(t.entry("B")).toMatchObject({ head: false, step: "waiting" });
  expect(t.entry("C")).toMatchObject({ head: false, step: "waiting" });
});

test("the first of several fixed tasks takes the head", async () => {
  const t = setUp();
  await t.owner.initialize();
  t.gh.holdsAll = false;
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  t.gh.hold("a1", "b1");
  t.gh.hold("c1", "b1");
  push(t, 21, "a1");
  push(t, 22, "c1");
  await widgetsQueued("A", 21, t);
  await widgetsQueued("B", 22, t);
  await t.owner.tick();
  // B is ejected before A, so the order below is the join order and not the eject order.
  t.gh.pr(WIDGETS, 22).checks = [failedStatus("lint")];
  await t.owner.tick();
  expect(t.entry("B")?.step).toBe("fixing");
  t.gh.pr(WIDGETS, 21).checks = [failedStatus("unit tests")];
  await t.owner.tick();
  expect(t.entry("A")?.step).toBe("fixing");
  push(t, 22, "c2");
  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true });
  expect(t.entry("B")).toMatchObject({ head: false, step: "fixing" });
});

test("an ejected task without a new commit does not take the head", async () => {
  const t = await ejectedForChecks();
  push(t, 21, "a1");
  await t.owner.tick();
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing", head: false });
  expect(t.messages("A")).toHaveLength(1);
});

test("a new commit with a failed required check does not take the head", async () => {
  const t = await ejectedForChecks();
  push(t, 21, "a2", [failedStatus("lint")]);
  await t.owner.tick();
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing", head: false });
  expect(t.messages("A")).toHaveLength(1);
});

test("an update that still conflicts does not take the head", async () => {
  const t = await ejectedForUpdate();
  const sent = t.messages("A").length;
  push(t, 21, "a2");
  await t.owner.tick();
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing", head: false });
  expect(t.messages("A")).toHaveLength(sent);

  t.gh.pr(WIDGETS, 21).mergeable = "MERGEABLE";
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true });
});

test("a fix that fails at the head needs another commit", async () => {
  const t = await ejectedForChecks();
  t.gh.hold("a2", "b1");
  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true, step: "checks" });
  t.gh.pr(WIDGETS, 21).checks = [failedStatus("unit tests")];
  for (let pass = 0; pass < 4; pass++) await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing", head: false });
  expect(t.ejects).toHaveLength(2);

  push(t, 21, "a3");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true });
});

test("a fix does not take the head of a paused lane", async () => {
  const t = await ejectedForChecks();
  for (const head of ["a2", "a3"]) {
    t.gh.hold(head, "b1");
    push(t, 21, head);
    await t.owner.tick();
    expect(t.entry("A")).toMatchObject({ head: true });
    t.gh.pr(WIDGETS, 21).checks = [failedStatus("unit tests")];
    await t.owner.tick();
  }
  expect(t.lane("acme/widgets into jk")?.activity).toBe("paused");
  t.gh.hold("a4", "b1");
  push(t, 21, "a4");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing", head: false });

  await t.owner.resume("acme/widgets:jk");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true, step: "checks" });
});

test("a restart between the eject and the fix keeps the rule", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merge-queue-fixed-"));
  const file = join(dir, "merge-queue.json");
  const store = {
    load: () => readMergeQueueFile(file),
    save: (data: MergeQueueFile) => writeMergeQueueFile(file, data),
  };
  await ejectedForChecks(store);

  const t = setUp(store);
  t.approve("/wt/A", 21);
  await t.owner.initialize();
  t.gh.holdsAll = false;
  t.gh.tips.set(`${WIDGETS}:jk`, "b1");
  push(t, 21, "a1");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ step: "fixing", head: false });

  push(t, 21, "a2");
  await t.owner.tick();
  expect(t.entry("A")).toMatchObject({ head: true });
});

const COMES_BACK =
  "Do not ask the user to approve again: when the pull request is ready again, pi-gui puts it back at the end of the queue by itself. When no other task is ready, it goes back to the head as soon as a new commit is pushed. So have one worker push the complete fix for every failed check in one push: a partial fix goes to the head, fails there and holds up the queue.";

test("the message after failed checks asks for one complete push", async () => {
  const t = await ejectedForChecks();
  expect(t.messages("A")[0]!.endsWith(COMES_BACK)).toBe(true);
});

test("the message after a failed update asks for a commit without conflicts", async () => {
  const t = await ejectedForUpdate();
  expect(
    t
      .messages("A")
      .at(-1)!
      .endsWith(
        "Do not ask the user to approve again: when the branch no longer conflicts with jk and its checks pass, pi-gui puts it back at the end of the queue by itself. When no other task is ready, it goes back to the head as soon as a commit without conflicts is pushed.",
      ),
  ).toBe(true);
});
