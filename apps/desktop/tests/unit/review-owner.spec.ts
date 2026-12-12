import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import {
  decodeChangeReviewFileStageInput,
  decodeGetReviewInput,
  decodeReviewFileInput,
  decodeReviewScope,
  decodeTurnChangesInput,
  decodeSetReviewFileReviewedInput,
  type AvailableReview,
  type ReviewResult,
} from "../../contracts/review";
import { ReviewOwner, type ReviewCheckpointSource } from "../../electron/workbench/review-owner";
import { ReviewedStore } from "../../electron/workbench/reviewed-store";

const execFileAsync = promisify(execFile);
const firstTask = { workspaceId: "workspace", sessionId: "first" };
const secondTask = { workspaceId: "workspace", sessionId: "second" };

async function git(cwd: string, args: readonly string[]): Promise<string> {
  return (await execFileAsync("git", [...args], { cwd })).stdout.trim();
}

async function fixture() {
  const checkoutPath = await mkdtemp(join(tmpdir(), "pi-gui-review-owner-repo-"));
  const userDataDir = await mkdtemp(join(tmpdir(), "pi-gui-review-owner-data-"));
  await git(checkoutPath, ["init", "-b", "trunk"]);
  await git(checkoutPath, ["config", "user.name", "Review Test"]);
  await git(checkoutPath, ["config", "user.email", "review@example.invalid"]);
  await writeFile(join(checkoutPath, "example.txt"), "before\n");
  await git(checkoutPath, ["add", "example.txt"]);
  await git(checkoutPath, ["commit", "-m", "baseline"]);
  await writeFile(join(checkoutPath, "example.txt"), "after\n");
  const options = {
    userDataDir,
    resolveCheckoutPath: (id: string) => (id === "checkout" ? checkoutPath : undefined),
    validateTask: (target: typeof firstTask) => target.workspaceId === "workspace",
  };
  return { checkoutPath, userDataDir, options, owner: new ReviewOwner(options) };
}

function available(result: ReviewResult): AvailableReview {
  if (result.state !== "available") throw new Error(`${result.code}: ${result.message}`);
  return result;
}

test("review requests reject foreign fields, malformed identities and mixed scope arguments", () => {
  const valid = { target: firstTask, checkoutId: "checkout", scope: { kind: "uncommitted" } };
  expect(decodeGetReviewInput(valid)).toEqual(valid);
  expect(decodeReviewScope({ kind: "branch", baseRef: "refs/heads/trunk" })).toEqual({
    kind: "branch",
    baseRef: "refs/heads/trunk",
  });
  expect(decodeReviewScope({ kind: "turn" })).toEqual({ kind: "turn" });
  expect(decodeTurnChangesInput({ target: firstTask })).toEqual({ target: firstTask });
  expect(() => decodeTurnChangesInput({ target: firstTask, messageId: "entry" })).toThrow();
  expect(() => decodeGetReviewInput({ ...valid, cwd: "/arbitrary" })).toThrow();
  expect(() =>
    decodeGetReviewInput({ ...valid, target: { ...firstTask, sessionId: "" } }),
  ).toThrow();
  expect(() => decodeReviewScope({ kind: "branch", checkpointId: "turn" })).toThrow();
  expect(() => decodeReviewScope({ kind: "turn", baseRef: "main" })).toThrow();
  expect(() => decodeReviewScope({ kind: "uncommitted", baseRef: "main" })).toThrow();
  expect(() => decodeReviewScope({ kind: "branch", baseRef: "bad\0ref" })).toThrow();
  expect(() =>
    decodeReviewFileInput({ reviewId: "review", fileId: "file", path: "escape" }),
  ).toThrow();
  expect(() =>
    decodeSetReviewFileReviewedInput({ reviewId: "review", fileId: "file", reviewed: "true" }),
  ).toThrow();
  expect(() =>
    decodeChangeReviewFileStageInput({ reviewId: "review", fileId: "file", action: "reset" }),
  ).toThrow();
});

test("review acknowledgements survive new comparisons and restart but do not cross task or content identity", async () => {
  const { checkoutPath, options, owner } = await fixture();
  const input = {
    target: firstTask,
    checkoutId: "checkout",
    scope: { kind: "uncommitted" as const },
  };
  const first = available(await owner.getReview(input));
  const file = first.files.find((entry) => entry.path === "example.txt");
  expect(file).toBeDefined();
  if (!file) throw new Error("Expected changed example.txt");
  await expect(
    owner.setReviewFileReviewed({ reviewId: first.reviewId, fileId: file.id, reviewed: true }),
  ).resolves.toMatchObject({ state: "available", reviewed: true });

  const restored = available(await new ReviewOwner(options).getReview(input));
  expect(restored.reviewId).not.toBe(first.reviewId);
  expect(restored.files[0]?.reviewed).toBe(true);
  const otherTask = available(await owner.getReview({ ...input, target: secondTask }));
  expect(otherTask.files[0]?.reviewed).toBe(false);

  await writeFile(join(checkoutPath, "example.txt"), "later\n");
  await expect(
    owner.getReviewFile({ reviewId: first.reviewId, fileId: file.id }),
  ).resolves.toMatchObject({ state: "stale" });
  await expect(
    owner.setReviewFileReviewed({ reviewId: first.reviewId, fileId: file.id, reviewed: true }),
  ).resolves.toMatchObject({ state: "stale" });
  const changed = available(await owner.getReview(input));
  expect(changed.files[0]?.reviewed).toBe(false);
});

