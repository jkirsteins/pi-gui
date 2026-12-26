import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";

import { connectDesktop, connectPhone, phoneId, relayKey } from "../scripts/relay-client.mjs";
import { PUSH_BURST, PUSH_REFILL_MS, spendPushToken } from "../src/limits.ts";
import { apnsSettings } from "../src/push.ts";
import { startRelay } from "./wrangler-dev.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hexToken = () => randomBytes(32).toString("hex");
const ready = (phone) => ({ type: "ready", phone, known: null, version: 2 });
const bodyFor = (thread) =>
  JSON.stringify({
    aps: { alert: { title: "pi-gui", body: "A thread needs your attention." }, sound: "default" },
    thread,
  });
const sealedBodyFor = (thread, sealed) =>
  JSON.stringify({
    aps: {
      alert: { title: "pi-gui", body: "A thread needs your attention." },
      sound: "default",
      "mutable-content": 1,
    },
    thread,
    sealed,
  });
const push = (desktop, token, thread, sealed) =>
  desktop.send(
    JSON.stringify({ type: "push", token, thread, ...(sealed === undefined ? {} : { sealed }) }),
  );

// A local APNs stand-in. `answers` maps a device token to { status, reason }; others get 200.
function startMockApns(answers = new Map()) {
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
      const token = request.url.split("/").pop();
      const answer = answers.get(token);
      if (answer) {
        response.writeHead(answer.status, { "content-type": "application/json" });
        response.end(JSON.stringify({ reason: answer.reason }));
      } else {
        response.writeHead(200, { "apns-id": "11111111-2222-3333-4444-555555555555" });
        response.end();
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ requests, port: server.address().port, close: () => server.close() }),
    );
  });
}

function throwawayKey() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const der = privateKey.export({ type: "pkcs8", format: "der" });
  return { publicKey, base64: Buffer.from(der).toString("base64") };
}

function apnsVars(key, mock) {
  return {
    APNS_KEY: key.base64,
    APNS_KEY_ID: "TESTKEY123",
    APNS_ENVIRONMENT: "sandbox",
    APNS_ORIGIN: `http://127.0.0.1:${mock.port}`,
  };
}

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

const b64urlJson = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

async function results(desktop, n) {
  const got = [];
  for (let i = 0; i < n; i += 1) got.push(await desktop.nextJson(10_000));
  return got;
}

test("a desktop push reaches apns as a signed request with generic text and nothing is stored or logged", async () => {
  const key = throwawayKey();
  const t1 = hexToken();
  const t2 = hexToken();
  const mock = await startMockApns(new Map([[t2, { status: 400, reason: "BadDeviceToken" }]]));
  const relay = await startRelay({ vars: apnsVars(key, mock) });
  let stopped = false;
  try {
    const roomKey = relayKey();
    const id = phoneId();
    const desktop = await connectDesktop(relay.url, roomKey);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    desktop.admit(id);
    const phone = await connectPhone(relay.url, roomKey.room, id, { dev: "attest", key: id });
    assert.deepEqual(await desktop.nextJson(), { type: "phone-joined" });
    assert.deepEqual(await phone.nextJson(), { type: "presence", desktop: "online" });

    const sealed = randomBytes(300).toString("base64url").slice(0, 400);
    push(desktop, t1, "w1:s1");
    push(desktop, t1, "w1:s1", sealed);
    push(desktop, t2, "w2:s2");
    push(desktop, "xyz", "w1:s1");
    push(desktop, t1, "w1:s1", "a+b");
    push(desktop, t1, "w1:s1", "A".repeat(3001));
    phone.send(JSON.stringify({ type: "push", token: t1, thread: "w1:s1" }));

    assert.deepEqual(await results(desktop, 6), [
      { type: "push-result", status: 200 },
      { type: "push-result", status: 200 },
      { type: "push-result", status: 400, reason: "BadDeviceToken" },
      { type: "push-result", status: 400, reason: "invalid" },
      { type: "push-result", status: 400, reason: "invalid" },
      { type: "push-result", status: 400, reason: "invalid" },
    ]);
    await sleep(500);
    assert.deepEqual(phone.received, []);
    assert.equal(mock.requests.length, 3);
    assert.deepEqual(
      mock.requests.map((r) => `${r.method} ${r.path}`),
      [`POST /3/device/${t1}`, `POST /3/device/${t1}`, `POST /3/device/${t2}`],
    );
    const jwts = new Set();
    for (const request of mock.requests) {
      assert.equal(request.headers["apns-topic"], "me.kirsteins.pi");
      assert.equal(request.headers["apns-push-type"], "alert");
      assert.equal(request.headers["apns-priority"], "10");
      const auth = request.headers.authorization;
      assert.match(auth, /^bearer /);
      jwts.add(auth.slice("bearer ".length));
    }
    assert.equal(jwts.size, 1, "one JWT is reused");
    const [header, claims, signature] = [...jwts][0].split(".");
    assert.deepEqual(b64urlJson(header), { alg: "ES256", kid: "TESTKEY123" });
    const parsed = b64urlJson(claims);
    assert.equal(parsed.iss, "FN5YR78T7X");
    assert.equal(typeof parsed.iat, "number");
    assert.ok(
      verify(
        "sha256",
        Buffer.from(`${header}.${claims}`),
        { key: key.publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature, "base64url"),
      ),
      "the JWT signature verifies",
    );
    assert.equal(mock.requests[0].body, bodyFor("w1:s1"));
    assert.equal(mock.requests[1].body, sealedBodyFor("w1:s1", sealed));
    assert.equal(mock.requests[2].body, bodyFor("w2:s2"));

    desktop.close();
    phone.close();
    await relay.stop({ keep: true });
    stopped = true;
    for (const file of filesUnder(relay.persistDir)) {
      const content = readFileSync(file);
      assert.equal(content.indexOf(Buffer.from(sealed)), -1, `sealed text in ${file}`);
      assert.equal(
        content.indexOf(Buffer.from(sealed, "base64url")),
        -1,
        `sealed bytes in ${file}`,
      );
      for (const thread of ["w1:s1", "w2:s2"]) {
        assert.equal(content.indexOf(Buffer.from(thread)), -1, `thread id ${thread} in ${file}`);
      }
      for (const token of [t1, t2]) {
        assert.equal(content.indexOf(Buffer.from(token)), -1, `token text in ${file}`);
        assert.equal(content.indexOf(Buffer.from(token, "hex")), -1, `token bytes in ${file}`);
      }
    }
    const output = relay.output();
    for (const secret of [t1, t2, sealed, "w1:s1", "w2:s2"]) {
      assert.equal(output.includes(secret), false, `${secret} in the runtime output`);
    }
  } finally {
    if (!stopped) await relay.stop();
    mock.close();
  }
});

