import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { nodeExec, type Exec, type ExecResult } from "../src/exec.ts";
import { readLedger } from "../src/ledger.ts";
import { parseChange } from "../src/spec.ts";
import { approvedCopyDir, saveApprovedCopy } from "../src/design-changes.ts";
import { keepOutOfGit } from "../src/state.ts";
import { splitChecks } from "./support/scenario-checks.ts";
import {
  buildToPr,
  changeDir,
  designToBuild,
  SIZE_NOTE_THRESHOLD,
  merged,
  monitorEntry,
  pushedState,
  reviewClear,
  reviewEntry,
  runChecks,
  folderFingerprint,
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

function worktree(spec?: string, tasks?: string): string {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-gate-"));
  if (spec !== undefined) {
    mkdirSync(join(root, "openspec/changes/c1/specs/a"), { recursive: true });
    if (tasks === undefined) {
      const split = splitChecks({ a: spec });
      spec = split.specs.a!;
      tasks = split.tasks;
    }
    if (tasks) writeFileSync(join(root, "openspec/changes/c1/tasks.md"), tasks);
    writeFileSync(join(root, "openspec/changes/c1/specs/a/spec.md"), spec);
    writeFileSync(join(root, "openspec/changes/c1/design.md"), "## Review bar\n\nLogic only.\n");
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
const twoSpec = splitChecks({ a: twoChecks }).specs.a!;
const pushed = {
  "git status": { stdout: "" },
  "git rev-parse --abbrev-ref": { stdout: "origin/pi/x\n" },
  "git rev-list": { stdout: "0\n" },
  "gh pr view": { stdout: '{"number":7,"state":"OPEN","isDraft":true}' },
};

test("design passes when the spec validates and tasks.md maps every scenario once", async () => {
  assert.deepEqual(await designToBuild(worktree(twoChecks), "c1", fake({})), {
    ok: true,
    failures: [],
  });
});

test("design fails on a missing, a duplicate and an orphan scenario check, naming file and line", async () => {
  const spec = `## ADDED Requirements

### Requirement: A
The system SHALL a.

#### Scenario: one
- **WHEN** x
- **THEN** y
- **Verified by:** \`npm test -- one\`

#### Scenario: two
- **WHEN** x
- **THEN** z

#### Scenario: three
- **WHEN** x
- **THEN** z
`;
  const tasks = [
    "## Scenario checks",
    "",
    "### a",
    "",
    "#### A",
    "",
    "- two: `npm test -- two`",
    "  (about 1 s)",
    "- two: `npm test -- two b`",
    "  (about 1 s)",
    "- three: `npm test -- three`",
    "  (about 1 s)",
    "- gone: `npm test -- gone`",
    "  (about 1 s)",
    "",
  ].join("\n");
  const r = await designToBuild(worktree(spec, tasks), "c1", fake({}));
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 3);
  assert.ok(r.failures.some((f) => /specs\/a\/spec\.md:6\b/.test(f) && f.includes('"one"')));
  assert.ok(r.failures.some((f) => /tasks\.md:9\b/.test(f) && f.includes('"two"')));
  assert.ok(r.failures.some((f) => /tasks\.md:13\b/.test(f) && f.includes('"gone"')));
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

test("a check killed by its timeout fails and says it timed out", async () => {
  const exec = fake({
    ...pushed,
    "bash -lc npm test -- two": { code: 124, stdout: "", stderr: "", killed: "timeout" },
  });
  const r = await buildToPr(worktree(twoChecks), "c1", exec);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /Scenario "two" fails/);
  assert.match(r.failures.join("\n"), /timed out after 30 minutes/);
});

test("a check that times out counts as failed and a scenario without a check does not", async () => {
  const root = worktree(twoChecks);
  const [one] = parseChange(changeDir(root, "c1")).requirements.flatMap((r) => r.scenarios);
  const cases = [
    [one!, { code: 124, stdout: "", stderr: "", killed: "timeout" }, 1, /timed out/],
    [one!, { code: 0, stdout: "", stderr: "", killed: "timeout" }, 1, /timed out/],
    [{ ...one!, verifiedBy: undefined }, { code: 0, stdout: "", stderr: "" }, 0, /has no check/],
  ] as const;
  for (const [scenario, result, calls, shown] of cases) {
    let failed = 0;
    const exec: Exec = async (cmd) =>
      cmd === "bash" ? result : { code: 1, stdout: "", stderr: "" };
    const failures = await runChecks(root, [scenario], exec, { onCheckFailed: () => failed++ });
    assert.match(failures.join("\n"), shown);
    assert.equal(failed, calls, String(shown));
  }
});

test("a stopped check runs no git command after it", async () => {
  const root = worktree(twoChecks);
  const controller = new AbortController();
  const calls: string[] = [];
  const inner = fake({ ...pushed, "git rev-parse HEAD": { stdout: "abc123\n" } }, calls);
  const exec: Exec = async (cmd, args, options) => {
    const line = [cmd, ...args].join(" ");
    if (line.startsWith("bash -lc npm test -- one")) {
      calls.push(line);
      controller.abort();
      return { code: 130, stdout: "", stderr: "", killed: "abort" };
    }
    return inner(cmd, args, options);
  };
  const scenarios = parseChange(changeDir(root, "c1")).requirements.flatMap((r) => r.scenarios);
  const failures = await runChecks(root, scenarios, exec, { signal: controller.signal });
  const at = calls.findIndex((c) => c.startsWith("bash -lc npm test -- one"));
  assert.ok(at >= 0);
  assert.deepEqual(
    calls.slice(at + 1).filter((c) => c.startsWith("git")),
    [],
  );
  assert.match(failures.join("\n"), /was stopped/);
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
  mkdirSync(join(root, ".pi-gui/bundled-plugins/lifecycle"), { recursive: true });
  writeFileSync(
    join(root, ".pi-gui/bundled-plugins/lifecycle/review-log.md"),
    "- [x] BLOCKING: fixed thing\n- [ ] NOTE: style\n",
  );
  assert.equal(reviewClear(root).ok, true);
  writeFileSync(
    join(root, ".pi-gui/bundled-plugins/lifecycle/review-log.md"),
    "- [ ] BLOCKING: breaks scenario two\n",
  );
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

test("build fails when a mapped check command changed after the design was approved", async () => {
  const root = worktree(twoChecks);
  const approved = specFingerprint(root, "c1");
  assert.equal((await buildToPr(root, "c1", fake(pushed), approved)).ok, true);
  const tasks = join(root, "openspec/changes/c1/tasks.md");
  writeFileSync(tasks, readFileSync(tasks, "utf8").replace("npm test -- two", "true"));
  assert.notEqual(specFingerprint(root, "c1"), approved);
  const r = await buildToPr(root, "c1", fake(pushed), approved);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /specs changed after the design was approved/);

  const head = "## Scenario checks\n\n### a\n\n#### A\n\n- one: `npm test -- one`\n\n";
  const tasksA = `${head}- two: \`npm test -- two\`\n\n    - two: \`true\`\n`;
  const tasksB = `${head}    - two: \`npm test -- two\`\n\n- two: \`true\`\n`;
  const root2 = worktree(twoSpec, tasksA);
  const approved2 = specFingerprint(root2, "c1");
  writeFileSync(join(root2, "openspec/changes/c1/tasks.md"), tasksB);
  assert.notEqual(specFingerprint(root2, "c1"), approved2);
  const r2 = await buildToPr(root2, "c1", fake(pushed), approved2);
  assert.equal(r2.ok, false);
  assert.match(r2.failures.join("\n"), /specs changed after the design was approved/);
});

test("the spec fingerprint ignores tasks.md outside its scenario checks", () => {
  const checks =
    "## Scenario checks\n\n### a\n\n#### A\n\n- one: `npm test -- one`\n- two: `npm test -- two`\n";
  const root = worktree(twoSpec, `## 1. Build\n\n- [ ] 1.1 Do it\n\n${checks}`);
  const before = specFingerprint(root, "c1");
  const tasks = join(root, "openspec/changes/c1/tasks.md");
  writeFileSync(
    tasks,
    `## 1. Build\n\n- [x] 1.1 Do it\n- [ ] 1.2 More\n\n${checks}\n## Review fix round 1\n\n- [ ] 1.1 Fix it\n\n- one: \`true\`\n`,
  );
  assert.equal(specFingerprint(root, "c1"), before);
  writeFileSync(tasks, readFileSync(tasks, "utf8").replace("npm test -- one", "true"));
  assert.notEqual(specFingerprint(root, "c1"), before);
});

test("the spec fingerprint ignores whitespace and blank lines", async () => {
  const root = worktree(twoChecks);
  const approved = specFingerprint(root, "c1");
  const formatted = twoSpec
    .replace(/^(#+ .*)$/gm, "$1\n")
    .replace("- **WHEN** x", "- **WHEN**   x   ")
    .replace("The system SHALL a.", "The system\nSHALL a.");
  assert.notEqual(formatted, twoSpec);
  writeFileSync(join(root, "openspec/changes/c1/specs/a/spec.md"), formatted);
  assert.equal(specFingerprint(root, "c1"), approved);
  assert.equal((await buildToPr(root, "c1", fake(pushed), approved)).ok, true);
});

test("the spec fingerprint changes when a scenario's wording changes", async () => {
  const root = worktree(twoChecks);
  const approved = specFingerprint(root, "c1");
  writeFileSync(
    join(root, "openspec/changes/c1/specs/a/spec.md"),
    twoSpec.replace("- **THEN** z", "- **THEN** w"),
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
    mkdirSync(join(root, ".pi-gui/bundled-plugins/lifecycle"), { recursive: true });
    writeFileSync(join(root, ".pi-gui/bundled-plugins/lifecycle/review-log.md"), `${line}\n`);
    assert.equal(reviewClear(root).ok, false, line);
  }
});

test("closed blocking findings and notes do not block", () => {
  const root = worktree();
  mkdirSync(join(root, ".pi-gui/bundled-plugins/lifecycle"), { recursive: true });
  writeFileSync(
    join(root, ".pi-gui/bundled-plugins/lifecycle/review-log.md"),
    "- [x] **BLOCKING**: fixed\n- [X] BLOCKING: fixed too\n- [ ] NOTE: mentions a blocking call in prose\n",
  );
  assert.equal(reviewClear(root).ok, true);
});

const prJson = (extra: string) => ({
  "gh pr view": { stdout: `{"number":7,"state":"OPEN"${extra}}` },
});

function clearReviewRoot(): string {
  const root = worktree();
  mkdirSync(join(root, ".pi-gui/bundled-plugins/lifecycle"), { recursive: true });
  writeFileSync(
    join(root, ".pi-gui/bundled-plugins/lifecycle/review-log.md"),
    "- [x] BLOCKING: done\n",
  );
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

function manyScenarios(n: number): string {
  const body = Array.from(
    { length: n },
    (_, i) =>
      `#### Scenario: s${i}\n- **WHEN** x\n- **THEN** y\n- **Verified by:** \`npm test -- s${i}\`\n`,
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
  writeFileSync(
    join(above, "openspec/changes/c1/design.md"),
    "## Review bar\n\nLogic only.\n\n## Size\nOne change.\n",
  );
  assert.equal((await designToBuild(above, "c1", fake({}))).ok, true);
  const at = worktree(manyScenarios(SIZE_NOTE_THRESHOLD));
  assert.equal((await designToBuild(at, "c1", fake({}))).ok, true);
});

test("design fails without a review bar and passes with one", async () => {
  const root = worktree(twoChecks);
  const d = join(root, "openspec/changes/c1/design.md");
  for (const state of [
    undefined,
    "## Decisions\n\nUse a map.\n",
    "## Review bar\n## Decisions\n\nUse a map.\n",
    "## Decisions\n\nExample:\n\n```md\n## Review bar\n\nLogic only.\n```\n",
  ]) {
    if (state === undefined) rmSync(d);
    else writeFileSync(d, state);
    const r = await designToBuild(root, "c1", fake({}));
    assert.equal(r.ok, false);
    assert.equal(r.failures.length, 1);
    assert.ok(r.failures[0].includes("design.md") && r.failures[0].includes("## Review bar"));
  }
  writeFileSync(d, "## review bar \nLogic only.\n");
  assert.deepEqual(await designToBuild(root, "c1", fake({})), { ok: true, failures: [] });
  rmSync(d);
  assert.equal((await designToBuild(root, "c1", fake({}), { reviewBar: false })).ok, true);
});

test("the fingerprint covers the review bar and nothing else in design.md", async () => {
  const root = worktree(twoChecks);
  rmSync(join(root, "openspec/changes/c1/tasks.md"));
  const d = join(root, "openspec/changes/c1/design.md");
  writeFileSync(
    d,
    "## Review bar\n\nLogic only.\nRendering is not verified.\n\n## Decisions\n\nUse a map.\n",
  );
  const fp = specFingerprint(root, "c1");
  writeFileSync(
    d,
    "## Review bar\nLogic   only. Rendering\nis not verified.\n\n## Decisions\n\nUse a list.\n",
  );
  assert.equal(specFingerprint(root, "c1"), fp);
  writeFileSync(d, "## Review bar\n\nLogic and rendering.\n\n## Decisions\n\nUse a list.\n");
  assert.notEqual(specFingerprint(root, "c1"), fp);
  const r = await buildToPr(root, "c1", fake(pushed), fp);
  assert.equal(r.ok, false);
  assert.match(r.failures.join("\n"), /specs changed after the design was approved/);
  const expected = createHash("sha256")
    .update(`specs/a/spec.md\n${twoSpec.replace(/\s+/g, " ").trim()}\n`)
    .digest("hex");
  rmSync(d);
  assert.equal(specFingerprint(root, "c1"), expected);
  writeFileSync(d, "## Decisions\n\nUse a map.\n");
  assert.equal(specFingerprint(root, "c1"), expected);
  writeFileSync(d, "## Review bar\n\nLogic only.\n\n  ## Decisions\n\nUse a map.\n");
  const indented = specFingerprint(root, "c1");
  writeFileSync(d, "## Review bar\n\nLogic only.\n\n  ## Decisions\n\nUse a list.\n");
  assert.equal(specFingerprint(root, "c1"), indented);
  writeFileSync(d, "## Review bar\n    ## Literal sample\n    x\n\nLogic only.\n");
  saveApprovedCopy(root, "c1");
  assert.equal(folderFingerprint(approvedCopyDir(root, "c1")), specFingerprint(root, "c1"));
  writeFileSync(d, "## Review bar\n\n## Decisions\n\nUse a map.\n");
  assert.equal(specFingerprint(root, "c1"), expected);
});

const gitIn = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    stdio: "pipe",
    encoding: "utf8",
  }).trim();

const oneScenario = (...checks: string[]) =>
  `## ADDED Requirements\n\n### Requirement: A\nThe system SHALL a.\n\n${checks
    .map(
      (check, i) =>
        `#### Scenario: ${i === 0 ? "still holds" : `other ${i}`}\n- **WHEN** x\n- **THEN** y\n- **Verified by:** \`${check}\`\n`,
    )
    .join("\n")}`;

/** A pushed git repository with a bare remote, whose fake `gh` reports an open pull request. */
function gitTask() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-ledger-")));
  const remote = `${root}-origin`;
  gitIn(root, "init", "-q", "-b", "main");
  gitIn(root, "init", "-q", "--bare", remote);
  gitIn(root, "remote", "add", "origin", remote);
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "a.ts"), "ok\n");
  gitIn(root, "add", "-A");
  gitIn(root, "commit", "-q", "-m", "a");
  gitIn(root, "push", "-q", "-u", "origin", "HEAD");
  keepOutOfGit(root);
  mkdirSync(join(root, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  writeFileSync(
    join(root, ".pi-gui", "bundled-plugins", "lifecycle", "review-log.md"),
    "- [x] BLOCKING: done\n",
  );
  const pr = { draft: true };
  const runs: string[] = [];
  const exec: Exec = async (cmd, args, options) => {
    if (cmd === "gh")
      return {
        code: 0,
        stdout: JSON.stringify({ number: 7, state: "OPEN", isDraft: pr.draft }),
        stderr: "",
      };
    if (cmd === "bash") runs.push(args[1] ?? "");
    return nodeExec(cmd, args, options);
  };
  const write = (rel: string, text: string) => {
    const spec = /^(openspec\/changes\/[^/]+)\/specs\/([^/]+)\/spec\.md$/.exec(rel);
    if (spec) {
      const split = splitChecks({ [spec[2]!]: text });
      text = split.specs[spec[2]!]!;
      if (split.tasks) {
        mkdirSync(join(root, spec[1]!), { recursive: true });
        writeFileSync(join(root, spec[1]!, "tasks.md"), split.tasks);
      }
    }
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  const commit = (message: string) => {
    gitIn(root, "add", "-A");
    gitIn(root, "commit", "-q", "-m", message);
    gitIn(root, "push", "-q");
  };
  return { root, exec, runs, pr, write, commit };
}

test("a check that passed on the same tree is not run again by the pr or monitor gate", async () => {
  const t = gitTask();
  t.write("openspec/changes/x/specs/a/spec.md", oneScenario("grep -q ok src/a.ts"));
  t.commit("spec");
  assert.equal((await buildToPr(t.root, "x", t.exec)).ok, true);
  assert.equal((await buildToPr(t.root, "x", t.exec)).ok, true);
  t.pr.draft = false;
  assert.deepEqual(await monitorEntry(t.root, t.exec, { change: "x" }), { ok: true, failures: [] });
  gitIn(t.root, "mv", "openspec/changes/x", "openspec/changes/x-moved");
  mkdirSync(join(t.root, "openspec/changes/archive"), { recursive: true });
  gitIn(t.root, "mv", "openspec/changes/x-moved", "openspec/changes/archive/2026-01-01-x");
  t.commit("archive");
  assert.deepEqual(await monitorEntry(t.root, t.exec, { change: "x" }), { ok: true, failures: [] });
  assert.deepEqual(t.runs, ["grep -q ok src/a.ts"]);
});

test("monitor runs the mapped check of an archived change when the code changed", async () => {
  const t = gitTask();
  t.write("openspec/changes/x/specs/a/spec.md", oneScenario("grep -q ok src/a.ts"));
  t.commit("spec");
  gitIn(t.root, "mv", "openspec/changes/x", "openspec/changes/x-moved");
  mkdirSync(join(t.root, "openspec/changes/archive"), { recursive: true });
  gitIn(t.root, "mv", "openspec/changes/x-moved", "openspec/changes/archive/2026-01-01-x");
  t.commit("archive");
  t.write("src/a.ts", "ok again\n");
  t.commit("code");
  t.pr.draft = false;
  assert.deepEqual(await monitorEntry(t.root, t.exec, { change: "x" }), { ok: true, failures: [] });
  assert.deepEqual(t.runs, ["grep -q ok src/a.ts"]);
  t.write("src/a.ts", "bad\n");
  t.commit("break");
  const broken = await monitorEntry(t.root, t.exec, { change: "x" });
  assert.equal(broken.ok, false);
  assert.equal(broken.failures.length, 1);
  assert.match(broken.failures[0]!, /Scenario "still holds" fails/);
});

test("check runs are recorded with their tree only when the worktree is clean", async () => {
  const t = gitTask();
  gitIn(t.root, "config", "status.showUntrackedFiles", "no");
  t.write("openspec/changes/x/specs/a/spec.md", oneScenario("true", "exit 3"));
  t.commit("spec");
  const scenarios = parseChange(join(t.root, "openspec/changes/x")).requirements.flatMap(
    (r) => r.scenarios,
  );
  const tree = gitIn(t.root, "rev-parse", "HEAD^{tree}");
  const failures = await runChecks(t.root, scenarios, t.exec);
  assert.equal(failures.length, 1);
  assert.deepEqual(
    readLedger(t.root).map(({ at, ...run }) => (typeof at === "number" ? run : { ...run, at })),
    [
      { command: "true", exitCode: 0, tree },
      { command: "exit 3", exitCode: 3, tree },
    ],
  );
  const recorded = readLedger(t.root);
  writeFileSync(join(t.root, "junk.txt"), "x\n");
  await runChecks(t.root, scenarios.slice(0, 1), t.exec);
  assert.deepEqual(t.runs, ["true", "exit 3", "true"]);
  assert.deepEqual(readLedger(t.root), recorded);
  rmSync(join(t.root, "junk.txt"));
  const late = [{ ...scenarios[0]!, verifiedBy: "touch late.txt" }];
  await runChecks(t.root, late, t.exec);
  assert.deepEqual(readLedger(t.root), recorded);
});

test("monitor runs every check again after the code changed", async () => {
  const t = gitTask();
  t.write(
    "openspec/changes/x/specs/a/spec.md",
    oneScenario("grep -q ok src/a.ts", "grep -q ok src/a.ts", "test -f src/a.ts"),
  );
  t.commit("spec");
  assert.equal((await buildToPr(t.root, "x", t.exec)).ok, true);
  t.runs.length = 0;
  t.write("src/a.ts", "ok again\n");
  t.commit("fix");
  t.pr.draft = false;
  assert.deepEqual(await monitorEntry(t.root, t.exec, { change: "x" }), { ok: true, failures: [] });
  assert.deepEqual(t.runs, ["grep -q ok src/a.ts", "test -f src/a.ts"]);
  const tree = gitIn(t.root, "rev-parse", "HEAD^{tree}");
  const latest = readLedger(t.root).filter((r) => r.tree === tree);
  assert.deepEqual(
    latest.map((r) => [r.command, r.exitCode]),
    [
      ["grep -q ok src/a.ts", 0],
      ["test -f src/a.ts", 0],
    ],
  );
});

test("monitor refuses when an unchanged scenario's check now fails", async () => {
  const t = gitTask();
  t.write("openspec/changes/x/specs/a/spec.md", oneScenario("grep -q ok src/a.ts"));
  t.commit("spec");
  assert.equal((await buildToPr(t.root, "x", t.exec)).ok, true);
  t.write("src/a.ts", "bad\n");
  t.commit("fix");
  t.pr.draft = false;
  const gate = await monitorEntry(t.root, t.exec, { change: "x" });
  assert.equal(gate.ok, false);
  assert.match(gate.failures.join("\n"), /still holds/);
  assert.match(gate.failures.join("\n"), /grep -q ok src\/a\.ts/);
});

/** A clean one-commit repository and one scenario whose check touches a marker outside it and fails. */
function waiverRace() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "gates-waive-")));
  gitIn(root, "init", "-q", "-b", "main");
  writeFileSync(join(root, "a.txt"), "x\n");
  gitIn(root, "add", "-A");
  gitIn(root, "commit", "-q", "-m", "i");
  keepOutOfGit(root);
  const marker = join(realpathSync(mkdtempSync(join(tmpdir(), "gates-waive-mark-"))), "ran");
  const scenarios = [
    {
      requirement: "R",
      name: "S",
      verifiedBy: `touch ${JSON.stringify(marker)}; exit 1`,
      file: "spec.md",
      line: 1,
    },
  ];
  return { root, marker, scenarios };
}

test("a waiver recorded while the code state is read starts no check", async () => {
  const t = waiverRace();
  let waived = false;
  const exec: Exec = (cmd, args, options) => {
    if (cmd === "git" && args[0] === "status") waived = true;
    return nodeExec(cmd, args, options);
  };
  const failures = await runChecks(t.root, t.scenarios, exec, { waived: () => waived });
  assert.deepEqual(failures, []);
  assert.equal(existsSync(t.marker), false);
  assert.deepEqual(readLedger(t.root), []);
});

test("a waiver recorded after a check ends publishes no result", async () => {
  const t = waiverRace();
  let waived = false;
  let statuses = 0;
  const exec: Exec = (cmd, args, options) => {
    if (cmd === "git" && args[0] === "status" && ++statuses === 2) waived = true;
    return nodeExec(cmd, args, options);
  };
  const failures = await runChecks(t.root, t.scenarios, exec, { waived: () => waived });
  assert.deepEqual(failures, []);
  assert.equal(existsSync(t.marker), true);
  assert.deepEqual(readLedger(t.root), []);
});

test("a waiver recorded while a check runs kills the check's process group even when bash exits first", async () => {
  const t = waiverRace();
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "gates-waive-pg-")));
  const pidFile = join(tmp, "pid");
  const release = join(tmp, "release");
  const scenarios = [
    {
      ...t.scenarios[0]!,
      verifiedBy: `sleep 300 >/dev/null 2>&1 </dev/null & echo $! > ${pidFile}; while [ ! -f ${release} ]; do sleep 0.05; done; exit 0`,
    },
  ];
  let waived = false;
  let pid = 0;
  try {
    const done = runChecks(t.root, scenarios, nodeExec, { waived: () => waived });
    const end = Date.now() + 5000;
    while (!pid) {
      if (Date.now() > end) throw new Error("the check never wrote its pid");
      await new Promise((resolve) => setTimeout(resolve, 20));
      const n = existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8").trim()) : 0;
      if (Number.isInteger(n) && n > 0) pid = n;
    }
    waived = true;
    writeFileSync(release, "");
    assert.deepEqual(await done, []);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.throws(() => process.kill(pid, 0));
  } finally {
    if (pid) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // already gone
      }
    }
  }
});

test("design fails for each scenario check without a valid duration", async () => {
  const scenario = (name: string, takes: string) =>
    `#### Scenario: ${name}\n- **WHEN** x\n- **THEN** y\n- **Verified by:** \`npm test -- ${name}\`\n- **Takes:** ${takes}\n\n`;
  const spec = `## ADDED Requirements\n\n### Requirement: A\nThe system SHALL a.\n\n${scenario("fast", "about 3 s")}${scenario("slow", "about 2 min, expensive: runs a device matrix")}${scenario("vague", "quickly")}${scenario("blank", "none")}`;
  const root = worktree(spec);
  const r = await designToBuild(root, "c1", fake({}));
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 2);
  const tasks = readFileSync(join(root, "openspec/changes/c1/tasks.md"), "utf8").split("\n");
  const lineOf = (name: string) => tasks.findIndex((l) => l.startsWith(`- ${name}:`)) + 1;
  for (const name of ["vague", "blank"]) {
    const f = r.failures.find((x) => x.includes(`scenario "${name}"`));
    assert.ok(f, name);
    assert.ok(f.includes(`tasks.md:${lineOf(name)} `), f);
    assert.ok(f.includes("(about <number> s|min|h)"));
  }
  assert.ok(r.failures.every((f) => !/has no check/.test(f)));
  assert.deepEqual(
    await designToBuild(root, "c1", fake({}), { reviewBar: false, durations: false }),
    { ok: true, failures: [] },
  );
});

