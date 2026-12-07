import { createMcpHub, type McpHub, type McpHubOptions } from "./mcp-hub";
import type { HubInbound, HubOutbound } from "./hub-protocol";

// The entry of the MCP hub's utility process: it only relays main's messages to `createMcpHub`.
const parentPort = process.parentPort;
const post = (message: HubOutbound) => parentPort.postMessage(message);
let hub: McpHub | undefined;
let chain = Promise.resolve();

async function listen(message: Extract<HubInbound, { type: "start" }>): Promise<McpHub> {
  const options = {
    token: message.token,
    appExecPath: message.appExecPath,
    savedAnswersPath: message.savedAnswersPath,
    onCopies: ((copies) => post({ type: "copies", copies })) satisfies McpHubOptions["onCopies"],
  };
  try {
    return await createMcpHub({ ...options, port: message.port });
  } catch (error) {
    // The old port is taken: main learns the new one from `ready`.
    if (message.port === 0) throw error;
    console.warn(`[pi-gui] mcp hub could not listen on port ${message.port}:`, error);
    return createMcpHub({ ...options, port: 0 });
  }
}

parentPort.on("message", ({ data }: { data: HubInbound }) => {
  chain = chain.then(async () => {
    switch (data.type) {
      case "start":
        hub = await listen(data);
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
