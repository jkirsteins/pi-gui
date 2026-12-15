import type { BridgeInbound, BridgeToMain } from "./bridge-messages";
import type { BridgeProcess } from "./bridge-process";

/** The part of Electron's UtilityProcess the bridge launcher uses. */
export interface BridgeChild {
  readonly pid: number | undefined;
  postMessage(message: BridgeInbound): void;
  kill(): boolean;
  on(event: "message", listener: (output: BridgeToMain) => void): unknown;
  once(event: "spawn" | "exit", listener: () => void): unknown;
}

/** Before `spawn`, kill() does nothing, so messages wait for `spawn` and a stop before it kills at `spawn`. */
export function wrapBridgeChild(child: BridgeChild): BridgeProcess {
  let spawned = false;
  let killed = false;
  let held: BridgeInbound[] = [];
  child.once("spawn", () => {
    spawned = true;
    if (killed) {
      child.kill();
      return;
    }
    for (const message of held) child.postMessage(message);
    held = [];
  });
  return {
    get pid() {
      return child.pid;
    },
    postMessage: (message) => {
      if (killed) return;
      if (spawned) child.postMessage(message);
      else held.push(message);
    },
    onMessage: (listener) => child.on("message", (output: BridgeToMain) => listener(output)),
    onExit: (listener) => child.once("exit", () => listener()),
    kill: () => {
      killed = true;
      held = [];
      if (spawned) child.kill();
    },
  };
}
