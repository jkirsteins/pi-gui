import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

import { clientData } from "./app-attest.mjs";

export function relayKey() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url");
  return { publicKey: raw, privateKey, room: createHash("sha256").update(raw).digest("base64url") };
}

export const phoneId = () => randomBytes(16).toString("base64url");

export function connect(url, name = url) {
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  const received = [];
  const waiters = [];
  const closed = new Promise((resolve) => {
    socket.addEventListener("close", (event) =>
      resolve({ code: event.code, reason: event.reason }),
    );
  });
  const ready = new Promise((resolve, reject) => {
    socket.addEventListener("open", () => {
      socket.send("ping");
      resolve();
    });
    socket.addEventListener("error", () => reject(new Error(`${name}: socket error`)));
  });
  ready.catch(() => {});
  socket.addEventListener("message", (event) => {
    if (event.data === "pong") return;
    const waiter = waiters.shift();
    if (waiter) waiter(event.data);
    else received.push(event.data);
  });
  const next = (ms = 5000) =>
    new Promise((resolve, reject) => {
      if (received.length > 0) {
        resolve(received.shift());
        return;
      }
      const waiter = (data) => {
        clearTimeout(timer);
        resolve(data);
      };
      const timer = setTimeout(() => {
        const index = waiters.indexOf(waiter);
        if (index >= 0) waiters.splice(index, 1);
        reject(new Error(`${name}: no message within ${ms} ms`));
      }, ms);
      waiters.push(waiter);
    });
  const nextJson = async (ms) => {
    const data = await next(ms);
    if (typeof data !== "string") throw new Error(`${name}: expected text, got binary`);
    return JSON.parse(data);
  };
  const nextBinary = async (ms) => {
    const data = await next(ms);
    if (typeof data === "string") throw new Error(`${name}: expected binary, got ${data}`);
    return new Uint8Array(data);
  };
  const closedWithin = (ms = 5000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${name}: not closed within ${ms} ms`)), ms);
      closed.then((value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });
  return {
    socket,
    ready,
    closed,
    closedWithin,
    next,
    nextJson,
    nextBinary,
    received,
    send: (data) => socket.send(data),
    close: () => socket.close(),
  };
}

export async function connectDesktop(baseUrl, key, { room = key.room, nonce } = {}) {
  const client = connect(`${baseUrl}/v1/rooms/${room}/desktop`, "desktop");
  await client.ready;
  const challenge = await client.nextJson();
  const signed = Buffer.from(`pi-relay-auth-v1\n${room}\n${nonce ?? challenge.nonce}`);
  client.send(
    JSON.stringify({
      type: "auth",
      key: key.publicKey.toString("base64url"),
      signature: sign(null, signed, key.privateKey).toString("base64url"),
    }),
  );
  client.admit = (id, ms = 60000) => client.send(JSON.stringify({ type: "admit", phone: id, ms }));
  return client;
}

// With `proof`, the helper reads the challenge and sends the proof for its nonce. The proof is one of
// { dev: "attest" | "assert", key }, { attest: device, tweak }, { assert: device, counter, tweak },
// { text } (sent as is) or { binary }. The sent text is `client.proofMessage`.
export async function connectPhone(baseUrl, room, id, proof) {
  const client = connect(`${baseUrl}/v1/rooms/${room}/phone/${id}`, "phone");
  await client.ready;
  if (!proof) return client;
  if (proof.binary !== undefined) {
    client.send(proof.binary);
    return client;
  }
  if (proof.text !== undefined) {
    client.proofMessage = proof.text;
    client.send(proof.text);
    return client;
  }
  const challenge = await client.nextJson();
  if (challenge.type !== "challenge")
    throw new Error(`phone: expected a challenge, got ${challenge.type}`);
  client.challenge = challenge;
  const data = (tweak) => clientData(room, id, tweak?.nonce ?? challenge.nonce);
  let message;
  if (proof.dev) {
    message = { type: proof.dev, key: proof.key ?? id, dev: true };
  } else if (proof.attest) {
    const { tweak } = proof;
    message = {
      type: "attest",
      key: tweak?.keyId ?? proof.attest.key,
      attestation: (await proof.attest.attest(data(tweak), tweak)).toString("base64url"),
    };
  } else if (proof.assert) {
    const { tweak } = proof;
    message = {
      type: "assert",
      key: proof.assert.key,
      assertion: (await proof.assert.assert(data(tweak), proof.counter, tweak)).toString(
        "base64url",
      ),
    };
  } else {
    throw new Error("unknown proof");
  }
  client.proofMessage = JSON.stringify(message);
  client.send(client.proofMessage);
  return client;
}

export function startPings(client, ms = 5000) {
  const timer = setInterval(() => {
    if (client.socket.readyState === WebSocket.OPEN) client.send("ping");
  }, ms);
  return () => clearInterval(timer);
}
