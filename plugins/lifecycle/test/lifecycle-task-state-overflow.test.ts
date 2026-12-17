import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });

test("an overflow retry gets the current Task state again", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-overflow-")));
  try {
    const main = join(tmp, "main");
    mkdirSync(join(main, "openspec"), { recursive: true });
    git(main, "init", "-q", "-b", "main");
    writeFileSync(join(main, "openspec/config.yaml"), "schema: spec-driven\n");
    writeFileSync(join(main, "openspec/lifecycle.json"), '{"base":"main"}\n');
    git(main, "add", ".");
    git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
    const wt = join(tmp, "wt");
    git(main, "worktree", "add", "-q", wt, "-b", "pi/overflow");
    const stateDir = join(wt, ".pi-gui/bundled-plugins/lifecycle");
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(join(stateDir, "state.json"), '{"stage":"discuss","taskName":"Retry check"}\n');
    mkdirSync(join(tmp, "agent"));
    writeFileSync(
      join(tmp, "agent/settings.json"),
      '{"compaction":{"enabled":true,"reserveTokens":1000},"retry":{"enabled":false}}\n',
    );
    const trace = join(tmp, "trace.jsonl");
    const run = (prompt: string, extra: Record<string, string> = {}) =>
      spawnSync(
        join(root, "node_modules/.bin/pi"),
        [
          "-p",
          "-ne",
          "--no-skills",
          "--no-context-files",
          "--no-mcp",
          "--no-tools",
          "-e",
          join(root, "plugins/lifecycle/test/fixtures/overflow-provider.mjs"),
          "-e",
          join(root, "plugins/lifecycle/extensions/lifecycle.ts"),
          "--model",
          "test-local/local",
          "--session-dir",
          join(tmp, "sessions"),
          "--session-id",
          "overflow",
          prompt,
        ],
        {
          cwd: wt,
          encoding: "utf8",
          timeout: 120_000,
          env: {
            ...process.env,
            PI_CODING_AGENT_DIR: join(tmp, "agent"),
            LIFECYCLE_TEST_TRACE: trace,
            ...extra,
          },
        },
      );

    const first = run("First exchange.");
    assert.equal(first.status, 0, first.stderr);
    const promptFile = join(tmp, "prompt.md");
    writeFileSync(promptFile, "ordinary text for compaction keep window. ".repeat(3300));
    const second = run(`@${promptFile}`, { LIFECYCLE_TEST_OVERFLOW: "1" });
    assert.equal(second.status, 0, second.stderr);

    const rows = readFileSync(trace, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    const requests = rows.filter((r) => r.event === "request");
    assert.equal(requests.length, 3);
    assert.equal(requests[1].overflow, true);
    assert.ok(rows.some((r) => r.event === "compact" && r.retry === true));
    assert.equal(requests[2].queuedUser, true, "the retried request holds the queued user steer");
    assert.equal(requests[2].taskState, true, "the retried request holds the Task state");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
