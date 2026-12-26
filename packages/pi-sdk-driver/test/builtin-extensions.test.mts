import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DefaultResourceLoader, SettingsManager } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { gatedBuiltinExtensions, type BuiltinExtension } from "../dist/builtin-extensions.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { RuntimeSupervisor } from "../dist/runtime-supervisor.js";

// An agent thread sets these; with them the catalog store refuses to write.
delete process.env.PI_GUI_PROCESS_ROLE;
delete process.env.PI_GUI_RUNTIME_CONFIG;

const DEMO: BuiltinExtension = {
  name: "pi-gui-demo",
  displayName: "Demo tools",
  description: "Adds a demo tool",
  factory: (pi: ExtensionAPI) => {
    pi.registerTool({
      name: "demo_tool",
      label: "Demo",
      description: "Demo tool",
      parameters: { type: "object", properties: {} },
      execute: () => Promise.resolve({ content: [], details: undefined }),
    });
  },
};

async function createDirs(): Promise<{ agentDir: string; workspacePath: string }> {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-builtins-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(workspacePath, { recursive: true });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
  return { agentDir, workspacePath };
}

await test("a switched-off built-in contributes no tools, and comes back on the next reload", async () => {
  const { agentDir, workspacePath } = await createDirs();
  let enabled = false;
  const loader = new DefaultResourceLoader({
    cwd: workspacePath,
    agentDir,
    settingsManager: SettingsManager.inMemory(),
    extensionFactories: gatedBuiltinExtensions([DEMO], () => enabled),
  });
  const demoTools = () =>
    loader
      .getExtensions()
      .extensions.filter((extension) => extension.path === "<inline:pi-gui-demo>")
      .flatMap((extension) => [...extension.tools.keys()]);

  await loader.reload();
  assert.deepEqual(demoTools(), []);

  enabled = true;
  await loader.reload();
  assert.deepEqual(demoTools(), ["demo_tool"]);
});

await test("Settings lists a switched-off built-in with its tools and name", async () => {
  const { agentDir, workspacePath } = await createDirs();
  let enabled = true;
  const supervisor = new RuntimeSupervisor({
    agentDir,
    builtinExtensions: [DEMO],
    isBuiltinExtensionEnabled: () => enabled,
  });
  const workspace = { workspaceId: "workspace-1", path: workspacePath };
  const demoRecord = async (refresh: boolean) => {
    const snapshot = refresh
      ? await supervisor.refreshRuntime(workspace)
      : await supervisor.getRuntimeSnapshot(workspace);
    const record = snapshot.extensions.find((entry) => entry.path === "<inline:pi-gui-demo>");
    return record && { name: record.displayName, enabled: record.enabled, tools: record.tools };
  };

  assert.deepEqual(await demoRecord(false), {
    name: "Demo tools",
    enabled: true,
    tools: [{ name: "demo_tool", label: "Demo", replacesPiTool: false }],
  });

  enabled = false;
  assert.deepEqual(await demoRecord(true), {
    name: "Demo tools",
    enabled: false,
    tools: [{ name: "demo_tool", label: "Demo", replacesPiTool: false }],
  });

  assert.equal(supervisor.builtinExtensionName("<inline:pi-gui-demo>"), "pi-gui-demo");
  assert.equal(supervisor.builtinExtensionName(join(workspacePath, "ext.ts")), undefined);
});

await test(
  "a session loads a built-in only while it is switched on, rechecked on reload",
  { timeout: 10_000 },
  async (t) => {
    const { agentDir, workspacePath } = await createDirs();
    await writeFile(
      join(agentDir, "models.json"),
      JSON.stringify({
        providers: {
          "builtin-test": {
            baseUrl: "http://127.0.0.1:9/never-contact",
            apiKey: "LOCAL_TEST_CANARY",
            api: "openai-completions",
            models: [{ id: "scripted", contextWindow: 8192, maxTokens: 1024 }],
          },
        },
      }),
    );
    const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;
    t.after(() => {
      if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    });
    let enabled = false;
    let loads = 0;
    const driver = new PiSdkDriver({
      agentDir,
      catalogFilePath: join(agentDir, "catalogs.json"),
      builtinExtensions: [
        {
          ...DEMO,
          factory: (pi) => {
            loads += 1;
            return DEMO.factory(pi);
          },
        },
      ],
      isBuiltinExtensionEnabled: () => enabled,
    });
    const { ref } = await driver.createSession(
      { workspaceId: "builtin-workspace", path: workspacePath },
      { initialModel: { provider: "builtin-test", modelId: "scripted" } },
    );
    t.after(() => driver.closeSession(ref));
    assert.equal(loads, 0, "a switched-off built-in never registers in a new session");

    enabled = true;
    await driver.reloadSession(ref);
    assert.equal(loads, 1, "switching on takes effect on the open session's reload");

    enabled = false;
    await driver.reloadSession(ref);
    assert.equal(loads, 1, "switching off stops it registering again");
  },
);

