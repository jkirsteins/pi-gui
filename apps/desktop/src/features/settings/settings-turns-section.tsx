import { useEffect, useRef, useState } from "react";
import { validateTurnSlotSettings, type TurnSlotSettings } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";
import { formatLoadMark } from "./load-mark";
import { TURN_SLOT_SETTINGS_KEY } from "../../app/actions/action-keys";
import { ActionErrorAlert } from "../../app/actions/action-feedback";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";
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
    pauseAbove: formatLoadMark(settings.pauseAbove),
    resumeBelow: formatLoadMark(settings.resumeBelow),
    resumeAfterSeconds: String(settings.resumeAfterSeconds),
  };
}

export function SettingsTurnsSection({
  settings,
  onSetTurnSlotSettings,
}: SettingsTurnsSectionProps) {
  const { t } = useTranslation();
  const saveStatuses = useActionStatuses([TURN_SLOT_SETTINGS_KEY]);
  const [drafts, setDrafts] = useState(() => draftsOf(settings));
  const [error, setError] = useState<{ field: NumberField; message: string } | undefined>();

  // The newest settings this page sent, so a second change made before the first one comes back
  // does not undo it.
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
    setDrafts(draftsOf(settings));
    setError(undefined);
  }, [settings]);

  const send = (next: TurnSlotSettings) => {
    latest.current = next;
    onSetTurnSlotSettings(next);
  };

  const commit = (field: NumberField) => {
    const candidate = { ...latest.current, [field]: Number(drafts[field]) } as TurnSlotSettings;
    if (candidate[field] === latest.current[field]) {
      setDrafts(draftsOf(latest.current));
      setError(undefined);
      return;
    }
    const problem = validateTurnSlotSettings(candidate);
    if (problem) {
      setError({ field, message: problem });
      return;
    }
    setError(undefined);
    send(candidate);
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
        <ActionErrorAlert statuses={saveStatuses} />
        <SettingsRow
          title={t("settings.turns.cap.title")}
          description={t("settings.turns.cap.description")}
        >
          <SettingsSwitch
            checked={settings.capEnabled}
            label={t("settings.turns.cap.label")}
            onChange={(checked) => send({ ...latest.current, capEnabled: checked })}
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
            onChange={(checked) => send({ ...latest.current, loadPauseEnabled: checked })}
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
