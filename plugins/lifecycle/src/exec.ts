import { spawn } from "node:child_process";

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
  killed?: "timeout" | "abort";
  /** The command's process group, set by nodeExec when the command ended by itself. */
  group?: number;
}
export type Exec = (
  cmd: string,
  args: string[],
  options: {
    cwd: string;
    timeoutMs?: number;
    input?: string;
    env?: Record<string, string>;
    signal?: AbortSignal;
  },
) => Promise<ExecResult>;

const MAX_OUTPUT = 16 * 1024 * 1024;
const KILL_GRACE_MS = 2000;
const CLOSE_WAIT_MS = 1000;

/** Runs a command in its own process group and reports its exit code instead of throwing. */
export const nodeExec: Exec = (cmd, args, options) =>
  new Promise((resolve) => {
    if (options.signal?.aborted) {
      resolve({ code: 130, stdout: "", stderr: "", killed: "abort" });
      return;
    }
    const win = process.platform === "win32";
    const child = spawn(cmd, args, {
      cwd: options.cwd,
      detached: !win,
      stdio: ["pipe", "pipe", "pipe"],
      ...(options.env ? { env: { ...process.env, ...options.env } } : {}),
    });
    let stdout = "";
    let stderr = "";
    let killed: "timeout" | "abort" | undefined;
    let done = false;
    const timers: NodeJS.Timeout[] = [];
    const intervals: NodeJS.Timeout[] = [];
    let closed = false;
    const finish = (result: ExecResult) => {
      if (done) return;
      done = true;
      for (const t of timers) clearTimeout(t);
      for (const t of intervals) clearInterval(t);
      options.signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const keepTail = (text: string) => (text.length > MAX_OUTPUT ? text.slice(-MAX_OUTPUT) : text);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => (stdout = keepTail(stdout + d)));
    child.stderr.on("data", (d: string) => (stderr = keepTail(stderr + d)));
    const signalGroup = (sig: NodeJS.Signals) => {
      try {
        if (win || child.pid === undefined) child.kill(sig);
        else process.kill(-child.pid, sig);
      } catch {
        // already gone
      }
    };
    const groupAlive = (): boolean => {
      if (win || child.pid === undefined) return false;
      try {
        process.kill(-child.pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const settleKilled = () => {
      if (closed && !groupAlive()) finish(killedResult());
    };
    const killedResult = (): ExecResult => ({
      code: killed === "timeout" ? 124 : 130,
      stdout,
      stderr,
      killed,
    });
    const kill = (reason: "timeout" | "abort") => {
      if (killed || done) return;
      killed = reason;
      signalGroup("SIGTERM");
      intervals.push(setInterval(settleKilled, 100));
      timers.push(
        setTimeout(() => {
          if (groupAlive()) signalGroup("SIGKILL");
          settleKilled();
          timers.push(
            setTimeout(() => {
              child.stdout.destroy();
              child.stderr.destroy();
              finish(killedResult());
            }, CLOSE_WAIT_MS),
          );
        }, KILL_GRACE_MS),
      );
    };
    function onAbort() {
      kill("abort");
    }
    if (options.timeoutMs && options.timeoutMs > 0) {
      timers.push(setTimeout(() => kill("timeout"), options.timeoutMs));
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (error) => finish({ code: 1, stdout, stderr: stderr || error.message }));
    child.on("close", (code) => {
      closed = true;
      if (killed) return settleKilled();
      finish({
        code: code ?? 1,
        stdout,
        stderr,
        ...(!win && child.pid !== undefined ? { group: child.pid } : {}),
      });
    });
    child.stdin.on("error", () => {});
    if (options.input !== undefined) child.stdin.end(options.input);
    else child.stdin.end();
  });

/** Kills a process group left behind by a command that ended; an empty group is not an error. */
export function killGroup(group: number): void {
  try {
    process.kill(-group, "SIGKILL");
  } catch {
    // no process is left in the group
  }
}

/** A program to run in place of a tool's bare name: the program, its leading arguments and its environment. */
export interface ToolCommand {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export interface Tools {
  openspec: ToolCommand;
  backlog: ToolCommand;
}

/** Runs `openspec` and `backlog` through the given commands; every other command is passed on. */
export function withTools(exec: Exec, tools: Tools): Exec {
  return (cmd, args, options) => {
    const tool =
      cmd === "openspec" ? tools.openspec : cmd === "backlog" ? tools.backlog : undefined;
    if (!tool) return exec(cmd, args, options);
    return exec(tool.command, [...tool.args, ...args], {
      ...options,
      env: { ...tool.env, ...options.env },
    });
  };
}
