import { execFile } from "node:child_process";

/** One process as the system lists it: its id, its process group and when it started. */
export interface ProcessInfo {
  readonly pid: number;
  readonly pgid: number;
  /** The start time exactly as the system prints it; compared only for equality. */
  readonly startTime: string;
}

export type SignalTarget = { readonly pid: number } | { readonly pgid: number };

/**
 * Every process on the machine, from one `ps` run. Windows has no process groups and no `ps`;
 * there the list is empty, so nothing is ever matched and nothing is ended.
 */
export function inspectProcesses(): Promise<ProcessInfo[]> {
  if (process.platform === "win32") return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    execFile(
      "ps",
      ["-A", "-o", "pid=,pgid=,lstart="],
      { maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(parseProcessList(stdout));
      },
    );
  });
}

export function parseProcessList(output: string): ProcessInfo[] {
  const list: ProcessInfo[] = [];
  for (const line of output.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    list.push({ pid: Number(match[1]), pgid: Number(match[2]), startTime: match[3]! });
  }
  return list;
}

/** SIGKILL to one process or to a whole process group; a target already gone is fine. */
export function signalProcess(target: SignalTarget): void {
  try {
    process.kill("pid" in target ? target.pid : -target.pgid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}
