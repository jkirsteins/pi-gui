import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const desktopDir = fileURLToPath(new URL("../../", import.meta.url));
const jiti = path.join(desktopDir, "../../node_modules/.bin/jiti");

async function command(file, args, env = {}, cwd = desktopDir) {
  try {
    const { stdout, stderr } = await run(file, args, {
      cwd,
      env: { ...process.env, ...env },
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    return { code: error.code, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

test("a busy machine is refused", async () => {
  const out = path.join(await mkdtemp(path.join(tmpdir(), "lag-workload-cli-")), "out");
  const built = path.join(desktopDir, "out", "main", "main.js");
  const before = existsSync(built) ? statSync(built).mtimeMs : undefined;
  const result = await command("pnpm", ["run", "perf:lag-workload", "--", "--out", out], {
    PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE: '{"load1":45,"cores":10,"machineCpuPct":90}',
  });
  assert.equal(result.code, 2, result.stderr);
  for (const text of ["machine is busy", "90%", "--force"]) {
    assert.ok(result.stderr.includes(text), `error output has ${text}: ${result.stderr}`);
  }
  assert.equal(existsSync(out), false, "the output folder was not created");
  const output = `${result.stdout}\n${result.stderr}`;
  assert.ok(!/vite|electron-vite|Running \d+ test/i.test(output), "nothing was built or launched");
  assert.equal(
    existsSync(built) ? statSync(built).mtimeMs : undefined,
    before,
    "the build output did not change",
  );
});

test("two smoke runs write one report with medians", { timeout: 20 * 60_000 }, async (t) => {
  const label = `lag-cli-${process.pid}-${Date.now()}`;
  const resultsDir = path.join(desktopDir, "lag-results");
  const before = new Set(existsSync(resultsDir) ? readdirSync(resultsDir) : []);
  const listFolders = () =>
    existsSync(resultsDir)
      ? readdirSync(resultsDir).filter((name) => name.endsWith(`-${label}`) && !before.has(name))
      : [];
  const canaryDir = path.join(desktopDir, "test-results", `lag-cli-canary-${label}`);
  const canary = path.join(canaryDir, "trace.zip");
  let canaryCreated = false;
  t.after(async () => {
    if (canaryCreated) await rm(canaryDir, { recursive: true, force: true });
    for (const name of listFolders()) {
      await rm(path.join(resultsDir, name), { recursive: true, force: true });
    }
  });
  mkdirSync(path.join(desktopDir, "test-results"), { recursive: true });
  mkdirSync(canaryDir);
  canaryCreated = true;
  writeFileSync(canary, "", { flag: "wx" });
  const result = await command(
    "pnpm",
    [
      "run",
      "perf:lag-workload",
      "--",
      "--force",
      "--runs",
      "2",
      "--size",
      "smoke",
      "--label",
      label,
    ],
    { PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE: undefined },
  );
  assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
  assert.ok(existsSync(canary), "earlier Playwright output survives");
  const folders = listFolders();
  assert.equal(folders.length, 1, `one new folder in lag-results: ${folders}`);
  assert.match(folders[0], new RegExp(`^\\d{4}-\\d{2}-\\d{2}T[\\d-]+Z-${label}$`));
  const out = path.join(resultsDir, folders[0]);
  for (const folder of ["run-1", "run-2"]) {
    const lastRun = JSON.parse(
      readFileSync(path.join(out, folder, "playwright", ".last-run.json"), "utf8"),
    );
    assert.equal(lastRun.status, "passed", `${folder} has its Playwright output`);
    const files = readdirSync(path.join(out, folder));
    const recordings = files.filter((name) => name.endsWith(".jsonl"));
    assert.equal(recordings.length, 1, `${folder} has one recording`);
    assert.ok(files.includes("workload.json"), `${folder} has workload.json`);
    const lines = readFileSync(path.join(out, folder, recordings[0]), "utf8")
      .trim()
      .split("\n");
    assert.equal(JSON.parse(lines[0]).type, "start");
    assert.equal(JSON.parse(lines.at(-1)).type, "end");
  }
  const report = readFileSync(path.join(out, "report.md"), "utf8");
  assert.ok(report.startsWith("# pi-gui lag report"));
  assert.match(report, /^\| run-1 \|/m);
  assert.match(report, /^\| run-2 \|/m);
  assert.match(report, /^\| Median of 2 runs \|/m);
});

test(
  "a smoke run with the blocking extension keeps main free",
  { timeout: 20 * 60_000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "lag-cli-ext-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const out = path.join(root, "out");
    const canary = path.join(root, "canary");
    mkdirSync(path.join(canary, "extensions"), { recursive: true });
    writeFileSync(path.join(canary, "settings.json"), '{"canary":true}\n');
    writeFileSync(path.join(canary, "extensions", "keep.ts"), "export default () => {};\n");
    const result = await command(
      "pnpm",
      [
        "--dir",
        desktopDir,
        "run",
        "perf:lag-workload",
        "--",
        "--force",
        "--runs",
        "1",
        "--size",
        "smoke",
        "--out",
        out,
        "--extension",
        "apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts",
      ],
      {
        PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE: undefined,
        PI_GUI_BLOCK_EXTENSION_MS: "1000",
        PI_CODING_AGENT_DIR: canary,
      },
      path.join(desktopDir, "../.."),
    );
    assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
    assert.match(
      readFileSync(path.join(out, "report.md"), "utf8"),
      /^- run-1: block-on-new-thread\.ts$/m,
    );
    const runDir = path.join(out, "run-1");
    const recordings = readdirSync(runDir).filter((name) => name.endsWith(".jsonl"));
    assert.equal(recordings.length, 1);
    const records = readFileSync(path.join(runDir, recordings[0]), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const mainPid = records.find((record) => record.type === "start").pid;
    assert.ok(Number.isInteger(mainPid), `main pid ${mainPid}`);
    const markers = readFileSync(path.join(runDir, "block-on-new-thread.log"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.ok(markers.length >= 3, `at least 3 marker lines: ${markers.length}`);
    for (const marker of markers) {
      assert.ok(marker.blockedMs >= 1000, `blockedMs ${marker.blockedMs}`);
      assert.ok(Number.isInteger(marker.pid), `marker pid ${marker.pid}`);
      assert.notEqual(marker.pid, mainPid);
    }
    const mainBlocks = records.filter(
      (record) => record.type === "block" && record.process === "main",
    );
    assert.ok(
      mainBlocks.every((record) => record.delay < 950),
      `main blocks: ${mainBlocks.map((record) => record.delay)}`,
    );
    assert.deepEqual(readdirSync(canary).sort(), ["extensions", "settings.json"]);
    assert.deepEqual(readdirSync(path.join(canary, "extensions")), ["keep.ts"]);
    assert.equal(readFileSync(path.join(canary, "settings.json"), "utf8"), '{"canary":true}\n');
    assert.equal(
      readFileSync(path.join(canary, "extensions", "keep.ts"), "utf8"),
      "export default () => {};\n",
    );
  },
);

function realPathOf(target) {
  let head = path.resolve(target);
  const tail = [];
  while (!existsSync(head)) {
    tail.unshift(path.basename(head));
    head = path.dirname(head);
  }
  return path.join(realpathSync(head), ...tail);
}

const repoRoot = path.join(desktopDir, "../..");

test(
  "the default results folder is outside every Playwright output folder",
  { timeout: 5 * 60_000 },
  async () => {
    const listed = await run("git", ["ls-files", "--", "*playwright*.config.*"], { cwd: repoRoot });
    const configs = listed.stdout.split("\n").filter(Boolean);
    assert.ok(configs.length > 0, "found Playwright configs");
    const defaultFolder = realPathOf(path.join(desktopDir, "lag-results"));
    for (const config of configs) {
      const { stdout } = await run(
        "pnpm",
        ["exec", "playwright", "test", "-c", config, "--list", "--reporter=json"],
        { cwd: repoRoot, maxBuffer: 256 * 1024 * 1024 },
      );
      const outputDirs = JSON.parse(stdout).config.projects.map((project) => project.outputDir);
      assert.ok(outputDirs.length > 0, `${config} reports an output folder`);
      for (const outputDir of outputDirs) {
        const relative = path.relative(realPathOf(outputDir), defaultFolder);
        const inside =
          relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
        assert.ok(!inside, `${defaultFolder} is inside ${outputDir} of ${config}`);
      }
    }
  },
);

test("git and prettier ignore the results folder", async () => {
  const file = "apps/desktop/lag-results/x/report.md";
  await run("git", ["check-ignore", "-q", file], { cwd: repoRoot });
  const { stdout } = await run("pnpm", ["exec", "prettier", "--file-info", file], {
    cwd: repoRoot,
  });
  assert.equal(JSON.parse(stdout).ignored, true);
});

test("the readme names the new default folder", async () => {
  const readme = readFileSync(path.join(desktopDir, "README.md"), "utf8");
  assert.ok(readme.includes("apps/desktop/lag-results/<timestamp>-<label>/"));
  const oldDefault = ["test-results", "lag-workload"].join("/");
  const grep = await run("git", ["grep", "-n", oldDefault, "--", ":!openspec", ":!backlog"], {
    cwd: repoRoot,
  }).then(
    () => 0,
    (error) => error.code,
  );
  assert.equal(grep, 1, "no file names the old default folder");
});
