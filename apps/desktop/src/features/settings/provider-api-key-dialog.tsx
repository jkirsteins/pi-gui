import { useEffect, useMemo, useState } from "react";
import type { RuntimeProviderRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { useTranslation } from "../../i18n";
import type { ActionStatus } from "../../app/actions/action-tracker";
import { providerApiKeyKey } from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import {
  dismissAction,
  useActionStatuses,
  type ActionOutcome,
} from "../../app/actions/use-desktop-actions";

/** The "Set API key" dialog of a provider row: how to open it, and the dialog while open. */
export function useProviderApiKeyDialog(
  providers: readonly RuntimeProviderRecord[],
  onSetProviderApiKey: (providerId: string, apiKey: string) => Promise<ActionOutcome>,
  onRemoveProviderApiKey: (providerId: string) => Promise<ActionOutcome>,
) {
  const [apiKeyProviderId, setApiKeyProviderId] = useState<string | undefined>();
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const apiKeyProvider = apiKeyProviderId
    ? providers.find((provider) => provider.id === apiKeyProviderId)
    : undefined;
  useEffect(() => {
    setApiKeyDraft("");
  }, [apiKeyProviderId]);

  const apiKeyStatuses = useActionStatuses(
    useMemo(
      () => (apiKeyProviderId ? [providerApiKeyKey(apiKeyProviderId)] : []),
      [apiKeyProviderId],
    ),
  );
  const apiKeyPending = isActionBusy(apiKeyStatuses);

  const closeApiKeyDialog = () => {
    if (apiKeyPending) {
      return;
    }
    if (apiKeyProviderId) {
      dismissAction(providerApiKeyKey(apiKeyProviderId));
    }
    setApiKeyProviderId(undefined);
  };

  const handleSaveApiKey = async () => {
    if (!apiKeyProvider) {
      return;
    }
    const outcome = await onSetProviderApiKey(apiKeyProvider.id, apiKeyDraft.trim());
    if (outcome.kind === "succeeded") {
      setApiKeyProviderId(undefined);
    }
  };

  const handleRemoveApiKey = async () => {
    if (!apiKeyProvider) {
      return;
    }
    const outcome = await onRemoveProviderApiKey(apiKeyProvider.id);
    if (outcome.kind === "succeeded") {
      setApiKeyProviderId(undefined);
    }
  };

  const apiKeyDialog = apiKeyProvider ? (
    <ProviderApiKeyDialog
      provider={apiKeyProvider}
      draft={apiKeyDraft}
      statuses={apiKeyStatuses}
      onChangeDraft={setApiKeyDraft}
      onClose={closeApiKeyDialog}
      onRemove={hasSavedKey(apiKeyProvider) ? handleRemoveApiKey : undefined}
      onSave={handleSaveApiKey}
    />
  ) : null;

  return {
    openApiKeyDialog: (provider: RuntimeProviderRecord) => setApiKeyProviderId(provider.id),
    apiKeyDialog,
  };
}

function hasSavedKey(provider: RuntimeProviderRecord): boolean {
  return [provider.authSource === "auth_file", provider.apiKeyLast4 !== undefined].some(Boolean);
}

function ProviderApiKeyDialog({
  provider,
  draft,
  statuses,
  onChangeDraft,
  onClose,
  onRemove,
  onSave,
}: {
  readonly provider: RuntimeSnapshot["providers"][number];
  readonly draft: string;
  readonly statuses: readonly ActionStatus[];
  readonly onChangeDraft: (value: string) => void;
  readonly onClose: () => void;
  readonly onRemove?: () => Promise<void>;
  readonly onSave: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const pending = isActionBusy(statuses);

  const saved = hasSavedKey(provider);
  const title = saved ? t("providers.manageKey") : t("settings.provider.action.setApiKey");
  const body = saved
    ? t("providers.replaceKey", { name: provider.name })
    : t("providers.saveKey", { name: provider.name });

  return (
    <div className="extension-dialog-backdrop">
      <div className="extension-dialog" data-testid="provider-api-key-dialog">
        <div className="extension-dialog__title">{title}</div>
        <p className="extension-dialog__body">{body}</p>
        <input
          aria-label={t("ui.valueAPIKey", { name: provider.name })}
          autoFocus
          className="settings-search"
          disabled={pending}
          placeholder={t("ui.enterAPIKey")}
          type="password"
          value={draft}
          onChange={(event) => onChangeDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onClose();
              return;
            }
            if (event.key === "Enter" && draft.trim()) {
              event.preventDefault();
              void onSave().catch((error: unknown) => {
                console.error("[renderer] onSave failed", error);
              });
            }
          }}
        />
        <ActionErrorAlert statuses={statuses} />
        <div className="extension-dialog__actions">
          <button
            className="button button--secondary"
            disabled={pending}
            type="button"
            onClick={onClose}
          >
            {t("settings.common.cancel")}
          </button>
          {onRemove ? (
            <button
              className="button button--secondary"
              disabled={pending}
              type="button"
              onClick={() =>
                void onRemove().catch((error: unknown) => {
                  console.error("[renderer] onRemove failed", error);
                })
              }
            >
              {t("ui.removeSavedKey")}
            </button>
          ) : null}
          <ActionPendingIndicator statuses={statuses} />
          <button
            aria-busy={pending || undefined}
            className="button"
            disabled={pending || draft.trim().length === 0}
            type="button"
            onClick={() =>
              void onSave().catch((error: unknown) => {
                console.error("[renderer] onSave failed", error);
              })
            }
          >
            {saved ? t("ui.saveKey") : t("settings.provider.action.setApiKey")}
          </button>
        </div>
      </div>
    </div>
  );
}