const REASON = "## No specs\n\nOnly the README changes.\n";

function noSpecs(proposal = REASON): string {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-gate-"));
  const dir = join(root, "openspec/changes/c1");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, ".openspec.yaml"), "schema: spec-driven\nskip_specs: true # one-off\n");
  writeFileSync(join(dir, "proposal.md"), proposal);
  writeFileSync(join(dir, "design.md"), "## Review bar\n\nNo scenario checks.\n");
  return root;
}

test("design passes for a change marked as having no specs that says why", async () => {
  assert.deepEqual(await designToBuild(noSpecs(), "c1", fake({})), { ok: true, failures: [] });
});

test("design fails for a change marked as having no specs that does not say why", async () => {
  for (const proposal of ["## Why\n\nDocs.\n", "## No specs\n\n---\n\n## Impact\n\nDocs.\n"]) {
    const r = await designToBuild(noSpecs(proposal), "c1", fake({}));
    assert.equal(r.ok, false, proposal);
    assert.equal(r.failures.length, 1);
    assert.match(r.failures[0]!, /## No specs.*proposal\.md/);
  }
});

test("build passes for a pushed change marked as having no specs", async () => {
  assert.deepEqual(await buildToPr(noSpecs(), "c1", fake(pushed)), { ok: true, failures: [] });
});
