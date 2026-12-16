import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";

import {
  connect,
  connectDesktop,
  connectPhone,
  phoneId,
  relayKey,
  startPings,
} from "../scripts/relay-client.mjs";
import { ADMIT_MAX_MS, admitExpiry } from "../src/limits.ts";
import { startRelay } from "./wrangler-dev.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bytes = (n) => new Uint8Array(randomBytes(n));
const ready = (phone) => ({ type: "ready", phone, version: 2 });
const anotherPhone = { code: 4403, reason: "another phone connected" };
const admit = (desktop, phone, ms) => desktop.send(JSON.stringify({ type: "admit", phone, ms }));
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
    assert.deepEqual(await wrongKey.closedWithin(), authFailed);

    const wrongNonce = await connectDesktop(url, roomKey, {
      nonce: randomBytes(32).toString("base64url"),
    });
    assert.deepEqual(await wrongNonce.closedWithin(), authFailed);

    const binary = connect(`${url}/v1/rooms/${roomKey.room}/desktop`, "binary desktop");
    await binary.ready;
    await binary.nextJson();
    binary.send(bytes(4));
    assert.deepEqual(await binary.closedWithin(), authFailed);

    const waiting = connect(`${url}/v1/rooms/${roomKey.room}/desktop`, "waiting desktop");
    await waiting.ready;
    await waiting.nextJson();
    const newer = connect(`${url}/v1/rooms/${roomKey.room}/desktop`, "newer desktop");
    await newer.ready;
    assert.deepEqual(await waiting.closedWithin(), authFailed);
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
    assert.deepEqual(await first.closedWithin(), { code: 4409, reason: "replaced" });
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
    assert.deepEqual(await q1.closedWithin(1000), {
      code: 4403,
      reason: "another phone connected",
    });
    await sleep(500);
    assert.equal(p1.socket.readyState, 1);
    assert.deepEqual(desktop.received, []);

    const p2 = await connectPhone(url, key.room, idP);
    assert.deepEqual(await p2.nextJson(1000), presence("online"));
    assert.deepEqual(await p1.closedWithin(), { code: 4409, reason: "replaced" });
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

test("a phone the desktop admits takes over the room and no other phone can", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone: a, id: idA } = await pair(url);
    const idB = phoneId();
    const idC = phoneId();
    a.send(JSON.stringify({ type: "admit", phone: idC, ms: 60000 }));
    const c1 = await connectPhone(url, key.room, idC);
    assert.deepEqual(await c1.closedWithin(1000), anotherPhone);
    await sleep(500);
    assert.equal(a.socket.readyState, 1);
    assert.deepEqual(desktop.received, []);

    admit(desktop, idB, 60000);
    const b = await connectPhone(url, key.room, idB);
    assert.deepEqual(await a.closedWithin(1000), anotherPhone);
    assert.deepEqual(await b.nextJson(1000), presence("online"));
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
    await sleep(500);
    assert.deepEqual(desktop.received, []);
    const frame = bytes(4);
    desktop.send(frame);
    assert.deepEqual(await b.nextBinary(1000), frame);
    assert.equal(a.received.length, 0);

    const a2 = await connectPhone(url, key.room, idA);
    assert.deepEqual(await a2.closedWithin(1000), anotherPhone);
    const c2 = await connectPhone(url, key.room, idC);
    assert.deepEqual(await c2.closedWithin(1000), anotherPhone);
    await sleep(500);
    assert.equal(b.socket.readyState, 1);
  });
});

test("an admit ends when its time passes or when the desktop admits with ms 0", async () => {
  assert.equal(ADMIT_MAX_MS, 300000);
  assert.equal(admitExpiry(1000, 10000000), 301000);
  assert.equal(admitExpiry(1000, 299999), 300999);
  assert.equal(admitExpiry(1000, 0), 0);
  assert.equal(admitExpiry(1000, -5), 0);
  await withRelay(async ({ url }) => {
    const { key, desktop, phone: a } = await pair(url);
    const idC = phoneId();
    const idD = phoneId();
    const idB = phoneId();
    admit(desktop, idC, 1000);
    await sleep(200);
    const c = await connectPhone(url, key.room, idC);
    assert.deepEqual(await a.closedWithin(1000), anotherPhone);
    assert.deepEqual(await c.nextJson(1000), presence("online"));
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });

    admit(desktop, idD, 1000);
    await sleep(1500);
    const d = await connectPhone(url, key.room, idD);
    assert.deepEqual(await d.closedWithin(1000), anotherPhone);

    admit(desktop, idB, 60000);
    admit(desktop, idB, 0);
    await sleep(300);
    const b = await connectPhone(url, key.room, idB);
    assert.deepEqual(await b.closedWithin(1000), anotherPhone);
    await sleep(500);
    assert.equal(c.socket.readyState, 1);
    assert.deepEqual(desktop.received, []);
  });
});

test("drop closes only the matching phone", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone, id } = await pair(url);
    desktop.send(JSON.stringify({ type: "drop", phone: phoneId() }));
    await sleep(500);
    assert.equal(phone.socket.readyState, 1);
    assert.deepEqual(desktop.received, []);
    desktop.send(JSON.stringify({ type: "drop", phone: id }));
    assert.deepEqual(await phone.closedWithin(1000), { code: 4410, reason: "dropped" });
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    const again = await connectPhone(url, key.room, id);
    assert.deepEqual(await again.nextJson(1000), presence("online"));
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
        assert.deepEqual(await desktop.closedWithin(), { code: 4408, reason: "heartbeat timeout" });
      } finally {
        stopDesktopPings();
        stopPhonePings();
      }
    });
  },
);

