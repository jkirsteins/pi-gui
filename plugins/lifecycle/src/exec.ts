import { execFile } from "node:child_process";

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}
export type Exec = (
  cmd: string,
  args: string[],
  options: { cwd: string; timeoutMs?: number; input?: string; env?: Record<string, string> },
) => Promise<ExecResult>;

/** Runs a command and reports its exit code instead of throwing. */
export const nodeExec: Exec = (cmd, args, options) =>
  new Promise((resolve) => {
    const child = execFile(
      cmd,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 0,
        maxBuffer: 16 * 1024 * 1024,
        ...(options.env ? { env: { ...process.env, ...options.env } } : {}),
      },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        resolve({
          code,
          stdout: String(stdout),
          stderr: String(stderr) || (error && code === 1 ? error.message : ""),
        });
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
  });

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
