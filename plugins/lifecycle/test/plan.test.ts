import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import type { Exec, ExecResult } from "../src/exec.ts";
import { planBuildToPr, planToBuild } from "../src/gates.ts";
import { planFingerprint } from "../src/plan.ts";
import { planPath } from "../src/state.ts";

const ok: ExecResult = { code: 0, stdout: "", stderr: "" };

function fake(answers: Record<string, Partial<ExecResult>>, calls: string[] = []): Exec {
  return async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    calls.push(line);
    const key = Object.keys(answers).find((k) => line.startsWith(k));
    return { ...ok, ...(key ? answers[key] : {}) };
  };
}

const pushed = {
  "git status --porcelain": { stdout: "" },
  "git rev-parse --abbrev-ref": { stdout: "origin/pi/x\n" },
  "git rev-list": { stdout: "0\n" },
  "gh pr view": { stdout: '{"number":7,"state":"OPEN","isDraft":true}' },
};

const goodPlan = `# Speed up the suite

## Goal

The unit suite runs in under 30 seconds.

## Steps

1. Parallelise the slow files.

## Out of scope

Changing product behaviour.

## Checks

The suite must stay fast and green.

- **Verified by:** \`pnpm test:unit\`
- **Verified by:** \`pnpm lint\`
`;

function worktree(plan?: string): string {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-plan-"));
  if (plan !== undefined) {
    mkdirSync(join(planPath(root), ".."), { recursive: true });
    writeFileSync(planPath(root), plan);
  }
  return root;
}

test("the plan gate fails when there is no plan file", async () => {
  const root = worktree();
  const r = await planToBuild(root, fake({}));
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1);
  assert.ok(r.failures[0]?.includes(relative(root, planPath(root))));
});

test("the plan gate fails when the plan has no checks", async () => {
  for (const plan of [
    "## Goal\n\nSpeed.\n",
    "## Goal\n\nSpeed.\n\n## Checks\n\nNothing yet.\n\n## Other\n- **Verified by:** `true`\n",
  ]) {
    const r = await planToBuild(worktree(plan), fake({}));
    assert.equal(r.ok, false);
    assert.match(r.failures.join("\n"), /has no checks/);
  }
});

test("the plan gate fails on a list item in Checks that is not a check, naming its line", async () => {
  const lines = [
    "## Goal",
    "",
    "x",
    "",
    "## Steps",
    "",
    "- do it",
    "",
    "## Checks",
    "",
    "- **Verified by:** `one`",
    "- **Verified by:** `two`",
    "",
    "- run the suite by hand and look at it",
  ];
  assert.equal(lines.indexOf("- run the suite by hand and look at it"), 13);
  const r = await planToBuild(worktree(lines.join("\n") + "\n"), fake({}));
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1);
  assert.match(r.failures[0] ?? "", /plan\.md:14/);
  assert.match(r.failures[0] ?? "", /\*\*Verified by:\*\*/);
});

test("a plan with checks passes the plan gate without running openspec", async () => {
  const calls: string[] = [];
  const r = await planToBuild(worktree(goodPlan), fake({}, calls));
  assert.deepEqual(r, { ok: true, failures: [] });
  assert.equal(
    calls.some((c) => c.startsWith("openspec")),
    false,
  );
});

test("uncommitted files under openspec fail the plan gate", async () => {
  const r = await planToBuild(
    worktree(goodPlan),
    fake({ "git status": { stdout: "?? openspec/changes/greeting/proposal.md\n" } }),
  );
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /openspec\/changes\/greeting\/proposal\.md/);
  assert.match(r.failures.join("\n"), /no OpenSpec change/);
});

test("the plan fingerprint catches wording changes and ignores whitespace", async () => {
  const root = worktree(goodPlan);
  const approved = planFingerprint(root);
  assert.ok(approved);
  writeFileSync(planPath(root), goodPlan.replace("\n\n## Steps", "  \n\n\n\n## Steps  "));
  assert.equal(planFingerprint(root), approved);
  assert.equal((await planBuildToPr(root, fake(pushed), approved)).ok, true);
  writeFileSync(planPath(root), goodPlan.replace("pnpm lint", "pnpm lint --fix"));
  const r = await planBuildToPr(root, fake(pushed), approved);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /changed after it was approved/);
});

test("the plan build gate passes when everything is pushed and every check passes", async () => {
  const calls: string[] = [];
  const r = await planBuildToPr(worktree(goodPlan), fake(pushed, calls));
  assert.deepEqual(r, { ok: true, failures: [] });
  assert.ok(calls.some((c) => c.includes("pnpm test:unit")));
  assert.ok(calls.some((c) => c.includes("pnpm lint")));
});

test("the plan build gate fails on the check that fails and shows its output", async () => {
  const r = await planBuildToPr(
    worktree(goodPlan),
    fake({ ...pushed, "bash -lc pnpm lint": { code: 1, stdout: "2 tests failed" } }),
  );
  assert.equal(r.ok, false);
  const text = r.failures.join("\n");
  assert.match(text, /plan\.md:20/);
  assert.match(text, /pnpm lint/);
  assert.match(text, /2 tests failed/);
  assert.equal(text.includes("pnpm test:unit"), false);
});

test("the plan build gate needs pushed work and a plan, and runs a shared check once", async () => {
  const dirty = await planBuildToPr(
    worktree(goodPlan),
    fake({ ...pushed, "git status --porcelain": { stdout: " M src/a.ts\n" } }),
  );
  assert.equal(dirty.ok, false);
  assert.match(dirty.failures.join("\n"), /uncommitted/i);

  const root = worktree();
  const missing = await planBuildToPr(root, fake(pushed));
  assert.equal(missing.ok, false);
  assert.ok(missing.failures.join("\n").includes(relative(root, planPath(root))));

  const calls: string[] = [];
  await planBuildToPr(
    worktree(goodPlan.replace("pnpm lint", "pnpm test:unit")),
    fake(pushed, calls),
  );
  assert.equal(calls.filter((c) => c.includes("pnpm test:unit")).length, 1);
});
