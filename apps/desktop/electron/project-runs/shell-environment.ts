import type { ChildProcess, SpawnOptions } from "node:child_process";
import { randomBytes } from "node:crypto";

export type SpawnProcess = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess;

export const SHELL_ENVIRONMENT_TIMEOUT_MS = 10_000;

/** What the shell reports as its environment when started as a login, interactive shell. */
export async function readShellEnvironment(
  shell: string,
  baseEnv: Record<string, string>,
  spawnProcess: SpawnProcess,
  timeoutMs = SHELL_ENVIRONMENT_TIMEOUT_MS,
): Promise<Record<string, string>> {
  if (process.platform === "win32") return baseEnv;
  const marker = `__pi_env_${randomBytes(8).toString("hex")}__`;
  const command = `printf '%s' '${marker}'; command env -0 && printf '%s' '${marker}'`;
  return new Promise((resolve) => {
    let settled = false;
    let stdout = "";
    const finish = (env: Record<string, string>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(env);
    };
    const fallback = (reason: string) => {
      console.warn(`[project-runs] could not read the shell environment (${reason})`);
      finish(baseEnv);
    };
    let child: ChildProcess;
    try {
      child = spawnProcess(shell, ["-ilc", command], {
        env: baseEnv,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      });
    } catch (error) {
      console.warn("[project-runs] could not start the shell to read its environment", error);
      resolve(baseEnv);
      return;
    }
    const timer = setTimeout(() => {
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
      fallback("timed out");
    }, timeoutMs);
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (data: string) => {
      stdout += data;
    });
    child.stderr?.resume();
    child.on("error", (error) => fallback(error.message));
    child.on("close", (code) => {
      if (code !== 0) return fallback(`exit ${code ?? "signal"}`);
      const first = stdout.indexOf(marker);
      const last = stdout.lastIndexOf(marker);
      if (first < 0 || last <= first) return fallback("no marker");
      const env: Record<string, string> = {};
      for (const entry of stdout.slice(first + marker.length, last).split("\0")) {
        const eq = entry.indexOf("=");
        if (eq > 0) env[entry.slice(0, eq)] = entry.slice(eq + 1);
      }
      finish(env);
    });
  });
}
