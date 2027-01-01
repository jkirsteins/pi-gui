import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { newThreadDefaults, newThreadModel } from "../../contracts/new-thread";
import { deriveModelOnboardingState } from "../../src/features/settings/model-onboarding";

test("a missing runtime snapshot means pi is starting, not that no provider is connected", () => {
  const state = deriveModelOnboardingState(undefined, { provider: "openai", modelId: "gpt-5" });
  expect(state).toEqual({
    waitingForPi: true,
    hasSelectableModels: false,
    requiresModelSelection: false,
    unselectedModelLabel: "Starting pi...",
    emptyModelTitle: "Starting pi...",
    emptyModelDescription: "",
  });
});

test("a default whose only credential is gone is named", () => {
  const runtime = {
    providers: [{ id: "anthropic", hasAuth: false, billing: { plan: false, api: false } }],
    // Pi matches enabled models against available ones only, so this one reads as off.
    models: [
      { available: false, scope: "off", providerId: "anthropic", modelId: "claude-haiku-4-5" },
    ],
    settings: {
      defaultProvider: "anthropic",
      defaultModelId: "claude-haiku-4-5",
      defaultBilling: "api",
      enabledModelPatterns: ["anthropic/claude-haiku-4-5"],
    },
  } as unknown as RuntimeSnapshot;
  const selection = newThreadModel(
    { provider: undefined, modelId: undefined },
    newThreadDefaults(runtime),
  );
  expect(deriveModelOnboardingState(runtime, selection).notice?.description).toBe(
    "This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.",
  );
});
