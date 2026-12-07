import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import type { Exec, ExecResult } from "../src/exec.ts";
import { nodeExec } from "../src/exec.ts";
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
  const status = "git status --porcelain --untracked-files=all -- openspec";
  const exec: Exec = async (cmd, args) =>
    [cmd, ...args].join(" ") === status
      ? { ...ok, stdout: "?? openspec/changes/greeting/proposal.md\n" }
      : ok;
  const r = await planToBuild(worktree(goodPlan), exec);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /openspec\/changes\/greeting\/proposal\.md/);
  assert.match(r.failures.join("\n"), /no OpenSpec change/);
});

test("the plan gate sees an untracked draft file and a deleted tracked draft in a real repository", async () => {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, stdio: "pipe", encoding: "utf8" });
  const root = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-plan-git-")));
  git(root, "init", "-q", "-b", "main");
  mkdirSync(join(root, "openspec/changes/old"), { recursive: true });
  writeFileSync(join(root, "openspec/changes/old/proposal.md"), "x\n");
  writeFileSync(join(root, "unrelated.txt"), "x\n");
  git(root, "add", ".");
  git(root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "i");
  mkdirSync(join(planPath(root), ".."), { recursive: true });
  writeFileSync(planPath(root), goodPlan);
  writeFileSync(join(root, "unrelated.txt"), "changed\n");
  rmSync(join(root, "openspec/changes/old"), { recursive: true });
  assert.deepEqual(await planToBuild(root, nodeExec), { ok: true, failures: [] });

  mkdirSync(join(root, "openspec/changes/new"), { recursive: true });
  writeFileSync(join(root, "openspec/changes/new/proposal.md"), "y\n");
  const r = await planToBuild(root, nodeExec);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /openspec\/changes\/new\/proposal\.md/);
  assert.doesNotMatch(r.failures.join("\n"), /unrelated|old\/proposal/);
});

test("only column-0 check lines may stand in Checks: fences, indentation, prose and numbered items are refused", async () => {
  const marker = "- **Verified by:** `true`";
  const before = goodPlan.split("## Checks")[0] ?? "";
  const cases: [string, string, RegExp][] = [
    ["whitespace-only command", "- **Verified by:** `   `", /plan\.md:\d+/],
    ["numbered", `${marker}\n1. run manually`, /run manually/],
    ["plain fence", `~~~md\n${marker}\n~~~`, /is not a check/],
    ["shorter marker in a longer fence", `~~~~md\n~~~\n${marker}\n~~~~`, /is not a check/],
    ["repeated info string", `\`\`\`md\n\`\`\`md\n${marker}\n\`\`\``, /is not a check/],
    ["indented code block", `    ${marker}`, /is not a check/],
    ["indented check beside a real one", `${marker}\n  ${marker}`, /Verified by/],
    ["prose", `${marker}\nThe suite must stay green.`, /stay green/],
  ];
  for (const [label, body, message] of cases) {
    const r = await planToBuild(worktree(`${before}## Checks\n\n${body}\n`), fake({}));
    assert.equal(r.ok, false, label);
    assert.match(r.failures.join("\n"), message, label);
  }
  assert.deepEqual(
    await planToBuild(worktree(`${before}## Checks\n\n${marker}\n\n${marker}   \n`), fake({})),
    { ok: true, failures: [] },
  );
  const quoted = await planToBuild(
    worktree(`~~~~md\n## Checks\n~~~\n${marker}\n~~~~\n\n## Goal\n\nx\n`),
    fake({}),
  );
  assert.match(quoted.failures.join("\n"), /has no checks/);
});

test("the plan gate ignores only plain deletions of files under openspec/changes", async () => {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, stdio: "pipe", encoding: "utf8" });
  const repo = (file: string, mixed: boolean) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-plan-del-")));
    git(root, "init", "-q", "-b", "main");
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), "# Existing\n");
    git(root, "add", ".");
    git(root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "i");
    mkdirSync(join(planPath(root), ".."), { recursive: true });
    writeFileSync(planPath(root), goodPlan);
    if (mixed) {
      writeFileSync(join(root, file), "# Staged change\n");
      git(root, "add", "--", file);
    }
    rmSync(join(root, file));
    return root;
  };
  const main = await planToBuild(repo("openspec/specs/existing/spec.md", false), nodeExec);
  assert.equal(main.ok, false);
  assert.match(main.failures.join("\n"), /openspec\/specs\/existing\/spec\.md/);
  const mixed = await planToBuild(repo("openspec/changes/old/proposal.md", true), nodeExec);
  assert.equal(mixed.ok, false);
  assert.match(mixed.failures.join("\n"), /openspec\/changes\/old\/proposal\.md/);
  const plain = await planToBuild(repo("openspec/changes/old/proposal.md", false), nodeExec);
  assert.deepEqual(plain, { ok: true, failures: [] });
});

test("the plan fingerprint keeps leading whitespace, so an indented heading is not the same plan", () => {
  const plain = worktree("## Checks\n\n- **Verified by:** `true`\n");
  const indented = worktree("    ## Checks\n\n- **Verified by:** `true`\n");
  assert.notEqual(planFingerprint(plain), planFingerprint(indented));
  const padded = worktree("\n\n## Checks\n\n- **Verified by:** `true`\n\n\n");
  assert.equal(planFingerprint(padded), planFingerprint(plain));
});

test("the plan fingerprint changes when spaces inside a command change", () => {
  const quoted = (cmd: string) => `## Checks\n\n- **Verified by:** \`${cmd}\`\n`;
  const a = worktree(quoted("test 'a b' = 'a  b'"));
  const b = worktree(quoted("test 'a b' = 'a b'"));
  assert.notEqual(planFingerprint(a), planFingerprint(b));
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
  assert.match(text, /plan\.md:18/);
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
