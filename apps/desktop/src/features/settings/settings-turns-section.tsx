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

type NumberField =
  | "cap"
  | "pauseAbove"
  | "resumeBelow"
  | "resumeAfterSeconds"
  | "loadFloor"
  | "diskLowGb"
  | "diskCriticalGb";

function draftsOf(settings: TurnSlotSettings): Record<NumberField, string> {
  return {
    cap: String(settings.cap),
    pauseAbove: formatLoadMark(settings.pauseAbove),
    resumeBelow: formatLoadMark(settings.resumeBelow),
    resumeAfterSeconds: String(settings.resumeAfterSeconds),
    loadFloor: String(settings.loadFloor),
    diskLowGb: String(settings.diskLowGb),
    diskCriticalGb: String(settings.diskCriticalGb),
  };
}

const NUMBER_FIELDS = [
  "cap",
  "pauseAbove",
  "resumeBelow",
  "resumeAfterSeconds",
  "loadFloor",
  "diskLowGb",
  "diskCriticalGb",
] as const;

// Each field's text and its refusal live together, so a kept refused value always shows why.
interface FieldState {
  readonly draft: string;
  readonly edited: boolean;
  readonly error?: string;
}

function fieldsOf(settings: TurnSlotSettings): Record<NumberField, FieldState> {
  const drafts = draftsOf(settings);
  return Object.fromEntries(
    NUMBER_FIELDS.map((field) => [field, { draft: drafts[field], edited: false }]),
  ) as Record<NumberField, FieldState>;
}

export function SettingsTurnsSection({
  settings,
  onSetTurnSlotSettings,
}: SettingsTurnsSectionProps) {
  const { t } = useTranslation();
  const saveStatuses = useActionStatuses([TURN_SLOT_SETTINGS_KEY]);
  const [fields, setFields] = useState<Record<NumberField, FieldState>>(() => fieldsOf(settings));
  const setField = (field: NumberField, next: FieldState) =>
    setFields((current) => ({ ...current, [field]: next }));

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
    // An answer must not erase text being typed or a refused value: a kept field keeps its text
    // and its message as one object.
    setFields((current) => {
      const next = fieldsOf(settings);
      for (const field of NUMBER_FIELDS) if (current[field].edited) next[field] = current[field];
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
      setField(field, { draft: fieldsOf(latest.current)[field].draft, edited: false });
      return;
    }
    const problem = validateTurnSlotSettings(candidate);
    if (problem) {
      setField(field, { draft: raw, edited: true, error: problem });
      return;
    }
    setField(field, { draft: raw, edited: false });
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
        value={fields[field].draft}
        onBlur={(event) => commit(field, event.currentTarget.value)}
        onChange={(event) => {
          setField(field, { draft: event.target.value, edited: true });
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // Not left to the blur: whether a blur follows depends on the window's focus.
            commit(field, event.currentTarget.value);
            event.currentTarget.blur();
          }
        }}
      />
      {fields[field].error ? (
        <div className="settings-row__error" role="alert">
          {fields[field].error}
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
        <SettingsRow
          title={t("settings.turns.loadFloor.title")}
          description={t("settings.turns.loadFloor.description")}
        >
          {numberInput("loadFloor", t("settings.turns.loadFloor.title"))}
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={t("settings.turns.groupDisk")}>
        <SettingsRow
          title={t("settings.turns.diskPause.title")}
          description={t("settings.turns.diskPause.description")}
        >
          <SettingsSwitch
            checked={settings.diskPauseEnabled}
            label={t("settings.turns.diskPause.label")}
            onChange={(checked) => send({ diskPauseEnabled: checked })}
          />
        </SettingsRow>
        <SettingsRow
          title={t("settings.turns.diskLow.title")}
          description={t("settings.turns.diskLow.description")}
        >
          {numberInput("diskLowGb", t("settings.turns.diskLow.title"))}
        </SettingsRow>
        <SettingsRow
          title={t("settings.turns.diskCritical.title")}
          description={t("settings.turns.diskCritical.description")}
        >
          {numberInput("diskCriticalGb", t("settings.turns.diskCritical.title"))}
        </SettingsRow>
      </SettingsGroup>
    </>
  );
}