test("staging and unstaging keep a reviewed mark until the content changes", async () => {
  const { checkoutPath, owner } = await fixture();
  const input = {
    target: firstTask,
    checkoutId: "checkout",
    scope: { kind: "uncommitted" as const },
  };
  const reviewedFile = async () => {
    const review = available(await owner.getReview(input));
    const file = review.files.find((entry) => entry.path === "example.txt");
    if (!file) throw new Error("Expected changed example.txt");
    return { review, file };
  };
  const first = await reviewedFile();
  await owner.setReviewFileReviewed({
    reviewId: first.review.reviewId,
    fileId: first.file.id,
    reviewed: true,
  });
  await expect(
    owner.changeReviewFileStage({
      reviewId: first.review.reviewId,
      fileId: first.file.id,
      action: "stage",
    }),
  ).resolves.toEqual({ state: "applied" });
  const staged = await reviewedFile();
  expect(staged.file).toMatchObject({ hasStagedChanges: true, reviewed: true });
  await expect(
    owner.changeReviewFileStage({
      reviewId: staged.review.reviewId,
      fileId: staged.file.id,
      action: "unstage",
    }),
  ).resolves.toEqual({ state: "applied" });
  expect((await reviewedFile()).file).toMatchObject({ hasStagedChanges: false, reviewed: true });

  await writeFile(join(checkoutPath, "example.txt"), "edited after review\n");
  expect((await reviewedFile()).file.reviewed).toBe(false);
});

test("expired, removed-task and remapped-checkout comparisons never target the current task", async () => {
  const { options } = await fixture();
  let valid = true;
  let path = options.resolveCheckoutPath("checkout");
  const owner = new ReviewOwner({
    ...options,
    validateTask: () => valid,
    resolveCheckoutPath: () => path,
  });
  await expect(
    owner.getReviewFile({ reviewId: "unknown", fileId: "unknown" }),
  ).resolves.toMatchObject({ state: "unavailable", code: "review-expired" });
  const review = available(
    await owner.getReview({
      target: firstTask,
      checkoutId: "checkout",
      scope: { kind: "uncommitted" },
    }),
  );
  const file = review.files[0];
  if (!file) throw new Error("Expected changed file");
  valid = false;
  await expect(
    owner.getReviewFile({ reviewId: review.reviewId, fileId: file.id }),
  ).resolves.toMatchObject({ state: "unavailable", code: "task-unavailable" });
  valid = true;
  path = await mkdtemp(join(tmpdir(), "pi-gui-review-other-checkout-"));
  await expect(
    owner.changeReviewFileStage({ reviewId: review.reviewId, fileId: file.id, action: "stage" }),
  ).resolves.toMatchObject({ state: "stale", code: "checkout-changed" });
});

