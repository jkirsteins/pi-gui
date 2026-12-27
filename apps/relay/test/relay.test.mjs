import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";

import { clientData, createTestAuthority } from "../scripts/app-attest.mjs";
import {
  connect,
  connectDesktop,
  connectPhone,
  phoneId,
  relayKey,
  startPings,
} from "../scripts/relay-client.mjs";
import { ADMIT_MAX_MS, admitExpiry } from "../src/limits.ts";
import { RELAY_BEFORE_UNPAIR_DIR, startRelay } from "./wrangler-dev.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bytes = (n) => new Uint8Array(randomBytes(n));
const ready = (phone, known = null) => ({ type: "ready", phone, known, version: 2 });
const anotherPhone = { code: 4403, reason: "another phone connected" };
const admit = (desktop, phone, ms) => desktop.send(JSON.stringify({ type: "admit", phone, ms }));
const presence = (desktop) => ({ type: "presence", desktop });

async function withRelay(fn, options) {
  const relay = await startRelay(options);
  try {
    await fn(relay);
  } finally {
    await relay.stop();
  }
}

const devAttest = (id) => ({ dev: "attest", key: id });
const devAssert = (id) => ({ dev: "assert", key: id });

// The desktop admits the phone id, and the phone proves itself with a development attest.
async function pair(url, key = relayKey(), id = phoneId()) {
  const desktop = await connectDesktop(url, key);
  assert.deepEqual(await desktop.nextJson(), ready(false));
  desktop.admit(id);
  const phone = await connectPhone(url, key.room, id, devAttest(id));
  assert.deepEqual(await desktop.nextJson(), { type: "phone-joined" });
  assert.deepEqual(await phone.nextJson(), presence("online"));
  return { key, desktop, phone, id };
}

// The desktop admits a phone, which attests with the device's key over the test authority.
async function attest(url, key, desktop, id, device, tweak) {
  desktop.admit(id);
  return connectPhone(url, key.room, id, { attest: device, tweak });
}

async function joins(phone, desktop) {
  assert.deepEqual(await phone.nextJson(1000), presence("online"));
  assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
}

function roomDatabases(persistDir) {
  return filesUnder(persistDir).filter(
    (f) =>
      f.includes(`${path.sep}v3${path.sep}do${path.sep}`) &&
      f.endsWith(".sqlite") &&
      path.basename(f) !== "metadata.sqlite",
  );
}

function seenRows(persistDir) {
  const rows = [];
  for (const file of roomDatabases(persistDir)) {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      if (tables.some((t) => t.name === "seen"))
        rows.push(...db.prepare("SELECT * FROM seen").all());
    } finally {
      db.close();
    }
  }
  return rows;
}

function phoneRows(persistDir) {
  const rows = [];
  for (const file of roomDatabases(persistDir)) {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      if (tables.some((t) => t.name === "phone"))
        rows.push(...db.prepare("SELECT * FROM phone").all());
    } finally {
      db.close();
    }
  }
  return rows;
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
    assert.equal((await phone.nextJson(1000)).type, "challenge");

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
    const { key, desktop: first, phone, id } = await pair(url);
    const second = await connectDesktop(url, key);
    assert.deepEqual(await second.nextJson(1000), ready(true, id));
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
    const key = relayKey();
    const desktop = await connectDesktop(url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    desktop.admit(idQ);
    const q0 = await connectPhone(url, key.room, idQ, devAttest(idQ));
    await joins(q0, desktop);
    desktop.admit(idP);
    const p1 = await connectPhone(url, key.room, idP, devAttest(idP));
    assert.deepEqual(await q0.closedWithin(1000), anotherPhone);
    await joins(p1, desktop);

    const q1 = await connectPhone(url, key.room, idQ);
    assert.deepEqual(await q1.closedWithin(1000), anotherPhone);
    await sleep(500);
    assert.equal(p1.socket.readyState, 1);
    assert.deepEqual(desktop.received, []);

    const p2 = await connectPhone(url, key.room, idP, devAssert(idP));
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
    const q2 = await connectPhone(url, key.room, idQ, devAssert(idQ));
    assert.deepEqual(await q2.closedWithin(1000), { code: 4447, reason: "not paired" });
    await sleep(500);
    assert.deepEqual(desktop.received, []);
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
    const b = await connectPhone(url, key.room, idB, devAttest(idB));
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
    const c = await connectPhone(url, key.room, idC, devAttest(idC));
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

test("drop closes only the matching phone and deletes its key", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone, id } = await pair(url);
    desktop.send(JSON.stringify({ type: "drop", phone: phoneId() }));
    await sleep(500);
    assert.equal(phone.socket.readyState, 1);
    assert.deepEqual(desktop.received, []);
    desktop.send(JSON.stringify({ type: "drop", phone: id }));
    assert.deepEqual(await phone.closedWithin(1000), { code: 4410, reason: "dropped" });
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    const again = await connectPhone(url, key.room, id, devAssert(id));
    assert.deepEqual(await again.closedWithin(1000), { code: 4447, reason: "not paired" });
    const attested = await connectPhone(url, key.room, id, devAttest(id));
    assert.deepEqual(await attested.closedWithin(1000), { code: 4446, reason: "not admitted" });
    await sleep(500);
    assert.deepEqual(desktop.received, []);
  });
});

