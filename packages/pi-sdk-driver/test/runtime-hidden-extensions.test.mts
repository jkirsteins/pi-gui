import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RuntimeSupervisor } from "../dist/runtime-supervisor.js";

await test("hidden inline extensions are left out of the runtime extension list", async () => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-hidden-ext-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(workspacePath, { recursive: true });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
  const supervisor = new RuntimeSupervisor({ agentDir, bundledMcpServers: () => [] });
  const snapshot = await supervisor.getRuntimeSnapshot({ workspaceId: "w", path: workspacePath });
  const paths = snapshot.extensions.map((entry) => entry.path);
  assert.ok(paths.includes("builtin:mcp"), paths.join(", "));
  assert.ok(!paths.some((path) => path.includes("pi-gui-bundled-mcp")), paths.join(", "));
});
