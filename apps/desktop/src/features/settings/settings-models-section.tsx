import { useState, type ReactNode } from "react";
import type {
  RuntimeModelRecord,
  RuntimeSettingsSnapshot,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import { useTranslation, type Translate } from "../../i18n";
import { SearchIcon } from "../../ui/icons";
import {
  settingsDefaultModelKey,
  settingsModelPatternsKey,
  settingsThinkingLevelKey,
} from "../../app/actions/action-keys";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import { useShownValue } from "../../app/actions/pending-values";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";
import { SettingsSelect, SettingsSwitch } from "./settings-controls";
import {
  filterModels,
  labelForThinking,
  SettingsGroup,
  SettingsRow,
  THINKING_LEVELS,
} from "./settings-utils";
import {
  modelLabel,
  pickerModels,
  settingsModelRows,
  withEnabledModels,
  enabledModelLists,
  type SettingsModelRow,
} from "../../../contracts/model-options";

interface SettingsModelsSectionProps {
  readonly runtime?: RuntimeSnapshot;
  readonly workspaceId?: string;
  readonly onSetDefaultModel: (provider: string, modelId: string) => void;
  readonly onSetThinkingLevel: (
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ) => void;
  readonly onSetScopedModelPatterns: (
    patterns: readonly string[],
    enabled: readonly string[],
  ) => void;
  readonly onOpenProviders: () => void;
}

function thinkingOptions(t: Translate) {
  return THINKING_LEVELS.map((level) => ({ value: level, label: labelForThinking(level, t) }));
}

function modelPattern(model: RuntimeModelRecord): string {
  return `${model.providerId}/${model.modelId}`;
}

/** Cursor's Models page: defaults on top, then one searchable list with a switch per model. */
export function SettingsModelsSection({
  runtime,
  workspaceId = "",
  onSetDefaultModel,
  onSetThinkingLevel,
  onSetScopedModelPatterns,
  onOpenProviders,
}: SettingsModelsSectionProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [showUnconnected, setShowUnconnected] = useState(false);
  const defaultModelStatuses = useActionStatuses([settingsDefaultModelKey(workspaceId)]);
  const thinkingStatuses = useActionStatuses([settingsThinkingLevelKey(workspaceId)]);
  const patternsStatuses = useActionStatuses([settingsModelPatternsKey(workspaceId)]);

  const scoped = useShownValue(settingsModelPatternsKey(workspaceId), enabledModelLists(runtime));
  const shownRuntime = withEnabledModels(runtime, scoped.enabled);
  const { connected, unconnected } = settingsModelRows(shownRuntime);
  const enabledCount = connected.filter((row) => row.enabled).length;

  const { provider: defaultProvider, modelId: defaultModelId } = useShownValue(
    settingsDefaultModelKey(workspaceId),
    {
      provider: runtime?.settings.defaultProvider,
      modelId: runtime?.settings.defaultModelId,
    },
  );
  const defaultValue =
    defaultProvider && defaultModelId ? `${defaultProvider}:${defaultModelId}` : undefined;
  const thinkingLevel = useShownValue(
    settingsThinkingLevelKey(workspaceId),
    runtime?.settings.defaultThinkingLevel,
  );
  const defaultModels = pickerModels(shownRuntime, {
    provider: defaultProvider,
    modelId: defaultModelId,
  });
  const defaultIsEnabled = defaultModels.some(
    (model) => model.providerId === defaultProvider && model.modelId === defaultModelId,
  );

  const searching = query.trim().length > 0;
  const visibleAvailable = filterModels(connected, query);
  const visibleUnconnected = filterModels(unconnected, query);

  const without = (row: SettingsModelRow) =>
    scoped.patterns.filter((entry) => !row.patterns.includes(entry));
  const setEnabled = (row: SettingsModelRow, enabled: boolean) => {
    const change = (list: readonly string[]) =>
      enabled
        ? [...list, modelPattern(row.record)]
        : list.filter((entry) => !row.patterns.includes(entry));
    const next = change(scoped.patterns);
    if (next.length > 0) onSetScopedModelPatterns(next, change(scoped.enabled));
  };

  return (
    <>
      <SettingsGroup>
        <SettingsRow
          title={t("ui.defaultModel")}
          description={t("ui.usedForNewThreads")}
          actionStatuses={defaultModelStatuses}
        >
          <SettingsSelect
            label={t("ui.defaultModel")}
            options={defaultModels.map((model) => ({
              value: `${model.providerId}:${model.modelId}`,
              label: model.label,
            }))}
            value={defaultIsEnabled ? defaultValue : undefined}
            onChange={(value) => {
              const [provider = "", ...modelParts] = value.split(":");
              onSetDefaultModel(provider, modelParts.join(":"));
            }}
          />
        </SettingsRow>
        <SettingsRow
          title={t("ui.reasoning")}
          description={t("ui.defaultReasoningEffortForNewThreads")}
          actionStatuses={thinkingStatuses}
        >
          <SettingsSelect
            label={t("ui.reasoning")}
            options={thinkingOptions(t)}
            value={thinkingLevel ?? undefined}
            onChange={onSetThinkingLevel}
          />
        </SettingsRow>
        {defaultValue && !defaultIsEnabled ? (
          <div className="settings-row">
            <span className="settings-warning">
              {t("ui.yourDefaultModelValueValueIsTurnedOffOrItsProviderIs", {
                model: modelLabel(runtime, {
                  provider: defaultProvider ?? "",
                  modelId: defaultModelId ?? "",
                }),
              })}
            </span>
          </div>
        ) : null}
      </SettingsGroup>

      <section className="settings-section">
        <div
          className="settings-section__header"
          aria-busy={isActionBusy(patternsStatuses) || undefined}
        >
          <h3 className="settings-section__title">
            {t("ui.enabledModels")}{" "}
            <span className="resource-list__count">
              {t("models.enabledCount", {
                enabled: enabledCount,
                total: connected.length,
              })}
            </span>
          </h3>
          <label className="resource-search">
            <SearchIcon />
            <input
              aria-label={t("ui.searchModels")}
              placeholder={t("ui.searchModels")}
              spellCheck={false}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <ActionPendingIndicator statuses={patternsStatuses} />
        </div>
        <ActionErrorAlert statuses={patternsStatuses} />
        <p className="settings-section__description">
          {t("ui.onlyEnabledModelsAppearInModelPickers")}
        </p>
        <div className="settings-group" data-testid="settings-model-list">
          {visibleAvailable.length === 0 ? (
            <div className="settings-row">
              <span className="settings-row__description">
                {connected.length === 0
                  ? t("ui.noConnectedModelsAvailableYetConnectAProviderToAddModels")
                  : t("ui.noConnectedModelsMatchValue", { value: query.trim() })}
              </span>
            </div>
          ) : (
            visibleAvailable.map((row) => {
              return (
                <ModelRow
                  isDefault={
                    row.record.providerId === defaultProvider &&
                    row.record.modelId === defaultModelId
                  }
                  key={modelPattern(row.record)}
                  row={row}
                >
                  <SettingsSwitch
                    checked={row.enabled}
                    disabled={row.enabled && (without(row).length === 0 || row.matched)}
                    label={t("ui.enableValue5", { model: row.name })}
                    onChange={(next) => setEnabled(row, next)}
                  />
                </ModelRow>
              );
            })
          )}
        </div>
      </section>

      {unconnected.length > 0 && (!searching || visibleUnconnected.length > 0) ? (
        <section className="settings-section">
          <div className="settings-section__header">
            <h3 className="settings-section__title">
              {t("ui.notConnected")}{" "}
              <span className="resource-list__count">{visibleUnconnected.length}</span>
            </h3>
            <button className="button button--secondary" type="button" onClick={onOpenProviders}>
              {t("ui.connectAProvider")}
            </button>
          </div>
          <p className="settings-section__description">
            {t("ui.modelsFromProvidersYouHaveNotSignedInTo")}
          </p>
          {searching || showUnconnected ? (
            <div className="settings-group" data-testid="settings-unconnected-model-list">
              {visibleUnconnected.map((row) => (
                <ModelRow isDefault={false} key={modelPattern(row.record)} row={row} />
              ))}
            </div>
          ) : (
            <button
              className="resource-list__more"
              type="button"
              onClick={() => setShowUnconnected(true)}
            >
              {t("ui.showValueModels", { length: unconnected.length })}
            </button>
          )}
        </section>
      ) : null}
    </>
  );
}

function ModelRow({
  row,
  isDefault,
  children,
}: {
  readonly row: SettingsModelRow;
  readonly isDefault: boolean;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { record, title, detail } = row;

  return (
    <div className="settings-row model-row">
      <div className="settings-row__label">
        <div className="settings-row__title">
          {title}
          {isDefault ? <span className="model-row__badge">{t("ui.default")}</span> : null}
        </div>
        <div className="settings-row__description">
          {detail}
          {record.reasoning ? <span className="model-row__tag">{t("ui.reasoning")}</span> : null}
          {record.supportsImages ? <span className="model-row__tag">{t("ui.images")}</span> : null}
        </div>
      </div>
      {children ? <div className="settings-row__control">{children}</div> : null}
    </div>
  );
}
