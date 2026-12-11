import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import type { Exec, ExecResult } from "../src/exec.ts";
import { planPath } from "../src/state.ts";
import {
  buildToPr,
  designToBuild,
  SIZE_NOTE_THRESHOLD,
  merged,
  monitorEntry,
  planToBuild,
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

test("the plan gate fails when the plan file is missing or blank", () => {
  const root = worktree();
  const missing = planToBuild(root);
  assert.equal(missing.ok, false);
  assert.equal(missing.failures.length, 1);
  assert.ok(missing.failures[0]?.includes(relative(root, planPath(root))));
  mkdirSync(join(planPath(root), ".."), { recursive: true });
  writeFileSync(planPath(root), "   \n\n  \n");
  const blank = planToBuild(root);
  assert.equal(blank.ok, false);
  assert.equal(blank.failures.length, 1);
  assert.ok(blank.failures[0]?.includes(relative(root, planPath(root))));
});

test("any written plan passes the plan gate", () => {
  const root = worktree();
  mkdirSync(join(root, "openspec/changes/greeting"), { recursive: true });
  writeFileSync(join(root, "openspec/changes/greeting/proposal.md"), "draft\n");
  mkdirSync(join(planPath(root), ".."), { recursive: true });
  writeFileSync(planPath(root), "Delete the flaky retry helper.\n");
  assert.deepEqual(planToBuild(root), { ok: true, failures: [] });
});

function manyScenarios(n: number): string {
  const body = Array.from(
    { length: n },
    (_, i) => `#### Scenario: s${i}\n- **WHEN** x\n- **THEN** y\n- **Verified by:** \`npm test -- s${i}\`\n`,
  ).join("\n");
  return `## ADDED Requirements\n\n### Requirement: A\nThe system SHALL a.\n\n${body}`;
}

test("design fails above the size threshold when design.md has no Size section", async () => {
  const r = await designToBuild(worktree(manyScenarios(SIZE_NOTE_THRESHOLD + 1)), "c1", fake({}));
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1);
  assert.match(r.failures[0], new RegExp(`${SIZE_NOTE_THRESHOLD + 1} scenarios`));
  assert.ok(r.failures[0].includes(`more than ${SIZE_NOTE_THRESHOLD}`));
  assert.ok(r.failures[0].includes("Add a `## Size` section to design.md"));
});

test("design passes above the size threshold with a Size section, and at the threshold without one", async () => {
  const above = worktree(manyScenarios(SIZE_NOTE_THRESHOLD + 1));
  writeFileSync(join(above, "openspec/changes/c1/design.md"), "## Size\nOne change.\n");
  assert.equal((await designToBuild(above, "c1", fake({}))).ok, true);
  const at = worktree(manyScenarios(SIZE_NOTE_THRESHOLD));
  assert.equal((await designToBuild(at, "c1", fake({}))).ok, true);
});
