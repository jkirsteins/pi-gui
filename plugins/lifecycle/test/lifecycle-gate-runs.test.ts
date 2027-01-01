import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { harness, PASS } from "./support/harness.ts";

const PROPOSAL = "## Why\n\nGreeting.\n\n## What Changes\n\n- Greets.\n";
const spec = (first: string, second: string) => `## ADDED Requirements

### Requirement: Greeting

The system SHALL greet.

#### Scenario: Known user

- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`${first}\`

#### Scenario: Unknown user

- **WHEN** Bob opens the app
- **THEN** it says welcome
- **Verified by:** \`${second}\`
`;

function task(first: string, second: string, stage: "design" | "build", extra = {}) {
  return harness({
    pushed: true,
    state: { stage, taskName: "Runs", change: "x" },
    files: {
      "openspec/changes/x/proposal.md": PROPOSAL,
      "openspec/changes/x/specs/a/spec.md": spec(first, second),
    },
    gate: () => PASS,
    confirm: () => true,
    ...extra,
  });
}

function publish(root: string) {
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
      cwd: root,
      stdio: "pipe",
    });
  git("add", "-A");
  git("commit", "-q", "-m", "work");
  git("push", "-q");
}

const running = (marker: string) =>
  spawnSync("pgrep", ["-f", `sleep ${marker}`], { encoding: "utf8" }).stdout.trim() !== "";
const until = async (ok: () => boolean) => {
  const end = Date.now() + 15_000;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 50));
  }
};

test("set_stage and check_gate report each gate step as it starts", async () => {
  const marks = mkdtempSync(join(tmpdir(), "gate-marks-"));
  const one = `touch ${JSON.stringify(join(marks, "one"))}`;
  const two = `touch ${JSON.stringify(join(marks, "two"))}`;
  const h = task(one, two, "design");
  const seen = () => ["one", "two"].filter((f) => existsSync(join(marks, f))).join(",");
  const reset = () => {
    for (const f of ["one", "two"]) rmSync(join(marks, f), { force: true });
  };
  const texts = (updates: string[]) => ({
    onUpdate: (u: { content: { text: string }[] }) =>
      updates.push(`${u.content[0].text} | ${seen()} | prompts=${h.prompts.length}`),
  });

  reset();
  const design: string[] = [];
  assert.match(
    await h.call("set_stage", { stage: "build" }, undefined, texts(design)),
    /Stage is now build/,
  );
  assert.deepEqual(design, ["Independent design check |  | prompts=0"]);

  reset();
  const checked: string[] = [];
  await h.call("check_gate", { stage: "pr" }, undefined, texts(checked));
  const checks = [`Check 1 of 2: ${one} |  | prompts=1`, `Check 2 of 2: ${two} | one | prompts=1`];
  assert.deepEqual(checked, checks);

  publish(h.root);
  reset();
  const pr: string[] = [];
  assert.match(await h.call("set_stage", { stage: "pr" }, undefined, texts(pr)), /Stage is now pr/);
  assert.deepEqual(pr, [...checks, "Independent scope check | one,two | prompts=1"]);
});

test("a gate call uses the role table's gate model and effort", async () => {
  const h = task("true", "true", "design");
  assert.match(await h.call("set_stage", { stage: "build" }), /Stage is now build/);
  assert.deepEqual(h.gateCalls, [
    { model: { provider: "anthropic", id: "claude-sonnet-5-6" }, reasoning: "low" },
  ]);
});

test("a gate without the sign-in fails and says so", async () => {
  const entry = { type: "custom", customType: "pi-gui-billing", data: { billing: "plan" } };
  const h = task("true", "true", "design", { noAuth: true, entries: [entry] });
  const result = await h.call("set_stage", { stage: "build" });
  assert.match(
    result,
    /This thread bills to your Claude Pro\/Max plan, but you are not signed in to it\. Sign in under Settings > Providers\./,
  );
  assert.equal(h.state()?.stage, "design");
  assert.deepEqual(h.gateCalls, []);
});

test("stop ends a gate run, keeps the stage and leaves no process", async () => {
  const a = `61.${process.pid}`;
  const b = `62.${process.pid}`;
  const commands = [`sleep ${a} & sleep ${a}`, `sleep ${b} & sleep ${b}`] as const;
  const h = task(commands[0], commands[1], "build");
  const before = JSON.stringify(h.state());
  const stopDuringCheck = async (name: "check_gate" | "set_stage") => {
    const controller = new AbortController();
    const reply = h.call(name, { stage: "pr" }, undefined, { signal: controller.signal });
    await until(() => running(a));
    const aborted = Date.now();
    controller.abort();
    const text = await reply;
    assert.ok(Date.now() - aborted < 5000, `${name} took ${Date.now() - aborted} ms`);
    assert.match(text, /stopped/);
    if (name === "set_stage") assert.match(text, /Stage stays build/);
    assert.equal(JSON.stringify(h.state()), before);
    assert.equal(running(a), false, "first command left a process");
    assert.equal(running(b), false, "second command ran");
  };
  try {
    await stopDuringCheck("check_gate");
    publish(h.root);
    await stopDuringCheck("set_stage");
  } finally {
    spawnSync("pkill", ["-9", "-f", `sleep 6[12]\\.${process.pid}`]);
  }

  const stopDuringAgent = async (stage: "design" | "build", target: "build" | "pr") => {
    const hang = task("true", "true", stage, { gateHang: true });
    if (stage === "build") publish(hang.root);
    const was = JSON.stringify(hang.state());
    const controller = new AbortController();
    const reply = hang.call("set_stage", { stage: target }, undefined, {
      signal: controller.signal,
    });
    await until(() => hang.gateSignals.length === 1);
    const aborted = Date.now();
    controller.abort();
    const text = await reply;
    assert.ok(Date.now() - aborted < 5000);
    assert.match(text, /stopped/);
    assert.match(text, new RegExp(`Stage stays ${stage}`));
    assert.equal(JSON.stringify(hang.state()), was);
    assert.equal(hang.gateSignals[0].aborted, true);
  };
  await stopDuringAgent("design", "build");
  await stopDuringAgent("build", "pr");
});
