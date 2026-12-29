import { execFile } from "node:child_process";
import type { GhRunner } from "./merge-queue-owner";

const GH_TIMEOUT_MS = 30_000;

/** Runs `gh` from PATH and resolves to its output. The queue owner never runs anything else. */
export const runGh: GhRunner = (args) =>
  new Promise((resolve, reject) => {
    execFile(
      "gh",
      [...args],
      { timeout: GH_TIMEOUT_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