test("missing captured history is unavailable and a supplied checkpoint stays explicitly pinned", async () => {
  const { checkoutPath, options, owner } = await fixture();
  const input = { target: firstTask, checkoutId: "checkout", scope: { kind: "turn" as const } };
  await expect(owner.getReview(input)).resolves.toMatchObject({
    state: "unavailable",
    code: "checkpoint-unavailable",
  });
  await expect(owner.getTurnChanges({ target: firstTask })).resolves.toEqual({
    state: "available",
    turns: [],
  });
  const beforeTreeOid = await git(checkoutPath, ["rev-parse", "HEAD^{tree}"]);
  await git(checkoutPath, ["add", "example.txt"]);
  await git(checkoutPath, ["commit", "-m", "after"]);
  const afterTreeOid = await git(checkoutPath, ["rev-parse", "HEAD^{tree}"]);
  const requests: unknown[] = [];
  const checkpoints: ReviewCheckpointSource = {
    async listTurns() {
      const turn = {
        state: "available" as const,
        checkoutId: "checkout",
        repositoryPath: checkoutPath,
        capturedAt: "2026-09-22T12:00:00.000Z",
        coverage: { state: "complete" as const, notes: [] },
      };
      return [
        {
          ...turn,
          checkpointId: "captured-turn",
          beforeTreeOid,
          afterTreeOid,
          entryIds: ["captured-message"],
        },
        {
          ...turn,
          checkpointId: "unchanged-turn",
          beforeTreeOid: afterTreeOid,
          afterTreeOid,
          entryIds: ["quiet-message"],
        },
      ];
    },
    async resolve(request) {
      requests.push(request);
      return {
        state: "available",
        checkpointId: "captured-turn",
        checkoutId: "checkout",
        repositoryPath: checkoutPath,
        beforeTreeOid,
        afterTreeOid,
        capturedAt: "2026-09-22T12:00:00.000Z",
        coverage: { state: "complete", notes: [] },
      };
    },
  };
  const capturedOwner = new ReviewOwner({
    ...options,
    // The original checkout can disappear while the app-owned capture repository remains.
    resolveCheckoutPath: () => undefined,
    checkpoints,
  });
  // A turn that changed nothing gets no summary.
  await expect(capturedOwner.getTurnChanges({ target: firstTask })).resolves.toEqual({
    state: "available",
    turns: [
      {
        checkpointId: "captured-turn",
        checkoutId: "checkout",
        entryIds: ["captured-message"],
        files: [{ path: "example.txt", lines: { added: 1, removed: 1 } }],
      },
    ],
  });
  const result = available(await capturedOwner.getReview(input));
  expect(result.scope).toEqual({ kind: "turn", checkpointId: "captured-turn" });
  expect(result.capturedAt).toBe("2026-09-22T12:00:00.000Z");
  expect(requests).toEqual([{ target: firstTask, checkoutId: "checkout" }]);
  const file = result.files[0];
  if (!file) throw new Error("Expected captured file");
  await expect(
    capturedOwner.changeReviewFileStage({
      reviewId: result.reviewId,
      fileId: file.id,
      action: "stage",
    }),
  ).resolves.toMatchObject({ state: "unavailable", code: "read-only-comparison" });
});

test("review metadata serializes concurrent acknowledgements and preserves invalid bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-reviewed-store-"));
  const store = new ReviewedStore(dir);
  const first = "a".repeat(64);
  const second = "b".repeat(64);
  await Promise.all([store.set(first, true), store.set(second, true)]);
  expect(await new ReviewedStore(dir).snapshot()).toEqual(new Set([first, second]));
  await store.set(first, false);
  expect(await new ReviewedStore(dir).snapshot()).toEqual(new Set([second]));

  const invalidDir = await mkdtemp(join(tmpdir(), "pi-gui-reviewed-invalid-"));
  const path = join(invalidDir, "reviewed-files.json");
  const original = '{"version":99,"marks":[],"future":"retain"}\n';
  await writeFile(path, original);
  const invalid = new ReviewedStore(invalidDir);
  await expect(invalid.snapshot()).rejects.toThrow("unsupported");
  await expect(invalid.set(first, true)).rejects.toThrow("unsupported");
  expect(await readFile(path, "utf8")).toBe(original);

  // A failed read is not cached: once the file is readable again, marks work without a restart.
  await writeFile(path, `${JSON.stringify({ version: 1, marks: [second] })}\n`);
  expect(await invalid.snapshot()).toEqual(new Set([second]));
  await invalid.set(first, true);
  expect(await new ReviewedStore(invalidDir).snapshot()).toEqual(new Set([first, second]));
});

test("reviewed marks are bounded and forget the oldest acknowledgements first", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-reviewed-bounded-"));
  const store = new ReviewedStore(dir, { maxMarks: 3 });
  const marks = ["a", "b", "c", "d"].map((letter) => letter.repeat(64));
  for (const mark of marks) await store.set(mark, true);
  expect(await new ReviewedStore(dir).snapshot()).toEqual(new Set(marks.slice(1)));
  // Re-marking an existing acknowledgement does not rewrite or reorder the file.
  const before = await readFile(join(dir, "reviewed-files.json"), "utf8");
  await store.set(marks[1]!, true);
  expect(await readFile(join(dir, "reviewed-files.json"), "utf8")).toBe(before);
});

async function taskFixture(isTask: boolean) {
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-task-changes-"));
  const primary = join(dir, "primary");
  const worktree = join(dir, "linked");
  await mkdir(primary);
  await git(primary, ["init", "-b", "main"]);
  await git(primary, ["config", "user.name", "Review Test"]);
  await git(primary, ["config", "user.email", "review@example.invalid"]);
  await writeFile(join(primary, "README.md"), "x\n");
  await git(primary, ["add", "."]);
  await git(primary, ["commit", "-m", "init"]);
  await git(primary, ["worktree", "add", "-b", "pi/task", worktree]);
  const owner = new ReviewOwner({
    userDataDir: dir,
    resolveCheckoutPath: (id) => (id === "workspace" ? worktree : undefined),
    validateTask: (target) => target.workspaceId === "workspace",
    isTaskCheckout: () => isTask,
  });
  return { worktree, owner };
}

