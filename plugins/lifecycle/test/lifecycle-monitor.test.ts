import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { writeState } from "../src/state.ts";
import { splitChecks } from "./support/scenario-checks.ts";
import { harness, PASS } from "./support/harness.ts";

const SPEC = `## ADDED Requirements

### Requirement: Greeting

The system SHALL greet.

#### Scenario: Known user

- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`true\`
`;
const PROPOSAL = "## Why\n\nGreeting.\n\n## What Changes\n\n- Greets.\n";
const LEGACY = "## REMOVED Requirements\n\n### Requirement: Legacy\n**Reason**: old.\n";

test("set_stage monitor refuses specs that differ from the approved ones, also after archiving", async () => {
  const h = harness({
    pushed: true,
    ready: true,
    state: { stage: "design", taskName: "Monitor", change: "x" },
    files: {
      "openspec/changes/x/proposal.md": PROPOSAL,
      "openspec/changes/x/specs/a/spec.md": SPEC,
    },
    gate: () => PASS,
    confirm: () => true,
  });
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
      cwd: h.root,
      stdio: "pipe",
    });
  const publish = (message: string) => {
    git("add", "-A");
    git("commit", "-q", "-m", message);
    git("push", "-q");
  };
  const put = (rel: string, text: string) => {
    const spec = /^(.*)\/specs\/([^/]+)\/spec\.md$/.exec(rel);
    if (spec && text.includes("Verified by")) {
      const split = splitChecks({ [spec[2]!]: text });
      text = split.specs[spec[2]!]!;
      put(`${spec[1]}/tasks.md`, split.tasks);
    }
    mkdirSync(dirname(join(h.root, rel)), { recursive: true });
    writeFileSync(join(h.root, rel), text);
  };
  const specPath = "openspec/changes/x/specs/a/spec.md";

  assert.match(await h.call("set_stage", { stage: "build" }), /Stage is now build/);
  writeState(h.root, { ...h.state()!, stage: "review" });
  put(".pi-gui/bundled-plugins/lifecycle/review-log.md", "- [x] BLOCKING: done\n");
  publish("work");

  put(specPath, SPEC.replace("says hello", "says goodbye"));
  publish("reword");
  const reworded = await h.call("set_stage", { stage: "monitor", summary: "Done." });
  assert.match(reworded, /amend_contract/);
  assert.equal(h.state()!.stage, "review");

  put(specPath, SPEC);
  put("openspec/changes/x/specs/legacy/spec.md", LEGACY);
  publish("legacy");
  const legacy = await h.call("set_stage", { stage: "monitor", summary: "Done." });
  assert.match(legacy, /amend_contract/);
  assert.equal(h.state()!.stage, "review");
  rmSync(join(h.root, "openspec/changes/x/specs/legacy"), { recursive: true });
  publish("no legacy");

  const proposal = readFileSync(join(h.root, "openspec/changes/x/proposal.md"), "utf8");
  const design = readFileSync(join(h.root, "openspec/changes/x/design.md"), "utf8");
  git("rm", "-r", "-q", "openspec/changes/x");
  publish("gone");
  const gone = await h.call("set_stage", { stage: "monitor", summary: "Done." });
  assert.match(gone, /was not found/);
  assert.equal(h.state()!.stage, "review");

  const archived = "openspec/changes/archive/2026-01-01-x/specs/a/spec.md";
  put("openspec/changes/archive/2026-01-01-x/proposal.md", proposal);
  put("openspec/changes/archive/2026-01-01-x/design.md", design);
  put(archived, SPEC.replace("says hello", "says goodbye"));
  publish("archived with a change");
  const archivedChanged = await h.call("set_stage", { stage: "monitor", summary: "Done." });
  assert.match(archivedChanged, /amend_contract/);
  assert.equal(h.state()!.stage, "review");

  put(archived, SPEC);
  publish("archived");
  await h.call("set_stage", { stage: "monitor", summary: "Done." });
  assert.equal(h.state()!.stage, "monitor");
});
