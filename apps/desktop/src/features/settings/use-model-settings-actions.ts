import type { BillingType } from "@pi-gui/session-driver/billing";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { WorkspaceRecord } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import {
  providerApiKeyKey,
  providerAuthKey,
  settingsDefaultModelKey,
  settingsThinkingLevelKey,
} from "../../app/actions/action-keys";
import {
  logUnexpectedActionError,
  type ActionOutcome,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { useTranslation } from "../../i18n";

/** Sign-in, API keys, default model and default effort of one workspace. */
export function useModelSettingsActions(
  api: PiDesktopApi,
  runStateAction: RunStateAction,
  settingsWorkspace: WorkspaceRecord | undefined,
) {
  const { t } = useTranslation();

  const handleSetDefaultModel = (provider: string, modelId: string, billing?: BillingType) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: settingsDefaultModelKey(settingsWorkspace.id),
      label: "Saving default model...",
      value: { provider, modelId, billing },
      replacePending: true,
      run: () => api.setDefaultModel(settingsWorkspace.id, provider, modelId, billing),
    }).catch(logUnexpectedActionError);
  };

  const handleSetThinkingLevel = (
    thinkingLevel: RuntimeSnapshot["settings"]["defaultThinkingLevel"],
  ) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: settingsThinkingLevelKey(settingsWorkspace.id),
      label: "Saving reasoning level...",
      value: thinkingLevel,
      replacePending: true,
      run: () => api.setDefaultThinkingLevel(settingsWorkspace.id, thinkingLevel),
    }).catch(logUnexpectedActionError);
  };

  const noWorkspaceOutcome = (): Promise<ActionOutcome> =>
    Promise.resolve({ kind: "failed", error: t("settings.selectWorkspaceFirst") });

  const handleLoginProvider = (providerId: string) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: providerAuthKey(providerId),
      label: "Signing in...",
      run: () => api.loginProvider(settingsWorkspace.id, providerId),
    }).catch(logUnexpectedActionError);
  };

  const handleLogoutProvider = (providerId: string) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: providerAuthKey(providerId),
      label: "Signing out...",
      run: () => api.logoutProvider(settingsWorkspace.id, providerId),
    }).catch(logUnexpectedActionError);
  };

  const handleSetProviderApiKey = (providerId: string, apiKey: string) =>
    settingsWorkspace
      ? runStateAction({
          key: providerApiKeyKey(providerId),
          label: "Saving API key...",
          run: () => api.setProviderApiKey(settingsWorkspace.id, providerId, apiKey),
        })
      : noWorkspaceOutcome();

  const handleRemoveProviderApiKey = (providerId: string) =>
    settingsWorkspace
      ? runStateAction({
          key: providerApiKeyKey(providerId),
          label: "Removing API key...",
          run: () => api.removeProviderApiKey(settingsWorkspace.id, providerId),
        })
      : noWorkspaceOutcome();

  return {
    noWorkspaceOutcome,
    handleSetDefaultModel,
    handleSetThinkingLevel,
    handleLoginProvider,
    handleLogoutProvider,
    handleSetProviderApiKey,
    handleRemoveProviderApiKey,
  };
}
