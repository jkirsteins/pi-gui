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
  readonly onSetTurnSlotSettings: (settings: Partial<TurnSlotSettings>) => void;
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
  const [error, setErrorState] = useState<{ field: NumberField; message: string } | undefined>();
  const errorField = useRef<NumberField | undefined>(undefined);
  // Fields whose text the user changed and has not saved; a refresh keeps their text.
  const edited = useRef(new Set<NumberField>());
  const setError = (next: { field: NumberField; message: string } | undefined) => {
    errorField.current = next?.field;
    setErrorState(next);
  };

  // The settings with this page's own changes, for checking an edit against the other fields.
  // Each change is sent alone and main merges it, so an older answer cannot undo another change.
  const latest = useRef(settings);
  const saving = saveStatuses.some((status) => status.phase === "pending");
  // By value: every state push brings a new settings object, and a reset would erase what is typed.
  const settingsValue = JSON.stringify(settings);
  useEffect(() => {
    // A state answered while a save is still on its way may be older than what was sent.
    if (saving) return;
    latest.current = settings;
    // An answer must not erase text being typed or a refused value (its message stays until the
    // field changes).
    setDrafts((current) => {
      const next = draftsOf(settings);
      for (const field of edited.current) next[field] = current[field];
      return next;
    });
  }, [settingsValue, saving]);

  const send = (patch: Partial<TurnSlotSettings>) => {
    latest.current = { ...latest.current, ...patch };
    onSetTurnSlotSettings(patch);
  };

  // `raw` is read from the input itself: the draft state may not have rendered yet.
  const commit = (field: NumberField, raw: string) => {
    const candidate = { ...latest.current, [field]: Number(raw) } as TurnSlotSettings;
    if (candidate[field] === latest.current[field]) {
      edited.current.delete(field);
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
    edited.current.delete(field);
    send({ [field]: candidate[field] });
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
        onBlur={(event) => commit(field, event.currentTarget.value)}
        onChange={(event) => {
          edited.current.add(field);
          if (errorField.current === field) setError(undefined);
          setDrafts((current) => ({ ...current, [field]: event.target.value }));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // Not left to the blur: whether a blur follows depends on the window's focus.
            commit(field, event.currentTarget.value);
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
            onChange={(checked) => send({ capEnabled: checked })}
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
            onChange={(checked) => send({ loadPauseEnabled: checked })}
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
