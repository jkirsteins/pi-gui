import test from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import { bundledClaudeBridge } from "../dist/bundled-claude-bridge.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { RuntimeSupervisor } from "../dist/runtime-supervisor.js";

// A pi-gui thread exports these; they would make the bridge run the real claude and block catalog writes.
Reflect.deleteProperty(process.env, "PI_GUI_CLAUDE_EXECUTABLE");
Reflect.deleteProperty(process.env, "PI_GUI_PROCESS_ROLE");

const bridge = bundledClaudeBridge();

interface Setup {
  readonly root: string;
  readonly agentDir: string;
  readonly workspacePath: string;
  readonly created: AgentSessionRuntime[];
  readonly driver: PiSdkDriver;
  readonly runtimeSupervisor: RuntimeSupervisor;
}

async function setup(options: {
  readonly enabled?: boolean;
  readonly packages?: readonly string[];
  readonly claudeBridgeJson?: object;
}): Promise<Setup> {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-claude-bridge-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(workspacePath, { recursive: true });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: options.packages ?? [] }),
  );
  if (options.claudeBridgeJson) {
    await writeFile(join(agentDir, "claude-bridge.json"), JSON.stringify(options.claudeBridgeJson));
  }
  process.env.PI_CODING_AGENT_DIR = agentDir;
  // Each test stands for a fresh process: the bridge's process-wide key must not carry over.
  Reflect.deleteProperty(globalThis, Symbol.for("claude-bridge:activeStreamSimple"));
  const created: AgentSessionRuntime[] = [];
  const enabled = options.enabled ?? true;
  const driverOptions = {
    agentDir,
    builtinExtensions: [bridge],
    isBuiltinExtensionEnabled: () => enabled,
  };
  const driver = new PiSdkDriver({
    ...driverOptions,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (createOptions) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback(createOptions);
      created.push(runtime);
      return runtime;
    },
  });
  return {
    root,
    agentDir,
    workspacePath,
    created,
    driver,
    runtimeSupervisor: new RuntimeSupervisor(driverOptions),
  };
}

function bridgeModels(runtime: AgentSessionRuntime): string[] {
  return runtime.session.modelRuntime.getAllModels("claude-bridge").map((model) => model.id);
}

function loadedBridgePaths(runtime: AgentSessionRuntime): string[] {
  return runtime.services.resourceLoader
    .getExtensions()
    .extensions.map((extension) => extension.resolvedPath)
    .filter((path) => {
      try {
        const manifest = JSON.parse(
          readFileSync(join(dirname(dirname(path)), "package.json"), "utf8"),
        ) as { name?: string };
        return manifest.name === "pi-claude-bridge";
      } catch {
        return false;
      }
    });
}

async function modelListBridgeModels(s: Setup): Promise<string[]> {
  const { workspace } = await s.driver.syncWorkspace(s.workspacePath);
  const snapshot = await s.runtimeSupervisor.refreshRuntime(workspace);
  return snapshot.models
    .filter((model) => model.providerId === "claude-bridge")
    .map((model) => model.modelId);
}

/** The bridge registers once per process while a session holds it, so a test ends its sessions. */
async function finish(s: Setup): Promise<void> {
  for (const runtime of s.created) await runtime.dispose();
}

async function standIn(dir: string, name: string): Promise<{ script: string; log: string }> {
  await mkdir(dir, { recursive: true });
  const script = join(dir, name);
  const log = join(dir, `${name}.log`);
  await writeFile(script, `#!/bin/sh\nprintf '%s\\000' "$@" >> "${log}"\nexit 3\n`);
  await chmod(script, 0o755);
  return { script, log };
}

async function runTurn(s: Setup, modelId = "claude-haiku-5-5"): Promise<void> {
  const { workspace } = await s.driver.syncWorkspace(s.workspacePath);
  await s.driver.createSession(workspace, {
    initialModel: { provider: "claude-bridge", modelId },
  });
  const session = s.created.at(-1)!.session;
  await session.prompt("hello").catch(() => undefined);
}

async function readLog(path: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      return await readFile(path, "utf8");
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  return "";
}

async function withPath<T>(searchPath: string, run: () => Promise<T>): Promise<T> {
  const before = process.env.PATH;
  process.env.PATH = `${searchPath}:/usr/bin:/bin`;
  try {
    return await run();
  } finally {
    process.env.PATH = before;
  }
}

await test("the bundled bridge registers claude-bridge models with no user packages", async () => {
  const s = await setup({});
  assert.ok((await modelListBridgeModels(s)).includes("claude-opus-5-5"));
  const { workspace } = await s.driver.syncWorkspace(s.workspacePath);
  await s.driver.createSession(workspace, {});
  const runtime = s.created.at(-1)!;
  assert.ok(bridgeModels(runtime).includes("claude-opus-5-5"));
  assert.deepEqual(loadedBridgePaths(runtime), [bridge.extensionPath]);
  await finish(s);
});

await test("the bundled bridge launches the claude found on PATH", async () => {
  const s = await setup({});
  const { log } = await standIn(join(s.root, "bin"), "claude");
  await withPath(join(s.root, "bin"), () => runTurn(s));
  assert.match(await readLog(log), /--model=claude-haiku-5-5/);
  await finish(s);
});

await test("a claude path in the user's claude-bridge.json wins over the one on PATH", async () => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-claude-own-"));
  const own = await standIn(join(root, "own"), "claude-own");
  const s = await setup({
    claudeBridgeJson: { provider: { pathToClaudeCodeExecutable: own.script } },
  });
  const onPath = await standIn(join(s.root, "bin"), "claude");
  await withPath(join(s.root, "bin"), () => runTurn(s));
  assert.match(await readLog(own.log), /--model=claude-haiku-5-5/);
  await finish(s);
  assert.equal(await readFile(onPath.log, "utf8").catch(() => ""), "");
});