test("the phone learns at once when the desktop closes and when it comes back", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone, id } = await pair(url);
    desktop.close();
    assert.deepEqual(await phone.nextJson(1000), presence("offline"));
    const back = await connectDesktop(url, key);
    assert.deepEqual(await back.nextJson(1000), ready(true, id));
    assert.deepEqual(await phone.nextJson(1000), presence("online"));
  });
});

test("a phone that joins while the desktop is away is told it is offline", async () => {
  await withRelay(async ({ url }) => {
    const first = await pair(url);
    const second = await pair(url);
    for (const p of [first, second]) {
      p.desktop.close();
      p.phone.close();
      await Promise.all([p.desktop.closedWithin(3000), p.phone.closedWithin(3000)]);
    }

    const away = await connectPhone(url, first.key.room, first.id, devAssert(first.id));
    assert.deepEqual(await away.nextJson(1000), presence("offline"));

    const waiting = connect(`${url}/v1/rooms/${second.key.room}/desktop`, "waiting desktop");
    await waiting.ready;
    await waiting.nextJson();
    const phone = await connectPhone(url, second.key.room, second.id, devAssert(second.id));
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

    const again = await connectPhone(url, key.room, id, devAssert(id));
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

test("the relay stores only the last attested phone's key and drop deletes it", async () => {
  const authority = await createTestAuthority();
  const relay = await startRelay({ testRoot: authority.root });
  const { port, persistDir } = relay;
  const key = relayKey();
  const idA = phoneId();
  const idB = phoneId();
  const deviceA = await authority.device();
  const deviceB = await authority.device();
  const marker = randomBytes(32);
  try {
    const desktop = await connectDesktop(relay.url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    const a = await attest(relay.url, key, desktop, idA, deviceA);
    await joins(a, desktop);
    a.send(marker);
    assert.deepEqual(Buffer.from(await desktop.nextBinary(1000)), marker);
    desktop.send(marker);
    assert.deepEqual(Buffer.from(await a.nextBinary(1000)), marker);
    const b = await attest(relay.url, key, desktop, idB, deviceB);
    assert.deepEqual(await a.closedWithin(1000), anotherPhone);
    await joins(b, desktop);
    b.close();
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    desktop.close();
    await Promise.all([b.closedWithin(15_000), desktop.closedWithin(15_000)]);
    await sleep(500);
  } finally {
    await relay.stop({ keep: true });
  }
  try {
    const files = filesUnder(persistDir);
    const encodings = [
      marker,
      Buffer.from(marker.toString("hex")),
      Buffer.from(marker.toString("base64")),
      Buffer.from(marker.toString("base64url")),
    ];
    for (const file of files) {
      const content = readFileSync(file);
      for (const form of encodings) assert.equal(content.indexOf(form), -1, `marker in ${file}`);
    }
    const databases = roomDatabases(persistDir);
    assert.equal(databases.length, 1);
    const db = new DatabaseSync(databases[0], { readOnly: true, readBigInts: true });
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      for (const { name } of tables) {
        assert.ok(
          ["__miniflare_do_name", "_cf_METADATA", "phone", "seen"].includes(name),
          `table ${name}`,
        );
      }
      const columns = db
        .prepare("PRAGMA table_info(phone)")
        .all()
        .map((c) => c.name);
      assert.deepEqual(columns, ["id", "phone", "key", "public_key", "counter"]);
      const rows = db.prepare("SELECT * FROM phone").all();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].phone, idB);
      assert.equal(rows[0].key, deviceB.key);
      assert.deepEqual(Buffer.from(rows[0].public_key), deviceB.publicKey);
      assert.equal(rows[0].counter, 0n);
      const seenColumns = db
        .prepare("PRAGMA table_info(seen)")
        .all()
        .map((c) => c.name);
      assert.deepEqual(seenColumns, ["id", "phone", "at"]);
      const seen = db.prepare("SELECT * FROM seen").all();
      assert.equal(seen.length, 1);
      assert.equal(seen[0].phone, idB);
      assert.ok(Math.abs(Date.now() - Number(seen[0].at)) < 60_000, "seen time is recent");
    } finally {
      db.close();
    }

    const again = await startRelay({ port, persistDir, testRoot: authority.root });
    try {
      const desktop = await connectDesktop(again.url, key);
      assert.deepEqual(await desktop.nextJson(), ready(false, idB));
      const a = await connectPhone(again.url, key.room, idA, { assert: deviceA, counter: 1 });
      assert.deepEqual(await a.closedWithin(1000), { code: 4447, reason: "not paired" });
      desktop.send(JSON.stringify({ type: "drop", phone: idA }));
      await sleep(500);
      const b = await connectPhone(again.url, key.room, idB, { assert: deviceB, counter: 1 });
      await joins(b, desktop);
      desktop.send(JSON.stringify({ type: "drop", phone: idB }));
      assert.deepEqual(await b.closedWithin(1000), { code: 4410, reason: "dropped" });
      assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
      desktop.close();
      await desktop.closedWithin(15_000);
      await sleep(500);
    } finally {
      await again.stop({ keep: true });
    }
    assert.deepEqual(phoneRows(persistDir), []);
    assert.deepEqual(seenRows(persistDir), []);
    const meta = new DatabaseSync(
      filesUnder(persistDir).find((f) => path.basename(f) === "metadata.sqlite"),
      { readOnly: true, readBigInts: true },
    );
    try {
      const tables = meta.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      assert.deepEqual(
        tables.map((t) => t.name),
        ["_cf_ALARM"],
      );
      assert.equal(meta.prepare("SELECT count(*) AS n FROM _cf_ALARM").get().n, 0n);
    } finally {
      meta.close();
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

test("an admitted phone attests and joins and later joins again with assertions", async () => {
  const authority = await createTestAuthority();
  const relay = await startRelay({ testRoot: authority.root });
  const key = relayKey();
  const id = phoneId();
  const device = await authority.device();
  try {
    const desktop = await connectDesktop(relay.url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    desktop.admit(id);
    const first = await connectPhone(relay.url, key.room, id);
    const challenge = await first.nextJson(1000);
    assert.equal(challenge.type, "challenge");
    assert.match(challenge.nonce, /^[A-Za-z0-9_-]{43}$/);
    first.send(
      JSON.stringify({
        type: "attest",
        key: device.key,
        attestation: (await device.attest(clientData(key.room, id, challenge.nonce))).toString(
          "base64url",
        ),
      }),
    );
    await joins(first, desktop);
    const frame = bytes(4);
    desktop.send(frame);
    assert.deepEqual(await first.nextBinary(1000), frame);
    first.close();
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    for (const counter of [1, 5]) {
      const again = await connectPhone(relay.url, key.room, id, { assert: device, counter });
      await joins(again, desktop);
      again.close();
      assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    }
    desktop.close();
    await sleep(500);
  } finally {
    const persistDir = await relay.stop({ keep: true });
    try {
      const rows = phoneRows(persistDir);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].phone, id);
      assert.equal(rows[0].key, device.key);
      assert.deepEqual(Buffer.from(rows[0].public_key), device.publicKey);
      assert.equal(rows[0].public_key.length, 65);
      assert.equal(rows[0].counter, 5);
    } finally {
      rmSync(persistDir, { recursive: true, force: true });
    }
  }
});

test("bad or unadmitted attestations are refused with attestation invalid or not admitted", async () => {
  const authority = await createTestAuthority();
  const other = await createTestAuthority();
  const relay = await startRelay({ testRoot: authority.root });
  const { port } = relay;
  const key = relayKey();
  const idX = phoneId();
  const idY = phoneId();
  const invalid = { code: 4442, reason: "attestation invalid" };
  let persistDir;
  try {
    const desktop = await connectDesktop(relay.url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    const stranger = await authority.device();
    const variants = [
      [await authority.device({ appId: "FN5YR78T7X.me.kirsteins.other" })],
      [await authority.device({ appId: "AAAAAAAAAA.me.kirsteins.pi" })],
      [await authority.device({ signer: other })],
      [await authority.device(), { nonce: randomBytes(32).toString("base64url") }],
      [await authority.device(), { counter: 1 }],
      [await authority.device(), { keyId: stranger.key }],
      [await authority.device({ aaguid: "appattestfoo" })],
      [await authority.device(), { flip: "signature" }],
      [await authority.device(), { truncate: true }],
    ];
    for (const [device, tweak] of variants) {
      const phone = await attest(relay.url, key, desktop, idX, device, tweak);
      assert.deepEqual(await phone.closedWithin(2000), invalid);
    }
    const unadmitted = await connectPhone(relay.url, key.room, idY, {
      attest: await authority.device(),
    });
    assert.deepEqual(await unadmitted.closedWithin(2000), { code: 4446, reason: "not admitted" });
    await sleep(500);
    assert.deepEqual(desktop.received, []);
    desktop.close();
    await desktop.closedWithin(5000);
  } finally {
    persistDir = await relay.stop({ keep: true });
  }
  try {
    assert.deepEqual(phoneRows(persistDir), []);
    const again = await startRelay({ port, persistDir, testRoot: authority.root });
    try {
      const desktop = await connectDesktop(again.url, key);
      assert.deepEqual(await desktop.nextJson(), ready(false));
      const phone = await attest(again.url, key, desktop, idX, await authority.device());
      await joins(phone, desktop);
    } finally {
      await again.stop();
    }
  } finally {
    rmSync(persistDir, { recursive: true, force: true });
  }
});

test("missing, invalid, replayed and unpaired proofs are refused with their own reasons", async () => {
  const authority = await createTestAuthority();
  const relay = await startRelay({ testRoot: authority.root });
  const { port } = relay;
  const key = relayKey();
  const idP = phoneId();
  const idQ = phoneId();
  const device = await authority.device();
  const stranger = await authority.device();
  const reason = (code, text) => ({ code, reason: text });
  let persistDir;
  try {
    const desktop = await connectDesktop(relay.url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    const attested = await attest(relay.url, key, desktop, idP, device);
    await joins(attested, desktop);
    const accepted = await connectPhone(relay.url, key.room, idP, { assert: device, counter: 1 });
    await joins(accepted, desktop);
    const acceptedMessage = accepted.proofMessage;
    accepted.close();
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });

    const attempts = [
      [idP, { text: '{"type":"hello"}' }, reason(4441, "proof missing")],
      [
        idP,
        { assert: device, counter: 2, tweak: { flip: "signature" } },
        reason(4443, "assertion invalid"),
      ],
      [
        idP,
        { assert: device, counter: 2, tweak: { nonce: randomBytes(32).toString("base64url") } },
        reason(4443, "assertion invalid"),
      ],
      [idP, { text: acceptedMessage }, reason(4444, "assertion replayed")],
      [idP, { assert: device, counter: 1 }, reason(4444, "assertion replayed")],
      [idP, { assert: stranger, counter: 2 }, reason(4447, "not paired")],
      [idQ, { assert: device, counter: 2 }, reason(4447, "not paired")],
    ];
    for (const [id, proof, expected] of attempts) {
      const phone = await connectPhone(relay.url, key.room, id, proof);
      assert.deepEqual(await phone.closedWithin(2000), expected);
    }
    await sleep(500);
    assert.deepEqual(desktop.received, []);
    desktop.close();
    await desktop.closedWithin(5000);
  } finally {
    persistDir = await relay.stop({ keep: true });
  }
  try {
    const rows = phoneRows(persistDir);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].counter, 1);
    const again = await startRelay({ port, persistDir, testRoot: authority.root });
    try {
      const desktop = await connectDesktop(again.url, key);
      assert.deepEqual(await desktop.nextJson(), ready(false, idP));
      const phone = await connectPhone(again.url, key.room, idP, { assert: device, counter: 2 });
      await joins(phone, desktop);
    } finally {
      await again.stop();
    }
  } finally {
    rmSync(persistDir, { recursive: true, force: true });
  }
});

test("a room forwards nothing until a phone has proven itself", async () => {
  await withRelay(async ({ url }) => {
    const key = relayKey();
    const phone = await connectPhone(url, key.room, phoneId());
    assert.equal((await phone.nextJson(1000)).type, "challenge");
    const desktop = await connectDesktop(url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    desktop.send(bytes(4));
    await sleep(500);
    phone.send(bytes(4));
    assert.deepEqual(await phone.closedWithin(2000), { code: 4441, reason: "proof missing" });
    assert.deepEqual(phone.received, []);
    assert.deepEqual(desktop.received, []);
  });
});

test("only a development relay accepts the development proof and a test root", async () => {
  const authority = await createTestAuthority();
  const idX = phoneId();
  const idY = phoneId();
  const production = await startRelay({ production: true, testRoot: authority.root });
  try {
    const key = relayKey();
    const desktop = await connectDesktop(production.url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    desktop.admit(idX);
    const bypass = { code: 4445, reason: "bypass refused" };
    const dev = await connectPhone(production.url, key.room, idX, devAttest(idX));
    assert.deepEqual(await dev.closedWithin(2000), bypass);
    for (const value of [false, null]) {
      const text = JSON.stringify({ type: "attest", key: idX, dev: value });
      const odd = await connectPhone(production.url, key.room, idX, { text });
      assert.deepEqual(await odd.closedWithin(2000), bypass);
    }
    const test = await connectPhone(production.url, key.room, idX, {
      attest: await authority.device(),
    });
    assert.deepEqual(await test.closedWithin(2000), { code: 4442, reason: "attestation invalid" });
    const devAssertion = await connectPhone(production.url, key.room, idY, devAssert(idY));
    assert.deepEqual(await devAssertion.closedWithin(2000), bypass);
    await sleep(500);
    assert.deepEqual(desktop.received, []);
  } finally {
    await production.stop();
  }
  await withRelay(async ({ url }) => {
    const key = relayKey();
    const desktop = await connectDesktop(url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false));
    desktop.admit(idX);
    const first = await connectPhone(url, key.room, idX, devAttest(idX));
    await joins(first, desktop);
    first.close();
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    const second = await connectPhone(url, key.room, idX, devAssert(idX));
    await joins(second, desktop);
  });
});

test("the message rate counts per attested device across reconnects", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone, id } = await pair(url);
    for (let i = 0; i < 90; i++) phone.send(new Uint8Array([i]));
    await sleep(300);
    const next = await connectPhone(url, key.room, id, devAssert(id));
    assert.deepEqual(await next.nextJson(2000), presence("online"));
    for (let i = 0; i < 90; i++) next.send(new Uint8Array([i]));
    assert.deepEqual(await phone.closedWithin(2000), { code: 4409, reason: "replaced" });
    assert.deepEqual(await next.closedWithin(5000), { code: 4429, reason: "rate limited" });
    await sleep(500);
    const got = desktop.received.filter((m) => typeof m !== "string").length;
    assert.ok(got >= 100 && got < 180, `desktop got ${got} frames`);
  });
});