const pattern = (n) => Uint8Array.from({ length: n }, (_, i) => i % 251);

test("frames over the size limit are refused with frame too large", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone, id } = await pair(url);
    const tooLarge = { code: 4413, reason: "frame too large" };
    phone.send(pattern(65535));
    assert.deepEqual(await desktop.nextBinary(2000), pattern(65535));
    desktop.send(pattern(65535));
    assert.deepEqual(await phone.nextBinary(2000), pattern(65535));

    phone.send(pattern(65536));
    assert.deepEqual(await phone.closedWithin(), tooLarge);
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    await sleep(500);
    assert.deepEqual(desktop.received, []);

    const again = await connectPhone(url, key.room, id);
    assert.deepEqual(await again.nextJson(1000), presence("online"));
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
    desktop.send(pattern(65536));
    assert.deepEqual(await desktop.closedWithin(), tooLarge);
    assert.deepEqual(await again.nextJson(1000), presence("offline"));
    await sleep(500);
    assert.deepEqual(again.received, []);
  });
});

test("a client over the message rate is refused with rate limited", async () => {
  await withRelay(async ({ url }) => {
    const { desktop, phone } = await pair(url);
    for (let i = 0; i < 200; i++) phone.send(new Uint8Array([i]));
    assert.deepEqual(await phone.closedWithin(), { code: 4429, reason: "rate limited" });
    await sleep(500);
    const got = desktop.received.filter((m) => typeof m !== "string").length;
    assert.ok(got >= 100 && got < 200, `desktop got ${got} frames`);
  });
});

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

test("the relay stores no frame contents and no state after everyone leaves", async () => {
  const relay = await startRelay();
  let persistDir;
  const id = phoneId();
  const idB = phoneId();
  const marker = randomBytes(32);
  try {
    const { key, desktop, phone } = await pair(relay.url, relayKey(), id);
    phone.send(marker);
    assert.deepEqual(Buffer.from(await desktop.nextBinary(1000)), marker);
    desktop.send(marker);
    assert.deepEqual(Buffer.from(await phone.nextBinary(1000)), marker);
    admit(desktop, idB, 60000);
    const b = await connectPhone(relay.url, key.room, idB);
    assert.deepEqual(await phone.closedWithin(1000), anotherPhone);
    assert.deepEqual(await b.nextJson(1000), presence("online"));
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
    desktop.send(JSON.stringify({ type: "drop", phone: idB }));
    assert.deepEqual(await b.closedWithin(1000), { code: 4410, reason: "dropped" });
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    const back = await connectPhone(relay.url, key.room, id);
    assert.deepEqual(await back.nextJson(1000), presence("online"));
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
    desktop.close();
    back.close();
    await Promise.all([desktop.closedWithin(15_000), back.closedWithin(15_000)]);
    await sleep(500);
  } finally {
    persistDir = await relay.stop({ keep: true });
  }
  try {
    const files = filesUnder(persistDir);
    assert.ok(files.length > 0);
    const doFiles = files.filter((f) => f.includes(`${path.sep}v3${path.sep}do${path.sep}`));
    assert.ok(doFiles.length > 0);
    const encodings = [
      marker,
      Buffer.from(marker.toString("hex")),
      Buffer.from(marker.toString("base64")),
      Buffer.from(marker.toString("base64url")),
    ];
    for (const file of files) {
      const content = readFileSync(file);
      for (const form of encodings) {
        assert.equal(content.indexOf(form), -1, `marker in ${file}`);
      }
    }
    for (const file of doFiles) {
      assert.equal(readFileSync(file).indexOf(id), -1, `phone id in ${file}`);
      assert.equal(readFileSync(file).indexOf(idB), -1, `phone id B in ${file}`);
    }
    const sqliteFiles = doFiles.filter((f) => f.endsWith(".sqlite"));
    assert.ok(sqliteFiles.length > 0);
    for (const file of sqliteFiles) {
      const db = new DatabaseSync(file, { readOnly: true, readBigInts: true });
      try {
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
        const allowed =
          path.basename(file) === "metadata.sqlite"
            ? ["_cf_ALARM"]
            : ["__miniflare_do_name", "_cf_METADATA"];
        for (const { name } of tables) {
          assert.ok(allowed.includes(name), `table ${name} in ${file}`);
        }
        if (path.basename(file) === "metadata.sqlite") {
          assert.equal(db.prepare("SELECT count(*) AS n FROM _cf_ALARM").get().n, 0n);
        }
      } finally {
        db.close();
      }
    }
  } finally {
    rmSync(persistDir, { recursive: true, force: true });
  }
});

test("a client's own close ends within a few seconds with code 1000", async () => {
  await withRelay(async ({ url }) => {
    const { desktop, phone } = await pair(url);
    phone.close();
    assert.deepEqual((await phone.closedWithin(3000)).code, 1000);
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    desktop.close();
    assert.deepEqual((await desktop.closedWithin(3000)).code, 1000);
  });
});
