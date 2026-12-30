import { spawn } from "node:child_process";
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

/** A frozen copy of the relay code of commit 72412d28, which has no handover support. */
export const RELAY_WITHOUT_HANDOVER_DIR = path.join(
  relayDir,
  "test",
  "fixtures",
  "relay-without-handover",
);

/** A frozen copy of the relay code of commit 2ff369654, before `unpair`, `known` and `seen_at`. */
export const RELAY_BEFORE_UNPAIR_DIR = path.join(
  relayDir,
  "test",
  "fixtures",
  "relay-before-unpair",
);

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

// With `dir`, the relay runs the code in that folder (a `wrangler.jsonc` and its `src`).
// With both `port` and `persistDir`, the relay starts again in place after `stop({ keep: true })`.
// By default the relay runs in development mode. `production: true` leaves `RELAY_MODE` out.
// `testRoot` (a DER Buffer) is given as `APP_ATTEST_TEST_ROOT`. `vars` (names to values) are
// given as `--var NAME:VALUE`. `output()` gives the runtime's stdout and stderr so far.
export async function startRelay({
  port: givenPort,
  persistDir: givenPersistDir,
  dir,
  production = false,
  testRoot,
  vars = {},
} = {}) {
  const port = givenPort ?? (await freePort());
  const temp = givenPersistDir ? undefined : mkdtempSync(path.join(tmpdir(), "pi-relay-"));
  const persistDir = givenPersistDir ?? path.join(temp, "state");
  const child = spawn(
    wranglerBin,
    [
      "dev",
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--persist-to",
      persistDir,
      ...(production ? [] : ["--var", "RELAY_MODE:development"]),
      ...(testRoot
        ? ["--var", `APP_ATTEST_TEST_ROOT:${Buffer.from(testRoot).toString("base64")}`]
        : []),
      ...Object.entries(vars).flatMap(([name, value]) => ["--var", `${name}:${value}`]),
    ],
    {
      cwd: dir ?? relayDir,
      // The local explorer's trace store records every subrequest URL. It is a tool of `wrangler dev`,
      // not storage of the relay, and the deployed relay has no observability, so it is off here.
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", X_LOCAL_OBSERVABILITY: "false" },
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
  return {
    url: `ws://127.0.0.1:${port}`,
    port,
    persistDir,
    pgid: child.pid,
    stop,
    output: () => output,
  };
}
