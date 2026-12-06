/**
 * Runs the `pi mcp` subcommands of the pi this package ships with: `list --json`, `login` and
 * `logout`. The bundled CLI is started with the current executable as plain Node
 * (`ELECTRON_RUN_AS_NODE=1` makes Electron's binary behave like `node`), never with a `pi` found on
 * the PATH, whose version may differ.
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface RunMcpCliOptions {
  /** The agent directory the CLI reads `mcp.json` and `mcp-auth.json` from. */
  readonly agentDir: string;
  /** The folder whose `.pi/mcp.json` joins the global file. */
  readonly cwd: string;
  /** Extra environment variables for the CLI, over the current process's. */
  readonly env?: Readonly<Record<string, string>>;
  /** Kills the CLI when aborted. */
  readonly signal?: AbortSignal;
  /** Called with each piece of stdout as it arrives, before the CLI exits. */
  readonly onStdout?: (chunk: string) => void;
}

export interface McpCliResult {
  readonly stdout: string;
  readonly stderr: string;
  /** Null when the CLI was killed by a signal. */
  readonly exitCode: number | null;
}

/** The bundled CLI file. The package's `exports` map does not list it, so it is found beside its entry. */
export function resolveBundledPiCliPath(): string {
  const entry = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent"));
  return join(dirname(entry), "bundle", "cli.js");
}

/** Runs `pi mcp <args>`. Resolves with the output when the CLI exits, whatever its exit code. */
export function runMcpCli(
  args: readonly string[],
  options: RunMcpCliOptions,
): Promise<McpCliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [resolveBundledPiCliPath(), "mcp", ...args], {
      cwd: options.cwd,
      env: {
        ...process.env,
        ...options.env,
        ELECTRON_RUN_AS_NODE: "1",
        PI_CODING_AGENT_DIR: options.agentDir,
      },
      stdio: ["ignore", "pipe", "pipe"],
      ...(options.signal ? { signal: options.signal } : {}),
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      options.onStdout?.(chunk);
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      // An abort kills the child, and "close" then reports the output so far.
      if (error.name !== "AbortError") reject(error);
    });
    child.on("close", (exitCode) => resolve({ stdout, stderr, exitCode }));
  });
}
