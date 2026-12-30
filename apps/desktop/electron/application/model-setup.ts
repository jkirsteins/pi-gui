import type { ModelSettingsSnapshot, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";

/** Whether the first-run setup panel is open; saved once decided. */
export type ModelSetup = "open" | "done";

const MAKER_PROVIDERS: readonly string[] = ["anthropic", "openai", "openai-codex"];

/**
 * A saved value stays; else it opens with no usable maker and no saved default model. `runtime`
 * holds what pi's settings files say; `appDefault` is pi-gui's copy of the app-wide settings.
 */
export function nextModelSetup(
  saved: ModelSetup | undefined,
  runtime: RuntimeSnapshot | undefined,
  appDefault?: Pick<ModelSettingsSnapshot, "defaultProvider" | "defaultModelId">,
): ModelSetup | undefined {
  if (saved) return saved;
  if (!runtime || runtime.providers.length === 0) return undefined;
  const usable = runtime.providers.some(
    (provider) =>
      MAKER_PROVIDERS.includes(provider.id) && (provider.billing?.plan || provider.billing?.api),
  );
  const hasDefault = [runtime.settings, appDefault].some(
    (settings) => settings?.defaultProvider && settings.defaultModelId,
  );
  return usable || hasDefault ? "done" : "open";
}