await test("Settings records each tool's label, and whether it replaces one of pi's tools", async () => {
  const { agentDir, workspacePath } = await createDirs();
  const tools: BuiltinExtension = {
    name: "pi-gui-tools",
    displayName: "Tools",
    description: "Replaces ls and adds a tool without a label",
    factory: (pi: ExtensionAPI) => {
      const execute = () => Promise.resolve({ content: [], details: undefined });
      const parameters = { type: "object", properties: {} };
      pi.registerTool({
        name: "ls",
        label: "List (fancy)",
        description: "ls",
        parameters,
        execute,
      });
      // An untyped extension can leave the label out; pi does not check it.
      pi.registerTool({ name: "bare_tool", description: "bare", parameters, execute } as never);
    },
  };
  const supervisor = new RuntimeSupervisor({
    agentDir,
    builtinExtensions: [tools],
    isBuiltinExtensionEnabled: () => true,
  });
  const snapshot = await supervisor.getRuntimeSnapshot({
    workspaceId: "workspace-1",
    path: workspacePath,
  });
  const record = snapshot.extensions.find((entry) => entry.path === "<inline:pi-gui-tools>");
  assert.deepEqual(record?.tools, [
    { name: "bare_tool", label: "", replacesPiTool: false },
    { name: "ls", label: "List (fancy)", replacesPiTool: true },
  ]);
});

const SKILL_NAME = "demo-skill";
const OTHER_SKILL_NAME = "other-demo-skill";

async function writeSkill(skillsDir: string, name: string, description: string): Promise<string> {
  const dir = join(skillsDir, name);
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, "SKILL.md");
  await writeFile(filePath, `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`);
  return filePath;
}

/** A built-in that registers a tool and ships `skills/demo-skill`. */
async function createSkillBuiltin(root: string): Promise<{
  builtin: BuiltinExtension;
  skillFile: string;
  otherSkillFile: string;
}> {
  const skillsDir = join(root, "bundled-skills");
  const skillFile = await writeSkill(skillsDir, SKILL_NAME, "Bundled demo skill");
  const otherSkillFile = await writeSkill(skillsDir, OTHER_SKILL_NAME, "Another bundled skill");
  return { builtin: { ...DEMO, skillPaths: [skillsDir] }, skillFile, otherSkillFile };
}

async function openSession(
  t: { after: (fn: () => void | Promise<void>) => void },
  options: {
    agentDir: string;
    workspacePath: string;
    builtin: BuiltinExtension;
    isEnabled: () => boolean;
  },
) {
  await writeFile(
    join(options.agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "builtin-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", contextWindow: 8192, maxTokens: 1024 }],
        },
      },
    }),
  );
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = options.agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });
  let runtime: Awaited<ReturnType<typeof createAgentSessionRuntimeWithNpmFallback>> | undefined;
  const driver = new PiSdkDriver({
    agentDir: options.agentDir,
    catalogFilePath: join(options.agentDir, "catalogs.json"),
    builtinExtensions: [options.builtin],
    isBuiltinExtensionEnabled: options.isEnabled,
    createAgentSessionRuntimeImpl: async (createOptions) => {
      runtime = await createAgentSessionRuntimeWithNpmFallback(createOptions);
      return runtime;
    },
  });
  const { ref } = await driver.createSession(
    { workspaceId: "builtin-workspace", path: options.workspacePath },
    { initialModel: { provider: "builtin-test", modelId: "scripted" } },
  );
  t.after(() => driver.closeSession(ref));
  return {
    reload: () => driver.reloadSession(ref),
    tools: () => runtime!.session.getAllTools().map((tool) => tool.name),
    skills: () =>
      runtime!.session.resourceLoader
        .getSkills()
        .skills.filter((skill) => [SKILL_NAME, OTHER_SKILL_NAME].includes(skill.name))
        .map((skill) => ({ name: skill.name, filePath: skill.filePath })),
  };
}

