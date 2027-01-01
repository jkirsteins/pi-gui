import { useTranslation } from "../../i18n";
import { useEffect, useMemo, useState } from "react";
import {
  claudeCodeNeedsAttention,
  useClaudeCodeStatus,
} from "../claude-code/use-claude-code-status";
import type { RuntimeProviderRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { SearchIcon } from "../../ui/icons";
import type { CustomProviderConfig } from "../../../contracts/ipc";
import { SettingsCustomEndpointsSection } from "./settings-custom-endpoints-section";
import { CLAUDE_CODE_CHECK_KEY } from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import { useActionStatuses, type ActionOutcome } from "../../app/actions/use-desktop-actions";
import { useProviderApiKeyDialog } from "./provider-api-key-dialog";
import { filterProviders, ProviderRow, SettingsGroup } from "./settings-utils";

interface SettingsProvidersSectionProps {
  readonly runtime?: RuntimeSnapshot;
  readonly onLoginProvider: (providerId: string) => void;
  readonly onLogoutProvider: (providerId: string) => void;
  readonly onSetProviderApiKey: (providerId: string, apiKey: string) => Promise<ActionOutcome>;
  readonly onRemoveProviderApiKey: (providerId: string) => Promise<ActionOutcome>;
  readonly onSaveCustomProvider: (config: CustomProviderConfig) => Promise<ActionOutcome>;
  readonly onDeleteCustomProvider: (providerId: string) => Promise<ActionOutcome>;
}

const COLLAPSED_AVAILABLE_COUNT = 8;

/** Sign-in providers first, then API key providers, then the rest, each alphabetical. */
function compareAvailableProviders(left: RuntimeProviderRecord, right: RuntimeProviderRecord) {
  const rank = (provider: RuntimeProviderRecord) =>
    provider.oauthSupported ? 0 : provider.apiKeySetupSupported ? 1 : 2;
  return rank(left) - rank(right) || left.name.localeCompare(right.name);
}

export function SettingsProvidersSection({
  runtime,
  onLoginProvider,
  onLogoutProvider,
  onSetProviderApiKey,
  onRemoveProviderApiKey,
  onSaveCustomProvider,
  onDeleteCustomProvider,
}: SettingsProvidersSectionProps) {
  const { t } = useTranslation();
  const { status: claudeCodeStatus, checkAgain: checkClaudeCodeAgain } = useClaudeCodeStatus();

  const [providerQuery, setProviderQuery] = useState("");
  const [showAllAvailable, setShowAllAvailable] = useState(false);
  const claudeCodeStatuses = useActionStatuses([CLAUDE_CODE_CHECK_KEY]);

  const providers = runtime?.providers ?? [];
  const connectedProviders = providers.filter((provider) => provider.hasAuth);
  const defaultProviderId = runtime?.settings.defaultProvider;
  const attentionProviders = providers.filter(
    (provider) => provider.id === defaultProviderId && !provider.hasAuth,
  );
  const availableProviders = providers
    .filter((provider) => !provider.hasAuth && provider.id !== defaultProviderId)
    .sort(compareAvailableProviders);
  const filteredAvailable = filterProviders(availableProviders, providerQuery);
  const expandAvailable = showAllAvailable || providerQuery.trim().length > 0;
  const shownAvailable = expandAvailable
    ? filteredAvailable
    : filteredAvailable.slice(0, COLLAPSED_AVAILABLE_COUNT);
  const hiddenAvailableCount = filteredAvailable.length - shownAvailable.length;
  const { openApiKeyDialog, apiKeyDialog } = useProviderApiKeyDialog(
    providers,
    onSetProviderApiKey,
    onRemoveProviderApiKey,
  );
  const rowHandlers = {
    onLoginProvider,
    onLogoutProvider,
    onConfigureApiKey: openApiKeyDialog,
  };
  const existingProviderIds = useMemo(() => providers.map((provider) => provider.id), [providers]);

  const claudeCodeNotice =
    claudeCodeStatus?.state === "missing"
      ? t("claudeCode.notice.missing")
      : claudeCodeStatus?.state === "logged-out"
        ? t("claudeCode.notice.loggedOut")
        : claudeCodeStatus?.state === "failed"
          ? t("claudeCode.notice.failed", { detail: claudeCodeStatus.detail ?? "" })
          : undefined;

  return (
    <>
      {claudeCodeNeedsAttention(claudeCodeStatus) && claudeCodeNotice ? (
        <SettingsGroup title={t("claudeCode.notice.title")}>
          <div
            className="settings-row"
            data-testid="claude-code-notice"
            aria-busy={isActionBusy(claudeCodeStatuses) || undefined}
          >
            <span className="settings-row__description">{claudeCodeNotice}</span>
            <ActionPendingIndicator statuses={claudeCodeStatuses} />
            <button
              className="button button--secondary"
              disabled={isActionBusy(claudeCodeStatuses)}
              type="button"
              onClick={checkClaudeCodeAgain}
            >
              {t("claudeCode.checkAgain")}
            </button>
          </div>
          <ActionErrorAlert statuses={claudeCodeStatuses} />
        </SettingsGroup>
      ) : null}

      {attentionProviders.length > 0 ? (
        <SettingsGroup
          title={t("ui.needsAttention")}
          description={t("ui.yourDefaultModelUsesThisProviderButItIsNotConnected")}
        >
          {attentionProviders.map((provider) => (
            <ProviderRow key={provider.id} provider={provider} {...rowHandlers} />
          ))}
        </SettingsGroup>
      ) : null}

      <section className="settings-section">
        <h3 className="settings-section__title">
          {t("ui.connected")}{" "}
          <span className="resource-list__count">{connectedProviders.length}</span>
        </h3>
        <p className="settings-section__description">
          {t("ui.piPicksModelsFromConnectedProvidersFirst")}
        </p>
        <div className="settings-group">
          {connectedProviders.length > 0 ? (
            connectedProviders.map((provider) => (
              <ProviderRow key={provider.id} provider={provider} {...rowHandlers} />
            ))
          ) : (
            <div className="settings-row">
              <span className="settings-row__description">
                {t("ui.noProvidersConnectedYetSignInOrAddAnAPIKeyBelow")}
              </span>
            </div>
          )}
        </div>
      </section>

      <SettingsCustomEndpointsSection
        existingProviderIds={existingProviderIds}
        onSaveCustomProvider={onSaveCustomProvider}
        onDeleteCustomProvider={onDeleteCustomProvider}
      />

      <section className="settings-section">
        <div className="settings-section__header">
          <h3 className="settings-section__title">
            {t("ui.available")}{" "}
            <span className="resource-list__count">{availableProviders.length}</span>
          </h3>
          <label className="resource-search">
            <SearchIcon />
            <input
              aria-label={t("ui.searchProviders")}
              placeholder={t("ui.searchProviders")}
              spellCheck={false}
              type="search"
              value={providerQuery}
              onChange={(event) => setProviderQuery(event.currentTarget.value)}
            />
          </label>
        </div>
        <p className="settings-section__description">
          {t("ui.signInWithOAuthOrSaveAnAPIKeyToConnectA")}
        </p>
        <div className="settings-group" data-testid="settings-available-providers">
          {shownAvailable.length > 0 ? (
            shownAvailable.map((provider) => (
              <ProviderRow key={provider.id} provider={provider} {...rowHandlers} />
            ))
          ) : (
            <div className="settings-row">
              <span className="settings-row__description">
                {providerQuery.trim()
                  ? t("ui.noProvidersMatchValue", { value: providerQuery.trim() })
                  : t("ui.everyProviderIsConnected")}
              </span>
            </div>
          )}
        </div>
        {hiddenAvailableCount > 0 ? (
          <button
            className="resource-list__more"
            type="button"
            onClick={() => setShowAllAvailable(true)}
          >
            {t("ui.showValueMore2", { hiddenAvailableCount: hiddenAvailableCount })}
          </button>
        ) : null}
      </section>

      {apiKeyDialog}
    </>
  );
}