test("the eleventh push of a room is refused and another room still pushes", async () => {
  const key = throwawayKey();
  const mock = await startMockApns();
  const relay = await startRelay({ vars: apnsVars(key, mock) });
  try {
    const keyA = relayKey();
    const keyB = relayKey();
    const a = await connectDesktop(relay.url, keyA);
    assert.deepEqual(await a.nextJson(), ready(false));
    for (let i = 0; i < 11; i += 1) push(a, hexToken(), `w1:s${i}`);
    const got = await results(a, 11);
    assert.deepEqual(got.slice(0, 10), Array(10).fill({ type: "push-result", status: 200 }));
    assert.deepEqual(got[10], { type: "push-result", status: 429, reason: "rate limited" });
    await sleep(300);
    assert.equal(a.socket.readyState, WebSocket.OPEN, "the socket stays open");

    const again = await connectDesktop(relay.url, keyA);
    assert.deepEqual(await again.nextJson(), ready(false));
    push(again, hexToken(), "w1:again");
    assert.deepEqual(await again.nextJson(10_000), {
      type: "push-result",
      status: 429,
      reason: "rate limited",
    });

    const b = await connectDesktop(relay.url, keyB);
    assert.deepEqual(await b.nextJson(), ready(false));
    push(b, hexToken(), "w2:s1");
    assert.deepEqual(await b.nextJson(10_000), { type: "push-result", status: 200 });
    assert.equal(mock.requests.length, 11);
    for (const client of [a, again, b]) client.close();
  } finally {
    await relay.stop();
    mock.close();
  }
});

test("the environment setting picks the apns host and a missing setting turns push off", async () => {
  const key = throwawayKey().base64;
  const origin = async (env) => (await apnsSettings(env))?.origin;
  assert.equal(
    await origin({ APNS_KEY: key, APNS_KEY_ID: "K", APNS_ENVIRONMENT: "production" }),
    "https://api.push.apple.com",
  );
  assert.equal(
    await origin({ APNS_KEY: key, APNS_KEY_ID: "K", APNS_ENVIRONMENT: "sandbox" }),
    "https://api.sandbox.push.apple.com",
  );
  assert.equal(
    await origin({ APNS_KEY: key, APNS_KEY_ID: "K", APNS_ENVIRONMENT: "staging" }),
    undefined,
  );
  assert.equal(
    await origin({
      APNS_KEY: key,
      APNS_KEY_ID: "K",
      APNS_ENVIRONMENT: "production",
      APNS_ORIGIN: "http://127.0.0.1:9",
    }),
    "http://127.0.0.1:9",
  );
  assert.equal(await apnsSettings({ APNS_KEY_ID: "K", APNS_ENVIRONMENT: "production" }), undefined);
  assert.equal(await apnsSettings({ APNS_KEY: key, APNS_ENVIRONMENT: "production" }), undefined);
  assert.equal(
    await apnsSettings({ APNS_KEY: key, APNS_KEY_ID: "K", APNS_ENVIRONMENT: "toString" }),
    undefined,
  );
  assert.equal(
    await apnsSettings({ APNS_KEY: "QQ==", APNS_KEY_ID: "K", APNS_ENVIRONMENT: "production" }),
    undefined,
  );
});