await test(
  "a switched-off built-in contributes neither tools nor skills, and both return when switched on",
  { timeout: 15_000 },
  async (t) => {
    const { agentDir, workspacePath } = await createDirs();
    const { builtin, skillFile, otherSkillFile } = await createSkillBuiltin(workspacePath);
    let enabled = false;
    const session = await openSession(t, {
      agentDir,
      workspacePath,
      builtin,
      isEnabled: () => enabled,
    });
    assert.equal(session.tools().includes("demo_tool"), false);
    assert.deepEqual(session.skills(), []);

    enabled = true;
    await session.reload();
    assert.equal(session.tools().includes("demo_tool"), true);
    assert.deepEqual(session.skills(), [
      { name: SKILL_NAME, filePath: skillFile },
      { name: OTHER_SKILL_NAME, filePath: otherSkillFile },
    ]);

    enabled = false;
    await session.reload();
    assert.equal(session.tools().includes("demo_tool"), false);
    assert.deepEqual(session.skills(), []);
  },
);

await test(
  "a workspace's own skill wins over a bundled skill of the same name",
  { timeout: 15_000 },
  async (t) => {
    const { agentDir, workspacePath } = await createDirs();
    const { builtin, otherSkillFile } = await createSkillBuiltin(workspacePath);
    const ownFile = await writeSkill(
      join(workspacePath, ".pi", "skills"),
      SKILL_NAME,
      "The workspace's own demo skill",
    );
    const session = await openSession(t, {
      agentDir,
      workspacePath,
      builtin,
      isEnabled: () => true,
    });
    assert.deepEqual(session.skills(), [
      { name: SKILL_NAME, filePath: ownFile },
      { name: OTHER_SKILL_NAME, filePath: otherSkillFile },
    ]);

    const supervisor = new RuntimeSupervisor({
      agentDir,
      builtinExtensions: [builtin],
      isBuiltinExtensionEnabled: () => true,
    });
    const snapshot = await supervisor.getRuntimeSnapshot({
      workspaceId: "workspace-1",
      path: workspacePath,
    });
    assert.deepEqual(
      snapshot.skills
        .filter((skill) => [SKILL_NAME, OTHER_SKILL_NAME].includes(skill.name))
        .map((skill) => ({ name: skill.name, filePath: skill.filePath, scope: skill.scope })),
      [
        { name: SKILL_NAME, filePath: ownFile, scope: "project" },
        { name: OTHER_SKILL_NAME, filePath: otherSkillFile, scope: "temporary" },
      ],
    );
  },
);

await test(
  "a switched-off workspace skill no longer hides the bundled skill of the same name",
  { timeout: 15_000 },
  async (t) => {
    const { agentDir, workspacePath } = await createDirs();
    const { builtin, skillFile } = await createSkillBuiltin(workspacePath);
    const ownFile = await writeSkill(
      join(workspacePath, ".pi", "skills"),
      SKILL_NAME,
      "The workspace's own demo skill",
    );
    const supervisor = new RuntimeSupervisor({
      agentDir,
      builtinExtensions: [builtin],
      isBuiltinExtensionEnabled: () => true,
    });
    const snapshot = await supervisor.setSkillEnabled(
      { workspaceId: "workspace-1", path: workspacePath },
      ownFile,
      false,
    );
    assert.deepEqual(
      snapshot.skills
        .filter((skill) => skill.name === SKILL_NAME)
        .map((skill) => ({ filePath: skill.filePath, enabled: skill.enabled }))
        .sort((a, b) => a.filePath.localeCompare(b.filePath)),
      [
        { filePath: skillFile, enabled: true },
        { filePath: ownFile, enabled: false },
      ].sort((a, b) => a.filePath.localeCompare(b.filePath)),
    );

    const session = await openSession(t, {
      agentDir,
      workspacePath,
      builtin,
      isEnabled: () => true,
    });
    assert.deepEqual(session.skills(), [
      { name: SKILL_NAME, filePath: skillFile },
      {
        name: OTHER_SKILL_NAME,
        filePath: join(workspacePath, "bundled-skills", OTHER_SKILL_NAME, "SKILL.md"),
      },
    ]);
  },
);

await test("Settings lists a built-in's skills with its switch, once per name", async () => {
  const { agentDir, workspacePath } = await createDirs();
  const { builtin, skillFile } = await createSkillBuiltin(workspacePath);
  let enabled = true;
  const supervisor = new RuntimeSupervisor({
    agentDir,
    builtinExtensions: [builtin],
    isBuiltinExtensionEnabled: () => enabled,
  });
  const workspace = { workspaceId: "workspace-1", path: workspacePath };
  const records = async () =>
    (await supervisor.refreshRuntime(workspace)).skills.filter(
      (skill) => skill.name === SKILL_NAME,
    );

  const [on] = await records();
  assert.deepEqual(
    { filePath: on?.filePath, source: on?.source, scope: on?.scope, enabled: on?.enabled },
    { filePath: skillFile, source: "builtin", scope: "temporary", enabled: true },
  );
  enabled = false;
  assert.deepEqual(
    (await records()).map((skill) => skill.enabled),
    [false],
  );
});
