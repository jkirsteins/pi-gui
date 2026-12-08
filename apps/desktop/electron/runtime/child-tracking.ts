import type { ChildProcess } from "node:child_process";

/** A child process a runtime started, as main needs it to end the child if the runtime dies. */
export interface TrackedChild {
  readonly pid: number;
  /** Started in its own process group, so its whole group can be ended. */
  readonly group: boolean;
}

/**
 * Reports every child process this process starts, and its exit. A crashed runtime cannot end
 * its children (shell commands, local MCP servers), so main ends them from these reports.
 * Patches `child_process.spawn`, which `exec`, `execFile` and `fork` do not go through; the
 * shell tool and MCP clients use `spawn`.
 */
export function trackChildProcesses(report: {
  started(child: TrackedChild): void;
  exited(pid: number): void;
}): void {
  // The module object itself: named ES imports of `spawn` follow it after `syncBuiltinESMExports`.
  const childProcess = process.getBuiltinModule("node:child_process");
  const { syncBuiltinESMExports } = process.getBuiltinModule("node:module");
  const original = childProcess.spawn;
  const tracked = function (this: unknown, ...args: unknown[]): ChildProcess {
    const child = (original as (...a: unknown[]) => ChildProcess).apply(this, args);
    const options = args.find(
      (arg): arg is { detached?: boolean } =>
        typeof arg === "object" && arg !== null && !Array.isArray(arg),
    );
    const pid = child.pid;
    if (pid !== undefined) {
      report.started({ pid, group: options?.detached === true });
      child.once("exit", () => report.exited(pid));
    }
    return child;
  };
  childProcess.spawn = tracked as typeof childProcess.spawn;
  syncBuiltinESMExports();
}
