import { execFile } from "node:child_process";
import type { ClaudeCodeStatus } from "../../contracts/ipc";

const CHECK_TIMEOUT_MS = 15_000;

export interface ClaudeCodeCheckHost {
  /** Whether the bundled Claude bridge is switched on, so Claude Code matters at all. */
  readonly isBridgeActive: () => boolean;
  /** The first executable `claude` on the app's PATH. */
  readonly findClaude: () => string | undefined;
  readonly publish: (status: ClaudeCodeStatus) => void;
}

interface RunResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly failed: boolean;
}

function runClaudeAuthStatus(claude: string): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      claude,
      ["auth", "status"],
      { timeout: CHECK_TIMEOUT_MS, env: process.env, windowsHide: true },
      (error, stdout, stderr) => resolve({ stdout, stderr, failed: error !== null }),
    );
  });
}

function parseLoggedIn(stdout: string): boolean | undefined {
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (typeof parsed === "object" && parsed !== null && "loggedIn" in parsed) {
      return typeof parsed.loggedIn === "boolean" ? parsed.loggedIn : undefined;
    }
  } catch {
    // not JSON
  }
  return undefined;
}

/** Runs `claude auth status` for the bundled bridge and keeps what it found. */
export class ClaudeCodeCheck {
  private status: ClaudeCodeStatus = { state: "off" };
  private generation = 0;

  constructor(private readonly host: ClaudeCodeCheckHost) {}

  get(): ClaudeCodeStatus {
    return this.status;
  }

  /** Reads the state again. The last result for a run that a newer run replaced is dropped. */
  async check(): Promise<ClaudeCodeStatus> {
    const generation = ++this.generation;
    const next = await this.read();
    if (generation === this.generation) {
      this.status = next;
      this.host.publish(next);
    }
    return this.status;
  }

  private async read(): Promise<ClaudeCodeStatus> {
    if (!this.host.isBridgeActive()) return { state: "off" };
    const claude = this.host.findClaude();
    if (!claude) return { state: "missing" };
    const result = await runClaudeAuthStatus(claude);
    const loggedIn = parseLoggedIn(result.stdout);
    if (loggedIn === true) return { state: "ok" };
    if (loggedIn === false) return { state: "logged-out" };
    return {
      state: "failed",
      detail: (result.stderr || result.stdout).trim().slice(0, 500) || "claude auth status failed",
    };
  }
}
