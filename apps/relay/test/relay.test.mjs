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
