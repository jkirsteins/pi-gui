import { expect, test } from "@playwright/test";
import type {
  RuntimeModelRecord,
  RuntimeModelScope,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import { modelChoices, type ModelSelection } from "../../contracts/model-options";
import { buildModelOptions } from "../../src/features/conversation/composer-commands";

function model(
  providerId: string,
  modelId: string,
  scope: RuntimeModelScope,
  available = true,
): RuntimeModelRecord {
  return {
    providerId,
    providerName: providerId,
    modelId,
    label: modelId,
    available,
    authType: "api_key",
    reasoning: false,
    supportsImages: false,
    scope,
  };
}

test("model options list available models that pi's enabledModels scope includes", () => {
  const runtime: RuntimeSnapshot = {
    workspace: { workspaceId: "model-options", path: "/model-options" },
    providers: [
      {
        id: "anthropic",
        name: "anthropic",
        hasAuth: false,
        authType: "none",
        authSource: "none",
        oauthSupported: true,
        apiKeySetupSupported: true,
        billing: { plan: false, api: true },
      },
      {
        billing: { plan: false, api: true },
        id: "openai",
        name: "openai",
        hasAuth: true,
        authType: "api_key",
        authSource: "auth_file",
        oauthSupported: false,
        apiKeySetupSupported: true,
      },
    ],
    models: [
      model("anthropic", "claude", "listed"),
      model("openai", "gpt-5", "matched"),
      model("openai", "gpt-4o", "off"),
      model("openai", "gpt-4-turbo", "matched", false),
    ],
    skills: [],
    extensions: [],
    settings: {
      enableSkillCommands: true,
      enabledModelPatterns: ["openai/gpt-5*", "anthropic/claude"],
    },
  };

  expect(
    buildModelOptions(runtime).map((option) => `${option.providerId}/${option.modelId}`),
  ).toEqual(["anthropic/claude", "openai/gpt-5"]);
  expect(buildModelOptions(undefined)).toEqual([]);
});

type Ready = { readonly plan: boolean; readonly api: boolean };

interface Setup {
  readonly anthropic?: Ready;
  readonly bridge?: boolean;
  readonly openai?: Ready;
  readonly codex?: boolean;
  readonly openaiHasAuth?: boolean;
  readonly anthropicScope?: RuntimeModelScope;
}

function billingRuntime(setup: Setup): RuntimeSnapshot {
  const none: Ready = { plan: false, api: false };
  const billing: Record<string, Ready> = {
    anthropic: setup.anthropic ?? none,
    "claude-bridge": { plan: setup.bridge ?? false, api: false },
    openai: setup.openai ?? none,
    "openai-codex": { plan: setup.codex ?? false, api: false },
  };
  const claude = ["claude-opus-5-5", "claude-sonnet-5-5"];
  const gpt = ["gpt-5.6-luna", "gpt-5.6-terra"];
  const available = (providerId: string) =>
    billing[providerId]!.plan ||
    billing[providerId]!.api ||
    (providerId === "openai" && setup.openaiHasAuth === true);
  const records = (providerId: string, ids: readonly string[], scope: RuntimeModelScope) =>
    ids.map((id) => ({ ...model(providerId, id, scope, available(providerId)), label: id }));
  return {
    workspace: { workspaceId: "billing", path: "/billing" },
    providers: Object.entries(billing).map(([id, ready]) => ({
      id,
      name: id,
      hasAuth: available(id),
      authType: "none",
      authSource: "none",
      oauthSupported: false,
      apiKeySetupSupported: false,
      billing: ready,
    })),
    models: [
      ...records("anthropic", claude, setup.anthropicScope ?? "listed"),
      ...records("claude-bridge", claude, "listed"),
      ...records("openai", gpt, "listed"),
      ...records("openai-codex", gpt, "listed"),
    ],
    skills: [],
    extensions: [],
    settings: { enableSkillCommands: true, enabledModelPatterns: [] },
  };
}

function groups(setup: Setup, current?: ModelSelection) {
  const lines: Record<string, string[]> = {};
  for (const choice of modelChoices(billingRuntime(setup), current)) {
    (lines[choice.group] ??= []).push(`${choice.providerId}/${choice.modelId}`);
  }
  return lines;
}

const both = (providerId: string) => [
  `${providerId}/claude-opus-5-5`,
  `${providerId}/claude-sonnet-5-5`,
];
const gptOn = (providerId: string) => [`${providerId}/gpt-5.6-luna`, `${providerId}/gpt-5.6-terra`];

test("the offered groups and their sources follow the credentials", () => {
  const all = groups({
    anthropic: { plan: true, api: true },
    bridge: true,
    codex: true,
    openai: { plan: false, api: true },
  });
  expect(Object.keys(all)).toEqual([
    "Anthropic - Plan",
    "Anthropic - Extra usage",
    "Anthropic - API key",
    "OpenAI - Plan",
    "OpenAI - Extra usage",
    "OpenAI - API key",
  ]);
  expect(all).toEqual({
    "Anthropic - Plan": both("anthropic"),
    "Anthropic - Extra usage": both("anthropic"),
    "Anthropic - API key": both("anthropic"),
    "OpenAI - Plan": gptOn("openai-codex"),
    "OpenAI - Extra usage": gptOn("openai-codex"),
    "OpenAI - API key": gptOn("openai"),
  });

  expect(groups({ bridge: true })).toEqual({ "Anthropic - Plan": both("claude-bridge") });
  expect(groups({})).toEqual({});

  expect(groups({ openaiHasAuth: true })).toEqual({});
  expect(groups({ openaiHasAuth: true, openai: { plan: false, api: true } })).toEqual({
    "OpenAI - API key": gptOn("openai"),
  });

  expect(
    groups(
      { anthropic: { plan: true, api: false }, bridge: true },
      { provider: "claude-bridge", modelId: "claude-opus-5-5" },
    ),
  ).toEqual({
    "Anthropic - Plan": ["claude-bridge/claude-opus-5-5", "anthropic/claude-sonnet-5-5"],
    "Anthropic - Extra usage": both("anthropic"),
  });

  expect(
    groups({ anthropic: { plan: true, api: false }, bridge: true, anthropicScope: "off" }),
  ).toEqual({
    "Anthropic - Plan": both("anthropic"),
    "Anthropic - Extra usage": both("anthropic"),
  });
});
