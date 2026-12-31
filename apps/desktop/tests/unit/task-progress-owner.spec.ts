import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { nodeExec, type Exec } from "../../../../plugins/lifecycle/src/exec";
import { TaskProgressOwner } from "../../electron/workflows/task-progress-owner";

function makeRepo(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "task-progress-owner-")));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
      cwd: root,
      stdio: "pipe",
    });
  git("init", "-q", "-b", "main");
  const dir = join(root, ".pi-gui", "bundled-plugins", "lifecycle");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "state.json"), JSON.stringify({ stage: "build" }));
  writeFileSync(join(root, "a.txt"), "a\n");
  git("add", "a.txt");
  git("commit", "-q", "-m", "init");
  return root;
}

function owner(exec: Exec, leads: { key: string; path: string }[]) {
  return new TaskProgressOwner({
    now: () => Date.now(),
    leads: () => leads,
    exec,
    execTimeoutMs: 300,
    changed: () => {},
    warn: () => {},
  });
}

test("a hanging git call of one lead does not stop the other leads", async () => {
  test.setTimeout(15_000);
  const a = makeRepo();
  const b = makeRepo();
  const exec: Exec = (cmd, args, options) =>
    options.cwd === a && args[0] === "log"
      ? nodeExec("sleep", ["30"], options)
      : nodeExec(cmd, args, options);
  const o = owner(exec, [
    { key: "a", path: a },
    { key: "b", path: b },
  ]);
  await o.tick();
  expect(o.progressFor("b")?.short).toContain("commit 0m ago");
  expect(o.progressFor("a")).toBeDefined();
});

test("a tick during a pass is skipped, and a refresh runs one more pass", async () => {
  test.setTimeout(30_000);
  const repo = makeRepo();
  let count = 0;
  let hold: Promise<void> | undefined;
  let release = () => {};
  const setHold = () => {
    hold = new Promise<void>((resolve) => {
      release = () => {
        hold = undefined;
        resolve();
      };
    });
  };
  const exec: Exec = async (cmd, args, options) => {
    if (args[0] === "log") {
      count += 1;
      await hold;
    }
    return nodeExec(cmd, args, options);
  };
  const o = owner(exec, [{ key: "a", path: repo }]);

  setHold();
  const first = o.tick();
  const second = o.tick();
  await expect.poll(() => count).toBe(1);
  release();
  await Promise.all([first, second]);
  expect(count).toBe(1);

  setHold();
  const third = o.tick();
  await expect.poll(() => count).toBe(2);
  const refreshed = o.refresh();
  release();
  await refreshed;
  await third;
  expect(count).toBe(3);
});

test("a heavy task's size leads its progress, and a task without progress shows the size alone", async () => {
  const building = makeRepo();
  const discussing = makeRepo();
  writeFileSync(
    join(discussing, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "discuss" }),
  );
  const freeform = realpathSync(mkdtempSync(join(tmpdir(), "task-progress-owner-")));
  const light = makeRepo();
  const heavy = new Map([
    [building, "38 GB"],
    [discussing, "6.1 GB"],
    [freeform, "155 GB"],
  ]);
  const o = new TaskProgressOwner({
    now: () => Date.now(),
    leads: () => [
      { key: "building", path: building },
      { key: "discussing", path: discussing },
      { key: "freeform", path: freeform },
      { key: "light", path: light },
    ],
    exec: nodeExec,
    execTimeoutMs: 5_000,
    changed: () => {},
    warn: () => {},
    heavy: (path) => heavy.get(path),
  });
  await o.tick();
  const built = o.progressFor("building")!;
  expect(built.short).toMatch(/^38 GB - .*commit 0m ago/);
  expect(built.stageShort).toMatch(/^38 GB - Build/);
  expect(built.line).toMatch(/^Disk 38 GB \| Stage: Build/);
  expect(built.disk).toBe("38 GB");
  expect(o.progressFor("discussing")).toEqual({
    line: "Disk 6.1 GB",
    short: "6.1 GB",
    stageShort: "6.1 GB",
    disk: "6.1 GB",
  });
  expect(o.progressFor("freeform")).toEqual({
    line: "Disk 155 GB",
    short: "155 GB",
    stageShort: "155 GB",
    disk: "155 GB",
  });
  expect(o.progressFor("light")!.short).not.toContain("GB");
  expect(o.progressFor("light")).not.toHaveProperty("disk");
});
