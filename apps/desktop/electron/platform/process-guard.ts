import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const MAX_STARTS = 3;
const READY_LIMIT_MS = 10_000;

export interface ProcessGuard {
  /** Resolves when the run is recorded, or when no watchdog will run. Never rejects. */
  readonly ready: Promise<void>;
}

/**
 * macOS only. A watchdog helper ends every process of pi-gui's coalition once main is gone, and
 * leftovers of earlier runs. It exits at once when pi-gui does not lead its coalition.
 */
export function startProcessGuard(options: {
  readonly helperPath: string;
  readonly recordsDir: string;
}): ProcessGuard {
  let settle: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    const limit = setTimeout(resolve, READY_LIMIT_MS);
    settle = () => {
      clearTimeout(limit);
      resolve();
    };
  });

  // The watchdog prints its coalition id once the record exists.
  const start = (attempt: number): void => {
    let output = "";
    let recorded = false;
    const failed = (reason: unknown): void => {
      if (attempt < MAX_STARTS) {
        start(attempt + 1);
        return;
      }
      console.error("[main] The process guard failed", reason);
      settle();
    };
    try {
      // Detached: a watchdog in the process group of an agent's shell dies with that shell.
      const watchdog = spawn(
        options.helperPath,
        ["watch", String(process.pid), options.recordsDir],
        { detached: true, cwd: "/", stdio: ["ignore", "pipe", "ignore"] },
      );
      let spawnError: Error | undefined;
      watchdog.on("error", (error) => {
        spawnError = error;
      });
      watchdog.stdout.on("data", (chunk: Buffer) => {
        output += chunk.toString("utf8");
        if (!recorded && /^\d+\n/.test(output)) {
          recorded = true;
          settle();
        }
      });
      watchdog.on("close", (code, signal) => {
        if (recorded) return;
        // Exit code 0 without an id: pi-gui does not lead its coalition.
        if (code === 0) settle();
        else failed(spawnError ?? signal ?? code);
      });
      watchdog.unref();
    } catch (error) {
      failed(error);
    }
  };

  try {
    mkdirSync(options.recordsDir, { recursive: true });
    start(1);
  } catch (error) {
    console.error("[main] The process guard failed", error);
    settle();
  }
  return { ready };
}
