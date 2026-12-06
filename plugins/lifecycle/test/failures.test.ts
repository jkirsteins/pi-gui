import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createLifecycle } from "../extensions/lifecycle.ts";

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WARNING = "Lifecycle cannot run";

/** A primary checkout with openspec/config.yaml and a linked worktree of it. */
function openSpecWorktree(): { main: string; worktree: string } {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-failures-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  mkdirSync(join(main, "openspec"), { recursive: true });
  writeFileSync(join(main, "openspec", "config.yaml"), "schema: spec-driven\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const worktree = `${main}-wt`;
  git(main, "worktree", "add", "-q", worktree, "-b", "pi/task");
  return { main, worktree };
}

interface Result {
  systemPrompt?: string;
  message?: { content: string; display: boolean };
}

function fakePi() {
  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<
    string,
    { execute: (...args: unknown[]) => Promise<{ content: { text: string }[] }> }
  >();
  const entries: unknown[] = [];
  const statuses: (string | undefined)[] = [];
  const pi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    registerTool: (tool: { name: string; execute: never }) => tools.set(tool.name, tool),
    appendEntry: (customType: string, data: unknown) =>
      entries.push({ type: "custom", customType, data }),
    getSessionName: () => undefined,
    setSessionName: () => {},
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = (cwd: string) => ({
    cwd,
    hasUI: true,
    model: { provider: "test", id: "model" },
    thinkingLevel: "medium",
    sessionManager: { getEntries: () => entries, getSessionId: () => `s-${cwd}` },
    ui: {
      setStatus: (_key: string, text: string | undefined) => statuses.push(text),
      notify: () => {},
      select: () => Promise.resolve(undefined),
      confirm: () => Promise.resolve(false),
    },
  });
  const emit = async (event: string, payload: unknown, cwd: string): Promise<unknown> => {
    let last: unknown;
    for (const handler of handlers.get(event) ?? []) last = await handler(payload, ctx(cwd));
    return last;
  };
  const turn = (cwd: string) =>
    emit("before_agent_start", { systemPrompt: "BASE" }, cwd) as Promise<Result | undefined>;
  return { pi, tools, statuses, emit, turn, ctx };
}

function assetsWithout(remove: string): string {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-assets-"));
  cpSync(join(PLUGIN_ROOT, "prompts"), join(root, "prompts"), { recursive: true });
  cpSync(join(PLUGIN_ROOT, "roles.json"), join(root, "roles.json"));
  rmSync(join(root, remove));
  return root;
}

test("unreadable assets give a warning instead of a load error", async () => {
  const { main, worktree } = openSpecWorktree();
  for (const missing of ["roles.json", join("prompts", "lead.md")]) {
    const fake = fakePi();
    assert.doesNotThrow(() => createLifecycle(assetsWithout(missing))(fake.pi as never));
    assert.deepEqual([...fake.tools.keys()], []);

    const first = await fake.turn(worktree);
    assert.ok(first?.message?.content.startsWith(WARNING), JSON.stringify(first));
    assert.equal(first?.message?.display, true);
    assert.ok(first?.message?.content.includes(missing), first?.message?.content);
    assert.ok(first?.systemPrompt?.startsWith("BASE"));
    assert.ok(first?.systemPrompt?.includes(WARNING));
    assert.ok(fake.statuses.at(-1)?.includes(WARNING), JSON.stringify(fake.statuses));

    const second = await fake.turn(worktree);
    assert.equal(second?.message, undefined);
    assert.ok(second?.systemPrompt?.includes(WARNING));

    assert.equal(await fake.turn(main), undefined);
  }
});

test("a git failure in a task worktree is reported and retried", async () => {
  const { worktree } = openSpecWorktree();
  const fake = fakePi();
  createLifecycle(PLUGIN_ROOT)(fake.pi as never);
  const oldPath = process.env.PATH;
  process.env.PATH = mkdtempSync(join(tmpdir(), "lifecycle-no-git-"));
  let first: Result | undefined;
  try {
    await fake.emit("session_start", {}, worktree);
    first = await fake.turn(worktree);
  } finally {
    process.env.PATH = oldPath;
  }
  assert.ok(first?.message?.content.startsWith(WARNING), JSON.stringify(first));
  assert.match(first?.message?.content ?? "", /git/);
  assert.ok(first?.systemPrompt?.includes(WARNING));

  const next = await fake.turn(worktree);
  assert.ok(next?.systemPrompt?.includes("# Task state"), next?.systemPrompt);
  assert.ok(!next?.systemPrompt?.includes(WARNING));
});

test("unreadable task state is reported and kept", async () => {
  const { worktree } = openSpecWorktree();
  const file = join(worktree, ".pi", "task", "state.json");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "{not json");
  const fake = fakePi();
  createLifecycle(PLUGIN_ROOT)(fake.pi as never);

  await fake.emit("session_start", {}, worktree);
  await fake.emit("input", { text: "Build the thing" }, worktree);
  const turn = await fake.turn(worktree);
  assert.ok(turn?.message?.content.startsWith(WARNING), JSON.stringify(turn));
  assert.ok(turn?.message?.content.includes(join(".pi", "task", "state.json")));
  assert.ok(turn?.systemPrompt?.includes(WARNING));

  const setStage = fake.tools.get("set_stage");
  assert.ok(setStage);
  const refused = await setStage.execute(
    "id",
    { stage: "design", task_name: "Thing", change: "thing" },
    undefined,
    undefined,
    fake.ctx(worktree),
  );
  assert.match(refused.content[0]?.text ?? "", /cannot be read/);

  const edit = (await fake.emit(
    "tool_call",
    { toolName: "edit", input: { path: "src/thing.ts" } },
    worktree,
  )) as { block?: boolean } | undefined;
  assert.equal(edit?.block, true);
  assert.equal(readFileSync(file, "utf8"), "{not json");
});
