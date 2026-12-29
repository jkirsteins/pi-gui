import assert from "node:assert/strict";
import test from "node:test";

import {
  connectDesktop,
  connectPhone,
  phoneId,
  relayKey,
  startPings,
} from "../scripts/relay-client.mjs";
import { startRelay } from "./wrangler-dev.mjs";

const ROOMS = 100;
const FRAMES = 40;
const FRAME_BYTES = 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function frame(room, seq, fill) {
  const bytes = new Uint8Array(FRAME_BYTES).fill(fill);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, room);
  view.setUint32(4, seq);
  return bytes;
}

async function readFrames(client, room, first, fill) {
  for (let seq = first; seq < first + FRAMES; seq++) {
    const got = await client.nextBinary(20_000);
    const view = new DataView(got.buffer, got.byteOffset, got.byteLength);
    assert.equal(got.length, FRAME_BYTES);
    assert.equal(view.getUint32(0), room, "a frame crossed rooms");
    assert.equal(view.getUint32(4), seq, "frames arrived out of order");
    assert.ok(got.subarray(8).every((b) => b === fill));
  }
  assert.ok(!client.received.some((m) => typeof m !== "string"), "an extra binary frame");
}

async function exchange(room, first) {
  const { desktop, phone } = room;
  for (let seq = first; seq < first + FRAMES; seq++) {
    phone.send(frame(room.n, seq, 1));
    desktop.send(frame(room.n, seq, 2));
  }
  await Promise.all([readFrames(desktop, room.n, first, 1), readFrames(phone, room.n, first, 2)]);
}

test("100 rooms in parallel keep their frames apart and the frame size and rate limits hold", async () => {
  const relay = await startRelay();
  const stops = [];
  const clients = [];
  const rooms = [];
  try {
    const url = relay.url.replace(/^http/, "ws");
    let mark = Date.now();
    const lap = () => {
      const ms = Date.now() - mark;
      mark = Date.now();
      return ms;
    };
    const pairings = await Promise.allSettled(
      Array.from({ length: ROOMS }, async (_, n) => {
        const key = relayKey();
        const id = phoneId();
        const desktop = await connectDesktop(url, key);
        clients.push(desktop);
        stops.push(startPings(desktop));
        assert.deepEqual(await desktop.nextJson(), {
          type: "ready",
          phone: false,
          known: null,
          version: 2,
        });
        desktop.admit(id);
        const phone = await connectPhone(url, key.room, id, { dev: "attest", key: id });
        clients.push(phone);
        stops.push(startPings(phone));
        assert.deepEqual(await desktop.nextJson(), { type: "phone-joined" });
        assert.deepEqual(await phone.nextJson(), { type: "presence", desktop: "online" });
        rooms[n] = { n, desktop, phone };
      }),
    );
    const failed = pairings.find((p) => p.status === "rejected");
    if (failed) throw failed.reason;
    const pairMs = lap();

    await Promise.all(rooms.map((room) => exchange(room, 0)));
    const forwardMs = lap();

    await sleep(2000);
    mark = Date.now();
    const outcomes = await Promise.all(
      rooms
        .filter((room) => room.n % 3 !== 2)
        .map(async (room) => {
          if (room.n % 3 === 0) room.phone.send(new Uint8Array(65536));
          else for (let i = 0; i < 200; i++) room.phone.send(new Uint8Array(1));
          const closed = await room.phone.closedWithin(20_000);
          let binaries = 0;
          for (;;) {
            const data = await room.desktop.next(20_000);
            if (typeof data !== "string") binaries++;
            else if (JSON.parse(data).type === "phone-left") break;
          }
          return { room, closed, binaries };
        }),
    );
    for (const { room, closed, binaries } of outcomes) {
      if (room.n % 3 === 0) {
        assert.deepEqual(closed, { code: 4413, reason: "frame too large" });
        assert.equal(binaries, 0);
      } else {
        assert.deepEqual(closed, { code: 4429, reason: "rate limited" });
        assert.ok(binaries >= 90 && binaries < 200, `forwarded ${binaries} frames`);
      }
    }
    const limitsMs = lap();

    const controls = rooms.filter((room) => room.n % 3 === 2);
    await Promise.all(controls.map((room) => exchange(room, FRAMES)));
    for (const { desktop, phone } of controls) {
      assert.equal(desktop.socket.readyState, WebSocket.OPEN);
      assert.equal(phone.socket.readyState, WebSocket.OPEN);
    }
    const controlMs = lap();

    console.log(
      `RELAY_LOAD_OK rooms=${ROOMS} pair_ms=${pairMs} forward_ms=${forwardMs} limits_ms=${limitsMs} control_ms=${controlMs}`,
    );
  } finally {
    for (const stop of stops) stop();
    for (const client of clients) client.close();
    await relay.stop();
  }
});
