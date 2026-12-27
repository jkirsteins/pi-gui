#!/usr/bin/env node
// Runs one named test and fails unless that test exists and passes.
// `node --test --test-name-pattern` alone exits 0 when the name matches nothing, so a renamed
// or deleted test would look like a pass. Scenario checks use this instead.
import { spawnSync } from "node:child_process";
import { endTestTemp, startTestTemp } from "../../../scripts/test-temp.mjs";

const [file, name] = process.argv.slice(2);
if (!file || !name) {
  process.stderr.write('Usage: check.mjs <test-file> "<exact test name>"\n');
  process.exit(2);
}
const pattern = `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
// When this runs inside another `node --test`, the inherited marker would turn the child into a
// sub-test reporter instead of a runner.
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
// The test's temp folders go into one folder for this run, deleted below.
const tempRoot = startTestTemp(env);
// The file is run directly, not through `--test`: the runner would count the file itself as one
// passing test even when no test inside it matched.
const run = spawnSync(
  process.execPath,
  ["--test-reporter=tap", "--test-name-pattern", pattern, file],
  {
    encoding: "utf8",
    env,
  },
);
endTestTemp(tempRoot);
const count = (label) =>
  Number(new RegExp(`^# ${label} (\\d+)$`, "m").exec(run.stdout)?.[1] ?? "0");
const passed = count("pass");
const failed = count("fail");
if (failed > 0 || run.status !== 0) {
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  process.exit(1);
}
if (passed === 0) {
  process.stderr.write(`No test named "${name}" ran in ${file}.\n`);
  process.exit(1);
}
process.stdout.write(`ok: "${name}" (${file})\n`);
