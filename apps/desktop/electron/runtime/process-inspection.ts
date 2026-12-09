import { execFile } from "node:child_process";

/** One process as the system lists it: its id, its process group and when it started. */
export interface ProcessInfo {
  readonly pid: number;
  readonly pgid: number;
  /** As `ps` prints it (`lstart`); `Date.parse` reads it. */
  readonly startTime: string;
}

/** Every process on the machine, from one `ps` run. Windows has no process groups: empty. */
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
        const list: ProcessInfo[] = [];
        for (const line of stdout.split("\n")) {
          const match = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
          if (match)
            list.push({ pid: Number(match[1]), pgid: Number(match[2]), startTime: match[3]! });
        }
        resolve(list);
      },
    );
  });
}

/** SIGKILL to a whole process group; a group already gone is fine. */
export function signalProcessGroup(pgid: number): void {
  try {
    process.kill(-pgid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}
