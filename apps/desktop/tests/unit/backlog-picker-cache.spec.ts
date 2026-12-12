import { EventEmitter } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  watch,
  writeFileSync,
  type FSWatcher,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  BacklogOwner,
  type BacklogRepositoryRef,
  type BacklogRun,
} from "../../electron/platform/backlog/backlog-owner";

const fixtureList = JSON.parse(
  readFileSync(join(__dirname, "../fixtures/backlog-viewer/alpha/list.json"), "utf8"),
) as { tasks: Array<Record<string, unknown>> };
const template = fixtureList.tasks[0]!;

type Key = "alpha" | "beta";

class FakeWatcher extends EventEmitter {
  closed = false;
  constructor(
    readonly dir: string,
    private readonly listener: (event: string, filename: string) => void,
  ) {
    super();
  }
  close(): void {
    this.closed = true;
  }
  ref(): this {
    return this;
  }
  unref(): this {
    return this;
  }
  emitChange(): void {
    if (this.closed) throw new Error("watcher is closed");
    this.listener("change", "tasks/change.md");
  }
}

interface Harness {
  readonly owner: BacklogOwner;
  readonly dirs: Record<Key, string>;
  readonly counts: Record<Key, { tasks: number; inProgress: number }>;
  readonly calls: Record<Key, number>;
  readonly watchers: FakeWatcher[];
  repositories: BacklogRepositoryRef[];
  gate?: { alpha?: Promise<void> };
  failNext: Record<Key, boolean>;
  open(key: Key): FakeWatcher[];
  fire(key: Key): void;
}

let temps: string[] = [];
let harness: Harness | undefined;

function createHarness(
  options: { watch?: (fake: typeof watch) => typeof watch; countFromFiles?: boolean } = {},
): Harness {
  const alpha = mkdtempSync(join(tmpdir(), "picker-cache-alpha-"));
  const beta = mkdtempSync(join(tmpdir(), "picker-cache-beta-"));
  temps.push(alpha, beta);
  mkdirSync(join(alpha, "backlog", "tasks"), { recursive: true });
  writeFileSync(join(alpha, "backlog", "config.yml"), "x: 1\n");
  mkdirSync(join(beta, ".backlog", "tasks"), { recursive: true });
  writeFileSync(join(beta, ".backlog", "config.yml"), "x: 1\n");

  const h: Harness = {
    owner: undefined as unknown as BacklogOwner,
    dirs: { alpha, beta },
    counts: { alpha: { tasks: 2, inProgress: 1 }, beta: { tasks: 3, inProgress: 0 } },
    calls: { alpha: 0, beta: 0 },
    watchers: [],
    repositories: [
      { id: "alpha", name: "alpha", path: alpha },
      { id: "beta", name: "beta", path: beta },
    ],
    failNext: { alpha: false, beta: false },
    open: (key) =>
      h.watchers.filter((watcher) => !watcher.closed && dirname(watcher.dir) === h.dirs[key]),
    fire: (key) => {
      const open = h.open(key);
      expect(open).toHaveLength(1);
      open[0]!.emitChange();
    },
  };
  const fakeWatch = ((
    dir: string,
    _options: unknown,
    listener: (event: string, filename: string) => void,
  ) => {
    const watcher = new FakeWatcher(String(dir), listener);
    h.watchers.push(watcher);
    return watcher as unknown as FSWatcher;
  }) as unknown as typeof watch;
  const run: BacklogRun = async (cwd, args) => {
    const key: Key = cwd === alpha ? "alpha" : "beta";
    h.calls[key] += 1;
    if (args[0] === "config") return { stdout: "To Do, In Progress, Done\n" };
    if (h.failNext[key]) {
      h.failNext[key] = false;
      throw new Error("boom");
    }
    if (key === "alpha" && h.gate?.alpha) await h.gate.alpha;
    let { tasks, inProgress } = h.counts[key];
    if (options.countFromFiles) {
      const tasksDir =
        key === "alpha" ? join(alpha, "backlog", "tasks") : join(beta, ".backlog", "tasks");
      tasks = readdirSync(tasksDir).filter((name) => name.endsWith(".md")).length;
      inProgress = 0;
    }
    const list = Array.from({ length: tasks }, (_, index) => ({
      ...template,
      id: `TASK-${index + 1}`,
      status: index < inProgress ? "In Progress" : "To Do",
    }));
    return { stdout: JSON.stringify({ schemaVersion: 1, kind: "task-list", tasks: list }) };
  };
  (h as { owner: BacklogOwner }).owner = new BacklogOwner({
    repositories: () => h.repositories,
    run,
    onChanged: () => {},
    watch: options.watch ? options.watch(fakeWatch) : fakeWatch,
  });
  harness = h;
  return h;
}

