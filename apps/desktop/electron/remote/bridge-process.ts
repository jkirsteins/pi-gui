import { join } from "node:path";
import { utilityProcess } from "electron";
import type { BridgeInbound, BridgeToMain } from "./bridge-messages";
import { wrapBridgeChild } from "./bridge-child";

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
  return wrapBridgeChild(
    utilityProcess.fork(remoteBridgePaths.entryPath, [], {
      serviceName: "pi-gui remote bridge",
      stdio: "inherit",
    }),
  );
}
