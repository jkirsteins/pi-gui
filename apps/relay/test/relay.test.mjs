import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";

import {
  connect,
  connectDesktop,
  connectPhone,
  phoneId,
  relayKey,
  startPings,
} from "../scripts/relay-client.mjs";
import { startRelay } from "./wrangler-dev.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bytes = (n) => new Uint8Array(randomBytes(n));
const ready = (phone) => ({ type: "ready", phone });
const presence = (desktop) => ({ type: "presence", desktop });

async function withRelay(fn) {
  const relay = await startRelay();
  try {
    await fn(relay);
  } finally {
    await relay.stop();
  }
}

async function pair(url, key = relayKey(), id = phoneId()) {
  const desktop = await connectDesktop(url, key);
  assert.deepEqual(await desktop.nextJson(), ready(false));
  const phone = await connectPhone(url, key.room, id);
  assert.deepEqual(await desktop.nextJson(), { type: "phone-joined" });
  assert.deepEqual(await phone.nextJson(), presence("online"));
  return { key, desktop, phone, id };
}

test("frames pass between the room's desktop and phone only", async () => {
  await withRelay(async ({ url }) => {
    const a = await pair(url);
    const b = await pair(url);
    const toDesktop = bytes(4);
    const toPhone = bytes(4);
    a.phone.send(toDesktop);
    assert.deepEqual(await a.desktop.nextBinary(1000), toDesktop);
    a.desktop.send(toPhone);
    assert.deepEqual(await a.phone.nextBinary(1000), toPhone);
    await sleep(500);
    assert.equal(b.desktop.received.length, 0);
    assert.equal(b.phone.received.length, 0);
    a.phone.close();
    assert.deepEqual(await a.desktop.nextJson(1000), { type: "phone-left" });
  });
});

test("a desktop that cannot sign for the room is closed with auth failed", async () => {
  await withRelay(async ({ url }) => {
    const roomKey = relayKey();
    const otherKey = relayKey();
    const authFailed = { code: 4401, reason: "auth failed" };
    const phone = await connectPhone(url, roomKey.room, phoneId());
    assert.deepEqual(await phone.nextJson(1000), presence("offline"));

    const wrongKey = await connectDesktop(url, otherKey, { room: roomKey.room });
    assert.deepEqual(await wrongKey.closed, authFailed);

    const wrongNonce = await connectDesktop(url, roomKey, {
      nonce: randomBytes(32).toString("base64url"),
    });
    assert.deepEqual(await wrongNonce.closed, authFailed);

    const binary = connect(`${url}/v1/rooms/${roomKey.room}/desktop`, "binary desktop");
    await binary.ready;
    await binary.nextJson();
    binary.send(bytes(4));
    assert.deepEqual(await binary.closed, authFailed);

    const waiting = connect(`${url}/v1/rooms/${roomKey.room}/desktop`, "waiting desktop");
    await waiting.ready;
    await waiting.nextJson();
    const newer = connect(`${url}/v1/rooms/${roomKey.room}/desktop`, "newer desktop");
    await newer.ready;
    assert.deepEqual(await waiting.closed, authFailed);
    assert.equal((await newer.nextJson()).type, "challenge");

    await sleep(500);
    assert.deepEqual(phone.received, []);
  });
});

test("a new desktop with the same key replaces the old one", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop: first, phone } = await pair(url);
    const second = await connectDesktop(url, key);
    assert.deepEqual(await second.nextJson(1000), ready(true));
    assert.deepEqual(await first.closed, { code: 4409, reason: "replaced" });
    assert.deepEqual(await phone.nextJson(1000), presence("online"));
    await sleep(500);
    assert.deepEqual(phone.received, []);
    const frame = bytes(4);
    phone.send(frame);
    assert.deepEqual(await second.nextBinary(1000), frame);
  });
});

test("the same phone replaces its socket and another phone is refused", async () => {
  await withRelay(async ({ url }) => {
    const idP = phoneId();
    const idQ = phoneId();
    const { key, desktop, phone: p1 } = await pair(url, relayKey(), idP);

    const q1 = await connectPhone(url, key.room, idQ);
    assert.deepEqual(await Promise.race([q1.closed, sleep(1000).then(() => "timeout")]), {
      code: 4403,
      reason: "another phone connected",
    });
    await sleep(500);
    assert.equal(p1.socket.readyState, 1);
    assert.deepEqual(desktop.received, []);

    const p2 = await connectPhone(url, key.room, idP);
    assert.deepEqual(await p2.nextJson(1000), presence("online"));
    assert.deepEqual(await p1.closed, { code: 4409, reason: "replaced" });
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
    await sleep(500);
    assert.deepEqual(desktop.received, []);
    const frame = bytes(4);
    desktop.send(frame);
    assert.deepEqual(await p2.nextBinary(1000), frame);
    assert.equal(p1.received.length, 0);

    p2.close();
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    const q2 = await connectPhone(url, key.room, idQ);
    assert.deepEqual(await q2.nextJson(1000), presence("online"));
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
  });
});

test("the phone learns at once when the desktop closes and when it comes back", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone } = await pair(url);
    desktop.close();
    assert.deepEqual(await phone.nextJson(1000), presence("offline"));
    const back = await connectDesktop(url, key);
    assert.deepEqual(await back.nextJson(1000), ready(true));
    assert.deepEqual(await phone.nextJson(1000), presence("online"));
  });
});

test("a phone that joins while the desktop is away is told it is offline", async () => {
  await withRelay(async ({ url }) => {
    const empty = await connectPhone(url, relayKey().room, phoneId());
    assert.deepEqual(await empty.nextJson(1000), presence("offline"));

    const key = relayKey();
    const waiting = connect(`${url}/v1/rooms/${key.room}/desktop`, "waiting desktop");
    await waiting.ready;
    await waiting.nextJson();
    const phone = await connectPhone(url, key.room, phoneId());
    assert.deepEqual(await phone.nextJson(1000), presence("offline"));
  });
});

test(
  "the phone learns within 30 seconds when the desktop stops sending heartbeats",
  { timeout: 90_000 },
  async () => {
    await withRelay(async ({ url }) => {
      const { desktop, phone } = await pair(url);
      const stopPhonePings = startPings(phone);
      const stopDesktopPings = startPings(desktop);
      try {
        await sleep(20_000);
        stopDesktopPings();
        const lastPing = Date.now();
        desktop.send("ping");
        assert.deepEqual(phone.received, []);
        assert.deepEqual(await phone.nextJson(35_000), presence("offline"));
        const elapsed = Date.now() - lastPing;
        assert.ok(
          elapsed >= 14_000 && elapsed <= 30_000,
          `offline came ${elapsed} ms after the last ping`,
        );
        assert.deepEqual(await desktop.closed, { code: 4408, reason: "heartbeat timeout" });
      } finally {
        stopDesktopPings();
        stopPhonePings();
      }
    });
  },
);
