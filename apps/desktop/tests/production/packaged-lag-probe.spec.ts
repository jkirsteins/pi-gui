import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { LagRecord } from "../../electron/diagnostics/lag-probe-format";
import { resolvePackagedAppBundle } from "../helpers/electron-app";

const run = promisify(execFile);

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function firstRecord(directory: string): Promise<LagRecord | undefined> {
  if (!existsSync(directory)) return undefined;
  const name = (await readdir(directory)).find((entry) => entry.endsWith(".jsonl"));
  if (!name) return undefined;
  const first = (await readFile(join(directory, name), "utf8")).split("\n")[0];
  return first ? (JSON.parse(first) as LagRecord) : undefined;
}

test("the packaged app started with open --env records", async () => {
  test.skip(process.platform !== "darwin", "open --env exists only on macOS");
  test.setTimeout(120_000);
  const bundle = await resolvePackagedAppBundle();
  const userDataDir = await mkdtemp(join(tmpdir(), "pi-gui-packaged-lag-probe-"));
  const agentDir = join(userDataDir, "agent");
  await mkdir(agentDir, { recursive: true });
  await run("open", [
    "-n",
    "-a",
    bundle,
    "--env",
    "PI_GUI_LAG_PROBE=1",
    "--env",
    `PI_APP_USER_DATA_DIR=${userDataDir}`,
    "--env",
    "PI_APP_TEST_MODE=background",
    "--env",
    `PI_CODING_AGENT_DIR=${agentDir}`,
  ]);
  let pid: number | undefined;
  try {
    await expect
      .poll(async () => (await firstRecord(join(userDataDir, "lag-probe")))?.type, {
        timeout: 60_000,
      })
      .toBe("start");
    const start = await firstRecord(join(userDataDir, "lag-probe"));
    if (start?.type !== "start") throw new Error("no start record");
    pid = start.pid;
    expect(isRunning(pid)).toBe(true);
  } finally {
    if (pid !== undefined) {
      process.kill(pid, "SIGTERM");
      await expect
        .poll(() => isRunning(pid ?? 0), { timeout: 15_000 })
        .toBe(false)
        .catch(() => {
          process.kill(pid ?? 0, "SIGKILL");
        });
    }
  }
});
