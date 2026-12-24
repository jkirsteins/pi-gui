import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { writeState } from "../src/state.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

/** Loads the plugin into a fake pi for one thread and returns its tool_call handler. */
async function threadIn(cwd: string) {
  const handlers = new Map<string, Handler[]>();
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    events: { on: () => () => {}, emit: () => {} },
  };
  const ctx = {
    cwd,
    hasUI: false,
    sessionManager: { getEntries: () => [], getSessionId: () => `s-${cwd}` },
  };
  lifecycle(fakePi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  return async (toolName: string, input: unknown) => {
    let result: unknown;
    for (const handler of handlers.get("tool_call") ?? []) {
      result = (await handler({ type: "tool_call", toolName, input }, ctx)) ?? result;
    }
    return result as { block?: boolean; reason?: string } | undefined;
  };
}

test("the plugin refuses a git push in a task thread whose pull request is merged", async () => {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-push-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  mkdirSync(join(main, "openspec"), { recursive: true });
  writeFileSync(join(main, "openspec", "config.yaml"), "schema: x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  writeState(wt, { stage: "monitor", taskName: "ship it" });

  // gh reports a merged pull request for every branch, so only the thread decides.
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-gh-")));
  const gh = join(bin, "gh");
  writeFileSync(gh, `#!/bin/sh\necho '[{"number":19,"state":"MERGED"}]'\n`);
  chmodSync(gh, 0o755);

  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  try {
    const task = await threadIn(wt);
    const refused = await task("bash", { command: "git push origin HEAD" });
    assert.equal(refused?.block, true);
    assert.match(refused?.reason ?? "", /#19.*merged.*Nothing was pushed/);
    assert.equal(await task("bash", { command: "git status" }), undefined);
    assert.equal(await task("read", { path: "README.md" }), undefined);

    const outside = await threadIn(main);
    assert.equal(await outside("bash", { command: "git push origin main" }), undefined);
  } finally {
    process.env.PATH = oldPath;
  }
});