test("a phone's unpair deletes its row and the desktop learns it at once and on its next connect", async () => {
  await withRelay(async ({ url }) => {
    const { key, desktop, phone, id } = await pair(url);
    phone.close();
    assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    const second = await connectDesktop(url, key);
    assert.deepEqual(await second.nextJson(1000), ready(false, id));
    assert.deepEqual(await desktop.closedWithin(), { code: 4409, reason: "replaced" });

    const a = await connectPhone(url, key.room, id, devAssert(id));
    await joins(a, second);
    a.send(JSON.stringify({ type: "unpair" }));
    assert.deepEqual(await second.nextJson(1000), { type: "known", known: null });
    assert.deepEqual(await second.nextJson(1000), { type: "phone-left" });
    assert.deepEqual(await a.closedWithin(1000), { code: 4410, reason: "dropped" });

    const again = await connectPhone(url, key.room, id, devAssert(id));
    assert.deepEqual(await again.closedWithin(1000), { code: 4447, reason: "not paired" });
    await sleep(500);
    assert.deepEqual(second.received, []);
    const third = await connectDesktop(url, key);
    assert.deepEqual(await third.nextJson(1000), ready(false, null));
  });
});

test("a phone not seen for the idle time is forgotten and a connected phone is not", async () => {
  await withRelay(
    async ({ url }) => {
      const { key, desktop, phone, id } = await pair(url);
      await sleep(4000);
      const second = await connectDesktop(url, key);
      assert.deepEqual(await second.nextJson(1000), ready(true, id));
      assert.deepEqual(await phone.nextJson(1000), presence("online"));
      assert.equal(phone.socket.readyState, 1);
      await desktop.closedWithin();
      phone.close();
      assert.deepEqual(await second.nextJson(1000), { type: "phone-left" });
      await sleep(2000);
      const third = await connectDesktop(url, key);
      assert.deepEqual(await third.nextJson(1000), ready(false, id));
      await second.closedWithin();
      await sleep(4000);
      const a = await connectPhone(url, key.room, id, devAssert(id));
      assert.deepEqual(await third.nextJson(1000), { type: "known", known: null });
      assert.deepEqual(await a.closedWithin(1000), { code: 4447, reason: "not paired" });
      const fourth = await connectDesktop(url, key);
      assert.deepEqual(await fourth.nextJson(1000), ready(false, null));
    },
    { vars: { PHONE_IDLE_MS: "3000" } },
  );
  const limits = readFileSync(new URL("../src/limits.ts", import.meta.url), "utf8");
  assert.match(limits, /export const PHONE_IDLE_MS = 2592000000;/);
});

