import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseChange } from "../src/spec.ts";
import { splitChecks } from "./support/scenario-checks.ts";

function change(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "lifecycle-spec-"));
  const caps = Object.fromEntries(
    Object.entries(files)
      .filter(([rel]) => /^specs\/.+\/spec\.md$/.test(rel))
      .map(([rel, text]) => [rel.slice(6, -8), text]),
  );
  const split = splitChecks(caps);
  files = { ...files };
  for (const [cap, text] of Object.entries(split.specs)) files[`specs/${cap}/spec.md`] = text;
  if (split.tasks) files["tasks.md"] = split.tasks;
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

const good = `## ADDED Requirements

### Requirement: Greeting
The system SHALL greet the user.

#### Scenario: Known user
- **WHEN** Ann opens the app
- **THEN** the screen shows "Hello, Ann"
- **Verified by:** \`node --test test/greeting.test.ts\`

#### Scenario: Unknown user
- **WHEN** nobody is signed in
- **THEN** the screen shows "Hello"
`;

test("scenarios are read with their requirement, check command, file and line", () => {
  const dir = change({ "specs/greeting/spec.md": good });
  const { requirements } = parseChange(dir);
  assert.equal(requirements.length, 1);
  assert.equal(requirements[0].name, "Greeting");
  const [known, unknown] = requirements[0].scenarios;
  assert.equal(known.name, "Known user");
  assert.equal(known.verifiedBy, "node --test test/greeting.test.ts");
  assert.equal(known.file, "specs/greeting/spec.md");
  assert.equal(known.line, 6);
  assert.equal(unknown.verifiedBy, undefined);
});

test("a requirement without scenarios is reported as having none", () => {
  const dir = change({
    "specs/a/spec.md":
      "## ADDED Requirements\n\n### Requirement: Orphan\nThe system SHALL exist.\n",
  });
  assert.deepEqual(parseChange(dir).requirements[0].scenarios, []);
});

test("removed requirements are not expected to carry scenarios", () => {
  const dir = change({
    "specs/a/spec.md":
      "## REMOVED Requirements\n\n### Requirement: Old\n**Reason**: gone\n**Migration**: none\n",
  });
  assert.deepEqual(parseChange(dir).requirements, []);
});

test("nested capability folders are found", () => {
  const dir = change({ "specs/identity/auth/spec.md": good });
  assert.equal(parseChange(dir).requirements[0].scenarios[0].file, "specs/identity/auth/spec.md");
});

test("a change with no specs folder has no requirements", () => {
  assert.deepEqual(parseChange(change({ "proposal.md": "x" })).requirements, []);
});
