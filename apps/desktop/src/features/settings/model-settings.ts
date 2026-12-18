import type {
  ModelSettingsSnapshot,
  RuntimeSettingsSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import type { DesktopAppState } from "../../../contracts/desktop-state";
import { resolveRepoWorkspaceId } from "../../../contracts/workspace-roots";

export function toModelSettingsSnapshot(
  settings: RuntimeSettingsSnapshot | ModelSettingsSnapshot,
): ModelSettingsSnapshot {
  return {
    ...(settings.defaultProvider ? { defaultProvider: settings.defaultProvider } : {}),
    ...(settings.defaultModelId ? { defaultModelId: settings.defaultModelId } : {}),
    ...(settings.defaultThinkingLevel
      ? { defaultThinkingLevel: settings.defaultThinkingLevel }
      : {}),
    enabledModelPatterns: [...settings.enabledModelPatterns],
  };
}

export function resolveModelSettingsOwnerId(
  state: Pick<DesktopAppState, "modelSettingsScopeMode" | "workspaces">,
  workspaceId: string | undefined,
): string | undefined {
  if (!workspaceId) {
    return undefined;
  }
  if (state.modelSettingsScopeMode !== "per-repo") {
    return workspaceId;
  }
  return resolveRepoWorkspaceId(state.workspaces, workspaceId) ?? workspaceId;
}
