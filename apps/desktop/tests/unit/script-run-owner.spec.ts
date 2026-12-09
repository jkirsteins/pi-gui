import { execFileSync, spawn, type SpawnOptions } from "node:child_process";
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
import { retainNewestRuns } from "../../electron/project-runs/script-run-store";

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

async function fakeShell(root: string): Promise<string> {
  const shell = join(root, "fake-shell.sh");
  await writeFile(
    shell,
    '#!/bin/sh\nPI_RUN_MARK=from-shell\nexport PI_RUN_MARK\nexec /bin/sh -c "$2"\n',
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
  const owner = new ScriptRunOwner({
    userDataDir,
    getShell: () => shell,
    spawnProcess: (command, args, options: SpawnOptions) => {
      commands.push([command, ...args]);
      return spawn(command, [...args], options);
    },
    onChanged: () => {},
    onOutput: () => {},
    onEndedByItself: () => {},
    ...extra,
  });
  return { owner, commands };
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
  const { owner, commands } = makeOwner(await tempDir("run-owner-data-"), shell);
  await owner.initialize();
  const script = (await discoverProjectScripts(sub))[0]!.scripts[0]!;

  const run = await owner.start("ws", sub, script);
  await until(() => owner.list().every((entry) => entry.state !== "running"));

  expect(commands.map((command) => command[0])).toEqual([shell, "npm"]);
  expect(commands[1]).toEqual(["npm", "run", "x"]);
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
    kept.filter((run) => run.workspaceId === workspaceId).map((run) => run.id);
  expect(keptIds("A")).toContain("a-active");
  expect(keptIds("A")).toHaveLength(50);
  expect(keptIds("A")).not.toContain("a-0");
  expect(keptIds("A")).toContain("a-54");
  expect(keptIds("B")).toHaveLength(3);

  const dataDir = await tempDir("run-owner-load-");
  await mkdir(join(dataDir, "runs"));
  const saved = [
    ...Array.from({ length: 53 }, (_, i) => finished(`old-${i}`, "A", i + 1)),
    {
      ...finished("live", "A", 100),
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
  const logs = await readdir(join(dataDir, "runs"));
  expect(logs).toHaveLength(50);
  for (const id of ["old-0", "old-1", "old-2", "old-3"]) {
    expect(logs).not.toContain(`${id}.log`);
  }
  const live = loaded.find((run) => run.id === "live")!;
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
