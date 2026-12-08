import { createMcpHub, type McpHub, type McpHubOptions } from "./mcp-hub";
import type { HubInbound, HubOutbound } from "./hub-protocol";

// The entry of the MCP hub's utility process: it only relays main's messages to `createMcpHub`.
const parentPort = process.parentPort;
const post = (message: HubOutbound) => parentPort.postMessage(message);
let hub: McpHub | undefined;
let chain = Promise.resolve();

async function listen(
  message: Extract<HubInbound, { type: "start" }>,
): Promise<McpHub | undefined> {
  try {
    return await createMcpHub({
      token: message.token,
      port: message.port,
      appExecPath: message.appExecPath,
      savedAnswersPath: message.savedAnswersPath,
      onCopies: ((copies) => post({ type: "copies", copies })) satisfies McpHubOptions["onCopies"],
    });
  } catch (error) {
    // Never move to another port with the old token: sessions still send it to the old port.
    if (message.port === 0 || (error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    post({ type: "port-taken" });
    return undefined;
  }
}

parentPort.on("message", ({ data }: { data: HubInbound }) => {
  chain = chain.then(async () => {
    switch (data.type) {
      case "start":
        hub = await listen(data);
        if (!hub) process.exit(0);
        post({ type: "ready", port: hub.port });
        return;
      case "define":
        hub?.define(data.definition);
        return;
      case "stop":
        await hub?.stop(data.name);
        post({ type: "done", id: data.id });
        return;
      case "expireIdle":
        await hub?.expireIdle();
        post({ type: "done", id: data.id });
        return;
    }
  });
  chain.catch((error) => {
    console.error("[pi-gui] mcp hub failed:", error);
    process.exit(1);
  });
});
