import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const desktopDir = fileURLToPath(new URL("../../", import.meta.url));
const jiti = path.join(desktopDir, "../../node_modules/.bin/jiti");

async function command(file, args, env = {}) {
  try {
    const { stdout, stderr } = await run(file, args, {
      cwd: desktopDir,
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

test("two smoke runs write one report with medians", { timeout: 20 * 60_000 }, async () => {
  const out = path.join(await mkdtemp(path.join(tmpdir(), "lag-workload-cli-")), "out");
  const result = await command(
    "pnpm",
    ["run", "perf:lag-workload", "--", "--force", "--runs", "2", "--size", "smoke", "--out", out],
    { PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE: undefined },
  );
  assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
  for (const folder of ["run-1", "run-2"]) {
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
