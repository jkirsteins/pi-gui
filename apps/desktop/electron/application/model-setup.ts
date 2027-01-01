import type { ModelSettingsSnapshot, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";

/** Whether the first-run setup panel is open; saved once decided. */
export type ModelSetup = "open" | "done";

const MAKER_PROVIDERS: readonly string[] = ["anthropic", "openai", "openai-codex"];

/**
 * A saved value stays; else it opens with no usable maker and no saved default model. `runtimes`
 * are the loaded ones; `settings` are the app-wide ones and those of every open project.
 */
export function nextModelSetup(
  saved: ModelSetup | undefined,
  runtimes: readonly RuntimeSnapshot[],
  settings: readonly Pick<ModelSettingsSnapshot, "defaultProvider" | "defaultModelId">[],
): ModelSetup | undefined {
  if (saved) return saved;
  const providers = runtimes.flatMap((runtime) => runtime.providers);
  if (providers.length === 0) return undefined;
  const usable = providers.some(
    (provider) =>
      MAKER_PROVIDERS.includes(provider.id) && (provider.billing?.plan || provider.billing?.api),
  );
  const hasDefault = [...runtimes.map((runtime) => runtime.settings), ...settings].some(
    (entry) => entry.defaultProvider && entry.defaultModelId,
  );
  return usable || hasDefault ? "done" : "open";
}
