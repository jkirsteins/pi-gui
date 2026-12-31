import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "jkirsteins/pi-gui";
const CHECKS = ["pnpm check", "lifecycle tests", "openspec validate", "ios lint", "rust check"];
const UPSTREAM = [
  "ci.yml",
  "claude-code-review.yml",
  "claude.yml",
  "desktop-core-trend.yml",
  "release.yml",
  "windows-release-diagnostic.yml",
];

const workflow = () => parse(readFileSync(join(root, ".github/workflows/fork-ci.yml"), "utf8"));
const runsOf = (job) => job.steps.filter((step) => step.run).map((step) => step.run);
const gh = (...args) => {
  const result = spawnSync("gh", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const ghJson = (...args) => JSON.parse(gh(...args));

test("the fork CI workflow runs its checks on pull requests into jk and pushes to jk", () => {
  const { on, jobs, concurrency, defaults } = workflow();
  assert.deepEqual(on, {
    pull_request: { branches: ["jk"] },
    push: { branches: ["jk"], "paths-ignore": ["backlog/**"] },
  });
  assert.deepEqual(concurrency, {
    group: "fork-ci-${{ github.event_name == 'pull_request' && github.ref || github.run_id }}",
    "cancel-in-progress": "${{ github.event_name == 'pull_request' }}",
  });
  for (const [jobId, job] of Object.entries(jobs)) {
    for (const key of ["if", "continue-on-error"]) {
      assert.equal(key in job, false, `${jobId} has ${key}`);
      job.steps.forEach((step, index) => {
        assert.equal(key in step, false, `${jobId} step ${index} has ${key}`);
      });
    }
  }
  assert.deepEqual(Object.keys(jobs), [
    "pnpm-check",
    "lifecycle-tests",
    "openspec-validate",
    "ios-lint",
    "rust-check",
  ]);
  assert.deepEqual(
    Object.values(jobs).map((job) => job.name),
    CHECKS,
  );
  assert.deepEqual(
    Object.values(jobs).map((job) => job["runs-on"]),
    ["ubuntu-latest", "ubuntu-latest", "ubuntu-latest", "ubuntu-24.04", "ubuntu-latest"],
  );
  const version = JSON.parse(
    readFileSync(join(root, "apps/desktop/bundled-tools/package.json"), "utf8"),
  ).dependencies["@fission-ai/openspec"];
  assert.deepEqual(runsOf(jobs["pnpm-check"]), ["pnpm install --frozen-lockfile", "pnpm check"]);
  assert.deepEqual(runsOf(jobs["lifecycle-tests"]), [
    "pnpm install --frozen-lockfile",
    'npx -y node@24 --test "test/**/*.test.ts"',
  ]);
  assert.equal(
    jobs["lifecycle-tests"].steps.find((step) => step.run?.includes("node@24"))[
      "working-directory"
    ],
    "plugins/lifecycle",
  );
  assert.deepEqual(runsOf(jobs["openspec-validate"]), [
    `npx -y @fission-ai/openspec@${version} validate --all --no-interactive`,
  ]);
  assert.deepEqual(runsOf(jobs["ios-lint"]), ["node apps/ios/scripts/ios.mjs lint"]);
  assert.deepEqual(runsOf(jobs["rust-check"]), [
    "pnpm install --frozen-lockfile",
    "pnpm check:rust",
  ]);
  assert.equal(defaults, undefined);
  assert.equal(jobs["rust-check"].defaults, undefined);
  for (const step of jobs["rust-check"].steps) assert.equal(step["working-directory"], undefined);
});

test(
  "the openspec validate job's command fails on a change without a scenario",
  { timeout: 120_000 },
  () => {
    const [run] = runsOf(workflow().jobs["openspec-validate"]);
    const cwd = mkdtempSync(join(tmpdir(), "fork-ci-openspec-"));
    mkdirSync(join(cwd, "openspec/specs"), { recursive: true });
    writeFileSync(join(cwd, "openspec/config.yaml"), "schema: spec-driven\n");
    const change = join(cwd, "openspec/changes/broken");
    mkdirSync(join(change, "specs/greeting"), { recursive: true });
    writeFileSync(
      join(change, "proposal.md"),
      "## Why\n\nThe app should greet the user.\n\n## What Changes\n\n- Add a greeting.\n",
    );
    const spec = join(change, "specs/greeting/spec.md");
    const base =
      "## ADDED Requirements\n\n### Requirement: Greeting\n\nThe system SHALL greet the user.\n";
    writeFileSync(spec, base);
    assert.notEqual(spawnSync("bash", ["-c", run], { cwd }).status, 0);
    writeFileSync(
      spec,
      `${base}\n#### Scenario: Greets\n\n- **WHEN** the user opens the app\n- **THEN** the system greets the user\n`,
    );
    const second = spawnSync("bash", ["-c", run], { cwd, encoding: "utf8" });
    assert.equal(second.status, 0, second.stdout + second.stderr);
  },
);

test("the ios lint job's command fails on badly formatted Swift", { timeout: 900_000 }, () => {
  const folder = mkdtempSync(join(tmpdir(), "fork-ci-ios-"));
  cpSync(join(root, "apps/ios/.swiftlint.yml"), join(folder, ".swiftlint.yml"));
  cpSync(join(root, "apps/ios/.swift-format"), join(folder, ".swift-format"));
  mkdirSync(join(folder, "Pi"));
  mkdirSync(join(folder, "PiUITests"));
  writeFileSync(join(folder, "PiUITests/Good.swift"), "struct Good {}\n");
  const lint = () =>
    spawnSync(process.execPath, ["apps/ios/scripts/ios.mjs", "lint", folder], {
      cwd: root,
      encoding: "utf8",
    });
  writeFileSync(join(folder, "Pi/Bad.swift"), "struct   Bad{let value:Int=1}\n");
  assert.notEqual(lint().status, 0);
  writeFileSync(join(folder, "Pi/Bad.swift"), "struct Bad {\n    let value: Int = 1\n}\n");
  const second = lint();
  assert.equal(second.status, 0, second.stdout + second.stderr);
});

test("this branch's pull request passed the fork CI checks", () => {
  const { headRefOid, statusCheckRollup } = ghJson(
    "pr",
    "view",
    "--json",
    "headRefOid,statusCheckRollup",
  );
  const head = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).stdout.trim();
  assert.equal(headRefOid, head);
  for (const name of CHECKS) {
    const entry = statusCheckRollup.find(
      (item) => item.name === name && item.workflowName === "Fork CI",
    );
    assert.equal(entry?.conclusion, "SUCCESS", name);
  }
});

test("the inherited upstream workflows are disabled on the fork", () => {
  const { workflows } = ghJson("api", `repos/${REPO}/actions/workflows?per_page=100`);
  const state = (file) =>
    workflows.find((entry) => entry.path === `.github/workflows/${file}`)?.state;
  for (const file of UPSTREAM) assert.equal(state(file), "disabled_manually", file);
  assert.equal(state("fork-ci.yml"), "active");
});

test("jk requires every job of its fork CI workflow on an up-to-date branch", () => {
  const listed = ghJson("api", `repos/${REPO}/rulesets`).find(
    (entry) => entry.name === "jk required checks",
  );
  assert.ok(listed, "ruleset jk required checks exists");
  const ruleset = ghJson("api", `repos/${REPO}/rulesets/${listed.id}`);
  assert.equal(ruleset.enforcement, "active");
  assert.equal(ruleset.target, "branch");
  assert.deepEqual(ruleset.conditions.ref_name, { include: ["refs/heads/jk"], exclude: [] });
  assert.deepEqual(ruleset.bypass_actors, [
    { actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" },
  ]);
  const rule = ruleset.rules.find((entry) => entry.type === "required_status_checks");
  assert.ok(rule);
  assert.equal(rule.parameters.strict_required_status_checks_policy, true);
  const onJk = parse(
    gh(
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/${REPO}/contents/.github/workflows/fork-ci.yml?ref=jk`,
    ),
  );
  const names = Object.values(onJk.jobs).map((job) => job.name);
  const checks = [...rule.parameters.required_status_checks].sort((a, b) =>
    a.context.localeCompare(b.context),
  );
  assert.deepEqual(
    checks.map((entry) => entry.context),
    names.sort((a, b) => a.localeCompare(b)),
  );
  for (const entry of checks) assert.equal(entry.integration_id, 15368);
});
