import path from "node:path";
import type {
  BridgeConfig,
  BridgeInput,
  BridgeOutput,
} from "../../../../crates/pi-remote-node/generated/pi-remote-node";
import { isBridgeToMain, type BridgeInbound } from "./bridge-messages";

// The entry of the remote bridge's utility process. The Rust addon decides everything; this file
// only opens the WebSocket, runs timers and passes bytes and events along.
interface AddonBridge {
  handle(input: string): string;
}
interface Addon {
  readonly Bridge: new (config: string) => AddonBridge;
}

const addon = require(path.join(__dirname, "..", "native", "pi_remote_node.node")) as Addon;
const parentPort = process.parentPort;
const sockets = new Map<number, WebSocket>();
let bridge: AddonBridge | undefined;

function openSocket(conn: number, url: string): void {
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  sockets.set(conn, socket);
  let reported = false;
  // Electron 37's Node fires `error` and never `close` for a refused connection.
  const reportClosed = (code: number) => {
    if (reported) return;
    reported = true;
    if (sockets.get(conn) === socket) sockets.delete(conn);
    run({ type: "closed", content: { conn, code } });
  };
  socket.addEventListener("open", () => run({ type: "opened", content: { conn } }));
  socket.addEventListener("message", (event) => {
    if (typeof event.data === "string") {
      run({ type: "text", content: { conn, text: event.data } });
    } else {
      const bytes = Buffer.from(event.data as ArrayBuffer).toString("base64url");
      run({ type: "binary", content: { conn, bytes } });
    }
  });
  socket.addEventListener("close", (event) => reportClosed(event.code));
  socket.addEventListener("error", () => reportClosed(1006));
}

function perform(output: BridgeOutput): void {
  if (isBridgeToMain(output)) {
    parentPort.postMessage(output);
    return;
  }
  switch (output.type) {
    case "connect":
      openSocket(output.content.conn, output.content.url);
      return;
    case "send_text": {
      const socket = sockets.get(output.content.conn);
      if (socket?.readyState === WebSocket.OPEN) socket.send(output.content.text);
      return;
    }
    case "send_binary": {
      const socket = sockets.get(output.content.conn);
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(Buffer.from(output.content.bytes, "base64url"));
      }
      return;
    }
    case "close": {
      const socket = sockets.get(output.content.conn);
      sockets.delete(output.content.conn);
      socket?.close(1000);
      return;
    }
    case "timer": {
      const { id, ms } = output.content;
      setTimeout(() => run({ type: "timer", content: { id } }), ms);
      return;
    }
  }
}

function run(input: BridgeInput): void {
  if (!bridge) return;
  try {
    const outputs = JSON.parse(bridge.handle(JSON.stringify(input))) as BridgeOutput[];
    for (const output of outputs) perform(output);
  } catch (error) {
    // A throw from the addon is a bug; exit so that main shows the crash.
    console.error("[remote-bridge] fatal", error);
    process.exit(1);
  }
}

function start(config: BridgeConfig): void {
  bridge = new addon.Bridge(JSON.stringify(config));
  run({ type: "start" });
}

parentPort.on("message", ({ data }: { data: BridgeInbound }) => {
  try {
    if (data.type === "start") start(data.config);
    else run(data.input);
  } catch (error) {
    console.error("[remote-bridge] fatal", error);
    process.exit(1);
  }
});
