#!/usr/bin/env node
// Runs the plugin's tests with one temp folder for the run, deleted when the run ends. The tests
// make many temp folders and do not delete them.
import { spawnSync } from "node:child_process";
import { endTestTemp, startTestTemp } from "../../../scripts/test-temp.mjs";

const args = process.argv.slice(2);
const root = startTestTemp();
let status = 1;
try {
  const run = spawnSync(
    process.execPath,
    ["--test", ...(args.length > 0 ? args : ["test/**/*.test.ts"])],
    { stdio: "inherit" },
  );
  status = run.status ?? 1;
} finally {
  endTestTemp(root);
}
process.exit(status);