const onlyAlpha = (h: Harness) => {
  h.repositories = h.repositories.filter((repository) => repository.id === "alpha");
};

test.afterEach(async () => {
  if (harness) {
    harness.repositories = [];
    await harness.owner.listRepositories({ counts: true });
  }
  harness = undefined;
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
  temps = [];
});

const countsOf = (list: Awaited<ReturnType<BacklogOwner["listRepositories"]>>, id: string) => {
  const repo = list.find((entry) => entry.id === id)!;
  return { taskCount: repo.taskCount, inProgressCount: repo.inProgressCount };
};

test("a second picker open runs no backlog cli", async () => {
  const h = createHarness();
  const first = await h.owner.listRepositories({ counts: true });
  expect(h.calls).toEqual({ alpha: 2, beta: 2 });
  const second = await h.owner.listRepositories({ counts: true });
  expect(second).toEqual(first);
  expect(countsOf(second, "alpha")).toEqual({ taskCount: 2, inProgressCount: 1 });
  expect(countsOf(second, "beta")).toEqual({ taskCount: 3, inProgressCount: 0 });
  expect(h.calls).toEqual({ alpha: 2, beta: 2 });
});

test("a backlog file change rereads only that repository", async () => {
  const h = createHarness();
  await h.owner.listRepositories({ counts: true });
  const alphaWatcher = h.open("alpha")[0]!;

  h.counts.beta = { tasks: 4, inProgress: 0 };
  h.fire("beta");
  expect(h.open("beta")).toHaveLength(0);
  expect(alphaWatcher.closed).toBe(false);

  const callsBefore = { ...h.calls };
  const afterBeta = await h.owner.listRepositories({ counts: true });
  expect(countsOf(afterBeta, "beta").taskCount).toBe(4);
  expect(h.calls.beta).toBe(callsBefore.beta + 2);
  expect(h.calls.alpha).toBe(callsBefore.alpha);
  expect(h.open("beta")).toHaveLength(1);

  h.counts.alpha = { tasks: 5, inProgress: 1 };
  h.fire("alpha");
  expect(h.open("alpha")).toHaveLength(0);
  const afterAlpha = await h.owner.listRepositories({ counts: true });
  expect(countsOf(afterAlpha, "alpha").taskCount).toBe(5);
  expect(h.calls.alpha).toBe(callsBefore.alpha + 2);
  expect(h.calls.beta).toBe(callsBefore.beta + 2);
  expect(h.open("alpha")).toHaveLength(1);
});

test("a failed count read is retried on the next open", async () => {
  const h = createHarness();
  onlyAlpha(h);
  h.failNext.alpha = true;
  const first = await h.owner.listRepositories({ counts: true });
  const alpha = first.find((entry) => entry.id === "alpha")!;
  expect(alpha.hasBacklog).toBe(true);
  expect(alpha.taskCount).toBeUndefined();
  expect(alpha.inProgressCount).toBeUndefined();
  expect(h.open("alpha")).toHaveLength(0);
  expect(h.watchers).toHaveLength(1);
  const alphaCalls = h.calls.alpha;

  const second = await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBeGreaterThan(alphaCalls);
  expect(countsOf(second, "alpha")).toEqual({ taskCount: 2, inProgressCount: 1 });
});

test("a removed repository's cache watcher closes", async () => {
  const h = createHarness();
  const beta = h.repositories[1]!;
  await h.owner.listRepositories({ counts: true });

  const betaOpen = h.open("beta");
  expect(betaOpen).toHaveLength(1);
  const betaWatcher = betaOpen[0]!;

  onlyAlpha(h);
  await h.owner.listRepositories({ counts: true });
  expect(betaWatcher.closed).toBe(true);
  expect(h.open("alpha")).toHaveLength(1);

  const alphaCalls = h.calls.alpha;
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBe(alphaCalls);

  h.fire("alpha");
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBe(alphaCalls + 2);

  const betaCalls = h.calls.beta;
  h.repositories = [...h.repositories, beta];
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.beta).toBe(betaCalls + 2);

  h.repositories = [];
  await h.owner.listRepositories({ counts: true });
  expect(h.watchers.every((watcher) => watcher.closed)).toBe(true);
});

test("a failed read without a cache entry returns the repository without counts", async () => {
  const h = createHarness();
  rmSync(join(h.dirs.alpha, "backlog"), { recursive: true, force: true });
  writeFileSync(join(h.dirs.alpha, "backlog.config.yml"), "x: 1\n");
  onlyAlpha(h);
  h.failNext.alpha = true;
  const list = await h.owner.listRepositories({ counts: true });
  expect(list[0]!.hasBacklog).toBe(true);
  expect(list[0]!.taskCount).toBeUndefined();
});

