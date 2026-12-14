import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync, randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { relayExchange } from "../relay-client.mjs";

const relayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(relayDir, "..", "..", "..");
const cargoPath = `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`;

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

async function startRelay({ vars } = {}) {
  const port = await freePort();
  const temp = mkdtempSync(path.join(tmpdir(), "pi-remote-relay-"));
  const args = [
    "dev",
    "--ip",
    "127.0.0.1",
    "--port",
    String(port),
    "--persist-to",
    path.join(temp, "state"),
  ];
  if (vars) {
    const envFile = path.join(temp, ".dev.vars");
    const lines = Object.entries(vars).map(
      ([key, value]) => `${key}="${String(value).replace(/\n/g, "\\n")}"`,
    );
    writeFileSync(envFile, `${lines.join("\n")}\n`);
    args.push("--env-file", envFile);
  }
  const child = spawn(path.join(relayDir, "node_modules", ".bin", "wrangler"), args, {
    cwd: relayDir,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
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
  const stop = async () => {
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
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  try {
    await ready;
  } catch (error) {
    await stop();
    throw error;
  }
  return { port, url: `ws://127.0.0.1:${port}`, httpUrl: `http://127.0.0.1:${port}`, stop };
}

test("two clients exchange text and binary frames and the other learns of a disconnect", async () => {
  const relay = await startRelay();
  try {
    const result = await relayExchange(relay.url, { room: "r1" });
    assert.equal(result.bText, "hello-from-a");
    assert.equal(result.aHex, "010203");
    assert.equal(result.aKind, "binary");
    assert.deepEqual(result.bPresence, { presence: "peer-left", role: "a" });
  } finally {
    await relay.stop();
  }
});

test("two Rust peers complete a Noise XX handshake through the relay", async () => {
  const relay = await startRelay();
  try {
    const run = spawnSync(
      "cargo",
      ["run", "--locked", "-q", "-p", "pi-remote-noise-spike", "--", relay.url],
      {
        cwd: repoRoot,
        env: { ...process.env, PATH: cargoPath },
        encoding: "utf8",
        timeout: 300_000,
      },
    );
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
    assert.match(
      run.stdout,
      /NOISE_OK initiator=pong responder=ping handshake=32,96,64 static-keys=exchanged/,
    );
  } finally {
    await relay.stop();
  }
});

function startMockApns() {
  const requests = [];
  const server = http.createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      requests.push({
        method: request.method,
        path: request.url,
        headers: request.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      });
      response.writeHead(200, { "apns-id": "11111111-2222-3333-4444-555555555555" });
      response.end();
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ requests, port: server.address().port, close: () => server.close() }),
    );
  });
}

const b64urlJson = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

test("the push route needs the bearer secret and sends a signed APNs request", async () => {
  const bearer = randomBytes(24).toString("hex");
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const keyPem = privateKey.export({ type: "pkcs8", format: "pem" });
  const payload = {
    deviceToken: "abcd",
    topic: "me.kirsteins.pi",
    keyId: "TESTKEY123",
    teamId: "TEAM123456",
    keyPem,
  };
  const mock = await startMockApns();
  const relay = await startRelay({
    vars: { PUSH_BEARER: bearer, APNS_ORIGIN: `http://127.0.0.1:${mock.port}` },
  });
  const call = (headers) =>
    fetch(`${relay.httpUrl}/push`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(payload),
    });
  try {
    const denied = await call({});
    assert.equal(denied.status, 401);
    assert.equal(mock.requests.length, 0);

    const wrong = await call({ authorization: `Bearer ${randomBytes(24).toString("hex")}` });
    assert.equal(wrong.status, 401);
    assert.equal(mock.requests.length, 0);

    const allowed = await call({ authorization: `Bearer ${bearer}` });
    assert.equal(allowed.status, 200);
    assert.deepEqual(await allowed.json(), {
      status: 200,
      apnsId: "11111111-2222-3333-4444-555555555555",
      body: "",
    });
    assert.equal(mock.requests.length, 1);
    const seen = mock.requests[0];
    assert.equal(seen.method, "POST");
    assert.equal(seen.path, "/3/device/abcd");
    assert.equal(seen.headers["apns-topic"], "me.kirsteins.pi");
    assert.equal(seen.headers["apns-push-type"], "alert");
    const [scheme, jwt] = seen.headers.authorization.split(" ");
    assert.equal(scheme, "bearer");
    const [header, claims, signature] = jwt.split(".");
    assert.deepEqual(b64urlJson(header), { alg: "ES256", kid: "TESTKEY123" });
    const decodedClaims = b64urlJson(claims);
    assert.equal(decodedClaims.iss, "TEAM123456");
    assert.equal(typeof decodedClaims.iat, "number");
    const verified = createVerify("SHA256")
      .update(`${header}.${claims}`)
      .verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
    assert.equal(verified, true);
  } finally {
    await relay.stop();
    mock.close();
  }

  const open = await startRelay();
  try {
    const response = await fetch(`${open.httpUrl}/push`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer anything" },
      body: JSON.stringify(payload),
    });
    assert.equal(response.status, 401);
  } finally {
    await open.stop();
  }
});
