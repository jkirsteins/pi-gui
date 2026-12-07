// A stdio MCP server for tests. `whoami` returns its process id, `crash` exits before answering,
// `hold` waits until `release` is called, and PID_MCP_EXTRA_TOOL=1 adds a tool named `extra`.
// `holding` reports how many holds wait, `getenv` returns an environment variable, `execpath` the
// executable running this server. PID_MCP_GATE names a file the server waits for before it answers
// anything (or only a request of PID_MCP_GATE_METHOD), and PID_MCP_EXIT_DELAY_MS delays its exit after stdin closes.
// PID_MCP_LOG names a file that gets this server's process id on its own line at every start.
import { appendFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";

const empty = { type: "object", properties: {} };
const tools = [
  { name: "whoami", description: "Reports this server's process id.", inputSchema: empty },
  { name: "crash", description: "Exits before answering.", inputSchema: empty },
  { name: "hold", description: "Waits until release is called.", inputSchema: empty },
  { name: "holding", description: "Reports how many holds wait.", inputSchema: empty },
  {
    name: "getenv",
    description: "Returns an environment variable.",
    inputSchema: { type: "object", properties: { name: { type: "string" } } },
  },
  {
    name: "execpath",
    description: "Returns the executable running this server.",
    inputSchema: empty,
  },
  { name: "release", description: "Answers every waiting hold.", inputSchema: empty },
  ...(process.env.PID_MCP_EXTRA_TOOL === "1"
    ? [{ name: "extra", description: "An extra tool.", inputSchema: empty }]
    : []),
];
const resource = { uri: "pid://note", name: "note", mimeType: "text/plain" };
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const held = [];
if (process.env.PID_MCP_LOG) appendFileSync(process.env.PID_MCP_LOG, `${process.pid}\n`);

const gate = process.env.PID_MCP_GATE;
const exitDelay = Number(process.env.PID_MCP_EXIT_DELAY_MS ?? "0");
const gateMethod = process.env.PID_MCP_GATE_METHOD;
const waitForGate = async (line) => {
  if (gateMethod && JSON.parse(line).method !== gateMethod) return;
  while (gate && !existsSync(gate)) await new Promise((resolve) => setTimeout(resolve, 10));
};
let queue = Promise.resolve();
const lines = createInterface({ input: process.stdin });
lines.on("close", () => {
  if (exitDelay > 0) setTimeout(() => process.exit(0), exitDelay);
  else process.exit(0);
});
lines.on("line", (line) => {
  queue = queue.then(() => waitForGate(line)).then(() => handle(line));
});

function handle(line) {
  const message = JSON.parse(line);
  if (message.id === undefined) return;
  const reply = (result) => send({ jsonrpc: "2.0", id: message.id, result });
  const text = (value) => reply({ content: [{ type: "text", text: value }] });
  switch (message.method) {
    case "initialize":
      return reply({
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "pid", version: "1" },
        instructions: "Call whoami to learn the process id.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools });
    case "resources/list":
      return reply({ resources: [resource] });
    case "resources/templates/list":
      return reply({ resourceTemplates: [] });
    case "resources/read":
      return reply({
        contents: [
          { uri: resource.uri, mimeType: "text/plain", text: `note from pid ${process.pid}` },
        ],
      });
    case "tools/call":
      switch (message.params.name) {
        case "whoami":
          return text(`pid=${process.pid}`);
        case "crash":
          return process.exit(3);
        case "holding":
          return text(`holding=${held.length}`);
        case "getenv":
          return text(`env=${process.env[message.params.arguments?.name] ?? ""}`);
        case "execpath":
          return text(`exec=${process.execPath}`);
        case "hold":
          return held.push(() => text(`held pid=${process.pid}`));
        case "release":
          while (held.length > 0) held.shift()();
          return text("released");
        case "extra":
          return text("extra");
      }
  }
  send({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "not supported" } });
}
