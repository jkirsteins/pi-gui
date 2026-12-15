import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { nodeExec } from "../src/exec.ts";

const pgrep = (marker: string) =>
  spawnSync("pgrep", ["-f", `sleep ${marker}`], { encoding: "utf8" }).stdout.trim();

async function run(kind: "timeout" | "abort", marker: string) {
  const command = `(trap '' TERM; sleep ${marker}) & echo started; sleep ${marker}`;
  const controller = new AbortController();
  const started = Date.now();
  if (kind === "abort") setTimeout(() => controller.abort(), 500);
  const result = await nodeExec("bash", ["-lc", command], {
    cwd: process.cwd(),
    ...(kind === "timeout" ? { timeoutMs: 500 } : { signal: controller.signal }),
  });
  return { result, elapsed: Date.now() - started };
}

test("a timeout or a stop kills the whole process group of the command", async () => {
  for (const kind of ["timeout", "abort"] as const) {
    const marker = `60.${process.pid}${kind === "timeout" ? 1 : 2}`;
    try {
      const { result, elapsed } = await run(kind, marker);
      assert.ok(elapsed < 5000, `${kind} took ${elapsed} ms`);
      assert.notEqual(result.code, 0);
      assert.equal(result.stdout, "started\n");
      assert.equal(result.killed, kind);
      assert.equal(pgrep(marker), "", `${kind} left processes behind`);
    } finally {
      spawnSync("pkill", ["-9", "-f", `sleep ${marker}`]);
    }
  }
});
