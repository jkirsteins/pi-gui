import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const relayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function runChild(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.once("error", reject);
    child.once("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

test("push-once sends nothing to a non-https url", async () => {
  let count = 0;
  const server = http.createServer((request, response) => {
    count += 1;
    request.resume();
    response.writeHead(200, { "content-type": "application/json" });
    response.end('{"status":200,"apnsId":"x","body":""}');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const dir = mkdtempSync(path.join(tmpdir(), "push-once-"));
  try {
    const keyFile = path.join(dir, "key.txt");
    const tokenFile = path.join(dir, "token.txt");
    writeFileSync(keyFile, "throwaway");
    writeFileSync(tokenFile, "abcd");
    const run = await runChild(
      process.execPath,
      [
        path.join(relayDir, "push-once.mjs"),
        "--url",
        `http://127.0.0.1:${server.address().port}`,
        "--key-file",
        keyFile,
        "--key-id",
        "K",
        "--team-id",
        "T",
        "--topic",
        "me.kirsteins.pi",
        "--device-token-file",
        tokenFile,
      ],
      { ...process.env, PUSH_BEARER: "test-bearer" },
    );
    assert.equal(run.status, 2, `${run.stdout}\n${run.stderr}`);
    assert.match(run.stderr, /https:\/\//);
    assert.equal(count, 0);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
