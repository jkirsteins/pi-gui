import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import * as limits from "../src/limits.ts";

const relayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => readFileSync(path.join(relayDir, ...parts), "utf8");

test("the readme documents the protocol, the limits, App Attest, self-hosting and the live run", () => {
  const readme = read("README.md");
  const sections = new Map(
    readme
      .split(/^## /m)
      .slice(1)
      .map((body) => [body.split("\n", 1)[0].trim(), body]),
  );
  for (const name of [
    "Protocol",
    "Limits",
    "Close codes",
    "App Attest",
    "Develop and test",
    "Self-hosting",
    "Deployed run",
  ]) {
    assert.ok(sections.has(name), `missing section ${name}`);
  }
  const lines = (name) => sections.get(name).split("\n");
  const hasRow = (name, prefix) =>
    lines(name).some((line) => line.replace(/\s+/g, " ").startsWith(prefix));
  for (const [key, value] of Object.entries(limits)) {
    if (typeof value !== "number") continue;
    assert.ok(hasRow("Limits", `| \`${key}\` | ${value} |`), `no limits row for ${key}`);
  }
  for (const { code, reason } of Object.values(limits.CLOSE)) {
    assert.ok(hasRow("Close codes", `| ${code} | \`${reason}\` |`), `no close row for ${code}`);
  }
  for (const term of [
    "RELAY_MODE",
    "development",
    "APP_ATTEST_TEST_ROOT",
    "FN5YR78T7X.me.kirsteins.pi",
    "appattestdevelop",
    "appattest",
  ]) {
    assert.ok(sections.get("App Attest").includes(term), `App Attest lacks ${term}`);
  }
  for (const term of ["wrangler login", "routes", "pnpm relay:deploy", "RELAY_MODE"]) {
    assert.ok(sections.get("Self-hosting").includes(term), `self-hosting lacks ${term}`);
  }
  const iosReadme = readFileSync(path.join(relayDir, "..", "ios", "README.md"), "utf8");
  for (const [name, text] of [
    ["the develop section", sections.get("Develop and test")],
    ["apps/ios/README.md", iosReadme],
  ]) {
    for (const term of ["pnpm --filter @pi-gui/relay dev", "Settings -> Phone access"]) {
      assert.ok(text.includes(term), `${name} lacks ${term}`);
    }
  }
  const run = sections.get("Deployed run");
  assert.match(run, /\d{4}-\d{2}-\d{2}/);
  for (const term of ["wss://pi-relay.kirsteins.me", "scripts/smoke.mjs", "RELAY_SMOKE_OK"]) {
    assert.ok(run.includes(term), `deployed run lacks ${term}`);
  }
  const blocks = [...run.matchAll(/^```[a-z]*\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
  const command = blocks.findIndex((block) => block.includes("scripts/smoke.mjs"));
  assert.ok(command >= 0 && command + 1 < blocks.length, "no smoke output block after the command");
  const output = blocks[command + 1].split("\n").filter((line) => line.trim() !== "");
  assert.equal(
    output.at(-1),
    "RELAY_SMOKE_OK",
    "the recorded smoke output does not end in RELAY_SMOKE_OK",
  );
  assert.ok(
    !output.some((line) => line.includes("RELAY_SMOKE_FAILED")),
    "the recorded smoke run failed",
  );

  assert.ok(sections.get("Develop and test").includes("pnpm --filter @pi-gui/relay test"));
  const repoRoot = path.join(relayDir, "..", "..");
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(npm_|PNPM_|NODE_TEST_)/i.test(name)),
  );
  env.NODE_OPTIONS = "--test-reporter=tap --test-name-pattern=^__no_such_test__$";
  const tests = spawnSync(
    process.execPath,
    [
      path.join(repoRoot, "node_modules", "pnpm", "bin", "pnpm.cjs"),
      "--filter",
      "@pi-gui/relay",
      "test",
    ],
    { cwd: repoRoot, env, encoding: "utf8", timeout: 60_000 },
  );
  assert.equal(tests.status, 0, `${tests.stdout}\n${tests.stderr}`);
  const files = readdirSync(path.join(relayDir, "test")).filter((name) =>
    name.endsWith(".test.mjs"),
  );
  const count = Number(/^# tests (\d+)$/m.exec(tests.stdout)?.[1] ?? "0");
  assert.equal(
    count,
    files.length,
    `pnpm --filter @pi-gui/relay test did not load every test file:\n${tests.stdout}\n${tests.stderr}`,
  );
  const doc = readFileSync(
    path.join(relayDir, "..", "..", "docs", "remote-architecture.md"),
    "utf8",
  );
  assert.ok(doc.includes("](../apps/relay/README.md)"));
});

function loadRecordProblem(readme) {
  const section = readme
    .split(/^## /m)
    .slice(1)
    .find((body) => body.split("\n", 1)[0].trim() === "Load test");
  if (!section) return "missing section Load test";
  if (!/\d{4}-\d{2}-\d{2}/.test(section)) return "no date";
  const blocks = [...section.matchAll(/^```[a-z]*\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
  const command = blocks.findIndex((block) =>
    block.split("\n").some((line) => line.trim() === "node apps/relay/test/load.test.mjs"),
  );
  if (command < 0 || command + 1 >= blocks.length) return "no output block after the command";
  const lines = blocks[command + 1].split("\n");
  if (!lines.some((line) => line.startsWith("RELAY_LOAD_OK rooms=100 "))) {
    return "the recorded output has no RELAY_LOAD_OK line for 100 rooms";
  }
  return null;
}

test("the readme records a load test run of 100 rooms", () => {
  const readme = read("README.md");
  assert.equal(loadRecordProblem(readme), null);
  const echoed = readme.replace(
    "\nnode apps/relay/test/load.test.mjs\n",
    "\necho node apps/relay/test/load.test.mjs\n",
  );
  assert.notEqual(echoed, readme);
  assert.notEqual(loadRecordProblem(echoed), null);
});