test("the relay before this change and the new relay share a room's storage both ways", async () => {
  const authority = await createTestAuthority();
  const deviceA = await authority.device();
  const deviceB = await authority.device();
  const old = await startRelay({ dir: RELAY_BEFORE_UNPAIR_DIR, testRoot: authority.root });
  const { port, persistDir } = old;
  const key = relayKey();
  const idA = phoneId();
  const idB = phoneId();
  const oldPhase = async (relay, id, device, attest, assertAfter) => {
    const desktop = await connectDesktop(relay.url, key);
    await desktop.nextJson();
    desktop.admit(id);
    if (attest) {
      const phone = await connectPhone(relay.url, key.room, id, { attest: device });
      assert.equal((await phone.nextJson(1000)).type, "presence");
      assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
      phone.close();
      assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    }
    if (assertAfter) {
      const again = await connectPhone(relay.url, key.room, id, { assert: device, counter: 1 });
      assert.deepEqual(await again.nextJson(1000), presence("online"));
      assert.deepEqual(await desktop.nextJson(1000), { type: "phone-joined" });
      again.close();
      assert.deepEqual(await desktop.nextJson(1000), { type: "phone-left" });
    }
    desktop.close();
    await desktop.closedWithin(15_000);
    await sleep(500);
  };
  try {
    await oldPhase(old, idA, deviceA, true, false);
  } finally {
    await old.stop({ keep: true });
  }
  const again = await startRelay({
    port,
    persistDir,
    vars: { PHONE_IDLE_MS: "3000" },
    testRoot: authority.root,
  });
  const bounds = {};
  try {
    bounds.t0 = Date.now();
    const desktop = await connectDesktop(again.url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false, idA));
    await sleep(1500);
    bounds.t1 = Date.now();
    const a = await connectPhone(again.url, key.room, idA, { assert: deviceA, counter: 1 });
    assert.deepEqual(await a.nextJson(1000), presence("online"));
    bounds.t2 = Date.now();
    await sleep(2000);
    bounds.stopped = Date.now();
  } finally {
    await again.stop({ keep: true });
  }
  const rows = seenRows(persistDir);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, idA);
  const at = Number(rows[0].at);
  assert.ok(at >= bounds.t1 - 50 && at <= bounds.t2 + 50, `seen at ${at} from T1 to T2`);
  assert.ok(at > bounds.t0 + 1000 && at < bounds.stopped - 1000);

  const rolledBack = await startRelay({
    port,
    persistDir,
    dir: RELAY_BEFORE_UNPAIR_DIR,
    testRoot: authority.root,
  });
  try {
    await oldPhase(rolledBack, idB, deviceB, true, true);
  } finally {
    await rolledBack.stop({ keep: true });
  }
  const last = await startRelay({
    port,
    persistDir,
    vars: { PHONE_IDLE_MS: "3000" },
    testRoot: authority.root,
  });
  try {
    const desktop = await connectDesktop(last.url, key);
    assert.deepEqual(await desktop.nextJson(), ready(false, idB));
    const b = await connectPhone(last.url, key.room, idB, { assert: deviceB, counter: 2 });
    assert.deepEqual(await b.nextJson(1000), presence("online"));
    await sleep(500);
  } finally {
    await last.stop({ keep: true });
  }
  try {
    const finalRows = seenRows(persistDir);
    assert.equal(finalRows.length, 1);
    assert.equal(finalRows[0].phone, idB);
  } finally {
    rmSync(persistDir, { recursive: true, force: true });
  }
});
