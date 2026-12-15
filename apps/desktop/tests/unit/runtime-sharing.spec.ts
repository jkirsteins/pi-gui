import v8 from "node:v8";
import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { shareEqualRuntimeParts } from "../../electron/application/runtime-sharing";

function makeRuntime(n: number): RuntimeSnapshot {
  const skill = (name: string, dir: string) => ({
    name,
    description: "d".repeat(400),
    filePath: `${dir}/${name}/SKILL.md`,
    baseDir: `${dir}/${name}`,
    source: "user",
    scope: "user",
    enabled: true,
    disableModelInvocation: false,
    slashCommand: `/skill:${name}`,
  });
  return {
    workspace: { workspaceId: `ws-${n}`, path: `/tmp/ws-${n}`, displayName: `ws-${n}` },
    providers: Array.from({ length: 40 }, (_, i) => ({
      id: `provider-${i}`,
      name: `Provider ${i}`,
      hasAuth: true,
      authType: "api_key",
      authSource: "stored",
      oauthSupported: false,
      apiKeySetupSupported: true,
    })),
    models: Array.from({ length: 1700 }, (_, i) => ({
      providerId: `provider-${i % 40}`,
      providerName: `Provider ${i % 40}`,
      modelId: `model-${i}`,
      label: `Model ${i}`,
      available: true,
      authType: "api_key",
      reasoning: false,
      supportsImages: true,
      scope: "all",
    })),
    skills: [
      ...Array.from({ length: 15 }, (_, i) => skill(`global-${i}`, "/home/u/.agents/skills")),
      ...Array.from({ length: 5 }, (_, i) => skill(`project-${i}`, `/tmp/ws-${n}/.agents/skills`)),
    ],
    extensions: Array.from({ length: 10 }, (_, i) => ({
      path: `/ext/${i}`,
      displayName: `Extension ${i}`,
      enabled: true,
      sourceInfo: { path: `/ext/${i}`, source: "user", scope: "user", origin: "top-level" },
      commands: [],
      tools: [],
      flags: [],
      flagDetails: [],
      shortcuts: [],
      diagnostics: [],
    })),
    settings: { enableSkillCommands: true, enabledModelPatterns: [] },
  } as unknown as RuntimeSnapshot;
}

test("equal runtime parts are shared at the user's scale", () => {
  const input: Record<string, RuntimeSnapshot> = {};
  for (let n = 0; n < 200; n += 1) {
    input[`ws-${n}`] = makeRuntime(n);
  }
  expect(v8.serialize(input).length).toBeGreaterThan(40_000_000);

  const result = shareEqualRuntimeParts(input);

  expect(result).toEqual(input);
  const first = result["ws-0"]!;
  for (let n = 0; n < 200; n += 1) {
    const runtime = result[`ws-${n}`]!;
    expect(runtime.models).toBe(first.models);
    expect(runtime.providers).toBe(first.providers);
    expect(runtime.extensions).toBe(first.extensions);
    for (let i = 0; i < 15; i += 1) {
      expect(runtime.skills[i]).toBe(first.skills[i]);
    }
    expect(runtime.skills[15]!.filePath).toContain(`/tmp/ws-${n}/`);
  }
  expect(v8.serialize(result).length).toBeLessThan(2_000_000);
});
