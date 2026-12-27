import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPiAuthStorage } from "../dist/pi-auth-storage.js";
import { createBillingCredentials } from "../dist/billing-credentials.js";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";

await test("pi's auth file store loads from pi's package", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-auth-storage-"));
  const authPath = join(dir, "auth.json");
  const entry = { type: "oauth", access: "a", refresh: "r", expires: Date.now() + 86_400_000 };
  await writeFile(authPath, JSON.stringify({ anthropic: entry }));
  const store = await createPiAuthStorage(authPath);
  assert.deepEqual(await store.read("anthropic"), entry);
});

await test("an environment-only API key is reported as from the environment", async () => {
  delete process.env.PI_GUI_PROCESS_ROLE;
  for (const name of ["ANTHROPIC_OAUTH_TOKEN", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY"]) {
    delete process.env[name];
  }
  process.env.ANTHROPIC_API_KEY = "sk-ant-api03-ENVONLY";
  try {
    const root = await mkdtemp(join(tmpdir(), "pi-gui-env-only-"));
    const agentDir = join(root, "agent");
    const workspacePath = join(root, "workspace");
    await mkdir(agentDir, { recursive: true });
    await mkdir(workspacePath, { recursive: true });
    await writeFile(join(agentDir, "auth.json"), "{}");
    await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
    const driver = new PiSdkDriver({ agentDir, catalogFilePath: join(root, "catalogs.json") });
    const { workspace } = await driver.syncWorkspace(workspacePath);
    const snapshot = await driver.runtimeSupervisor.getRuntimeSnapshot(workspace);
    const anthropic = snapshot.providers.find((provider) => provider.id === "anthropic");
    assert.equal(anthropic?.authSource, "env");
    assert.equal(anthropic?.apiKeyLast4, undefined);

    const view = createBillingCredentials(
      await createPiAuthStorage(join(agentDir, "auth.json")),
      () => undefined,
      () => "api",
    );
    assert.ok(!(await view.list()).some((entry) => entry.providerId === "anthropic"));
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
  }
});
