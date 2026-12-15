import { join } from "node:path";
import { utilityProcess } from "electron";
import type { BridgeInbound, BridgeToMain } from "./bridge-messages";

export interface BridgeProcess {
  readonly pid: number | undefined;
  postMessage(message: BridgeInbound): void;
  onMessage(listener: (output: BridgeToMain) => void): void;
  onExit(listener: () => void): void;
  kill(): void;
}

/** Where the bridge entry and the addon are, for the test hook and the packaged smoke test. */
export const remoteBridgePaths = {
  entryPath: join(__dirname, "remote-bridge.js"),
  addonPath: join(__dirname, "..", "native", "pi_remote_node.node"),
};

/** Starts the remote bridge in its own utility process (no Dock icon). */
export function launchBridgeProcess(): BridgeProcess {
  const child = utilityProcess.fork(remoteBridgePaths.entryPath, [], {
    serviceName: "pi-gui remote bridge",
    stdio: "inherit",
  });
  return {
    get pid() {
      return child.pid;
    },
    postMessage: (message) => child.postMessage(message),
    onMessage: (listener) => child.on("message", (output: BridgeToMain) => listener(output)),
    onExit: (listener) => child.once("exit", () => listener()),
    kill: () => {
      child.kill();
    },
  };
}