test("task changes are refused for a checkout that is not a task", async () => {
  const refused = await taskFixture(false);
  await writeFile(join(refused.worktree, "a.txt"), "one\n");
  await git(refused.worktree, ["add", "."]);
  await git(refused.worktree, [
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-m",
    "work",
  ]);
  await expect(refused.owner.getTaskChanges({ target: firstTask })).resolves.toMatchObject({
    state: "unavailable",
    code: "not-a-task",
  });

  const allowed = await taskFixture(true);
  await writeFile(join(allowed.worktree, "a.txt"), "one\n");
  await git(allowed.worktree, ["add", "."]);
  await git(allowed.worktree, [
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-m",
    "work",
  ]);
  await expect(allowed.owner.getTaskChanges({ target: firstTask })).resolves.toMatchObject({
    state: "available",
    files: 1,
  });
});

test("task changes above the file cap are marked incomplete", async () => {
  const many = await taskFixture(true);
  for (let index = 0; index < 2001; index += 1) {
    await writeFile(join(many.worktree, `f${index}.txt`), "x\n");
  }
  await git(many.worktree, ["add", "."]);
  await git(many.worktree, ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-m", "many"]);
  await expect(many.owner.getTaskChanges({ target: firstTask })).resolves.toMatchObject({
    state: "available",
    files: 2000,
    complete: false,
  });

  const one = await taskFixture(true);
  await writeFile(join(one.worktree, "a.txt"), "x\n");
  await git(one.worktree, ["add", "."]);
  await git(one.worktree, ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-m", "one"]);
  await expect(one.owner.getTaskChanges({ target: firstTask })).resolves.toMatchObject({
    state: "available",
    files: 1,
    complete: true,
  });
});

test("50 uncached turns run at most 4 git processes at a time", async () => {
  test.skip(process.platform === "win32", "The counting git wrapper is a POSIX shell script.");
  const { checkoutPath, options } = await fixture();
  const beforeTreeOid = await git(checkoutPath, ["rev-parse", "HEAD^{tree}"]);
  await git(checkoutPath, ["add", "example.txt"]);
  const afterTreeOid = await git(checkoutPath, ["write-tree"]);
  const wrapperDir = await mkdtemp(join(tmpdir(), "pi-gui-review-owner-git-"));
  const runsDir = join(wrapperDir, "runs");
  await mkdir(runsDir);
  const peaks = join(wrapperDir, "peaks");
  const realGit = (await execFileAsync("sh", ["-c", "command -v git"])).stdout.trim();
  await writeFile(
    join(wrapperDir, "git"),
    [
      "#!/bin/sh",
      'mkdir "$PI_TEST_GIT_RUNS/$$"',
      'ls "$PI_TEST_GIT_RUNS" | wc -l >> "$PI_TEST_GIT_PEAKS"',
      "sleep 0.05",
      '"$PI_TEST_REAL_GIT" "$@"',
      "code=$?",
      'rmdir "$PI_TEST_GIT_RUNS/$$"',
      "exit $code",
      "",
    ].join("\n"),
    { mode: 0o755 },
  );
  const turns = Array.from({ length: 50 }, (_, index) => ({
    state: "available" as const,
    checkpointId: `turn-${index}`,
    checkoutId: "checkout",
    repositoryPath: checkoutPath,
    beforeTreeOid,
    afterTreeOid,
    capturedAt: "2026-09-22T12:00:00.000Z",
    coverage: { state: "complete" as const, notes: [] },
    entryIds: [`entry-${index}`],
  }));
  const owner = new ReviewOwner({
    ...options,
    checkpoints: {
      listTurns: async () => turns,
      resolve: async () => ({ state: "unavailable", code: "unused", message: "unused" }),
    },
  });
  const saved = { ...process.env };
  process.env.PATH = `${wrapperDir}:${process.env.PATH ?? ""}`;
  process.env.PI_TEST_GIT_RUNS = runsDir;
  process.env.PI_TEST_GIT_PEAKS = peaks;
  process.env.PI_TEST_REAL_GIT = realGit;
  let result;
  try {
    result = await owner.getTurnChanges({ target: firstTask });
  } finally {
    process.env = saved;
  }
  expect(result).toEqual({
    state: "available",
    turns: turns.map((turn) => ({
      checkpointId: turn.checkpointId,
      checkoutId: "checkout",
      entryIds: turn.entryIds,
      files: [{ path: "example.txt", lines: { added: 1, removed: 1 } }],
    })),
  });
  const counts = (await readFile(peaks, "utf8")).trim().split("\n").map(Number);
  expect(counts).toHaveLength(50);
  expect(Math.max(...counts)).toBeLessThanOrEqual(4);
});
