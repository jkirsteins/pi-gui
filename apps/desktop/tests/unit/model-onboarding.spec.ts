import { expect, test } from "@playwright/test";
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
