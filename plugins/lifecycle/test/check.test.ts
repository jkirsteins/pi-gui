import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const check = fileURLToPath(new URL("../bin/check.mjs", import.meta.url));
const fixture = fileURLToPath(new URL("./fixtures/sample.fixture.ts", import.meta.url));
const run = (...args: string[]) =>
  spawnSync(process.execPath, [check, ...args], { encoding: "utf8" });

test("a named test that exists and passes makes the check pass", () => {
  assert.equal(run(fixture, "a passing sample").status, 0);
});

test("a named test that fails makes the check fail", () => {
  assert.equal(run(fixture, "a failing sample").status, 1);
});

test("a test name that matches nothing makes the check fail", () => {
  const r = run(fixture, "no test has this name");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no test named/i);
});

test("a name matches whole test names only", () => {
  assert.equal(run(fixture, "a passing").status, 1);
});

test("missing arguments make the check fail with usage", () => {
  const r = run(fixture);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage/i);
});
