import type {
  RuntimeSettingsSnapshot,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import type { BillingType } from "@pi-gui/session-driver/billing";
import { useTranslation, type Translate } from "../../i18n";
import { settingsDefaultModelKey, settingsThinkingLevelKey } from "../../app/actions/action-keys";
import { useShownValue } from "../../app/actions/pending-values";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";
import { SettingsSelect } from "./settings-controls";
import { labelForThinking, SettingsRow, THINKING_LEVELS } from "./settings-utils";
import { defaultModelLines, modelLabel } from "../../../contracts/model-options";

export interface DefaultModelRowsProps {
  readonly runtime?: RuntimeSnapshot | undefined;
  readonly workspaceId?: string | undefined;
  readonly onSetDefaultModel: (provider: string, modelId: string, billing?: BillingType) => void;
  readonly onSetThinkingLevel: (
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ) => void;
}

function thinkingOptions(t: Translate) {
  return THINKING_LEVELS.map((level) => ({ value: level, label: labelForThinking(level, t) }));
}

/** The saved default model, with a pick that is not yet answered laid over it. */
export function useShownDefaultModel(runtime: RuntimeSnapshot | undefined, workspaceId: string) {
  return useShownValue(settingsDefaultModelKey(workspaceId), {
    provider: runtime?.settings.defaultProvider,
    modelId: runtime?.settings.defaultModelId,
    billing: runtime?.settings.defaultBilling,
  });
}

/** The default model and default effort rows, for Settings > Models and the setup panel. */
export function DefaultModelRows({
  runtime,
  workspaceId = "",
  shownRuntime = runtime,
  onSetDefaultModel,
  onSetThinkingLevel,
}: DefaultModelRowsProps & {
  /** The runtime with enabled-model picks not yet answered. */
  readonly shownRuntime?: RuntimeSnapshot | undefined;
}) {
  const { t } = useTranslation();
  const defaultModelStatuses = useActionStatuses([settingsDefaultModelKey(workspaceId)]);
  const thinkingStatuses = useActionStatuses([settingsThinkingLevelKey(workspaceId)]);
  const saved = useShownDefaultModel(runtime, workspaceId);
  const { lines, value } = defaultModelLines(shownRuntime, saved);
  const thinkingLevel = useShownValue(
    settingsThinkingLevelKey(workspaceId),
    runtime?.settings.defaultThinkingLevel,
  );

  return (
    <>
      <SettingsRow
        title={t("ui.defaultModel")}
        description={t("ui.usedForNewThreads")}
        actionStatuses={defaultModelStatuses}
      >
        <SettingsSelect
          label={t("ui.defaultModel")}
          options={lines}
          value={value}
          onChange={(picked) => {
            for (const line of lines.filter((entry) => entry.value === picked))
              onSetDefaultModel(line.providerId, line.modelId, line.billing);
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
      {saved.provider && saved.modelId && !value ? (
        <div className="settings-row">
          <span className="settings-warning">
            {t("ui.yourDefaultModelValueValueIsTurnedOffOrItsProviderIs", {
              model: modelLabel(runtime, {
                provider: saved.provider,
                modelId: saved.modelId,
                ...(saved.billing ? { billing: saved.billing } : {}),
              }),
            })}
          </span>
        </div>
      ) : null}
    </>
  );
}
