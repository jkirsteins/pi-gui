import type { RuntimeProviderRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";

/** A model the New thread picker offers. */
export interface PickerModel {
  readonly providerId: string;
  readonly modelId: string;
  readonly label: string;
}

export interface ThinkingOption {
  readonly value: string;
  readonly label: string;
  readonly description: string;
}

export const THINKING_OPTIONS: readonly ThinkingOption[] = [
  {
    value: "low",
    label: "Low",
    description: "Fast responses with lighter reasoning",
  },
  {
    value: "medium",
    label: "Medium",
    description: "Balances speed and reasoning depth for everyday tasks",
  },
  {
    value: "high",
    label: "High",
    description: "Greater reasoning depth for complex problems",
  },
  {
    value: "xhigh",
    label: "Extra High",
    description: "Extra high reasoning depth for complex problems",
  },
  {
    value: "max",
    label: "Max",
    description: "Maximum reasoning depth for supported models",
  },
];

export function providerRank(provider: RuntimeProviderRecord): number {
  if (provider.hasAuth) {
    return 0;
  }
  if (provider.id === "openai" || provider.id === "openai-codex" || provider.id === "anthropic") {
    return 1;
  }
  if (provider.oauthSupported) {
    return 2;
  }
  return 3;
}

function providerRankForId(
  providers: readonly RuntimeProviderRecord[],
  providerId: string,
): number {
  const provider = providers.find((entry) => entry.id === providerId);
  return provider ? providerRank(provider) : 99;
}

/** The available, enabled models in the order of the model pickers. */
export function pickerModels(runtime: RuntimeSnapshot | undefined): readonly PickerModel[] {
  if (!runtime) {
    return [];
  }

  return runtime.models
    .filter((model) => model.available && model.scope !== "off")
    .sort((left, right) => {
      const providerCompare =
        providerRankForId(runtime.providers, left.providerId) -
        providerRankForId(runtime.providers, right.providerId);
      if (providerCompare !== 0) {
        return providerCompare;
      }
      return `${left.providerName} ${left.label}`.localeCompare(
        `${right.providerName} ${right.label}`,
      );
    })
    .map((model) => ({
      providerId: model.providerId,
      modelId: model.modelId,
      label: `${model.providerName} \u00b7 ${model.label}`,
    }));
}
