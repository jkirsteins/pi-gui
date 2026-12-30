import type { RuntimeProviderRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { WorkspaceRecord } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { newThreadDefaults } from "../../../contracts/new-thread";
import { MODEL_SETUP_KEY } from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { useTranslation } from "../../i18n";
import { DefaultModelRows } from "../settings/default-model-rows";
import { useProviderApiKeyDialog } from "../settings/provider-api-key-dialog";
import { ProviderRow, SettingsGroup } from "../settings/settings-utils";
import { useModelSettingsActions } from "../settings/use-model-settings-actions";

/** What the panel needs from the app, besides the workspace and its runtime. */
export interface ModelSetupAccess {
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
}

const MAKERS = [
  { name: "Anthropic", providerIds: ["anthropic"] },
  { name: "OpenAI", providerIds: ["openai-codex", "openai"] },
];

/** A ChatGPT sign-in on the `openai` provider has no proven billing, so the panel offers none. */
function withoutUnprovenSignIn(provider: RuntimeProviderRecord): RuntimeProviderRecord {
  return provider.id === "openai" ? { ...provider, oauthSupported: false } : provider;
}

/** The first-run setup, shown in place of the New thread message box. */
export function ModelSetupPanel({
  api,
  runStateAction,
  workspace,
  runtime,
}: ModelSetupAccess & {
  readonly workspace: WorkspaceRecord | undefined;
  readonly runtime: RuntimeSnapshot | undefined;
}) {
  const { t } = useTranslation();
  const actions = useModelSettingsActions(api, runStateAction, workspace);
  const providers = (runtime?.providers ?? []).map(withoutUnprovenSignIn);
  const { openApiKeyDialog, apiKeyDialog } = useProviderApiKeyDialog(
    providers,
    actions.handleSetProviderApiKey,
    actions.handleRemoveProviderApiKey,
  );
  const finishStatuses = useActionStatuses([MODEL_SETUP_KEY]);
  const finishing = isActionBusy(finishStatuses);
  const finish = () => {
    void runStateAction({
      key: MODEL_SETUP_KEY,
      label: "Closing setup...",
      run: () => api.finishModelSetup(),
    }).catch(logUnexpectedActionError);
  };

  return (
    <section className="model-setup" data-testid="model-setup-panel">
      <h2 className="model-setup__title">{t("modelSetup.title")}</h2>
      <p className="settings-section__description">{t("modelSetup.description")}</p>
      {MAKERS.map((maker) => (
        <details className="model-setup__maker settings-group" key={maker.name}>
          <summary className="model-setup__maker-name">{maker.name}</summary>
          {maker.providerIds
            .flatMap((id) => providers.filter((provider) => provider.id === id))
            .map((provider) => (
              <ProviderRow
                key={provider.id}
                provider={provider}
                onLoginProvider={actions.handleLoginProvider}
                onLogoutProvider={actions.handleLogoutProvider}
                onConfigureApiKey={openApiKeyDialog}
              />
            ))}
        </details>
      ))}
      <SettingsGroup>
        <DefaultModelRows
          runtime={runtime}
          workspaceId={workspace?.id}
          onSetDefaultModel={actions.handleSetDefaultModel}
          onSetThinkingLevel={actions.handleSetThinkingLevel}
        />
      </SettingsGroup>
      <ActionErrorAlert statuses={finishStatuses} />
      <div className="model-setup__actions">
        <ActionPendingIndicator statuses={finishStatuses} />
        <button
          className="button button--secondary"
          disabled={finishing}
          type="button"
          onClick={finish}
        >
          {t("modelSetup.skip")}
        </button>
        <button
          className="button button--primary"
          disabled={finishing || !newThreadDefaults(runtime).modelId}
          type="button"
          onClick={finish}
        >
          {t("modelSetup.done")}
        </button>
      </div>
      {apiKeyDialog}
    </section>
  );
}
