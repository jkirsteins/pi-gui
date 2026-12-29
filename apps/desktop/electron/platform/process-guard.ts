import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

/**
 * macOS only. A watchdog helper ends every process of pi-gui's coalition once main is gone, and
 * leftovers of earlier runs. It exits at once when pi-gui does not lead its coalition.
 */
export function startProcessGuard(options: {
  readonly helperPath: string;
  readonly recordsDir: string;
}): void {
  try {
    mkdirSync(options.recordsDir, { recursive: true });
    // Detached: a watchdog in the process group of an agent's shell dies with that shell.
    const watchdog = spawn(options.helperPath, ["watch", String(process.pid), options.recordsDir], {
      detached: true,
      cwd: "/",
      stdio: "ignore",
    });
    watchdog.on("error", (error) => console.error("[main] The process guard failed", error));
    watchdog.unref();
  } catch (error) {
    console.error("[main] The process guard failed", error);
  }
}
