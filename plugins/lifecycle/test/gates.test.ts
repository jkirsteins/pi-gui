import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { nodeExec, type Exec, type ExecResult } from "../src/exec.ts";
import {
  buildToPr,
  closable,
  designToBuild,
  merged,
  monitorEntry,
  pushedState,
  reviewClear,
  reviewEntry,
  specFingerprint,
} from "../src/gates.ts";

const ok: ExecResult = { code: 0, stdout: "", stderr: "" };

/** Answers each command by the first key its command line starts with; unknown commands pass. */
function fake(answers: Record<string, Partial<ExecResult>>, calls: string[] = []): Exec {
  return async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    calls.push(line);
    const key = Object.keys(answers).find((k) => line.startsWith(k));
    return { ...ok, ...(key ? answers[key] : {}) };
  };
}

function worktree(spec?: string): string {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-gate-"));
  if (spec !== undefined) {
    mkdirSync(join(root, "openspec/changes/c1/specs/a"), { recursive: true });
    writeFileSync(join(root, "openspec/changes/c1/specs/a/spec.md"), spec);
  }
  return root;
}

const twoChecks = `## ADDED Requirements

### Requirement: A
The system SHALL a.

#### Scenario: one
- **WHEN** x
- **THEN** y
- **Verified by:** \`npm test -- one\`

#### Scenario: two
- **WHEN** x
- **THEN** z
- **Verified by:** \`npm test -- two\`
`;
const missingCheck = twoChecks.replace("- **Verified by:** `npm test -- two`\n", "");
const pushed = {
  "git status": { stdout: "" },
  "git rev-parse --abbrev-ref": { stdout: "origin/pi/x\n" },
  "git rev-list": { stdout: "0\n" },
  "gh pr view": { stdout: '{"number":7,"state":"OPEN","isDraft":true}' },
};

test("design passes when the spec validates and every scenario has a check", async () => {
  assert.deepEqual(await designToBuild(worktree(twoChecks), "c1", fake({})), {
    ok: true,
    failures: [],
  });
});

test("design fails with one line per scenario that has no check, naming file and line", async () => {
  const r = await designToBuild(worktree(missingCheck), "c1", fake({}));
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1);
  assert.match(r.failures[0], /specs\/a\/spec\.md:11/);
  assert.match(r.failures[0], /two/);
});

test("design fails when openspec validation fails, and says why", async () => {
  const exec = fake({
    "openspec validate c1 --strict": {
      code: 1,
      stdout: 'ADDED "A" must include at least one scenario',
    },
  });
  const r = await designToBuild(worktree(twoChecks), "c1", exec);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /must include at least one scenario/);
});

test("design fails when the change does not exist or has no scenarios", async () => {
  assert.equal((await designToBuild(worktree(), "c1", fake({}))).ok, false);
  const empty = await designToBuild(worktree("## ADDED Requirements\n"), "c1", fake({}));
  assert.equal(empty.ok, false);
  assert.match(empty.failures.join("\n"), /no scenarios/);
});

test("build passes when everything is pushed and every check passes", async () => {
  const calls: string[] = [];
  const r = await buildToPr(worktree(twoChecks), "c1", fake(pushed, calls));
  assert.deepEqual(r, { ok: true, failures: [] });
  assert.ok(calls.some((c) => c.includes("npm test -- one")));
  assert.ok(calls.some((c) => c.includes("npm test -- two")));
});

test("build fails on the scenario whose check fails and shows its output", async () => {
  const exec = fake({
    ...pushed,
    "bash -lc npm test -- two": { code: 1, stdout: "expected 2 got 3" },
  });
  const r = await buildToPr(worktree(twoChecks), "c1", exec);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /two/);
  assert.match(r.failures.join("\n"), /expected 2 got 3/);
});

