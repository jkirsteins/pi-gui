#!/usr/bin/env node
// Runs the "Verified by" command of every scenario under openspec/specs, from the repository root
// (the working directory). One stdout line per scenario; exits 1 if any check fails or is missing.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { parseChange } from "../src/spec.ts";

const root = process.cwd();
// Same reason as in check.mjs: a check that runs `node --test` must not inherit the marker.
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;

const results = new Map();
const runOnce = (cmd) => {
  if (!results.has(cmd)) {
    const r = spawnSync("bash", ["-lc", cmd], {
      cwd: root,
      encoding: "utf8",
      env,
      maxBuffer: Infinity,
    });
    results.set(cmd, { code: r.status ?? 1, output: `${r.stdout ?? ""}${r.stderr ?? ""}` });
  }
  return results.get(cmd);
};

let failed = false;
const reported = new Set();
for (const requirement of parseChange(join(root, "openspec")).requirements) {
  for (const s of requirement.scenarios) {
    const where = `${s.name} (${s.file}:${s.line})`;
    if (!s.verifiedBy) {
      failed = true;
      process.stdout.write(`fail: ${where} - no "Verified by" check\n`);
      continue;
    }
    const result = runOnce(s.verifiedBy);
    if (result.code === 0) {
      process.stdout.write(`pass: ${where}\n`);
      continue;
    }
    failed = true;
    process.stdout.write(`fail: ${where} - \`${s.verifiedBy}\` exited ${result.code}\n`);
    if (!reported.has(s.verifiedBy)) {
      reported.add(s.verifiedBy);
      process.stderr.write(`$ ${s.verifiedBy}\n${result.output}\n`);
    }
  }
}
// Not process.exit(): it can cut off stderr output still queued on a pipe.
process.exitCode = failed ? 1 : 0;
