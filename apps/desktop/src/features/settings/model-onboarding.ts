import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { BillingType } from "@pi-gui/session-driver/billing";
import { missingBilling, modelChoices, modelLabel } from "../../../contracts/model-options";

export type ModelOnboardingSettingsSection = "models" | "providers";

export interface ModelOnboardingNotice {
  readonly title: string;
  readonly description: string;
  readonly actionLabel: string;
  readonly actionSection: ModelOnboardingSettingsSection;
}

export interface ModelOnboardingState {
  /** No runtime snapshot yet: pi is starting, so nothing about models is known. */
  readonly waitingForPi: boolean;
  readonly hasSelectableModels: boolean;
  readonly requiresModelSelection: boolean;
  readonly unselectedModelLabel: string;
  readonly emptyModelTitle: string;
  readonly emptyModelDescription: string;
  readonly notice?: ModelOnboardingNotice;
}

interface ModelSelectionInput {
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly billing?: BillingType | undefined;
}

export function deriveModelOnboardingState(
  runtime: RuntimeSnapshot | undefined,
  currentSelection: ModelSelectionInput,
): ModelOnboardingState {
  if (!runtime) {
    return {
      waitingForPi: true,
      hasSelectableModels: false,
      requiresModelSelection: false,
      unselectedModelLabel: "Starting pi...",
      emptyModelTitle: "Starting pi...",
      emptyModelDescription: "",
    };
  }
  const hasSelectableModels = modelChoices(runtime, currentSelection).length > 0;
  const connectedProviderCount = runtime.providers.filter((provider) =>
    provider.billing ? provider.billing.plan || provider.billing.api : provider.hasAuth,
  ).length;
  const settingsDefault = {
    provider: runtime.settings.defaultProvider,
    modelId: runtime.settings.defaultModelId,
  };
  const hasDefaultModel = Boolean(settingsDefault.provider && settingsDefault.modelId);
  const defaultModelUsable = isUsableSelection(runtime, settingsDefault);
  const hasCurrentSelection = Boolean(currentSelection.provider && currentSelection.modelId);
  const currentSelectionUsable = isUsableSelection(runtime, currentSelection);

  if (!hasSelectableModels) {
    return {
      waitingForPi: false,
      hasSelectableModels: false,
      requiresModelSelection: true,
      unselectedModelLabel: "No models available",
      emptyModelTitle: "No models available",
      emptyModelDescription:
        connectedProviderCount > 0
          ? "Open Settings > Models to enable models."
          : "Open Settings > Providers to connect a provider and make models available.",
      notice:
        connectedProviderCount > 0
          ? {
              title: "No models available",
              description:
                "All available models are currently disabled. Open Settings > Models to enable models.",
              actionLabel: "Open Settings > Models",
              actionSection: "models",
            }
          : {
              title: "No models available",
              description:
                "Connect a provider in Settings > Providers before choosing a model or setting a default.",
              actionLabel: "Open Settings > Providers",
              actionSection: "providers",
            },
    };
  }

  const missing = missingBilling(runtime, currentSelection);
  if (missing) {
    return {
      waitingForPi: false,
      hasSelectableModels: true,
      requiresModelSelection: false,
      unselectedModelLabel: "Pick a model",
      emptyModelTitle: "No models available",
      emptyModelDescription: "Pick a model.",
      notice: {
        title: "Billing not available",
        description: missing,
        actionLabel: "Open Settings > Providers",
        actionSection: "providers",
      },
    };
  }

  if (hasCurrentSelection && !currentSelectionUsable) {
    return {
      waitingForPi: false,
      hasSelectableModels: true,
      requiresModelSelection: true,
      unselectedModelLabel: "Pick a model",
      emptyModelTitle: "No models available",
      emptyModelDescription: "Pick a model.",
      notice: {
        title: "Selected model unavailable",
        description: hasDefaultModel
          ? "The model selected for this thread is no longer available. Choose another model, then open Settings > Models to update the default."
          : "The model selected for this thread is no longer available. Choose another model, then open Settings > Models to choose the app default.",
        actionLabel: "Open Settings > Models",
        actionSection: "models",
      },
    };
  }

  if (!hasDefaultModel) {
    return {
      waitingForPi: false,
      hasSelectableModels: true,
      requiresModelSelection: !currentSelectionUsable,
      unselectedModelLabel: "Pick a model",
      emptyModelTitle: "No default model set",
      emptyModelDescription: "Pick a model.",
      notice: currentSelectionUsable
        ? undefined
        : {
            title: "No default model set",
            description: "Set a default model in Settings > Models.",
            actionLabel: "Open Settings > Models",
            actionSection: "models",
          },
    };
  }

  if (!defaultModelUsable) {
    const defaultLabel = modelLabel(runtime, {
      provider: settingsDefault.provider!,
      modelId: settingsDefault.modelId!,
    });
    return {
      waitingForPi: false,
      hasSelectableModels: true,
      requiresModelSelection: !currentSelectionUsable,
      unselectedModelLabel: "Pick a model",
      emptyModelTitle: "Default model unavailable",
      emptyModelDescription: "Pick a model.",
      notice: {
        title: "Default model unavailable",
        description: currentSelectionUsable
          ? `Your saved default (${defaultLabel}) is no longer available. Open Settings > Models to update it.`
          : `Your saved default (${defaultLabel}) is no longer available. Choose a model for this thread, then open Settings > Models to update it.`,
        actionLabel: "Open Settings > Models",
        actionSection: "models",
      },
    };
  }

  return {
    waitingForPi: false,
    hasSelectableModels: true,
    requiresModelSelection: false,
    unselectedModelLabel: "Pick a model",
    emptyModelTitle: "No models available",
    emptyModelDescription: "Pick a model.",
  };
}

function isUsableSelection(runtime: RuntimeSnapshot, selection: ModelSelectionInput): boolean {
  const { provider, modelId } = selection;
  return Boolean(
    provider &&
    modelId &&
    modelChoices(runtime, selection).some(
      (choice) => choice.providerId === provider && choice.modelId === modelId,
    ),
  );
}
