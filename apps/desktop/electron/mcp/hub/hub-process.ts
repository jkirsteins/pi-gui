import { join } from "node:path";
import { utilityProcess } from "electron";
import type { HubProcess } from "../shared-mcp-servers";
import type { HubOutbound } from "./hub-protocol";

/** Starts the MCP hub in a utility process, whose executable is the Electron Helper (no Dock icon). */
export function launchHubProcess(): HubProcess {
  const child = utilityProcess.fork(join(__dirname, "mcp-hub.js"), [], {
    serviceName: "pi-gui MCP hub",
    stdio: "inherit",
  });
  return {
    get pid() {
      return child.pid;
    },
    postMessage: (message) => child.postMessage(message),
    onMessage: (listener) => child.on("message", (message: HubOutbound) => listener(message)),
    onExit: (listener) => child.once("exit", () => listener()),
    kill: () => {
      child.kill();
    },
  };
}
