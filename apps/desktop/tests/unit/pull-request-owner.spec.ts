import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { expect, test } from "@playwright/test";
import { createdPullRequestUrls } from "../../electron/pull-requests/created-urls";
import {
  PullRequestOwner,
  type CommandRun,
  type PullRequestOwnerOptions,
} from "../../electron/pull-requests/pull-request-owner";
import { pullRequestUnits } from "../../electron/pull-requests/units";

const W7 = "https://github.com/acme/widgets/pull/7";
const W8 = "https://github.com/acme/widgets/pull/8";
const W42 = "https://github.com/acme/widgets/pull/42";
const D3 = "https://github.com/acme/docs/pull/3";
const FOLDER = "/tasks/ship";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function prJson(url: string, state: string, isDraft = false) {
  const number = Number(url.split("/").pop());
  return { number, url, state, isDraft };
}

function record(url: string, state: string) {
  const [, , , repository1, repository2, , number] = url.split("/");
  return { url, repository: `${repository1}/${repository2}`, number: Number(number), state };
}

interface Call {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly at: number;
}

/** A fake `git` and `gh`. Setting `list` or a view to "fail" makes that command exit non-zero. */
function fakeCommands(delayMs = 0) {
  const calls: Call[] = [];
  const answers = {
    list: [] as unknown,
    views: new Map<string, unknown>(),
    inFlight: 0,
    maxInFlight: 0,
  };
  const run: CommandRun = async (command, args, cwd) => {
    calls.push({ command, args, cwd, at: Date.now() });
    answers.inFlight += 1;
    answers.maxInFlight = Math.max(answers.maxInFlight, answers.inFlight);
    try {
      if (delayMs > 0) await wait(delayMs);
      if (command === "git") return "pi/ship\n";
      const answer = args[1] === "list" ? answers.list : answers.views.get(args[2] ?? "");
      if (answer === undefined || answer === "fail") throw new Error("gh failed");
      return JSON.stringify(answer);
    } finally {
      answers.inFlight -= 1;
    }
  };
  const listCalls = () => calls.filter((call) => call.args[1] === "list");
  const viewCalls = () => calls.filter((call) => call.args[1] === "view");
  return { run, answers, calls, listCalls, viewCalls };
}

async function makeOwner(options: Partial<PullRequestOwnerOptions> & { run: CommandRun }) {
  const userDataDir = options.userDataDir ?? (await mkdtemp(join(tmpdir(), "pi-pr-owner-")));
  const owner = new PullRequestOwner({
    userDataDir,
    onChanged: () => undefined,
    periodMs: 3_600_000,
    minGapMs: 0,
    ...options,
  });
  await owner.initialize();
  return { owner, userDataDir };
}

function toolEvents(callId: string, command: string, text: string): SessionDriverEvent[] {
  return [
    { type: "toolStarted", toolName: "bash", callId, input: { command } },
    { type: "toolFinished", callId, success: true, output: { content: [{ type: "text", text }] } },
  ] as unknown as SessionDriverEvent[];
}

function created(owner: PullRequestOwner, path: string, url: string, callId = url) {
  for (const event of toolEvents(callId, "gh pr create --fill", url)) owner.observe(path, event);
}

const runEnd = { type: "runCompleted" } as unknown as SessionDriverEvent;

test("pull request urls are taken only from gh pr create commands", () => {
  const urls = (command: string, output: string) => createdPullRequestUrls(command, output);
  expect([
    urls("gh pr create --fill", `Creating...\n${W42}\n`),
    urls("cd app && gh -R acme/docs pr create --title x", D3),
    urls(
      "gh pr create --fill",
      `a pull request for branch "pi/ship" into branch "main" already exists:\nhttps://github.com/acme/widgets/pull/41`,
    ),
    urls('rg "gh pr create" logs', "https://github.com/acme/widgets/pull/40"),
    urls("gh pr view 42", W42),
  ]).toEqual([[W42], [D3], ["https://github.com/acme/widgets/pull/41"], [], []]);
});