/** A package named pi-claude-bridge that follows the real bridge's process-wide key rule. */
async function userBridgePackage(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-claude-user-pkg-"));
  const pkg = join(root, "my-bridge");
  await mkdir(join(pkg, "src"), { recursive: true });
  await writeFile(
    join(pkg, "package.json"),
    JSON.stringify({
      name: "pi-claude-bridge",
      version: "9.9.9",
      pi: { extensions: ["./src/index.ts"] },
    }),
  );
  await writeFile(
    join(pkg, "src", "index.ts"),
    `const KEY = Symbol.for("claude-bridge:activeStreamSimple");
export default function (pi) {
  const config = {
    baseUrl: "http://127.0.0.1:9", apiKey: "x", api: "openai-completions",
    models: [{ id: "mine", name: "Mine", reasoning: false, input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 1000, maxTokens: 100 }],
  };
  const g = globalThis;
  if (!g[KEY]) {
    g[KEY] = () => undefined;
    pi.registerProvider("claude-bridge", config);
  } else {
    pi.on("session_start", () => pi.registerProvider("claude-bridge", config));
  }
  pi.on("session_shutdown", () => { g[KEY] = undefined; });
}
`,
  );
  return pkg;
}

await test("a user's own pi-claude-bridge replaces the bundled one", async () => {
  const pkg = await userBridgePackage();
  const s = await setup({ packages: [pkg] });
  assert.deepEqual(await modelListBridgeModels(s), ["mine"]);
  const { workspace } = await s.driver.syncWorkspace(s.workspacePath);
  await s.driver.createSession(workspace, {});
  const runtime = s.created.at(-1)!;
  assert.deepEqual(loadedBridgePaths(runtime), [join(pkg, "src", "index.ts")]);
  assert.deepEqual(bridgeModels(runtime), ["mine"]);
  await finish(s);
});

await test("a switched-off bundled bridge is not loaded", async () => {
  const s = await setup({ enabled: false });
  const { workspace } = await s.driver.syncWorkspace(s.workspacePath);
  await s.driver.createSession(workspace, {});
  const runtime = s.created.at(-1)!;
  assert.deepEqual(loadedBridgePaths(runtime), []);
  assert.deepEqual(bridgeModels(runtime), []);
  assert.deepEqual(await modelListBridgeModels(s), []);
  await finish(s);
  const snapshot = await s.runtimeSupervisor.refreshRuntime(workspace);
  const record = snapshot.extensions.find((extension) => extension.displayName === "Claude bridge");
  assert.equal(record?.enabled, false);

  const pkg = await userBridgePackage();
  const withUserCopy = await setup({ enabled: false, packages: [pkg] });
  assert.deepEqual(await modelListBridgeModels(withUserCopy), ["mine"]);
  await finish(withUserCopy);
});

await test("the bundled bridge offers Opus 5.6 and Sonnet 5.6 at the 5.5 context window", async () => {
  const s = await setup({});
  const { workspace } = await s.driver.syncWorkspace(s.workspacePath);
  const snapshot = await s.runtimeSupervisor.refreshRuntime(workspace);
  for (const providerId of ["claude-bridge", "anthropic"]) {
    const ids = snapshot.models
      .filter((model) => model.providerId === providerId)
      .map((model) => model.modelId);
    for (const id of [
      "claude-opus-5-6",
      "claude-sonnet-5-6",
      "claude-opus-5-5",
      "claude-sonnet-5-5",
    ]) {
      assert.ok(ids.includes(id), `${providerId} lists ${id}`);
    }
  }
  await s.driver.createSession(workspace, {});
  const models = s.created.at(-1)!.session.modelRuntime.getAllModels("claude-bridge");
  const windowOf = (id: string) =>
    models.find((model) => model.id === id)?.contextWindow as number | undefined;
  for (const id of [
    "claude-opus-5-6",
    "claude-sonnet-5-6",
    "claude-opus-5-5",
    "claude-sonnet-5-5",
  ]) {
    assert.equal(windowOf(id), 1_000_000, id);
  }
  await finish(s);
});

await test("a turn on Opus 5.6 or Sonnet 5.6 asks claude for 1M context", async () => {
  for (const modelId of ["claude-opus-5-6", "claude-sonnet-5-6"]) {
    const s = await setup({});
    const { log } = await standIn(join(s.root, "bin"), "claude");
    await withPath(join(s.root, "bin"), () => runTurn(s, modelId));
    assert.ok((await readLog(log)).split("\0").includes(`--model=${modelId}[1m]`), modelId);
    await finish(s);
  }
});

await test("the bridge is not plan-ready while an Anthropic key is in the environment", async () => {
  const names = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"] as const;
  const before = names.map((name) => process.env[name]);
  for (const name of names) Reflect.deleteProperty(process.env, name);
  const s = await setup({});
  try {
    const bin = join(s.root, "bin");
    const { script } = await standIn(bin, "claude");
    await writeFile(script, `#!/bin/sh\necho '{"loggedIn":true}'\n`);
    const { workspace } = await s.driver.syncWorkspace(s.workspacePath);
    const planReady = () =>
      withPath(bin, async () => {
        const snapshot = await s.runtimeSupervisor.refreshRuntime(workspace);
        return snapshot.providers.find((provider) => provider.id === "claude-bridge")?.billing
          ?.plan;
      });
    assert.equal(await planReady(), true);
    for (const name of names) {
      process.env[name] = "sk-ant-api03-ENVKEY3333";
      assert.equal(await planReady(), false, name);
      Reflect.deleteProperty(process.env, name);
    }
  } finally {
    names.forEach((name, index) => {
      if (before[index] === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = before[index];
    });
    await finish(s);
  }
});
