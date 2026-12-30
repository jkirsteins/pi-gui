import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { X509Certificate } from "@peculiar/x509";

import { APPLE_ROOT, clientData } from "../src/attest.ts";
import { startRelay } from "./wrangler-dev.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const sha256 = (data) => createHash("sha256").update(data).digest();

function cbor(buf) {
  let i = 0;
  const length = (info) => {
    if (info < 24) return info;
    const n = { 24: 1, 25: 2, 26: 4 }[info];
    let v = 0;
    for (let k = 0; k < n; k++) v = v * 256 + buf[i++];
    return v;
  };
  const item = () => {
    const b = buf[i++];
    const n = length(b & 31);
    switch (b >> 5) {
      case 0:
        return n;
      case 2:
        return Buffer.from(buf.subarray(i, (i += n)));
      case 3:
        return buf.subarray(i, (i += n)).toString("utf8");
      case 4:
        return Array.from({ length: n }, item);
      case 5:
        return new Map(Array.from({ length: n }, () => [item(), item()]));
      default:
        throw new Error("cbor type");
    }
  };
  return item();
}

const flip = (buffer, at) => {
  const copy = Buffer.from(buffer);
  copy[at] ^= 0x01;
  return copy;
};

test("the attestation and assertions recorded on a real iPhone verify against Apple's root", async () => {
  const fixture = JSON.parse(readFileSync(path.join(here, "fixtures", "app-attest.json"), "utf8"));
  assert.deepEqual(Object.keys(fixture).sort(), [
    "assertions",
    "attestation",
    "key",
    "phone",
    "recordedAt",
    "room",
  ]);
  assert.equal(fixture.assertions.length, 2);

  assert.equal(
    sha256(APPLE_ROOT).toString("hex"),
    "1cb9823ba28ba6ad2d33a006941de2ae4f513ef1d4e831b9f7e0fa7b6242c932",
  );
  assert.equal(
    sha256(clientData("room-1", "WH2zbxNIaypRgFiPHCdroA", "C".repeat(43))).toString("hex"),
    "33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314",
  );

  const recordedAt = Date.parse(fixture.recordedAt);
  assert.ok(Number.isFinite(recordedAt));
  const attestationBytes = Buffer.from(fixture.attestation.object, "base64url");
  const decoded = cbor(attestationBytes);
  const leafDer = decoded.get("attStmt").get("x5c")[0];
  const leaf = new X509Certificate(leafDer);
  const leafAt = attestationBytes.indexOf(leafDer);
  assert.ok(leafAt > 0);

  const relay = await startRelay({ dir: path.join(here, "attest-harness") });
  try {
    const post = async (route, body) => {
      const response = await fetch(`${relay.url.replace("ws:", "http:")}${route}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const attestation = (overrides = {}) =>
      post("/attestation", {
        object: fixture.attestation.object,
        key: fixture.key,
        room: fixture.room,
        phone: fixture.phone,
        nonce: fixture.attestation.nonce,
        now: recordedAt,
        ...overrides,
      });
    const assertion = (entry, counter, overrides = {}) =>
      post("/assertion", {
        object: entry.object,
        publicKey,
        room: fixture.room,
        phone: fixture.phone,
        nonce: entry.nonce,
        counter,
        ...overrides,
      });

    const attested = await attestation();
    assert.equal(attested.ok, true);
    assert.equal(attested.environment, "appattestdevelop");
    const publicKey = attested.publicKey;
    const point = Buffer.from(publicKey, "base64url");
    assert.equal(point.length, 65);
    assert.equal(sha256(point).toString("base64url"), fixture.key);

    const [first, second] = fixture.assertions;
    const one = await assertion(first, 0);
    assert.equal(one.ok, true);
    assert.ok(one.counter >= 1);
    const two = await assertion(second, one.counter);
    assert.equal(two.ok, true);
    assert.ok(two.counter > one.counter);

    assert.deepEqual(await assertion(second, two.counter), {
      ok: false,
      reason: "replayed",
    });
    assert.deepEqual(await assertion(second, one.counter, { nonce: first.nonce }), {
      ok: false,
      reason: "invalid",
    });
    const flipped = Buffer.from(second.object, "base64url");
    const signature = cbor(flipped).get("signature");
    const signatureAt = flipped.indexOf(signature);
    assert.ok(signatureAt > 0);
    assert.deepEqual(
      await assertion(
        {
          object: flip(flipped, signatureAt + signature.length - 1).toString("base64url"),
          nonce: second.nonce,
        },
        one.counter,
      ),
      { ok: false, reason: "invalid" },
    );

    assert.equal(
      (
        await attestation({
          object: flip(attestationBytes, leafAt + leafDer.length - 1).toString("base64url"),
        })
      ).ok,
      false,
    );
    assert.equal((await attestation({ nonce: randomBytes(32).toString("base64url") })).ok, false);
    assert.equal((await attestation({ now: leaf.notAfter.getTime() + 1 })).ok, false);
  } finally {
    await relay.stop();
  }
});