test("a repository with a root backlog config is not cached", async () => {
  const h = createHarness();
  writeFileSync(join(h.dirs.alpha, "backlog.config.yml"), "x: 1\n");
  onlyAlpha(h);
  for (let i = 0; i < 2; i += 1) {
    const list = await h.owner.listRepositories({ counts: true });
    expect(countsOf(list, "alpha")).toEqual({ taskCount: 2, inProgressCount: 1 });
  }
  expect(h.calls.alpha).toBe(4);
  expect(h.watchers).toHaveLength(0);
});

test("adding a root config to a cached repository stops caching", async () => {
  const h = createHarness();
  onlyAlpha(h);
  await h.owner.listRepositories({ counts: true });
  expect(h.open("alpha")).toHaveLength(1);
  const watcher = h.open("alpha")[0]!;
  const callsBefore = h.calls.alpha;

  writeFileSync(join(h.dirs.alpha, "backlog.config.yml"), "x: 1\n");
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBe(callsBefore + 2);
  expect(watcher.closed).toBe(true);
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBe(callsBefore + 4);
});

test("a folder that cannot be watched turns off caching", async () => {
  const h = createHarness({
    watch: (fake) =>
      ((dir: string, ...rest: unknown[]) => {
        if (String(dir).endsWith(".backlog")) {
          throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" });
        }
        return (fake as (...args: unknown[]) => FSWatcher)(dir, ...rest);
      }) as unknown as typeof watch,
  });
  mkdirSync(join(h.dirs.alpha, ".backlog", "tasks"), { recursive: true });
  onlyAlpha(h);
  await h.owner.listRepositories({ counts: true });
  expect(h.open("alpha")).toHaveLength(0);
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBe(4);
});

test("a change during a count read is not kept", async () => {
  const h = createHarness();
  onlyAlpha(h);
  let release!: () => void;
  h.gate = {
    alpha: new Promise<void>((resolve) => {
      release = resolve;
    }),
  };
  const pending = h.owner.listRepositories({ counts: true });
  await expect.poll(() => h.calls.alpha).toBeGreaterThan(0);
  expect(h.open("alpha")).toHaveLength(1);
  const watcher = h.open("alpha")[0]!;
  watcher.emitChange();
  expect(watcher.closed).toBe(true);
  release();
  const first = await pending;
  expect(countsOf(first, "alpha")).toEqual({ taskCount: 2, inProgressCount: 1 });

  const callsBefore = h.calls.alpha;
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBe(callsBefore + 2);
});

test("a real file write under backlog reaches the cache", async () => {
  const seen: Array<{ dir: string; name: string }> = [];
  const passed: Array<{ dir: string; name: string }> = [];
  const recordingWatch = ((
    dir: string,
    opts: unknown,
    listener: (event: string, filename: string | null) => void,
  ) =>
    watch(dir, opts as { recursive: boolean }, (event, filename) => {
      const name = String(filename);
      seen.push({ dir, name });
      if (/real-(alpha|beta)\.md$/.test(name)) {
        passed.push({ dir, name });
        listener(event, filename);
      }
    })) as unknown as typeof watch;
  const h = createHarness({ countFromFiles: true, watch: () => recordingWatch });
  const first = await h.owner.listRepositories({ counts: true });
  expect(countsOf(first, "alpha").taskCount).toBe(0);
  expect(countsOf(first, "beta").taskCount).toBe(0);

  for (const [key, folder] of [
    ["alpha", "backlog"],
    ["beta", ".backlog"],
  ] as const) {
    const watched = join(h.dirs[key], folder);
    let probe = 0;
    await expect
      .poll(() => {
        writeFileSync(join(watched, `probe-${key}-${probe++}.md`), "p\n");
        return seen.some((event) => event.dir === watched && /probe-/.test(event.name));
      })
      .toBe(true);
  }

  const callsBeforeWrites = { ...h.calls };
  await h.owner.listRepositories({ counts: true });
  expect(h.calls).toEqual(callsBeforeWrites);

  const alphaDir = join(h.dirs.alpha, "backlog");
  const betaDir = join(h.dirs.beta, ".backlog");
  writeFileSync(join(alphaDir, "tasks", "real-alpha.md"), "x\n");
  writeFileSync(join(betaDir, "tasks", "real-beta.md"), "x\n");
  await expect
    .poll(
      () =>
        passed.some((event) => event.dir === alphaDir && event.name.endsWith("real-alpha.md")) &&
        passed.some((event) => event.dir === betaDir && event.name.endsWith("real-beta.md")),
    )
    .toBe(true);
  const last = await h.owner.listRepositories({ counts: true });
  expect(countsOf(last, "alpha").taskCount).toBe(1);
  expect(countsOf(last, "beta").taskCount).toBe(1);
});
