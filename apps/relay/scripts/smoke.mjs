import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

import { connectDesktop, connectPhone, phoneId, relayKey, startPings } from "./relay-client.mjs";

const args = process.argv.slice(2);
const baseUrl = args[0];
const idleIndex = args.indexOf("--idle");
const idleSeconds = idleIndex >= 0 ? Number(args[idleIndex + 1]) : 0;
if (!baseUrl || !Number.isFinite(idleSeconds)) {
  console.error("Usage: smoke.mjs <base-url> [--idle <seconds>]");
  process.exit(2);
}

const anotherPhone = { code: 4403, reason: "another phone connected" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stops = [];

async function run() {
  const key = relayKey();
  const desktop = await connectDesktop(baseUrl, key);
  stops.push(startPings(desktop));
  assert.deepEqual(await desktop.nextJson(10_000), { type: "ready", phone: false, version: 2 });
  console.log("desktop ready");

  await sleep(idleSeconds * 1000);
  console.log(`idle ${idleSeconds} s`);

  const id = phoneId();
  const first = await connectPhone(baseUrl, key.room, id);
  stops.push(startPings(first));
  assert.deepEqual(await first.nextJson(10_000), { type: "presence", desktop: "online" });
  assert.deepEqual(await desktop.nextJson(10_000), { type: "phone-joined" });
  console.log("phone got online");

  const up = new Uint8Array(randomBytes(3));
  first.send(up);
  assert.deepEqual(await desktop.nextBinary(10_000), up);
  console.log("phone -> desktop ok");
  const down = new Uint8Array(randomBytes(3));
  desktop.send(down);
  assert.deepEqual(await first.nextBinary(10_000), down);
  console.log("desktop -> phone ok");

  const second = await connectPhone(baseUrl, key.room, id);
  stops.push(startPings(second));
  const closed = await Promise.race([
    first.closed,
    sleep(5000).then(() => {
      throw new Error("first phone socket was not closed within 5 s");
    }),
  ]);
  assert.deepEqual(closed, { code: 4409, reason: "replaced" });
  assert.deepEqual(await second.nextJson(10_000), { type: "presence", desktop: "online" });
  assert.deepEqual(await desktop.nextJson(10_000), { type: "phone-joined" });
  console.log("phone replaced");

  const other = await connectPhone(baseUrl, key.room, phoneId());
  assert.deepEqual(await other.closedWithin(5000), anotherPhone);
  assert.equal(second.socket.readyState, WebSocket.OPEN);
  console.log("other phone refused");

  const admitted = phoneId();
  desktop.send(JSON.stringify({ type: "admit", phone: admitted, ms: 60000 }));
  const third = await connectPhone(baseUrl, key.room, admitted);
  stops.push(startPings(third));
  assert.deepEqual(await second.closedWithin(5000), anotherPhone);
  assert.deepEqual(await third.nextJson(10_000), { type: "presence", desktop: "online" });
  assert.deepEqual(await desktop.nextJson(10_000), { type: "phone-joined" });
  const toAdmitted = new Uint8Array(randomBytes(3));
  desktop.send(toAdmitted);
  assert.deepEqual(await third.nextBinary(10_000), toAdmitted);
  console.log("admitted phone took over");

  desktop.send(JSON.stringify({ type: "drop", phone: admitted }));
  assert.deepEqual(await third.closedWithin(5000), { code: 4410, reason: "dropped" });
  assert.deepEqual(await desktop.nextJson(10_000), { type: "phone-left" });
  console.log("phone dropped");

  const last = await connectPhone(baseUrl, key.room, id);
  stops.push(startPings(last));
  assert.deepEqual(await last.nextJson(10_000), { type: "presence", desktop: "online" });
  assert.deepEqual(await desktop.nextJson(10_000), { type: "phone-joined" });
  desktop.close();
  assert.deepEqual(await last.nextJson(10_000), { type: "presence", desktop: "offline" });
  console.log("phone got offline");
  last.close();
}

try {
  await run();
  console.log("RELAY_SMOKE_OK");
  process.exit(0);
} catch (error) {
  console.log(`RELAY_SMOKE_FAILED ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
} finally {
  for (const stop of stops) stop();
}