test("only task worktrees are tracked", async () => {
  const root = await mkdtemp(join(tmpdir(), "pi-pr-units-"));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.email=a@b.c", "-c", "user.name=t", ...args], { cwd });
  const primary = join(root, "primary");
  await mkdir(primary);
  git(primary, "init", "-q", "-b", "main");
  git(primary, "commit", "-q", "--allow-empty", "-m", "init");
  const trees = ["plain", "archived", "active"].map((name) => join(root, name));
  for (const tree of trees)
    git(primary, "worktree", "add", "-q", "-b", `pi/${tree.split("/").pop()}`, tree);
  const [plain, archived, active] = trees as [string, string, string];
  for (const folder of [primary, archived, active]) {
    await mkdir(join(folder, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
    await writeFile(join(folder, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"), "{}");
  }
  const units = await pullRequestUnits([
    { path: primary, hasUnarchivedThread: true },
    { path: plain, hasUnarchivedThread: true },
    { path: archived, hasUnarchivedThread: false },
    { path: active, hasUnarchivedThread: true },
  ]);
  expect(units).toEqual([
    { path: archived, refresh: false },
    { path: active, refresh: true },
  ]);

  const fake = fakeCommands();
  const { owner } = await makeOwner({ run: fake.run });
  owner.setUnits(units);
  await owner.idle();
  expect(fake.calls.map((call) => call.cwd)).toEqual([active, active]);
  expect([primary, plain, archived, active].map((path) => owner.pullRequestsFor(path))).toEqual([
    undefined,
    undefined,
    undefined,
    [],
  ]);
  owner.dispose();
});

test("a task is unknown until its lookups succeed", async () => {
  const fake = fakeCommands();
  fake.answers.list = "fail";
  const { owner } = await makeOwner({ run: fake.run });
  const seen: unknown[] = [];
  owner.setUnits([{ path: FOLDER, refresh: true }]);
  await owner.idle();
  seen.push(owner.pullRequestsFor(FOLDER));

  fake.answers.list = [];
  owner.observe(FOLDER, runEnd);
  await owner.idle();
  seen.push(owner.pullRequestsFor(FOLDER));

  fake.answers.views.set(W42, "fail");
  created(owner, FOLDER, W42);
  await owner.idle();
  seen.push(owner.pullRequestsFor(FOLDER));
  expect(fake.viewCalls().map((call) => call.args)).toEqual([
    ["pr", "view", W42, "--json", "number,url,state,isDraft"],
  ]);

  fake.answers.views.set(W42, prJson(W42, "OPEN"));
  owner.observe(FOLDER, runEnd);
  await owner.idle();
  seen.push(owner.pullRequestsFor(FOLDER));
  expect(fake.viewCalls()).toHaveLength(2);

  expect(seen).toEqual([undefined, [], undefined, [record(W42, "open")]]);
  owner.dispose();
});

test("a failed refresh keeps the last known list", async () => {
  const fake = fakeCommands();
  fake.answers.list = [prJson(W7, "OPEN")];
  const { owner } = await makeOwner({ run: fake.run });
  owner.setUnits([{ path: FOLDER, refresh: true }]);
  await owner.idle();
  expect(owner.pullRequestsFor(FOLDER)).toEqual([record(W7, "open")]);
  fake.answers.list = "fail";
  owner.observe(FOLDER, runEnd);
  await owner.idle();
  expect(fake.listCalls()).toHaveLength(2);
  expect(owner.pullRequestsFor(FOLDER)).toEqual([record(W7, "open")]);
  owner.dispose();
});

test("branch and created pull requests are listed with their own states", async () => {
  const { worktree } = await taskRepo();
  const fake = fakeCommands();
  fake.answers.list = [prJson(W8, "OPEN", true), prJson(W7, "MERGED")];
  fake.answers.views.set(D3, prJson(D3, "CLOSED", true));
  const { owner } = await makeOwner({ run: fake.run });
  created(owner, worktree, W8, "a");
  created(owner, worktree, D3, "b");
  await owner.idle();
  owner.setUnits([{ path: worktree, refresh: true }]);
  await owner.idle();
  expect(fake.listCalls().map((call) => call.args)).toEqual([
    [
      "pr",
      "list",
      "--head",
      "pi/ship",
      "--state",
      "all",
      "--limit",
      "100",
      "--json",
      "number,url,state,isDraft",
    ],
  ]);
  expect(owner.pullRequestsFor(worktree)).toEqual([
    record(D3, "closed"),
    record(W7, "merged"),
    record(W8, "draft"),
  ]);
  owner.dispose();
});

test("saved results are known at launch", async () => {
  const first = fakeCommands();
  first.answers.list = [prJson(W42, "OPEN")];
  const { owner, userDataDir } = await makeOwner({ run: first.run });
  owner.setUnits([{ path: FOLDER, refresh: true }]);
  await owner.idle();
  expect(owner.pullRequestsFor(FOLDER)).toEqual([record(W42, "open")]);
  owner.dispose();

  const second = fakeCommands();
  second.answers.list = "fail";
  const next = await makeOwner({ run: second.run, userDataDir });
  next.owner.setUnits([{ path: FOLDER, refresh: true }]);
  const before = next.owner.pullRequestsFor(FOLDER);
  await next.owner.idle();
  expect(second.listCalls()).toHaveLength(1);
  expect([before, next.owner.pullRequestsFor(FOLDER)]).toEqual([
    [record(W42, "open")],
    [record(W42, "open")],
  ]);
  next.owner.dispose();
});

function mockClock() {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 0 });
  return {
    tick: (ms: number) => mock.timers.tick(ms),
    flush: () => new Promise((resolve) => setImmediate(resolve)),
  };
}

test("refresh triggers", async () => {
  const { tick, flush } = mockClock();
  const fake = fakeCommands();
  fake.answers.views.set(W42, prJson(W42, "OPEN"));
  const { owner } = await makeOwner({ run: fake.run, periodMs: 1500, minGapMs: 500 });
  try {
    owner.setUnits([{ path: FOLDER, refresh: true }]);
    await owner.idle();
    expect(fake.listCalls().map((call) => call.at)).toEqual([0]);

    for (let i = 0; i < 3; i += 1) owner.observe(FOLDER, runEnd);
    tick(499);
    await flush();
    expect(fake.listCalls()).toHaveLength(1);
    tick(1);
    await flush();
    await owner.idle();
    expect(fake.listCalls().map((call) => call.at)).toEqual([0, 500]);

    created(owner, FOLDER, W42);
    await owner.idle();
    expect(fake.listCalls().map((call) => call.at)).toEqual([0, 500, 500]);

    tick(999);
    await flush();
    expect(fake.listCalls()).toHaveLength(3);
    tick(1);
    await flush();
    await owner.idle();
    expect(fake.listCalls().map((call) => call.at)).toEqual([0, 500, 500, 1500]);

    tick(500);
    await flush();
    await owner.idle();
    expect(fake.listCalls()).toHaveLength(4);
  } finally {
    owner.dispose();
    mock.timers.reset();
  }
});

test("lookups are bounded", async () => {
  const fake = fakeCommands(50);
  fake.answers.views.set(W42, prJson(W42, "MERGED"));
  const { owner } = await makeOwner({ run: fake.run });
  const folders = [1, 2, 3, 4, 5].map((n) => `/tasks/t${n}`);
  owner.setUnits(folders.map((path) => ({ path, refresh: true })));
  await owner.idle();
  expect(fake.answers.maxInFlight).toBeLessThanOrEqual(2);
  expect(
    folders.map((path) => fake.listCalls().filter((call) => call.cwd === path).length),
  ).toEqual([1, 1, 1, 1, 1]);

  created(owner, folders[0]!, W42);
  await owner.idle();
  expect(fake.viewCalls()).toHaveLength(1);
  const listsBefore = fake.listCalls().length;
  owner.observe(folders[0]!, runEnd);
  await owner.idle();
  expect(fake.listCalls()).toHaveLength(listsBefore + 1);
  expect(fake.viewCalls()).toHaveLength(1);
  expect(fake.answers.maxInFlight).toBeLessThanOrEqual(2);
  owner.dispose();
});

test("a new created url is published as unknown at once", async () => {
  const fake = fakeCommands();
  fake.answers.list = [];
  let changes = 0;
  const { owner } = await makeOwner({ run: fake.run, onChanged: () => (changes += 1) });
  owner.setUnits([{ path: FOLDER, refresh: true }]);
  await owner.idle();
  expect(owner.pullRequestsFor(FOLDER)).toEqual([]);
  const before = changes;
  fake.answers.views.set(W42, "fail");
  created(owner, FOLDER, W42);
  expect(changes).toBe(before + 1);
  expect(owner.pullRequestsFor(FOLDER)).toBeUndefined();
  await owner.idle();
  expect(owner.pullRequestsFor(FOLDER)).toBeUndefined();
  owner.dispose();
});

async function taskRepo(): Promise<{ primary: string; worktree: string }> {
  const root = await mkdtemp(join(tmpdir(), "pi-pr-repo-"));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.email=a@b.c", "-c", "user.name=t", ...args], { cwd });
  const primary = join(root, "primary");
  await mkdir(primary);
  git(primary, "init", "-q", "-b", "main");
  git(primary, "commit", "-q", "--allow-empty", "-m", "init");
  const worktree = join(root, "task");
  git(primary, "worktree", "add", "-q", "-b", "pi/ship", worktree);
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"), "{}");
  return { primary, worktree };
}

test("a pull request created before its folder is tracked is kept", async () => {
  const { worktree } = await taskRepo();
  const fake = fakeCommands();
  fake.answers.list = [];
  fake.answers.views.set(W42, prJson(W42, "OPEN"));
  let changes = 0;
  const { owner, userDataDir } = await makeOwner({
    run: fake.run,
    onChanged: () => (changes += 1),
  });
  created(owner, worktree, W42);
  await owner.idle();
  expect(changes).toBe(1);
  expect(fake.calls).toEqual([]);
  expect(owner.pullRequestsFor(worktree)).toBeUndefined();
  owner.setUnits([{ path: worktree, refresh: true }]);
  await owner.idle();
  expect(owner.pullRequestsFor(worktree)).toEqual([record(W42, "open")]);
  expect(fake.viewCalls()).toHaveLength(1);
  const saved = JSON.parse(await readFile(join(userDataDir, "pull-requests.json"), "utf8")) as {
    folders: Record<string, { createdUrls: string[] }>;
  };
  expect(saved.folders[worktree]?.createdUrls).toEqual([W42]);
  owner.dispose();
});

test("a pull request created in an ordinary folder is not saved", async () => {
  const { primary } = await taskRepo();
  const plain = await mkdtemp(join(tmpdir(), "pi-pr-plain-"));
  const fake = fakeCommands();
  fake.answers.list = [];
  let changes = 0;
  const { owner, userDataDir } = await makeOwner({
    run: fake.run,
    onChanged: () => (changes += 1),
  });
  created(owner, primary, W42, "a");
  created(owner, plain, W42, "b");
  await owner.idle();
  expect(changes).toBe(0);
  expect(fake.calls).toEqual([]);
  expect([primary, plain].map((path) => owner.pullRequestsFor(path))).toEqual([
    undefined,
    undefined,
  ]);
  expect(existsSync(join(userDataDir, "pull-requests.json"))).toBe(false);
  owner.dispose();
});

test("a view of another repository leaves the created pull request unknown", async () => {
  const D42 = "https://github.com/acme/docs/pull/42";
  const fake = fakeCommands();
  fake.answers.list = [];
  fake.answers.views.set(D42, prJson(W42, "OPEN"));
  const { owner } = await makeOwner({ run: fake.run });
  owner.setUnits([{ path: FOLDER, refresh: true }]);
  created(owner, FOLDER, D42);
  await owner.idle();
  expect(owner.pullRequestsFor(FOLDER)).toBeUndefined();
  owner.observe(FOLDER, runEnd);
  await owner.idle();
  expect(fake.viewCalls().at(-1)?.args).toEqual([
    "pr",
    "view",
    D42,
    "--json",
    "number,url,state,isDraft",
  ]);
  owner.dispose();
});

test("a folder that is no longer looked up starts no lookup", async () => {
  const { tick, flush } = mockClock();
  try {
    const fake = fakeCommands();
    fake.answers.list = [];
    const { owner } = await makeOwner({ run: fake.run, minGapMs: 500 });
    owner.setUnits([{ path: FOLDER, refresh: true }]);
    await owner.idle();
    expect(fake.listCalls()).toHaveLength(1);
    owner.observe(FOLDER, runEnd);
    owner.setUnits([{ path: FOLDER, refresh: false }]);
    tick(500);
    await flush();
    await owner.idle();
    expect(fake.listCalls()).toHaveLength(1);
    owner.dispose();
  } finally {
    mock.timers.reset();
  }

  const fake = fakeCommands();
  fake.answers.list = [];
  const { owner } = await makeOwner({ run: fake.run });
  const unit = (n: number) => ({ path: `/tasks/t${n}`, refresh: true });
  owner.setUnits([unit(1), unit(2), unit(3)]);
  owner.setUnits([unit(1), unit(2)]);
  await owner.idle();
  expect(fake.calls.map((call) => call.cwd)).not.toContain("/tasks/t3");
  expect(fake.listCalls()).toHaveLength(2);
  owner.dispose();
});

test("an invalid saved file turns the owner off", async () => {
  const at = "2026-12-09T10:00:00.000Z";
  const files = [
    { version: 1, folders: { [FOLDER]: { createdUrls: ["not-a-pr-url"] } }, pullRequests: {} },
    {
      version: 1,
      folders: {
        [FOLDER]: {
          createdUrls: [],
          branchLookup: { branch: "", urls: [], checkedAt: "not-a-date" },
        },
      },
      pullRequests: {},
    },
    {
      version: 1,
      folders: {},
      pullRequests: {
        [W7]: { repository: "acme/widgets", number: 8, state: "open", checkedAt: at },
      },
    },
  ];
  for (const file of files) {
    const userDataDir = await mkdtemp(join(tmpdir(), "pi-pr-owner-"));
    const bytes = JSON.stringify(file);
    await writeFile(join(userDataDir, "pull-requests.json"), bytes);
    const fake = fakeCommands();
    fake.answers.list = [];
    const { owner } = await makeOwner({ run: fake.run, userDataDir });
    owner.setUnits([{ path: FOLDER, refresh: true }]);
    await owner.idle();
    expect(owner.pullRequestsFor(FOLDER)).toBeUndefined();
    expect(fake.calls).toEqual([]);
    expect(await readFile(join(userDataDir, "pull-requests.json"), "utf8")).toBe(bytes);
    owner.dispose();
  }
});

test("a created pull request is kept under gh's spelling of its url", async () => {
  const W42_CASE = "https://github.com/acme/Widgets/pull/42";
  const fake = fakeCommands();
  fake.answers.list = [];
  fake.answers.views.set(W42_CASE, prJson(W42, "OPEN"));
  const { owner } = await makeOwner({ run: fake.run });
  owner.setUnits([{ path: FOLDER, refresh: true }]);
  created(owner, FOLDER, W42_CASE);
  await owner.idle();
  expect(owner.pullRequestsFor(FOLDER)).toEqual([record(W42, "open")]);
  fake.answers.list = [prJson(W42, "OPEN")];
  owner.observe(FOLDER, runEnd);
  await owner.idle();
  expect(owner.pullRequestsFor(FOLDER)).toEqual([record(W42, "open")]);
  owner.dispose();
});

test("idle waits for a folder check that starts while a refresh runs", async () => {
  const { worktree } = await taskRepo();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const run: CommandRun = async (command) => {
    if (command === "git") {
      await gate;
      return "pi/ship\n";
    }
    throw new Error("gh failed");
  };
  let changes = 0;
  const { owner } = await makeOwner({ run, onChanged: () => (changes += 1) });
  owner.setUnits([{ path: FOLDER, refresh: true }]);
  const done = owner.idle();
  created(owner, worktree, W42);
  release();
  await done;
  expect(changes).toBe(1);
  owner.dispose();
});
