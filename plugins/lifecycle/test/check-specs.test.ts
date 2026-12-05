import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../bin/check-specs.mjs", import.meta.url));

/** Builds a fixture repository whose main spec has the given scenarios (check undefined = none). */
function fixture(scenarios: Array<[string, string | undefined]>): string {
  const root = mkdtempSync(join(tmpdir(), "check-specs-"));
  const dir = join(root, "openspec", "specs", "demo");
  mkdirSync(dir, { recursive: true });
  const body = scenarios
    .map(
      ([name, cmd]) =>
        `#### Scenario: ${name}\n\n- **WHEN** a\n- **THEN** b\n` +
        (cmd === undefined ? "" : `- **Verified by:** \`${cmd}\`\n`),
    )
    .join("\n");
  writeFileSync(
    join(dir, "spec.md"),
    `## Purpose\n\nDemo.\n\n## Requirements\n\n### Requirement: Demo\n\nThe system SHALL demo.\n\n${body}`,
  );
  return root;
}
const run = (root: string) => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8", env });
};
const lines = (text: string) => text.split("\n").filter(Boolean);

test("every scenario passing exits 0 with one pass line per scenario", () => {
  const r = run(
    fixture([
      ["First", "true"],
      ["Second", "echo hi"],
    ]),
  );
  assert.equal(r.status, 0);
  const out = lines(r.stdout);
  assert.equal(out.length, 2);
  assert.match(out[0], /^pass: First \(specs\/demo\/spec\.md:\d+\)$/);
  assert.match(out[1], /^pass: Second \(specs\/demo\/spec\.md:\d+\)$/);
});

test("a failing check exits 1 and marks only its scenario as failed", () => {
  const r = run(
    fixture([
      ["Good", "true"],
      ["Bad", "echo boom-output >&2; exit 3"],
    ]),
  );
  assert.equal(r.status, 1);
  const out = lines(r.stdout);
  assert.equal(out.length, 2);
  assert.match(out[0], /^pass: Good /);
  assert.match(out[1], /^fail: Bad \(.*\) - `.*` exited 3$/);
  assert.match(r.stderr, /boom-output/);
});

test("a scenario without a check exits 1 and is reported as failed", () => {
  const r = run(
    fixture([
      ["Fine", "true"],
      ["Unchecked", undefined],
    ]),
  );
  assert.equal(r.status, 1);
  const out = lines(r.stdout);
  assert.equal(out.length, 2);
  assert.match(out[0], /^pass: Fine /);
  assert.match(out[1], /^fail: Unchecked \(.*\) - no "Verified by" check$/);
});

test("a command shared by several scenarios runs once", () => {
  const root = fixture([
    ["One", "echo x >> runs.txt"],
    ["Two", "echo x >> runs.txt"],
  ]);
  const r = run(root);
  assert.equal(r.status, 0);
  const out = lines(r.stdout);
  assert.equal(out.length, 2);
  assert.match(out[0], /^pass: One /);
  assert.match(out[1], /^pass: Two /);
  assert.equal(lines(readFileSync(join(root, "runs.txt"), "utf8")).length, 1);
});

test("checks run with the repository root as working directory", () => {
  const root = fixture([["Sees marker", "test -f marker"]]);
  writeFileSync(join(root, "marker"), "");
  const r = run(root);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^pass: Sees marker /);
});

test("a passing check with more than 1 MiB of output still passes", () => {
  const r = run(fixture([["Chatty", 'head -c 2000000 /dev/zero | tr "\\0" x; exit 0']]));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^pass: Chatty /);
});

test("the whole output of a failing check reaches stderr", async () => {
  const root = fixture([
    ["Noisy", 'head -c 500000 /dev/zero | tr "\\0" x; echo; echo LAST-LINE; exit 2'],
  ]);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, [script], { cwd: root, env });
  let stderr = "";
  child.stderr.on("data", async (d) => {
    // A slow reader makes a truncating exit visible.
    child.stderr.pause();
    await new Promise((r) => setTimeout(r, 20));
    stderr += d;
    child.stderr.resume();
  });
  child.stdout.resume();
  const code = await new Promise((r) => child.on("close", r));
  assert.equal(code, 1);
  assert.ok(stderr.includes("LAST-LINE"));
});