test("the same check command is run once even when several scenarios share it", async () => {
  const calls: string[] = [];
  const shared = twoChecks.replace("npm test -- two", "npm test -- one");
  await buildToPr(worktree(shared), "c1", fake(pushed, calls));
  assert.equal(calls.filter((c) => c.includes("npm test -- one")).length, 1);
});

test("uncommitted work fails the pushed check", async () => {
  const r = await pushedState("/r", fake({ ...pushed, "git status": { stdout: " M src/a.ts\n" } }));
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /uncommitted/i);
});

test("a branch that was never pushed fails the pushed check", async () => {
  const r = await pushedState(
    "/r",
    fake({ ...pushed, "git rev-parse --abbrev-ref": { code: 128 } }),
  );
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /never been pushed/i);
});

test("commits that are not on the remote fail the pushed check", async () => {
  const r = await pushedState("/r", fake({ ...pushed, "git rev-list": { stdout: "2\n" } }));
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /2 commit/);
});

test("a branch without a pull request fails the pushed check", async () => {
  const r = await pushedState(
    "/r",
    fake({ ...pushed, "gh pr view": { code: 1, stderr: "no pull requests found" } }),
  );
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /pull request/i);
});

test("review is clear only when no blocking finding is open", () => {
  const root = worktree();
  assert.equal(reviewClear(root).ok, false, "no review log yet means no review happened");
  mkdirSync(join(root, ".pi/task"), { recursive: true });
  writeFileSync(
    join(root, ".pi/task/review-log.md"),
    "- [x] BLOCKING: fixed thing\n- [ ] NOTE: style\n",
  );
  assert.equal(reviewClear(root).ok, true);
  writeFileSync(join(root, ".pi/task/review-log.md"), "- [ ] BLOCKING: breaks scenario two\n");
  const r = reviewClear(root);
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /breaks scenario two/);
});

test("a task is done only when its pull request is merged", async () => {
  assert.equal(
    (await merged("/r", fake({ "gh pr view": { stdout: '{"state":"MERGED"}' } }))).ok,
    true,
  );
  assert.equal(
    (await merged("/r", fake({ "gh pr view": { stdout: '{"state":"OPEN"}' } }))).ok,
    false,
  );
});

test("build fails when the change folder is missing or has no scenarios", async () => {
  const missing = await buildToPr(worktree(), "typo", fake(pushed));
  assert.equal(missing.ok, false);
  assert.match(missing.failures.join("\n"), /does not exist/);
  const empty = await buildToPr(worktree("## ADDED Requirements\n"), "c1", fake(pushed));
  assert.equal(empty.ok, false);
  assert.match(empty.failures.join("\n"), /no scenarios/);
});

test("build fails when the spec changed after the design was approved", async () => {
  const root = worktree(twoChecks);
  const approved = specFingerprint(root, "c1");
  assert.equal((await buildToPr(root, "c1", fake(pushed), approved)).ok, true);
  writeFileSync(
    join(root, "openspec/changes/c1/specs/a/spec.md"),
    twoChecks.replace("npm test -- two", "true"),
  );
  const r = await buildToPr(root, "c1", fake(pushed), approved);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /changed after .*approved/i);
});

test("the spec fingerprint ignores files outside the delta specs", () => {
  const root = worktree(twoChecks);
  const before = specFingerprint(root, "c1");
  writeFileSync(join(root, "openspec/changes/c1/tasks.md"), "- [x] done\n");
  assert.equal(specFingerprint(root, "c1"), before);
});

