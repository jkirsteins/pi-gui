import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const WAIT_MS = 20_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function open(baseUrl, room, role) {
  const url = `${baseUrl.replace(/\/$/, "")}/room/${room}?role=${role}`;
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  const queue = [];
  let waiting = null;
  socket.addEventListener("message", (event) => {
    if (waiting) {
      const resolve = waiting;
      waiting = null;
      resolve(event.data);
    } else {
      queue.push(event.data);
    }
  });
  const ready = new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error(`cannot connect to ${url}`)), {
      once: true,
    });
  });
  const next = () =>
    new Promise((resolve, reject) => {
      if (queue.length > 0) return resolve(queue.shift());
      const timer = setTimeout(
        () => reject(new Error(`${role}: no frame in ${WAIT_MS} ms`)),
        WAIT_MS,
      );
      waiting = (data) => {
        clearTimeout(timer);
        resolve(data);
      };
    });
  return { socket, ready, next };
}

const toHex = (buffer) => Buffer.from(buffer).toString("hex");

export async function relayExchange(baseUrl, { room = randomUUID(), idleSeconds = 0 } = {}) {
  const a = open(baseUrl, room, "a");
  const b = open(baseUrl, room, "b");
  try {
    await Promise.all([a.ready, b.ready]);
    await sleep(idleSeconds * 1000);
    a.socket.send("hello-from-a");
    const bText = await b.next();
    await sleep(idleSeconds * 1000);
    b.socket.send(new Uint8Array([1, 2, 3]));
    const aFrame = await a.next();
    const aKind = typeof aFrame === "string" ? "text" : "binary";
    const aHex = aKind === "binary" ? toHex(aFrame) : "";
    await sleep(idleSeconds * 1000);
    a.socket.close(1000, "done");
    const bPresence = JSON.parse(await b.next());
    return { bText, aHex, aKind, bPresence };
  } finally {
    a.socket.close();
    b.socket.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const baseUrl = args[0];
  const idleIndex = args.indexOf("--idle");
  const idleSeconds = idleIndex === -1 ? 0 : Number(args[idleIndex + 1]);
  if (!baseUrl) {
    process.stderr.write("usage: node relay-client.mjs <base-url> [--idle <seconds>]\n");
    process.exit(2);
  }
  try {
    const { bText, aHex, aKind, bPresence } = await relayExchange(baseUrl, { idleSeconds });
    if (aKind !== "binary" || typeof bText !== "string") {
      throw new Error("expected a text frame at b and a binary frame at a");
    }
    console.log(`b got: ${bText}`);
    console.log(`a got: ${aHex}`);
    console.log(`b got: ${JSON.stringify(bPresence)}`);
    console.log("RELAY_OK");
    process.exit(0);
  } catch (error) {
    console.error(`RELAY_FAILED ${error.message}`);
    process.exit(1);
  }
}
