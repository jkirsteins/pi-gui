import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

import { createTestAuthority } from "./app-attest.mjs";
import { connectDesktop, connectPhone, phoneId, relayKey, startPings } from "./relay-client.mjs";

const args = process.argv.slice(2);
const baseUrl = args[0];
const idleIndex = args.indexOf("--idle");
const idleSeconds = idleIndex >= 0 ? Number(args[idleIndex + 1]) : 0;
if (!baseUrl || !Number.isFinite(idleSeconds)) {
  console.error("Usage: smoke.mjs <base-url> [--idle <seconds>]");
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stops = [];

async function run() {
  const authority = await createTestAuthority();
  const key = relayKey();
  const desktop = await connectDesktop(baseUrl, key);
  stops.push(startPings(desktop));
  assert.deepEqual(await desktop.nextJson(10_000), { type: "ready", phone: false, version: 2 });
  console.log("desktop ready");

  await sleep(idleSeconds * 1000);
  console.log(`idle ${idleSeconds} s`);

  const unproven = await connectPhone(baseUrl, key.room, phoneId());
  assert.equal((await unproven.nextJson(10_000)).type, "challenge");
  unproven.send(new Uint8Array(randomBytes(3)));
  assert.deepEqual(await unproven.closedWithin(5000), { code: 4441, reason: "proof missing" });
  console.log("unproven phone refused");

  const x = phoneId();
  desktop.admit(x, 60000);
  const bypass = await connectPhone(baseUrl, key.room, x, { dev: "attest", key: x });
  assert.deepEqual(await bypass.closedWithin(5000), { code: 4445, reason: "bypass refused" });
  console.log("bypass refused");

  const forged = await connectPhone(baseUrl, key.room, x, { attest: await authority.device() });
  assert.deepEqual(await forged.closedWithin(5000), { code: 4442, reason: "attestation invalid" });
  console.log("test attestation refused");

  const unpaired = await connectPhone(baseUrl, key.room, phoneId(), {
    assert: await authority.device(),
    counter: 1,
  });
  assert.deepEqual(await unpaired.closedWithin(5000), { code: 4447, reason: "not paired" });
  console.log("unpaired phone refused");

  await sleep(500);
  assert.deepEqual(desktop.received, []);
  desktop.admit(x, 0);
  desktop.close();
  console.log("desktop got no phone");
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
