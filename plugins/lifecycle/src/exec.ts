import { execFile } from "node:child_process";

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}
export type Exec = (
  cmd: string,
  args: string[],
  options: { cwd: string; timeoutMs?: number },
) => Promise<ExecResult>;

/** Runs a command and reports its exit code instead of throwing. */
export const nodeExec: Exec = (cmd, args, options) =>
  new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { cwd: options.cwd, timeout: options.timeoutMs ?? 0, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        resolve({
          code,
          stdout: String(stdout),
          stderr: String(stderr) || (error && code === 1 ? error.message : ""),
        });
      },
    );
  });
