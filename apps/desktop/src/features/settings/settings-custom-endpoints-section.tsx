import { useTranslation, type Translate } from "../../i18n";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CUSTOM_PROVIDER_ID_PATTERN,
  isValidHttpBaseUrl,
} from "@pi-gui/pi-sdk-driver/custom-provider-types";
import { trapDialogFocus } from "../../ui/dialog-focus";
import type { CustomProviderConfig, CustomProviderModelConfig } from "../../../contracts/ipc";
import {
  customProviderProbeKey,
  CUSTOM_PROVIDER_SAVE_KEY,
  customProviderDeleteKey,
} from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import {
  dismissAction,
  logUnexpectedActionError,
  runAction,
  useActionStatuses,
  type ActionOutcome,
} from "../../app/actions/use-desktop-actions";
import { SettingsGroup } from "./settings-utils";

let nextEndpointDialogId = 0;

interface SettingsCustomEndpointsSectionProps {
  readonly existingProviderIds: readonly string[];
  readonly onSaveCustomProvider: (config: CustomProviderConfig) => Promise<ActionOutcome>;
  readonly onDeleteCustomProvider: (providerId: string) => Promise<ActionOutcome>;
}

type DialogMode =
  { kind: "closed" } | { kind: "create" } | { kind: "edit"; original: CustomProviderConfig };

