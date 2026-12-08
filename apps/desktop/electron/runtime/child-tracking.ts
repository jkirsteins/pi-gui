import type { ChildProcess } from "node:child_process";

/**
 * Reports every process group this process starts: a child spawned with `detached: true`, as
 * pi's shell tool and MCP clients start theirs. A crashed runtime cannot end them, so main ends
 * them from these reports. Children that are not their own group are not tracked.
 */
export function trackChildProcessGroups(report: (pgid: number) => void): void {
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
    if (options?.detached === true && child.pid !== undefined) report(child.pid);
    return child;
  };
  childProcess.spawn = tracked as typeof childProcess.spawn;
  syncBuiltinESMExports();
}
