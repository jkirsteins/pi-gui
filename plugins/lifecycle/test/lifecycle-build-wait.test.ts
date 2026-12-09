import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import lifecycle from "../extensions/lifecycle.ts";
import { specFingerprint } from "../src/gates.ts";
import { readState, taskDir, writeState } from "../src/state.ts";

const fixtureChange = fileURLToPath(new URL("./fixtures/approval-change", import.meta.url));

function setUp() {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-wait-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/wait");
  mkdirSync(join(wt, "openspec", "changes"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: spec-driven\n");
  const dir = join(wt, "openspec", "changes", "greeting");
  cpSync(fixtureChange, dir, { recursive: true });
  writeState(wt, { stage: "design", taskName: "Greeting", change: "greeting" });
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-openspec-")));
  writeFileSync(join(bin, "openspec"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "openspec"), 0o755);

  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: { emit: () => true },
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const counts = { cards: 0, checks: 0 };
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
      complete: async () => {
        counts.checks += 1;
        return { content: [{ type: "text", text: '{"pass":true,"failures":[]}' }] };
      },
    },
    ui: {
      confirm: async () => {
        counts.cards += 1;
        return true;
      },
    },
  };
  const setStage = async (stage: string): Promise<string> => {
    const oldPath = process.env.PATH;
    process.env.PATH = `${bin}${delimiter}${oldPath}`;
    try {
      lifecycle(fakePi as never);
      for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
      const signal = new AbortController().signal;
      const result = (await tools
        .get("set_stage")
        ?.execute("call", { stage }, signal, undefined, ctx)) as {
        content: { text: string }[];
      };
      return result.content.map((part) => part.text).join("\n");
    } finally {
      process.env.PATH = oldPath;
      handlers.clear();
    }
  };
  const setWaits = (ids: string[]) => {
    mkdirSync(taskDir(wt), { recursive: true });
    writeFileSync(join(taskDir(wt), "build-waits.json"), JSON.stringify({ waitsOn: ids }));
  };
  return { wt, dir, counts, setStage, setWaits };
}

test("an approved design waits for its order-only dependencies", async () => {
  const first = setUp();
  first.setWaits(["TASK-1.2"]);
  const reply = await first.setStage("build");
  assert.match(reply, /TASK-1\.2/);
  const held = readState(first.wt);
  assert.equal(held?.stage, "design");
  assert.equal(held?.approvedSpec, specFingerprint(first.wt, "greeting"));
  assert.equal(first.counts.cards, 1);
  assert.equal(first.counts.checks, 1);

  first.setWaits([]);
  await first.setStage("build");
  assert.equal(readState(first.wt)?.stage, "build");
  assert.equal(first.counts.cards, 1);
  assert.equal(first.counts.checks, 1);

  const second = setUp();
  second.setWaits(["TASK-1.2"]);
  await second.setStage("build");
  const specFile = join(second.dir, "specs", "greeting", "spec.md");
  appendFileSync(specFile, "\nChanged after approval.\n");
  second.setWaits([]);
  await second.setStage("build");
  assert.equal(readState(second.wt)?.stage, "build");
  assert.equal(second.counts.cards, 2);
});
