import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createLifecycle } from "../extensions/lifecycle.ts";
import { nodeExec, type Exec, type Tools } from "../src/exec.ts";
import { writeState } from "../src/state.ts";

const fixtureChange = fileURLToPath(new URL("./fixtures/approval-change", import.meta.url));
const PLUGIN_ROOT = fileURLToPath(new URL("..", import.meta.url));

const TOOLS: Tools = {
  openspec: {
    command: "/tools/electron",
    args: ["/tools/openspec.js"],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  },
  backlog: {
    command: "/tools/backlog-binary",
    args: ["--bundled-backlog-arg"],
    env: { BACKLOG_TEST: "1" },
  },
};

interface Call {
  cmd: string;
  args: string[];
  env: Record<string, string> | undefined;
}

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });

function repo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-tools-")));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "t");
  git(dir, "config", "user.email", "t@example.invalid");
  writeFileSync(join(dir, "README.md"), "x\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "i");
  return dir;
}

/** Passes git through and answers the two tool programs with stand-ins that make what the real ones make. */
function recorder(calls: Call[]): Exec {
  return async (cmd, args, options) => {
    if (cmd === "git") return nodeExec(cmd, args, options);
    calls.push({ cmd, args, env: options.env });
    if (cmd === TOOLS.openspec.command && args.includes("init")) {
      mkdirSync(join(options.cwd, "openspec", "specs"), { recursive: true });
      writeFileSync(join(options.cwd, "openspec", "config.yaml"), "schema: spec-driven\n");
      writeFileSync(join(options.cwd, "openspec", "specs", ".gitkeep"), "");
    }
    if (cmd === TOOLS.backlog.command && args.includes("init")) {
      mkdirSync(join(options.cwd, "backlog"), { recursive: true });
      writeFileSync(join(options.cwd, "backlog", "config.yml"), "project_name: x\n");
    }
    return { code: 0, stdout: "1.0.0\n", stderr: "" };
  };
}

type Tool = { execute: (...args: unknown[]) => Promise<unknown> };

async function thread(cwd: string, calls: Call[], role: "lead" | "none" = "lead") {
  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<string, Tool>();
  const registered: Record<string, unknown>[] = [];
  const pi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: { emit: () => true, on: () => {} },
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: (tool: { name: string } & Tool) => tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: (_name: string, config: Record<string, unknown>) => registered.push(config),
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd,
    hasUI: false,
    signal: undefined,
    sessionManager: {
      getEntries: () =>
        role === "none"
          ? []
          : [{ type: "custom", customType: "lifecycle-role", data: { kind: "role", role } }],
      getSessionId: () => "s",
    },
    modelRegistry: {
      find: () => ({ id: "gate" }),
      hasConfiguredAuth: () => true,
      complete: async () => ({ content: [{ type: "text", text: '{"pass":true,"failures":[]}' }] }),
    },
    ui: { setStatus: () => {}, confirm: async () => true },
  };
  createLifecycle(PLUGIN_ROOT, { setupExec: recorder(calls), tools: TOOLS })(pi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  const run = (name: string, params: unknown) =>
    tools.get(name)!.execute("call", params, new AbortController().signal, undefined, ctx);
  return { run, registered };
}

test("the lifecycle runs openspec and backlog through the commands it is given", async () => {
  const calls: Call[] = [];

  // Design gate, in a task worktree of a project that has a backlog: the MCP server is registered too.
  const main = repo();
  mkdirSync(join(main, "backlog"));
  writeFileSync(join(main, "backlog", "config.yml"), "project_name: x\n");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/tools");
  mkdirSync(join(wt, "openspec", "changes"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: spec-driven\n");
  cpSync(fixtureChange, join(wt, "openspec", "changes", "greeting"), { recursive: true });
  writeState(wt, { stage: "design", taskName: "Greeting", change: "greeting" });
  const task = await thread(wt, calls);
  await task.run("set_stage", { stage: "build" });
  assert.equal(task.registered.length, 1);
  const mcp = task.registered[0] as {
    command: string;
    args: string[];
    env: Record<string, string>;
  };
  assert.equal(mcp.command, TOOLS.backlog.command);
  assert.deepEqual(mcp.args, ["--bundled-backlog-arg", "mcp", "start"]);
  assert.equal(mcp.env.BACKLOG_TEST, "1");

  // Lifecycle setup in a project without OpenSpec.
  const bare = repo();
  const setup = await thread(bare, calls, "none");
  await setup.run("lifecycle_setup", {});
  assert.ok(existsSync(join(bare, "openspec", "config.yaml")));

  // Backlog setup in a project without a backlog.
  const noBacklog = repo();
  const backlog = await thread(noBacklog, calls, "none");
  await backlog.run("backlog_init", {});
  assert.equal(backlog.registered.length, 1);

  const openspecCalls = calls.filter((call) => call.cmd === TOOLS.openspec.command);
  const backlogCalls = calls.filter((call) => call.cmd === TOOLS.backlog.command);
  assert.ok(openspecCalls.some((call) => call.args.includes("validate")));
  assert.ok(openspecCalls.some((call) => call.args.includes("--version")));
  assert.ok(openspecCalls.some((call) => call.args.includes("init")));
  assert.ok(backlogCalls.some((call) => call.args[1] === "init"));
  assert.ok(backlogCalls.some((call) => call.args[1] === "config"));
  for (const call of openspecCalls) {
    assert.equal(call.args[0], "/tools/openspec.js");
    assert.equal(call.env?.ELECTRON_RUN_AS_NODE, "1");
  }
  for (const call of backlogCalls) {
    assert.equal(call.args[0], "--bundled-backlog-arg");
    assert.equal(call.env?.BACKLOG_TEST, "1");
  }
  assert.deepEqual(
    calls.filter((call) => ![TOOLS.openspec.command, TOOLS.backlog.command].includes(call.cmd)),
    [],
  );
});
