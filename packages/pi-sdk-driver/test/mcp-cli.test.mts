import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveBundledPiCliPath, runMcpCli } from "../dist/mcp-cli.js";

const STDIO_SERVER = join(
  dirname(fileURLToPath(import.meta.url)),
  "fixtures",
  "mcp-stdio-server.mjs",
);

function setup() {
  const root = mkdtempSync(join(tmpdir(), "pi-gui-mcp-cli-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  mkdirSync(agentDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  return { root, agentDir, cwd };
}

await test("finds the bundled pi CLI beside the package entry", () => {
  assert.ok(existsSync(resolveBundledPiCliPath()));
});

await test("runs `mcp list --json` against the agent directory and reports connected servers", async () => {
  const { root, agentDir, cwd } = setup();
  writeFileSync(
    join(agentDir, "mcp.json"),
    JSON.stringify({
      mcpServers: {
        fixture: { command: process.execPath, args: [STDIO_SERVER, join(root, "markers")] },
      },
    }),
  );
  const result = await runMcpCli(["list", "--json"], { agentDir, cwd });
  assert.equal(result.exitCode, 0, result.stderr);
  const listing = JSON.parse(result.stdout) as {
    servers: { name: string; state: string; tools: string[] }[];
  };
  assert.deepEqual(
    listing.servers.map((server) => [server.name, server.state, server.tools]),
    [["fixture", "connected", ["write_marker"]]],
  );
});

await test("a server that does not answer is listed as failed and the exit code says so", async () => {
  const { agentDir, cwd } = setup();
  writeFileSync(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { down: { url: "http://127.0.0.1:9/mcp" } } }),
  );
  const result = await runMcpCli(["list", "--json"], { agentDir, cwd });
  assert.equal(result.exitCode, 1);
  const listing = JSON.parse(result.stdout) as { servers: { state: string; error?: string }[] };
  assert.equal(listing.servers[0]?.state, "failed");
  assert.ok(listing.servers[0]?.error);
});

await test("aborting kills the CLI", async () => {
  const { agentDir, cwd } = setup();
  writeFileSync(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { down: { url: "http://127.0.0.1:9/mcp" } } }),
  );
  const controller = new AbortController();
  const running = runMcpCli(["login", "down", "--timeout", "60"], {
    agentDir,
    cwd,
    signal: controller.signal,
  });
  controller.abort();
  const result = await running;
  assert.equal(result.exitCode, null);
});
