import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

/** Registers its provider only when the session starts, as a later copy of pi-claude-bridge does. */
const EXTENSION = `export default async function providerExtension(pi) {
  pi.on("session_start", () => {
    pi.registerProvider("ext-id", {
      baseUrl: "http://127.0.0.1:9/late",
      apiKey: "CANARY_DO_NOT_USE",
      api: "openai-completions",
      models: [{
        id: "thinker",
        name: "Thinker",
        reasoning: true,
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 128000,
        maxTokens: 16384,
      }],
    });
  });
}
`;

await test("a late provider keeps the asked effort", async () => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-late-effort-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(join(workspacePath, ".pi", "extensions"), { recursive: true });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], defaultThinkingLevel: "high" }),
  );
  await writeFile(join(workspacePath, ".pi", "extensions", "provider.ts"), EXTENSION);

  let last: AgentSessionRuntime | undefined;
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (options) => {
      last = await createAgentSessionRuntimeWithNpmFallback(options);
      return last;
    },
  });
  const { workspace } = await driver.syncWorkspace(workspacePath);

  for (const effort of ["high", "max", undefined]) {
    const snapshot = await driver.createSession(workspace, {
      initialModel: { provider: "ext-id", modelId: "thinker" },
      ...(effort ? { initialThinkingLevel: effort } : {}),
    });
    const session = last!.session;
    assert.equal(`${session.model?.provider}/${session.model?.id}`, "ext-id/thinker");
    assert.equal(session.thinkingLevel, "high", `asked ${effort}`);
    await driver.closeSession(snapshot.ref);
  }
});
