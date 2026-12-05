import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Exec, ExecResult } from "../src/exec.ts";
import { buildToPr, designToBuild, merged, pushedState, reviewClear } from "../src/gates.ts";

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
