import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { readState, writeState } from "../src/state.ts";

test("a lead turn settling in monitor renames the lead by readiness", async () => {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-ext-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage: "monitor", taskName: "ship it" });

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-gh-")));
  const reply = join(bin, "reply.json");
  const gh = join(bin, "gh");
  writeFileSync(gh, `#!/bin/sh\ncat "${reply}"\n`);
  chmodSync(gh, 0o755);
  const pr = (isDraft: boolean) =>
    JSON.stringify({ state: "OPEN", isDraft, mergeable: "MERGEABLE", statusCheckRollup: [] });
  writeFileSync(reply, pr(false));

  const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown[]>();
  const emit = async (event: string, payload: unknown, ctx: unknown) => {
    for (const handler of handlers.get(event) ?? []) await handler(payload, ctx);
  };
  let name: string | undefined;
  const entries: unknown[] = [
    {
      type: "custom",
      customType: "lifecycle-role",
      data: { kind: "role", role: "lead", task: "ship it" },
    },
  ];
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: { on: () => () => {}, emit: () => true },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    appendEntry: () => {},
    registerTool: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: { getEntries: () => entries, getSessionId: () => "s" },
  };

  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  try {
    lifecycle(fakePi as never);
    await emit("session_start", {}, ctx);
    await emit("agent_settled", {}, ctx);
    assert.equal(name, "[Ready] ship it");
    writeFileSync(reply, pr(true));
    await emit("agent_settled", {}, ctx);
    assert.equal(name, "[Merge] ship it");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("a lead turn settling in monitor names a lead waiting on CI", async () => {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-ext-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage: "monitor", taskName: "ship it" });

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-gh-")));
  const reply = join(bin, "reply.json");
  const gh = join(bin, "gh");
  writeFileSync(gh, `#!/bin/sh\ncat "${reply}"\n`);
  chmodSync(gh, 0o755);
  const pr = (check: Record<string, unknown>) =>
    JSON.stringify({
      state: "OPEN",
      isDraft: false,
      mergeable: "MERGEABLE",
      statusCheckRollup: [{ __typename: "CheckRun", ...check }],
    });
  writeFileSync(reply, pr({ status: "IN_PROGRESS", conclusion: "" }));

  const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown[]>();
  const emit = async (event: string, payload: unknown, ctx: unknown) => {
    for (const handler of handlers.get(event) ?? []) await handler(payload, ctx);
  };
  let name: string | undefined;
  const entries: unknown[] = [
    {
      type: "custom",
      customType: "lifecycle-role",
      data: { kind: "role", role: "lead", task: "ship it" },
    },
  ];
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: { on: () => () => {}, emit: () => true },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    appendEntry: () => {},
    registerTool: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: { getEntries: () => entries, getSessionId: () => "s" },
  };

  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  try {
    lifecycle(fakePi as never);
    await emit("session_start", {}, ctx);
    await emit("agent_settled", {}, ctx);
    assert.equal(name, "[CI] ship it");
    assert.equal(readState(wt)?.ciPending, true);
    writeFileSync(reply, pr({ status: "COMPLETED", conclusion: "FAILURE" }));
    await emit("agent_settled", {}, ctx);
    assert.equal(name, "[Merge] ship it");
    assert.equal(readState(wt)?.ciPending, false);
    writeFileSync(reply, pr({ status: "COMPLETED", conclusion: "SUCCESS" }));
    await emit("agent_settled", {}, ctx);
    assert.equal(name, "[Ready] ship it");
  } finally {
    process.env.PATH = oldPath;
  }
});
