import { execSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const relayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The repository installs with node-linker=hoisted, so the binary is usually at the repository root.
export const wranglerBin = [
  path.join(relayDir, "node_modules", ".bin", "wrangler"),
  path.join(relayDir, "..", "..", "node_modules", ".bin", "wrangler"),
].find((candidate) => existsSync(candidate));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const groupAlive = (pgid) => {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
};

async function waitForGroupExit(pgid, ms) {
  const deadline = Date.now() + ms;
  while (groupAlive(pgid)) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}

// With `commit`, the relay runs the code of that git commit (`apps/relay/src` and `wrangler.jsonc`).
// With both `port` and `persistDir`, the relay starts again in place after `stop({ keep: true })`.
export async function startRelay({ port: givenPort, persistDir: givenPersistDir, commit } = {}) {
  const port = givenPort ?? (await freePort());
  const temp = givenPersistDir ? undefined : mkdtempSync(path.join(tmpdir(), "pi-relay-"));
  const persistDir = givenPersistDir ?? path.join(temp, "state");
  let cwd = relayDir;
  let codeDir;
  if (commit) {
    codeDir = mkdtempSync(path.join(tmpdir(), "pi-relay-code-"));
    execSync(
      `git archive ${commit} apps/relay/wrangler.jsonc apps/relay/src | tar -x -C "${codeDir}"`,
      { cwd: path.join(relayDir, "..", ".."), stdio: "pipe" },
    );
    cwd = path.join(codeDir, "apps", "relay");
  }
  const child = spawn(
    wranglerBin,
    ["dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", persistDir],
    {
      cwd,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    },
  );
  let output = "";
  let earlyExitReject;
  let readyTimer;
  const ready = new Promise((resolve, reject) => {
    earlyExitReject = reject;
    readyTimer = setTimeout(
      () => reject(new Error(`wrangler dev not ready in 60 s:\n${output}`)),
      60_000,
    );
    const onData = (chunk) => {
      output += chunk;
      if (output.includes("Ready on")) {
        clearTimeout(readyTimer);
        resolve();
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.once("exit", onEarlyExit);
  });
  function onEarlyExit(code) {
    clearTimeout(readyTimer);
    earlyExitReject(new Error(`wrangler dev exited with ${code}:\n${output}`));
  }
  const stop = async ({ keep = false } = {}) => {
    clearTimeout(readyTimer);
    child.off("exit", onEarlyExit);
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // the group is already gone
    }
    if (!(await waitForGroupExit(child.pid, 15_000))) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // the group is already gone
      }
      if (!(await waitForGroupExit(child.pid, 5_000))) {
        throw new Error("wrangler dev did not stop");
      }
    }
    if (codeDir) rmSync(codeDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    if (keep || !temp) return persistDir;
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    return undefined;
  };
  try {
    await ready;
  } catch (error) {
    await stop();
    throw error;
  }
  return { url: `ws://127.0.0.1:${port}`, port, persistDir, pgid: child.pid, stop };
}