export function SettingsCustomEndpointsSection({
  existingProviderIds,
  onSaveCustomProvider,
  onDeleteCustomProvider,
}: SettingsCustomEndpointsSectionProps) {
  const { t } = useTranslation();

  const [entries, setEntries] = useState<readonly CustomProviderConfig[]>([]);
  const [loadError, setLoadError] = useState<string | undefined>();
  const [dialog, setDialog] = useState<DialogMode>({ kind: "closed" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const api = window.piApp;
    if (!api) {
      return;
    }
    let cancelled = false;
    void api
      .listCustomProviders()
      .then((list) => {
        if (!cancelled) {
          setEntries(list);
          setLoadError(undefined);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const handleSave = useCallback(
    async (config: CustomProviderConfig): Promise<ActionOutcome> => {
      const outcome = await onSaveCustomProvider(config);
      if (outcome.kind === "succeeded") {
        reload();
      }
      return outcome;
    },
    [onSaveCustomProvider, reload],
  );

  const handleDelete = useCallback(
    async (providerId: string) => {
      const outcome = await onDeleteCustomProvider(providerId);
      if (outcome.kind === "succeeded") {
        reload();
      }
    },
    [onDeleteCustomProvider, reload],
  );

  return (
    <>
      <SettingsGroup
        title={t("ui.customEndpoints")}
        description={t("ui.addOpenAICompatibleEndpointsOllamaVLLMOrYourOwnServerStoredIn")}
      >
        {loadError ? (
          <div className="settings-row">
            <span className="settings-row__description settings-warning">{loadError}</span>
          </div>
        ) : null}
        {entries.length === 0 ? (
          <div className="settings-row">
            <span className="settings-row__description">{t("ui.noCustomEndpointsYet")}</span>
          </div>
        ) : (
          entries.map((entry) => (
            <CustomEndpointRow
              key={entry.providerId}
              entry={entry}
              onEdit={() => setDialog({ kind: "edit", original: entry })}
              onRemove={() => {
                void handleDelete(entry.providerId).catch(logUnexpectedActionError);
              }}
            />
          ))
        )}
        <div className="settings-row">
          <div className="settings-row__label">
            <div className="settings-row__title">{t("ui.addEndpoint")}</div>
            <div className="settings-row__description">
              {t("ui.registerALocalOrCustomOpenAICompatibleServer")}
            </div>
          </div>
          <div className="settings-row__control">
            <button className="button" type="button" onClick={() => setDialog({ kind: "create" })}>
              {t("ui.addEndpoint")}
            </button>
          </div>
        </div>
      </SettingsGroup>

      {dialog.kind !== "closed" ? (
        <CustomEndpointDialog
          mode={dialog}
          existingProviderIds={existingProviderIds}
          onClose={() => setDialog({ kind: "closed" })}
          onSave={handleSave}
        />
      ) : null}
    </>
  );
}

function CustomEndpointRow({
  entry,
  onEdit,
  onRemove,
}: {
  readonly entry: CustomProviderConfig;
  readonly onEdit: () => void;
  readonly onRemove: () => void;
}) {
  const { t } = useTranslation();
  const statuses = useActionStatuses(
    useMemo(() => [customProviderDeleteKey(entry.providerId)], [entry.providerId]),
  );
  const busy = isActionBusy(statuses);
  return (
    <>
      <div className="settings-row" aria-busy={busy || undefined}>
        <div className="settings-row__label">
          <div className="settings-row__title">{entry.providerId}</div>
          <div className="settings-row__description">
            {entry.baseUrl} · {t("models.count", { count: entry.models.length })}
          </div>
        </div>
        <div className="settings-row__control">
          <ActionPendingIndicator statuses={statuses} />
          <button
            className="button button--secondary"
            disabled={busy}
            type="button"
            onClick={onEdit}
          >
            {t("settings.common.edit")}
          </button>
          <button
            className="button button--secondary"
            disabled={busy}
            type="button"
            onClick={onRemove}
          >
            {t("settings.common.remove")}
          </button>
        </div>
      </div>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}

interface CustomEndpointDialogProps {
  readonly mode: Exclude<DialogMode, { kind: "closed" }>;
  readonly existingProviderIds: readonly string[];
  readonly onClose: () => void;
  readonly onSave: (config: CustomProviderConfig) => Promise<ActionOutcome>;
}

function CustomEndpointDialog({
  mode,
  existingProviderIds,
  onClose,
  onSave,
}: CustomEndpointDialogProps) {
  const { t } = useTranslation();

  const titleId = useId();
  const initial = mode.kind === "edit" ? mode.original : undefined;
  const [providerId, setProviderId] = useState(initial?.providerId ?? "");
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState(initial?.apiKey ?? "");
  const [models, setModels] = useState<CustomProviderModelConfig[]>(
    initial ? [...initial.models] : [],
  );
  const [probeCandidates, setProbeCandidates] = useState<readonly string[]>([]);
  const [probeError, setProbeError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [probeKey] = useState(() => customProviderProbeKey(++nextEndpointDialogId));
  const closedRef = useRef(false);
  useEffect(
    () => () => {
      closedRef.current = true;
    },
    [],
  );
  const probeStatuses = useActionStatuses([probeKey]);
  const saveStatuses = useActionStatuses([CUSTOM_PROVIDER_SAVE_KEY]);
  const probePending = isActionBusy(probeStatuses);
  const savePending = isActionBusy(saveStatuses);
  const dialogRef = useRef<HTMLDivElement>(null);
  const probeButtonRef = useRef<HTMLButtonElement>(null);
  const restoreProbeFocusRef = useRef(false);

  const selectedModelIds = useMemo(() => new Set(models.map((model) => model.id)), [models]);
  const isEdit = mode.kind === "edit";

  const idValidationError = useMemo(
    () => validateProviderId(providerId, existingProviderIds, initial?.providerId, t),
    [providerId, existingProviderIds, initial?.providerId, t],
  );

  useEffect(() => {
    if (!probePending && restoreProbeFocusRef.current) {
      restoreProbeFocusRef.current = false;
      if (
        document.activeElement === document.body ||
        document.activeElement === probeButtonRef.current
      ) {
        probeButtonRef.current?.focus();
      }
    }
  }, [probePending]);

  const closeDialog = () => {
    dismissAction(probeKey);
    dismissAction(CUSTOM_PROVIDER_SAVE_KEY);
    onClose();
  };

  const handleProbe = async () => {
    const api = window.piApp;
    if (!api) {
      setProbeError(t("providers.bridgeUnavailable"));
      return;
    }
    if (!isValidHttpBaseUrl(baseUrl)) {
      setProbeError(t("providers.invalidUrl"));
      return;
    }
    restoreProbeFocusRef.current = document.activeElement === probeButtonRef.current;
    setProbeError(undefined);
    const outcome = await runAction({
      key: probeKey,
      label: "Detecting models...",
      run: async () => {
        const result = await api.probeCustomProviderModels({
          baseUrl: baseUrl.trim(),
          apiKey: apiKey.trim() ? apiKey.trim() : undefined,
        });
        if (!result.ok) {
          throw new Error(result.error);
        }
        return result.models;
      },
    });
    if (closedRef.current) {
      dismissAction(probeKey);
      return;
    }
    if (outcome.kind === "succeeded") {
      setProbeCandidates(outcome.value);
    } else if (outcome.kind === "failed") {
      setProbeCandidates([]);
    }
  };

  const toggleModel = (id: string, contextWindow?: number) => {
    setModels((current) => {
      const existing = current.find((model) => model.id === id);
      if (existing) {
        return current.filter((model) => model.id !== id);
      }
      return [...current, contextWindow !== undefined ? { id, contextWindow } : { id }];
    });
  };

  const handleManualAdd = (id: string) => {
    const trimmed = id.trim();
    if (!trimmed) {
      return;
    }
    if (selectedModelIds.has(trimmed)) {
      return;
    }
    setModels((current) => [...current, { id: trimmed }]);
  };

  const handleSave = async () => {
    if (idValidationError) {
      setFormError(idValidationError);
      return;
    }
    if (!isValidHttpBaseUrl(baseUrl)) {
      setFormError(t("providers.invalidUrl"));
      return;
    }
    if (models.length === 0) {
      setFormError(t("providers.selectModel"));
      return;
    }
    setFormError(undefined);
    const outcome = await onSave({
      providerId: providerId.trim(),
      baseUrl: baseUrl.trim(),
      ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      models,
    });
    if (outcome.kind === "succeeded") {
      closeDialog();
    }
  };

  return (
    <div className="extension-dialog-backdrop">
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="extension-dialog custom-endpoint-dialog"
        data-testid="custom-endpoint-dialog"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !savePending) {
            event.preventDefault();
            closeDialog();
            return;
          }
          if (event.key === "Tab") {
            trapDialogFocus(event, dialogRef.current);
          }
        }}
        ref={dialogRef}
        role="dialog"
      >
        <div
          className="custom-endpoint-dialog__content"
          data-testid="custom-endpoint-dialog-content"
        >
          <div className="extension-dialog__title" id={titleId}>
            {isEdit ? t("ui.editCustomEndpoint") : t("ui.addCustomEndpoint")}
          </div>
          <p className="extension-dialog__body">
            {t("ui.configureAnOpenAICompatibleServerTheEndpointAndAPIKeyAreStored")}
            <code> ~/.pi/agent/models.json</code>.
          </p>
          <label className="settings-field">
            <span>{t("ui.providerID")}</span>
            <input
              aria-label={t("ui.providerID")}
              autoFocus={!isEdit}
              className="settings-search"
              disabled={isEdit || savePending}
              placeholder="ollama-local"
              value={providerId}
              onChange={(event) => setProviderId(event.target.value.trim().toLowerCase())}
            />
            {idValidationError ? (
              <span className="settings-row__description settings-warning">
                {idValidationError}
              </span>
            ) : (
              <span className="settings-row__description">
                {t("ui.lowercaseLettersDigitsAndDashesCannotBeChangedLater")}
              </span>
            )}
          </label>
          <label className="settings-field">
            <span>{t("ui.baseURL")}</span>
            <input
              aria-label={t("ui.baseURL")}
              className="settings-search"
              disabled={savePending}
              placeholder="http://localhost:11434/v1"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
            <span className="settings-row__description">
              {t("ui.includeThe")}
              <code>/v1</code>
              {t("ui.suffixOllama")}
              <code>http://localhost:11434/v1</code>
              {t("ui.vllm")}
              <code>http://localhost:8000/v1</code>.
            </span>
          </label>
          <label className="settings-field">
            <span>{t("settings.provider.status.apiKey")}</span>
            <input
              aria-label={t("settings.provider.status.apiKey")}
              className="settings-search"
              disabled={savePending}
              placeholder={t("ui.vllmPassThroughOllamaLeaveBlank")}
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
            />
            <span className="settings-row__description">
              {t("ui.requiredByTheStorageFormatForVLLMStartedWith")}
              <code>--api-key</code>
              {t("ui.enterThatKeyForOllamaOrOtherServersWithoutAuthLeaveBlank")}
            </span>
          </label>

          <div className="settings-field">
            <div className="settings-field__header">
              <span>{t("settings.nav.models")}</span>
              <button
                className="button button--secondary"
                aria-busy={probePending || undefined}
                disabled={probePending || savePending}
                ref={probeButtonRef}
                type="button"
                onClick={() => void handleProbe().catch(logUnexpectedActionError)}
              >
                {probePending ? t("ui.detecting") : t("ui.detectModels")}
              </button>
              <ActionPendingIndicator statuses={probeStatuses} />
            </div>
            {probeError ? (
              <p className="settings-row__description settings-warning">{probeError}</p>
            ) : null}
            <ActionErrorAlert statuses={probeStatuses} />
            <ModelChecklist
              probed={probeCandidates}
              selected={models}
              onToggle={toggleModel}
              onManualAdd={handleManualAdd}
              disabled={savePending}
            />
            <p className="settings-row__description">
              {t("ui.toolCallingIsRequiredSmallerModels7BOftenDoNotEmitOpenAI")}
            </p>
          </div>
        </div>

        <div className="custom-endpoint-dialog__footer" data-testid="custom-endpoint-dialog-footer">
          {formError ? (
            <p className="extension-dialog__body settings-warning">{formError}</p>
          ) : null}
          <ActionErrorAlert statuses={saveStatuses} />
          <div className="extension-dialog__actions">
            <button
              className="button button--secondary"
              disabled={savePending}
              type="button"
              onClick={closeDialog}
            >
              {t("settings.common.cancel")}
            </button>
            <ActionPendingIndicator statuses={saveStatuses} />
            <button
              aria-busy={savePending || undefined}
              className="button"
              disabled={
                savePending || Boolean(idValidationError) || models.length === 0 || !baseUrl.trim()
              }
              type="button"
              onClick={() => void handleSave().catch(logUnexpectedActionError)}
            >
              {isEdit ? t("ui.saveChanges") : t("ui.addEndpoint")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ModelChecklistProps {
  readonly probed: readonly string[];
  readonly selected: readonly CustomProviderModelConfig[];
  readonly onToggle: (id: string, contextWindow?: number) => void;
  readonly onManualAdd: (id: string) => void;
  readonly disabled: boolean;
}

function ModelChecklist({
  probed,
  selected,
  onToggle,
  onManualAdd,
  disabled,
}: ModelChecklistProps) {
  const { t } = useTranslation();

  const [manualDraft, setManualDraft] = useState("");
  const selectedIds = useMemo(() => new Set(selected.map((model) => model.id)), [selected]);
  const knownIds = useMemo(
    () => new Set([...probed, ...selected.map((model) => model.id)]),
    [probed, selected],
  );

  const submitManual = () => {
    onManualAdd(manualDraft);
    setManualDraft("");
  };

  return (
    <div className="settings-disclosure__body">
      {knownIds.size === 0 ? (
        <p className="settings-row__description">
          {t("ui.clickDetectModelsOrTypeAModelIDBelowToAddOne")}
        </p>
      ) : (
        <ul className="settings-list custom-endpoint-model-list">
          {[...knownIds]
            .sort((a, b) => a.localeCompare(b))
            .map((id) => (
              <li key={id} className="settings-row">
                <label className="custom-endpoint-model-list__item">
                  <input
                    aria-label={t("ui.enableValue3", { id: id })}
                    type="checkbox"
                    checked={selectedIds.has(id)}
                    disabled={disabled}
                    onChange={() => onToggle(id)}
                  />
                  <span className="settings-row__title">{id}</span>
                </label>
              </li>
            ))}
        </ul>
      )}
      <div className="settings-row">
        <input
          aria-label={t("ui.addModelIDManually")}
          className="settings-search"
          disabled={disabled}
          placeholder={t("ui.addModelIDManually")}
          value={manualDraft}
          onChange={(event) => setManualDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submitManual();
            }
          }}
        />
        <button
          className="button button--secondary"
          disabled={disabled || manualDraft.trim().length === 0}
          type="button"
          onClick={submitManual}
        >
          {t("ui.add")}
        </button>
      </div>
    </div>
  );
}

function validateProviderId(
  candidate: string,
  existing: readonly string[],
  editing: string | undefined,
  t: Translate,
): string | undefined {
  const trimmed = candidate.trim();
  if (!trimmed) {
    return t("providers.requiredId");
  }
  if (!CUSTOM_PROVIDER_ID_PATTERN.test(trimmed)) {
    return t("providers.idFormat");
  }
  if (trimmed !== editing && existing.includes(trimmed)) {
    return t("providers.idInUse", { trimmed: trimmed });
  }
  return undefined;
}