test("a full push bucket keeps no time", () => {
  const bucket = { tokens: PUSH_BURST, at: 0 };
  for (let i = 0; i < PUSH_BURST; i += 1) {
    assert.equal(spendPushToken(bucket, PUSH_REFILL_MS - 1), true, `spend ${i + 1}`);
  }
  assert.equal(spendPushToken(bucket, PUSH_REFILL_MS), false, "1 ms after the burst");
  assert.equal(spendPushToken(bucket, 2 * PUSH_REFILL_MS - 1), true, "one interval later");
  assert.equal(spendPushToken(bucket, 2 * PUSH_REFILL_MS - 1), false, "only one refilled");
});

const sendBadge = (desktop, fields) => desktop.send(JSON.stringify({ type: "badge", ...fields }));

test("a badge rides on a push a silent push carries only the badge and the stopped threads and invalid values reach no apns", async () => {
  const key = throwawayKey();
  const mock = await startMockApns();
  const relay = await startRelay({ vars: apnsVars(key, mock) });
  try {
    const roomKey = relayKey();
    const id = phoneId();
    const desktop = await connectDesktop(relay.url, roomKey);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    desktop.admit(id);
    const phone = await connectPhone(relay.url, roomKey.room, id, { dev: "attest", key: id });
    assert.deepEqual(await desktop.nextJson(), { type: "phone-joined" });
    assert.deepEqual(await phone.nextJson(), { type: "presence", desktop: "online" });

    const t = hexToken();
    const sealed = randomBytes(300).toString("base64url").slice(0, 400);
    desktop.send(JSON.stringify({ type: "push", token: t, thread: "w1:s1", sealed, badge: 3 }));
    sendBadge(desktop, { token: t, badge: 0 });
    sendBadge(desktop, { token: t, badge: 2, done: ["w1:s1", "w1:s2"] });
    for (const badge of [-1, 1.5, "2", 10000]) sendBadge(desktop, { token: t, badge });
    desktop.send(JSON.stringify({ type: "push", token: t, thread: "w1:s1", badge: -1 }));
    for (const done of [[], "w1:s1", [5], Array.from({ length: 21 }, (_, i) => `w1:s${i}`)]) {
      sendBadge(desktop, { token: t, badge: 1, done });
    }

    const got = await results(desktop, 12);
    assert.deepEqual(got.slice(0, 3), Array(3).fill({ type: "push-result", status: 200 }));
    assert.deepEqual(
      got.slice(3),
      Array(9).fill({ type: "push-result", status: 400, reason: "invalid" }),
    );
    await sleep(300);
    assert.equal(mock.requests.length, 3);
    for (const request of mock.requests) {
      assert.equal(`${request.method} ${request.path}`, `POST /3/device/${t}`);
      assert.equal(request.headers["apns-topic"], "me.kirsteins.pi");
      assert.equal(request.headers["apns-push-type"], "alert");
      assert.equal(request.headers["apns-priority"], "10");
    }
    assert.equal(
      mock.requests[0].body,
      JSON.stringify({
        aps: {
          alert: { title: "pi-gui", body: "A thread needs your attention." },
          sound: "default",
          "mutable-content": 1,
          badge: 3,
        },
        thread: "w1:s1",
        sealed,
      }),
    );
    assert.equal(mock.requests[1].body, '{"aps":{"badge":0}}');
    assert.equal(
      mock.requests[2].body,
      '{"aps":{"badge":2,"content-available":1},"done":["w1:s1","w1:s2"]}',
    );
    const output = relay.output();
    for (const secret of [t, sealed, "w1:s2"]) {
      assert.equal(output.includes(secret), false, `${secret} in the runtime output`);
    }
    desktop.close();
    phone.close();
  } finally {
    await relay.stop();
    mock.close();
  }
});

test("an empty silent bucket refuses no alert and alerts spend no silent pushes", async () => {
  const key = throwawayKey();
  const mock = await startMockApns();
  const relay = await startRelay({ vars: apnsVars(key, mock) });
  try {
    const a = await connectDesktop(relay.url, relayKey());
    const b = await connectDesktop(relay.url, relayKey());
    assert.deepEqual(await a.nextJson(), ready(false));
    assert.deepEqual(await b.nextJson(), ready(false));
    for (let i = 0; i < 31; i += 1) sendBadge(a, { token: hexToken(), badge: i });
    push(a, hexToken(), "w1:a");
    for (let i = 0; i < 11; i += 1) push(b, hexToken(), `w2:s${i}`);
    sendBadge(b, { token: hexToken(), badge: 1 });
    const gotA = await results(a, 32);
    const limited = { type: "push-result", status: 429, reason: "rate limited" };
    const ok = { type: "push-result", status: 200 };
    assert.deepEqual(gotA, [...Array(30).fill(ok), limited, ok]);
    const gotB = await results(b, 12);
    assert.deepEqual(gotB, [...Array(10).fill(ok), limited, ok]);
    await sleep(300);
    assert.equal(a.socket.readyState, WebSocket.OPEN, "the socket stays open");
    assert.equal(mock.requests.length, 42);
    a.close();
    b.close();
  } finally {
    await relay.stop();
    mock.close();
  }
});
