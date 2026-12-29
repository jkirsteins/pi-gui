import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import lifecycle from "../extensions/lifecycle.ts";
import { designSummary, designTabs } from "../src/ask.ts";
import { readState, writeState } from "../src/state.ts";

const fixtureChange = fileURLToPath(new URL("./fixtures/approval-change", import.meta.url));

test("set_stage asks to approve the design with the change as tabs", async () => {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-approval-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/tabs");
  mkdirSync(join(wt, "openspec", "changes"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: spec-driven\n");
  const dir = join(wt, "openspec", "changes", "greeting");
  cpSync(fixtureChange, dir, { recursive: true });
  writeState(wt, { stage: "design", taskName: "Greeting", change: "greeting" });

  // openspec validate passes; the gate's model call is answered below.
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-openspec-")));
  writeFileSync(join(bin, "openspec"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "openspec"), 0o755);

  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: { on: () => () => {}, emit: () => true },
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const asked: { title: string; message: string; options: { signal?: unknown; tabs?: unknown } }[] =
    [];
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "lifecycle-role", data: { kind: "role", role: "lead" } },
      ],
      getSessionId: () => "s",
    },
    modelRegistry: {
      find: () => ({ id: "gate" }),
      complete: async () => ({ content: [{ type: "text", text: '{"pass":true,"failures":[]}' }] }),
    },
    ui: {
      confirm: async (title: string, message: string, options: { signal?: unknown }) => {
        asked.push({ title, message, options });
        return true;
      },
    },
  };

  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  try {
    lifecycle(fakePi as never);
    for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
    const signal = new AbortController().signal;
    await tools.get("set_stage")?.execute("call", { stage: "build" }, signal, undefined, ctx);
  } finally {
    process.env.PATH = oldPath;
  }

  assert.equal(asked.length, 1);
  assert.equal(asked[0]?.title, "Approve design: Greeting");
  assert.equal(asked[0]?.message, designSummary(dir, "greeting"));
  assert.deepEqual(asked[0]?.options.tabs, designTabs(dir));
  assert.ok(asked[0]?.options.signal instanceof AbortSignal);
  assert.equal(readState(wt)?.stage, "build");
});
