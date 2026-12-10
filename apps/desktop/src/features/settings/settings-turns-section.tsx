import { useEffect, useState } from "react";
import { validateTurnSlotSettings, type TurnSlotSettings } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";
import { SettingsSwitch } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";

interface SettingsTurnsSectionProps {
  readonly settings: TurnSlotSettings;
  readonly onSetTurnSlotSettings: (settings: TurnSlotSettings) => void;
}

type NumberField = "cap" | "pauseAbove" | "resumeBelow" | "resumeAfterSeconds";

function draftsOf(settings: TurnSlotSettings): Record<NumberField, string> {
  return {
    cap: String(settings.cap),
    pauseAbove: settings.pauseAbove.toFixed(1),
    resumeBelow: settings.resumeBelow.toFixed(1),
    resumeAfterSeconds: String(settings.resumeAfterSeconds),
  };
}

export function SettingsTurnsSection({ settings, onSetTurnSlotSettings }: SettingsTurnsSectionProps) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState(() => draftsOf(settings));
  const [error, setError] = useState<{ field: NumberField; message: string } | undefined>();

  useEffect(() => {
    setDrafts(draftsOf(settings));
    setError(undefined);
  }, [settings]);

  const commit = (field: NumberField) => {
    const candidate = { ...settings, [field]: Number(drafts[field]) } as TurnSlotSettings;
    if (candidate[field] === settings[field]) {
      setDrafts(draftsOf(settings));
      setError(undefined);
      return;
    }
    const problem = validateTurnSlotSettings(candidate);
    if (problem) {
      setError({ field, message: problem });
      return;
    }
    setError(undefined);
    onSetTurnSlotSettings(candidate);
  };

  const numberInput = (field: NumberField, label: string) => (
    <div className="settings-row__field">
      <input
        aria-label={label}
        className="settings-text-input"
        inputMode="decimal"
        spellCheck={false}
        type="text"
        value={drafts[field]}
        onBlur={() => commit(field)}
        onChange={(event) => setDrafts((current) => ({ ...current, [field]: event.target.value }))}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
      />
      {error?.field === field ? (
        <div className="settings-row__error" role="alert">
          {error.message}
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      <SettingsGroup title={t("settings.turns.groupLimit")}>
        <SettingsRow
          title={t("settings.turns.cap.title")}
          description={t("settings.turns.cap.description")}
        >
          <SettingsSwitch
            checked={settings.capEnabled}
            label={t("settings.turns.cap.label")}
            onChange={(checked) => onSetTurnSlotSettings({ ...settings, capEnabled: checked })}
          />
        </SettingsRow>
        <SettingsRow
          title={t("settings.turns.count.title")}
          description={t("settings.turns.count.description")}
        >
          {numberInput("cap", t("settings.turns.count.title"))}
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={t("settings.turns.groupLoad")}>
        <SettingsRow
          title={t("settings.turns.loadPause.title")}
          description={t("settings.turns.loadPause.description")}
        >
          <SettingsSwitch
            checked={settings.loadPauseEnabled}
            label={t("settings.turns.loadPause.label")}
            onChange={(checked) =>
              onSetTurnSlotSettings({ ...settings, loadPauseEnabled: checked })
            }
          />
        </SettingsRow>
        <SettingsRow
          title={t("settings.turns.pauseAbove.title")}
          description={t("settings.turns.pauseAbove.description")}
        >
          {numberInput("pauseAbove", t("settings.turns.pauseAbove.title"))}
        </SettingsRow>
        <SettingsRow
          title={t("settings.turns.resumeBelow.title")}
          description={t("settings.turns.resumeBelow.description")}
        >
          {numberInput("resumeBelow", t("settings.turns.resumeBelow.title"))}
        </SettingsRow>
        <SettingsRow
          title={t("settings.turns.resumeAfter.title")}
          description={t("settings.turns.resumeAfter.description")}
        >
          {numberInput("resumeAfterSeconds", t("settings.turns.resumeAfter.title"))}
        </SettingsRow>
      </SettingsGroup>
    </>
  );
}
