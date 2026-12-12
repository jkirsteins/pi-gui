import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

const watchHandles = () =>
  process.getActiveResourcesInfo().filter((resource) => resource === "FSEventWrap").length;

interface Harness {
  readonly owner: BacklogOwner;
  readonly baseline: number;
  readonly dirs: Record<"alpha" | "beta", string>;
  readonly counts: Record<"alpha" | "beta", { tasks: number; inProgress: number }>;
  readonly calls: Record<"alpha" | "beta", number>;
  repositories: BacklogRepositoryRef[];
  gate?: { alpha?: Promise<void> };
  failNext: Record<"alpha" | "beta", boolean>;
}

let temps: string[] = [];
let harness: Harness | undefined;

function createHarness(): Harness {
  const baseline = watchHandles();
  const alpha = mkdtempSync(join(tmpdir(), "picker-cache-alpha-"));
  const beta = mkdtempSync(join(tmpdir(), "picker-cache-beta-"));
  temps.push(alpha, beta);
  mkdirSync(join(alpha, "backlog", "tasks"), { recursive: true });
  writeFileSync(join(alpha, "backlog", "config.yml"), "x: 1\n");
  mkdirSync(join(beta, ".backlog", "tasks"), { recursive: true });
  writeFileSync(join(beta, ".backlog", "config.yml"), "x: 1\n");

  const h: Harness = {
    owner: undefined as unknown as BacklogOwner,
    baseline,
    dirs: { alpha, beta },
    counts: { alpha: { tasks: 2, inProgress: 1 }, beta: { tasks: 3, inProgress: 0 } },
    calls: { alpha: 0, beta: 0 },
    repositories: [
      { id: "alpha", name: "alpha", path: alpha },
      { id: "beta", name: "beta", path: beta },
    ],
    failNext: { alpha: false, beta: false },
  };
  const run: BacklogRun = async (cwd, args) => {
    const key = cwd === alpha ? "alpha" : "beta";
    h.calls[key] += 1;
    if (args[0] === "config") return { stdout: "To Do, In Progress, Done\n" };
    if (h.failNext[key]) {
      h.failNext[key] = false;
      throw new Error("boom");
    }
    if (key === "alpha" && h.gate?.alpha) await h.gate.alpha;
    const { tasks, inProgress } = h.counts[key];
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
  });
  harness = h;
  return h;
}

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
  const cached = watchHandles();
  expect(cached).toBeGreaterThan(h.baseline);

  h.counts.beta = { tasks: 4, inProgress: 0 };
  writeFileSync(join(h.dirs.beta, ".backlog", "tasks", "new.md"), "x\n");
  await expect.poll(watchHandles).toBeLessThan(cached);

  const callsBefore = { ...h.calls };
  const afterBeta = await h.owner.listRepositories({ counts: true });
  expect(countsOf(afterBeta, "beta").taskCount).toBe(4);
  expect(h.calls.beta).toBe(callsBefore.beta + 2);
  expect(h.calls.alpha).toBe(callsBefore.alpha);
  expect(watchHandles()).toBeGreaterThanOrEqual(cached);

  h.counts.alpha = { tasks: 5, inProgress: 1 };
  writeFileSync(join(h.dirs.alpha, "backlog", "tasks", "new.md"), "x\n");
  await expect
    .poll(async () => {
      const list = await h.owner.listRepositories({ counts: true });
      return countsOf(list, "alpha").taskCount;
    })
    .toBe(5);
  expect(h.calls.beta).toBe(callsBefore.beta + 2);
});

test("a failed count read is retried on the next open", async () => {
  const h = createHarness();
  h.repositories = h.repositories.filter((repository) => repository.id === "alpha");
  h.failNext.alpha = true;
  const first = await h.owner.listRepositories({ counts: true });
  const alpha = first.find((entry) => entry.id === "alpha")!;
  expect(alpha.hasBacklog).toBe(true);
  expect(alpha.taskCount).toBeUndefined();
  expect(alpha.inProgressCount).toBeUndefined();
  await expect.poll(watchHandles).toBe(h.baseline);
  const alphaCalls = h.calls.alpha;

  const second = await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBeGreaterThan(alphaCalls);
  expect(countsOf(second, "alpha")).toEqual({ taskCount: 2, inProgressCount: 1 });
});

test("a removed repository's cache watcher closes", async () => {
  const h = createHarness();
  await h.owner.listRepositories({ counts: true });
  const cached = watchHandles();

  h.repositories = h.repositories.filter((repository) => repository.id === "alpha");
  await h.owner.listRepositories({ counts: true });
  await expect.poll(watchHandles).toBeLessThan(cached);

  h.repositories = [];
  await h.owner.listRepositories({ counts: true });
  await expect.poll(watchHandles).toBe(h.baseline);
});

test("a change during a count read is not kept", async () => {
  const h = createHarness();
  h.repositories = h.repositories.filter((repository) => repository.id === "alpha");
  let release!: () => void;
  h.gate = {
    alpha: new Promise<void>((resolve) => {
      release = resolve;
    }),
  };
  const pending = h.owner.listRepositories({ counts: true });
  await expect.poll(() => h.calls.alpha).toBeGreaterThan(0);
  writeFileSync(join(h.dirs.alpha, "backlog", "tasks", "mid.md"), "x\n");
  await new Promise((resolve) => setTimeout(resolve, 100));
  release();
  const first = await pending;
  expect(countsOf(first, "alpha")).toEqual({ taskCount: 2, inProgressCount: 1 });

  const callsBefore = h.calls.alpha;
  await h.owner.listRepositories({ counts: true });
  expect(h.calls.alpha).toBe(callsBefore + 2);
});