test("the spec fingerprint ignores whitespace and blank lines", async () => {
  const root = worktree(twoChecks);
  const approved = specFingerprint(root, "c1");
  const formatted = twoChecks
    .replace(/^(#+ .*)$/gm, "$1\n")
    .replace("- **WHEN** x", "- **WHEN**   x   ")
    .replace("The system SHALL a.", "The system\nSHALL a.");
  assert.notEqual(formatted, twoChecks);
  writeFileSync(join(root, "openspec/changes/c1/specs/a/spec.md"), formatted);
  assert.equal(specFingerprint(root, "c1"), approved);
  assert.equal((await buildToPr(root, "c1", fake(pushed), approved)).ok, true);
});

test("the spec fingerprint changes when a scenario's wording changes", async () => {
  const root = worktree(twoChecks);
  const approved = specFingerprint(root, "c1");
  writeFileSync(
    join(root, "openspec/changes/c1/specs/a/spec.md"),
    twoChecks.replace("- **THEN** z", "- **THEN** w"),
  );
  assert.notEqual(specFingerprint(root, "c1"), approved);
  const r = await buildToPr(root, "c1", fake(pushed), approved);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /changed after .*approved/i);
});

test("a closed or merged pull request does not count as an open one", async () => {
  for (const state of ["CLOSED", "MERGED"]) {
    const r = await pushedState(
      "/r",
      fake({ ...pushed, "gh pr view": { stdout: `{"number":7,"state":"${state}"}` } }),
    );
    assert.equal(r.ok, false, state);
    assert.match(r.failures[0], /not open/i);
  }
});

test("a blocking finding counts as open however the line is decorated", () => {
  for (const line of [
    "- [ ] **BLOCKING**: x",
    "* [ ] BLOCKING: x",
    "- [] BLOCKING: x",
    "- [ ] blocking - x",
    "  - [ ] `BLOCKING` x",
  ]) {
    const root = worktree();
    mkdirSync(join(root, ".pi/task"), { recursive: true });
    writeFileSync(join(root, ".pi/task/review-log.md"), `${line}\n`);
    assert.equal(reviewClear(root).ok, false, line);
  }
});

test("closed blocking findings and notes do not block", () => {
  const root = worktree();
  mkdirSync(join(root, ".pi/task"), { recursive: true });
  writeFileSync(
    join(root, ".pi/task/review-log.md"),
    "- [x] **BLOCKING**: fixed\n- [X] BLOCKING: fixed too\n- [ ] NOTE: mentions a blocking call in prose\n",
  );
  assert.equal(reviewClear(root).ok, true);
});

const prJson = (extra: string) => ({
  "gh pr view": { stdout: `{"number":7,"state":"OPEN"${extra}}` },
});

function clearReviewRoot(): string {
  const root = worktree();
  mkdirSync(join(root, ".pi/task"), { recursive: true });
  writeFileSync(join(root, ".pi/task/review-log.md"), "- [x] BLOCKING: done\n");
  return root;
}

test("review can start while the pull request is a draft", async () => {
  const r = await reviewEntry("/r", fake({ ...pushed, ...prJson(',"isDraft":true') }));
  assert.equal(r.ok, true, r.failures.join("\n"));
});

test("review cannot start while the pull request is marked ready", async () => {
  const r = await reviewEntry("/r", fake({ ...pushed, ...prJson(',"isDraft":false') }));
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /draft until review is finished/);
  assert.match(r.failures.join("\n"), /gh pr ready --undo/);
});

test("monitor can start only when the pull request is marked ready", async () => {
  const root = clearReviewRoot();
  const draft = await monitorEntry(root, fake({ ...pushed, ...prJson(',"isDraft":true') }));
  assert.equal(draft.ok, false);
  assert.match(draft.failures.join("\n"), /gh pr ready/);
  const ready = await monitorEntry(root, fake({ ...pushed, ...prJson(',"isDraft":false') }));
  assert.equal(ready.ok, true, ready.failures.join("\n"));
});

test("an unreadable draft state fails the review and monitor gates", async () => {
  const answers = { ...pushed, ...prJson("") };
  assert.equal((await reviewEntry("/r", fake(answers))).ok, false);
  assert.equal((await monitorEntry(clearReviewRoot(), fake(answers))).ok, false);
  const text = { ...pushed, ...prJson(',"isDraft":"false"') };
  assert.equal((await reviewEntry("/r", fake(text))).ok, false);
});

