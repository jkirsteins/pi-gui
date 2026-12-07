import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * The `backlog` executable, found as the lifecycle finds it: through a login shell, because an app
 * started from the Dock has a short PATH. The bare name is the fallback.
 */
export async function resolveBacklogExecutable(): Promise<string> {
  try {
    const [command, args] =
      process.platform === "win32"
        ? ["where", ["backlog"]]
        : ["bash", ["-lc", "command -v backlog"]];
    const { stdout } = await execFileAsync(command as string, args as string[], {
      timeout: 10_000,
    });
    return stdout.split(/\r?\n/)[0]?.trim() || "backlog";
  } catch {
    return "backlog";
  }
}
