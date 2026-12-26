import { execFileSync, spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { ProjectScript, ScriptRunRecord } from "../../contracts/project-runs";
import { discoverProjectScripts } from "../../electron/project-runs/script-discovery";
import {
  SCRIPT_RUN_LOG_CAP_BYTES,
  SCRIPT_RUN_STOP_GRACE_MS,
  ScriptRunOwner,
  type ScriptRunOwnerOptions,
} from "../../electron/project-runs/script-run-owner";
import { readShellEnvironment } from "../../electron/project-runs/shell-environment";
import { retainNewestRuns } from "../../electron/project-runs/script-run-store";

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

async function fakeShell(root: string): Promise<string> {
  const shell = join(root, "fake-shell.sh");
  await writeFile(
    shell,
    '#!/bin/sh\n[ "$1" = "-ilc" ] || exit 1\nPI_RUN_MARK=from-shell\nexport PI_RUN_MARK\nexec /bin/sh -c "$2"\n',
  );
  await chmod(shell, 0o755);
  return shell;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

async function until(check: () => boolean | Promise<boolean>, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function makeOwner(userDataDir: string, shell: string, extra: Partial<ScriptRunOwnerOptions> = {}) {
  const commands: string[][] = [];
  const cwds: (string | undefined)[] = [];
  const owner = new ScriptRunOwner({
    userDataDir,
    getShell: () => shell,
    spawnProcess: (command, args, options: SpawnOptions) => {
      commands.push([command, ...args]);
      cwds.push(options.cwd?.toString());
      return spawn(command, [...args], options);
    },
    onChanged: () => {},
    onOutput: () => {},
    onEndedByItself: () => {},
    ...extra,
  });
  return { owner, commands, cwds };
}

function finished(id: string, workspaceId: string, minute: number): ScriptRunRecord {
  const at = new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
  return {
    id,
    workspaceId,
    folderPath: "/tmp/x",
    scriptId: "root:x",
    scriptName: "x",
    argv: ["npm", "run", "x"],
    startedAt: at,
    endedAt: at,
    state: "succeeded",
    exitCode: 0,
  };
}

test("the run owner runs no git command and labels a subfolder project", async () => {
  const root = await tempDir("run-owner-sub-");
  execFileSync("git", ["init", "-q", "-b", "main", root]);
  const sub = join(root, "sub");
  await mkdir(sub);
  await writeFile(join(sub, "package.json"), JSON.stringify({ scripts: { x: "node -e 0" } }));
  const shell = await fakeShell(root);
  const { owner, commands, cwds } = makeOwner(await tempDir("run-owner-data-"), shell);
  await owner.initialize();
  const script = (await discoverProjectScripts(sub))[0]!.scripts[0]!;

  const run = await owner.start("ws", sub, script);
  await until(() => owner.list().every((entry) => entry.state !== "running"));

  expect(commands).toHaveLength(2);
  expect(commands[0]).toEqual([shell, "-ilc", expect.stringContaining("env -0")]);
  expect(commands[1]).toEqual(["npm", "run", "x"]);
  expect(cwds[1]).toBe(sub);
  expect(commands.flat()).not.toContain("git");
  expect(run.branchLabel).toBe("main");
  expect(owner.list()[0]?.state).toBe("succeeded");
});

test("a process that ignores sigterm is killed after the grace time", async () => {
  expect(SCRIPT_RUN_STOP_GRACE_MS).toBe(5000);
  const root = await tempDir("run-owner-grace-");
  const trap = join(root, "trap.js");
  await writeFile(
    trap,
    `process.on("SIGTERM", () => {});
const fs = require("node:fs");
if (process.argv[2] === "child") {
  fs.writeFileSync(${JSON.stringify(join(root, "child.pid"))}, String(process.pid));
} else {
  fs.writeFileSync(${JSON.stringify(join(root, "leader.pid"))}, String(process.pid));
  require("node:child_process").spawn(process.execPath, [__filename, "child"], { stdio: "ignore" });
}
setInterval(() => {}, 1000);
`,
  );
  const shell = await fakeShell(root);
  const { owner } = makeOwner(await tempDir("run-owner-data-"), shell, { stopGraceMs: 300 });
  await owner.initialize();
  const script: ProjectScript = {
    id: "root:trap",
    source: "root",
    name: "trap",
    displayCommand: "node trap.js",
    argv: ["node", trap],
  };
  const run = await owner.start("ws", root, script);
  await until(
    async () =>
      (await readdir(root)).includes("child.pid") && (await readdir(root)).includes("leader.pid"),
  );
  const pids = await Promise.all(
    ["leader.pid", "child.pid"].map(async (name) =>
      Number(await readFile(join(root, name), "utf8")),
    ),
  );

  owner.stop(run.id);
  const stoppedAt = Date.now();
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(pids.map(alive)).toEqual([true, true]);
  await new Promise((resolve) => setTimeout(resolve, 1500 - (Date.now() - stoppedAt)));
  expect(pids.map(alive)).toEqual([false, false]);
  const ended = owner.list()[0]!;
  expect(ended.state).toBe("stopped");
  expect(ended.signal).toBe("SIGKILL");
});

test("saved runs and logs are bounded", async () => {
  expect(SCRIPT_RUN_LOG_CAP_BYTES).toBe(5 * 1024 * 1024);

  const activeA: ScriptRunRecord = {
    ...finished("a-active", "A", 0),
    state: "running",
    endedAt: undefined,
    exitCode: undefined,
  };
  const runs = [
    ...Array.from({ length: 55 }, (_, i) => finished(`a-${i}`, "A", i + 1)),
    ...Array.from({ length: 3 }, (_, i) => finished(`b-${i}`, "B", i + 1)),
    activeA,
  ];
  const kept = retainNewestRuns(runs);
  const keptIds = (workspaceId: string) =>
    kept
      .filter((run) => run.workspaceId === workspaceId)
      .map((run) => run.id)
      .sort();
  expect(keptIds("A")).toEqual(
    ["a-active", ...Array.from({ length: 49 }, (_, i) => `a-${i + 6}`)].sort(),
  );
  expect(keptIds("B")).toEqual(["b-0", "b-1", "b-2"]);

  const dataDir = await tempDir("run-owner-load-");
  await mkdir(join(dataDir, "runs"));
  const saved = [
    ...Array.from({ length: 53 }, (_, i) => finished(`run-old${i}-000000`, "A", i + 1)),
    {
      ...finished("run-live-000000", "A", 100),
      state: "running" as const,
      endedAt: undefined,
      exitCode: undefined,
    },
  ].map(({ endedAt: _e, exitCode: _x, ...rest }, index) =>
    index < 53 ? { ...rest, endedAt: rest.startedAt, exitCode: 0 } : rest,
  );
  for (const run of saved) await writeFile(join(dataDir, "runs", `${run.id}.log`), "log");
  await writeFile(
    join(dataDir, "runs.json"),
    JSON.stringify({ version: 1, runs: saved, pinnedScriptIds: {} }),
  );
  const shell = await fakeShell(dataDir);
  const loader = makeOwner(dataDir, shell).owner;
  await loader.initialize();
  await loader.flush();
  const loaded = loader.list();
  expect(loaded).toHaveLength(50);
  const expectedIds = [
    "run-live-000000",
    ...Array.from({ length: 49 }, (_, i) => `run-old${i + 4}-000000`),
  ].sort();
  expect(loaded.map((run) => run.id).sort()).toEqual(expectedIds);
  expect((await readdir(join(dataDir, "runs"))).sort()).toEqual(
    expectedIds.map((id) => `${id}.log`),
  );
  const live = loaded.find((run) => run.id === "run-live-000000")!;
  expect(live.state).toBe("stopped");
  expect(live.stopReason).toBe("app-quit");

  const capDir = await tempDir("run-owner-cap-");
  const { owner } = makeOwner(capDir, shell, { logCapBytes: 1000 });
  await owner.initialize();
  const script: ProjectScript = {
    id: "root:lines",
    source: "root",
    name: "lines",
    displayCommand: "node -e",
    argv: [
      "node",
      "-e",
      "for (let i = 1; i <= 500; i++) console.log(String(i).padStart(4, '0') + ' xxxx');",
    ],
  };
  const run = await owner.start("ws", capDir, script);
  await until(() => owner.list().every((entry) => entry.state !== "running"));
  await owner.flush();
  const logPath = join(capDir, "runs", `${run.id}.log`);
  expect((await stat(logPath)).size).toBeLessThanOrEqual(1000);
  expect((await readFile(logPath, "utf8")).endsWith("0500 xxxx\n")).toBe(true);
});

const fsp = require("node:fs/promises") as typeof import("node:fs/promises");

/** Holds each call of an fs/promises method whose path matches until `release` runs. */
function holdFs(name: "appendFile" | "writeFile", match: (path: string) => boolean) {
  const original = fsp[name] as (...args: unknown[]) => Promise<void>;
  const target = fsp as unknown as Record<string, unknown>;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const calls: { path: string; bytes: number }[] = [];
  let writeOriginal: typeof original | undefined;
  target[name] = async (...args: unknown[]) => {
    const path = String(args[0]);
    if (!match(path)) return original(...args);
    const data = args[1];
    calls.push({
      path,
      bytes: typeof data === "string" ? Buffer.byteLength(data) : (data as Buffer).length,
    });
    await gate;
    return (writeOriginal ?? original)(...args);
  };
  return {
    calls,
    release,
    restore: () => {
      target[name] = original;
    },
  };
}

function nodeScript(id: string, source: string): ProjectScript {
  return {
    id: `root:${id}`,
    source: "root",
    name: id,
    displayCommand: source,
    argv: ["node", "-e", source],
  };
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

test("a run id that is not a known run reads no file", async () => {
  const dataDir = await tempDir("run-owner-ids-");
  const shell = await fakeShell(dataDir);
  const { owner } = makeOwner(dataDir, shell);
  await owner.initialize();
  await expect(owner.output("../../outside")).rejects.toThrow(/Unknown run/);
  await expect(owner.output("run-zz-000000")).rejects.toThrow(/Unknown run/);

  const badDir = await tempDir("run-owner-bad-id-");
  await writeFile(
    join(badDir, "runs.json"),
    JSON.stringify({ version: 1, runs: [finished("../x", "A", 1)], pinnedScriptIds: {} }),
  );
  const { owner: loader } = makeOwner(badDir, shell);
  await loader.initialize();
  expect(loader.list()).toEqual([]);
});

test("quit during a start leaves no process", async () => {
  const dataDir = await tempDir("run-owner-quit-start-");
  const shell = await fakeShell(dataDir);
  const { owner, commands } = makeOwner(dataDir, shell);
  await owner.initialize();
  const hold = holdFs("writeFile", (path) => path.endsWith(".log"));
  try {
    const started = owner.start("ws", dataDir, nodeScript("idle", "setInterval(() => {}, 1000)"));
    const outcome = started.then(
      () => "started",
      (error: Error) => error.message,
    );
    await until(() => hold.calls.length > 0);
    const quit = owner.stopAllForQuit();
    hold.release();
    await Promise.race([
      quit,
      new Promise((_, reject) => setTimeout(() => reject(new Error("quit hung")), 2000)),
    ]);
    expect(await outcome).toBe("The app is quitting");
    expect(commands.map((command) => command[0])).not.toContain("node");
    expect(owner.list()).toEqual([]);
  } finally {
    hold.restore();
  }
});

test("a start whose log cannot be created leaves no running run", async () => {
  const dataDir = await tempDir("run-owner-no-log-");
  await writeFile(join(dataDir, "runs"), "not a folder");
  const shell = await fakeShell(dataDir);
  const { owner } = makeOwner(dataDir, shell);
  await owner.initialize();
  await expect(owner.start("ws", dataDir, nodeScript("x", "0"))).rejects.toThrow();
  expect(owner.activeCount()).toBe(0);
  expect(owner.list()).toEqual([]);
});

test("quit waits for a group already being stopped", async () => {
  const root = await tempDir("run-owner-group-");
  const leader = join(root, "leader.js");
  await writeFile(
    leader,
    `const fs = require("node:fs");
const child = require("node:child_process").spawn(
  process.execPath,
  [
    "-e",
    "process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(" +
      JSON.stringify(${JSON.stringify(join(root, "ready"))}) +
      ", '1'); setInterval(() => {}, 1000)",
  ],
  { stdio: "ignore" },
);
fs.writeFileSync(${JSON.stringify(join(root, "child.pid"))}, String(child.pid));
setInterval(() => {}, 1000);
`,
  );
  const shell = await fakeShell(root);
  const { owner } = makeOwner(await tempDir("run-owner-data-"), shell, { stopGraceMs: 1200 });
  await owner.initialize();
  const run = await owner.start("ws", root, {
    id: "root:leader",
    source: "root",
    name: "leader",
    displayCommand: "node leader.js",
    argv: ["node", leader],
  });
  await until(async () => (await readdir(root)).includes("ready"));
  const childPid = Number(await readFile(join(root, "child.pid"), "utf8"));
  owner.stop(run.id);
  await until(() => owner.list()[0]?.state === "stopped");
  expect(alive(childPid)).toBe(true);
  await owner.stopAllForQuit();
  expect(alive(childPid)).toBe(false);
});

test("a stalled log disk keeps output bounded", async () => {
  test.setTimeout(60_000);
  const dataDir = await tempDir("run-owner-stall-");
  const shell = await fakeShell(dataDir);
  const { owner } = makeOwner(dataDir, shell);
  await owner.initialize();
  const hold = holdFs("appendFile", (path) => path.endsWith(".log"));
  const written: number[] = [];
  const seen = fsp.writeFile;
  const target = fsp as unknown as Record<string, unknown>;
  target.writeFile = async (...args: unknown[]) => {
    if (String(args[0]).endsWith(".log")) {
      const data = args[1];
      written.push(typeof data === "string" ? Buffer.byteLength(data) : (data as Buffer).length);
    }
    return (seen as (...a: unknown[]) => Promise<void>)(...args);
  };
  try {
    const run = await owner.start(
      "ws",
      dataDir,
      nodeScript(
        "flood",
        "for (let i = 0; i < 256; i++) process.stdout.write('x'.repeat(65536)); process.stdout.write('END\\n');",
      ),
    );
    await until(() => owner.list().every((entry) => entry.state !== "running"), 30_000);
    hold.release();
    await owner.flush();
    const total =
      hold.calls.reduce((sum, call) => sum + call.bytes, 0) + written.reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(SCRIPT_RUN_LOG_CAP_BYTES + 65536);
    const text = await readFile(join(dataDir, "runs", `${run.id}.log`), "utf8");
    expect(text.endsWith("END\n")).toBe(true);
  } finally {
    hold.restore();
    target.writeFile = seen;
  }
});

test("a pruned run's log is not recreated", async () => {
  const dataDir = await tempDir("run-owner-prune-");
  const future = (i: number) => new Date(Date.now() + 3_600_000 + i * 1000).toISOString();
  const saved = Array.from({ length: 49 }, (_, i) => ({
    ...finished(`run-keep${i}-000000`, "ws", 1),
    startedAt: future(i),
    endedAt: future(i),
  }));
  await writeFile(
    join(dataDir, "runs.json"),
    JSON.stringify({ version: 1, runs: saved, pinnedScriptIds: {} }),
  );
  const shell = await fakeShell(dataDir);
  const { owner } = makeOwner(dataDir, shell);
  await owner.initialize();
  const hold = holdFs("appendFile", (path) => path.endsWith(".log"));
  try {
    const a = await owner.start("ws", dataDir, nodeScript("a", "console.log('result')"));
    await until(() => owner.list().find((run) => run.id === a.id)?.state === "succeeded");
    await until(() => hold.calls.length > 0);
    await owner.start("ws", dataDir, nodeScript("b", "0"));
    hold.release();
    const logPath = join(dataDir, "runs", `${a.id}.log`);
    await until(async () => !(await exists(logPath)));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(await exists(logPath)).toBe(false);
    expect(owner.list().some((run) => run.id === a.id)).toBe(false);
  } finally {
    hold.restore();
  }
});

test("a long last line keeps its newest bytes in the capped log", async () => {
  const dataDir = await tempDir("run-owner-long-line-");
  const shell = await fakeShell(dataDir);
  const { owner } = makeOwner(dataDir, shell, { logCapBytes: 1000 });
  await owner.initialize();
  const run = await owner.start(
    "ws",
    dataDir,
    nodeScript("long", "process.stdout.write('x'.repeat(1200) + 'LAST\\n')"),
  );
  await until(() => owner.list().every((entry) => entry.state !== "running"));
  await owner.flush();
  const text = await readFile(join(dataDir, "runs", `${run.id}.log`), "utf8");
  expect(text.length).toBeGreaterThan(0);
  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(1000);
  expect(text.endsWith("LAST\n")).toBe(true);
});

test("a failing env command falls back to the main environment", async () => {
  const root = await tempDir("run-owner-env-fail-");
  const bin = join(root, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "env"), "#!/bin/sh\nexit 1\n");
  await chmod(join(bin, "env"), 0o755);
  const shell = await fakeShell(root);
  const baseEnv = { PATH: bin, KEEP: "yes" };
  const result = await readShellEnvironment(shell, baseEnv, (command, args, options) =>
    spawn(command, [...args], options),
  );
  expect(result).toEqual(baseEnv);
});

test("a shell that cannot be used still sets force color", async () => {
  const dataDir = await tempDir("run-owner-no-shell-");
  const inherited = process.env.FORCE_COLOR;
  delete process.env.FORCE_COLOR;
  const { owner } = makeOwner(dataDir, "unused", {
    getShell: () => {
      throw new Error("no shell");
    },
  });
  await owner.initialize();
  const run = await owner.start(
    "ws",
    dataDir,
    nodeScript("color", "console.log('FC=' + process.env.FORCE_COLOR)"),
  );
  await until(() => owner.list().every((entry) => entry.state !== "running"));
  expect((await owner.output(run.id)).text).toContain("FC=1");
  if (inherited !== undefined) process.env.FORCE_COLOR = inherited;
});

test("late output of a pruned run is dropped", async () => {
  const dataDir = await tempDir("run-owner-late-");
  const future = (i: number) => new Date(Date.now() + 3_600_000 + i * 1000).toISOString();
  const saved = Array.from({ length: 49 }, (_, i) => ({
    ...finished(`run-keep${i}-000000`, "ws", 1),
    startedAt: future(i),
    endedAt: future(i),
  }));
  await writeFile(
    join(dataDir, "runs.json"),
    JSON.stringify({ version: 1, runs: saved, pinnedScriptIds: {} }),
  );
  const release = join(dataDir, "release");
  const late = join(dataDir, "late.js");
  await writeFile(
    late,
    `const fs = require("node:fs");
const timer = setInterval(() => {
  if (!fs.existsSync(${JSON.stringify(release)})) return;
  clearInterval(timer);
  console.log("LATE");
}, 20);
`,
  );
  const leader = join(dataDir, "leader.js");
  await writeFile(
    leader,
    `const child = require("node:child_process").spawn(process.execPath, [${JSON.stringify(late)}], {
  stdio: ["ignore", "inherit", "inherit"],
});
child.unref();
`,
  );
  const shell = await fakeShell(dataDir);
  const children: ChildProcess[] = [];
  const chunks: string[] = [];
  const { owner } = makeOwner(dataDir, shell, {
    spawnProcess: (command, args, options: SpawnOptions) => {
      const child = spawn(command, [...args], options);
      children.push(child);
      return child;
    },
    onOutput: (chunk) => chunks.push(chunk.runId),
  });
  await owner.initialize();
  const a = await owner.start("ws", dataDir, {
    id: "root:leader",
    source: "root",
    name: "leader",
    displayCommand: "node leader.js",
    argv: ["node", leader],
  });
  const childOfA = children[children.length - 1]!;
  await until(() => owner.list().find((run) => run.id === a.id)?.state === "succeeded");
  await owner.start("ws", dataDir, nodeScript("b", "0"));
  const logPath = join(dataDir, "runs", `${a.id}.log`);
  await until(async () => !owner.list().some((run) => run.id === a.id) && !(await exists(logPath)));
  const before = chunks.filter((id) => id === a.id).length;

  await writeFile(release, "1");
  await once(childOfA, "close");
  await expect(owner.output(a.id)).rejects.toThrow(/Unknown run/);
  expect(chunks.filter((id) => id === a.id).length).toBe(before);
  expect(await exists(logPath)).toBe(false);
});
