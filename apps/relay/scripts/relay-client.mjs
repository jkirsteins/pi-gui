import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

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
  return client;
}

export async function connectPhone(baseUrl, room, id) {
  const client = connect(`${baseUrl}/v1/rooms/${room}/phone/${id}`, "phone");
  await client.ready;
  return client;
}

export function startPings(client, ms = 5000) {
  const timer = setInterval(() => {
    if (client.socket.readyState === WebSocket.OPEN) client.send("ping");
  }, ms);
  return () => clearInterval(timer);
}
