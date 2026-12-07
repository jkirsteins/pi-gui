// A stdio MCP server for tests. `whoami` returns its process id, `crash` exits before answering,
// `hold` waits until `release` is called, and PID_MCP_EXTRA_TOOL=1 adds a tool named `extra`.
// PID_MCP_LOG names a file that gets this server's process id on its own line at every start.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const empty = { type: "object", properties: {} };
const tools = [
  { name: "whoami", description: "Reports this server's process id.", inputSchema: empty },
  { name: "crash", description: "Exits before answering.", inputSchema: empty },
  { name: "hold", description: "Waits until release is called.", inputSchema: empty },
  { name: "release", description: "Answers every waiting hold.", inputSchema: empty },
  ...(process.env.PID_MCP_EXTRA_TOOL === "1"
    ? [{ name: "extra", description: "An extra tool.", inputSchema: empty }]
    : []),
];
const resource = { uri: "pid://note", name: "note", mimeType: "text/plain" };
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const held = [];
if (process.env.PID_MCP_LOG) appendFileSync(process.env.PID_MCP_LOG, `${process.pid}\n`);

createInterface({ input: process.stdin }).on("line", (line) => {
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
});
