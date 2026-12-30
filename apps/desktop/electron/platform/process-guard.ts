import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";

const MAX_STARTS = 3;
const READY_LIMIT_MS = 10_000;

export interface ProcessGuard {
  /** Resolves when the run is recorded, or when no watchdog will run. Never rejects. */
  readonly ready: Promise<void>;
  /** Ends every other process of pi-gui's coalition. Never rejects. */
  endOtherProcesses(sparePids: readonly number[]): Promise<void>;
  /** Makes app.relaunch() open the new app in its own coalition. */
  relaunchOptions(): { execPath: string; args: string[] } | undefined;
}

/**
 * macOS only. A watchdog helper ends every process of pi-gui's coalition once main is gone, and
 * leftovers of earlier runs. It exits at once when pi-gui does not lead its coalition.
 */
export function startProcessGuard(options: {
  readonly helperPath: string;
  readonly recordsDir: string;
  readonly appBundle: string;
  readonly background: boolean;
}): ProcessGuard {
  let settle: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    const limit = setTimeout(resolve, READY_LIMIT_MS);
    settle = () => {
      clearTimeout(limit);
      resolve();
    };
  });

  let coalitionId: string | undefined;
  let guard: ChildProcess | undefined;

  // The watchdog prints its coalition id once the record exists.
  const start = (attempt: number): void => {
    let output = "";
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
        const id = /^(\d+)\n/.exec(output)?.[1];
        if (!coalitionId && id) {
          coalitionId = id;
          guard = watchdog;
          settle();
        }
      });
      watchdog.on("close", (code, signal) => {
        if (coalitionId) return;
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
  const endOtherProcesses = async (sparePids: readonly number[]): Promise<void> => {
    const id = coalitionId;
    if (!id) return;
    // The pid of a watchdog that is gone can belong to another process by now.
    const running = guard?.exitCode === null && guard.signalCode === null ? guard.pid : undefined;
    const spared = [...sparePids, ...(running ? [running] : [])];
    try {
      await new Promise<void>((resolve, reject) => {
        const helper = spawn(options.helperPath, ["end", id, ...spared.map(String)], {
          cwd: "/",
          stdio: "ignore",
        });
        helper.on("error", reject);
        helper.on("close", () => resolve());
      });
    } catch (error) {
      console.error("[main] Ending leftover processes failed", error);
    }
  };

  const relaunchOptions = () => {
    if (!coalitionId) return undefined;
    // It would otherwise end `open` before the new app starts. Its record stays for the new one.
    guard?.kill("SIGKILL");
    return {
      execPath: "/usr/bin/open",
      args: [
        "-n",
        ...(options.background ? ["-g"] : []),
        options.appBundle,
        "--args",
        ...process.argv.slice(1),
      ],
    };
  };

  return { ready, endOtherProcesses, relaunchOptions };
}