/** A real repository with a linked task worktree; `gh` is answered by `answers`, git is real. */
function taskRepo(spec: string) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-hold-gate-")));
  const primary = join(base, "primary");
  mkdirSync(primary);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
      cwd,
      stdio: "pipe",
      encoding: "utf8",
    }).trim();
  git(primary, "init", "-q", "-b", "jk");
  writeFileSync(join(primary, "README.md"), "x\n");
  git(primary, "add", ".");
  git(primary, "commit", "-q", "-m", "init");
  const wt = join(base, "wt");
  git(primary, "worktree", "add", "-q", wt, "-b", "pi/task");
  mkdirSync(join(wt, "openspec/changes/c1/specs/a"), { recursive: true });
  writeFileSync(join(wt, "openspec/changes/c1/specs/a/spec.md"), spec);
  const holds = join(primary, ".git", "pi-lifecycle", "push-holds.json");
  const hold = (checkout: string) => {
    mkdirSync(join(primary, ".git", "pi-lifecycle"), { recursive: true });
    writeFileSync(
      holds,
      JSON.stringify({
        [`${checkout}\npi/task`]: {
          checkout,
          branch: "pi/task",
          reason: "rejected by the remote",
          sessionId: "s",
          worktree: wt,
          at: "2026-12-07T10:00:00.000Z",
        },
      }),
    );
  };
  const clear = () => writeFileSync(holds, "{}");
  const exec = (answers: Record<string, Partial<ExecResult>>): Exec => {
    const gh = fake(answers);
    return (cmd, args, options) =>
      cmd === "gh" || cmd === "bash" ? gh(cmd, args, options) : nodeExec(cmd, args, options);
  };
  return { primary, wt, hold, clear, exec };
}

test("the pr, monitor, done and close gates fail while a push hold stands on the task worktree", async () => {
  const t = taskRepo(twoChecks);
  const merged_ = { "gh pr view": { stdout: '{"state":"MERGED","isDraft":false}' } };
  const closed = { "gh pr view": { stdout: '{"state":"CLOSED","isDraft":false}' } };
  const gates: Array<[string, (e: Exec) => Promise<GateResult>]> = [
    ["pr", (e) => buildToPr(t.wt, "c1", e)],
    ["monitor", (e) => monitorEntry(t.wt, e)],
    ["done", (e) => merged(t.wt, e)],
    ["close", (e) => closable(t.wt, e)],
  ];
  const clean = (name: string) => (name === "close" ? closed : merged_);
  const holdFailures = (r: GateResult) => r.failures.filter((f) => f.includes("clear_push_hold"));
  const reviewLog = join(t.wt, ".pi", "task");
  mkdirSync(reviewLog, { recursive: true });
  writeFileSync(join(reviewLog, "review-log.md"), "- [x] BLOCKING: done\n");

  t.hold(t.wt);
  for (const [name, gate] of gates) {
    const r = await gate(t.exec({ ...pushed, ...clean(name) }));
    const failures = holdFailures(r);
    assert.equal(failures.length, 1, name);
    assert.equal(r.ok, false, name);
    assert.match(failures[0]!, new RegExp(t.wt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), name);
    assert.match(failures[0]!, /pi\/task/, name);
    assert.match(failures[0]!, /2026-12-07/, name);
  }

  // A hold on the primary checkout does not block this task's gates.
  t.hold(t.primary);
  for (const [name, gate] of gates) {
    assert.deepEqual(holdFailures(await gate(t.exec({ ...pushed, ...clean(name) }))), [], name);
  }

  // After the worktree hold is cleared no gate fails because of a hold.
  t.clear();
  for (const [name, gate] of gates) {
    assert.deepEqual(holdFailures(await gate(t.exec({ ...pushed, ...clean(name) }))), [], name);
  }
});
