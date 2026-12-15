import { useEffect, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ModelSettingsScopeMode, PhoneAccessState } from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";
import type { MessageKey } from "../../i18n/catalog";
import {
  SETTINGS_MODEL_SCOPE_KEY,
  SETTINGS_PHONE_ACCESS_KEY,
  SETTINGS_TERMINAL_SHELL_KEY,
  settingsSkillCommandsKey,
} from "../../app/actions/action-keys";
import { isActionBusy } from "../../app/actions/action-feedback";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type ActionOutcome,
} from "../../app/actions/use-desktop-actions";
import { SettingsSegmented, SettingsSwitch } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";

const PHONE_ACCESS_STATUS_KEYS = {
  off: "settings.general.phoneAccess.status.off",
  connecting: "settings.general.phoneAccess.status.connecting",
  connected: "settings.general.phoneAccess.status.connected",
  reconnecting: "settings.general.phoneAccess.status.reconnecting",
  stopped: "settings.general.phoneAccess.status.stopped",
} as const satisfies Record<PhoneAccessState["status"], MessageKey>;

interface SettingsGeneralSectionProps {
  readonly runtime?: RuntimeSnapshot;
  readonly workspaceId?: string;
  readonly modelSettingsScopeMode: ModelSettingsScopeMode;
  readonly integratedTerminalShell: string;
  readonly onSetModelSettingsScopeMode: (mode: ModelSettingsScopeMode) => void;
  readonly onSetIntegratedTerminalShell: (shellPath: string) => Promise<ActionOutcome>;
  readonly onToggleSkillCommands: (enabled: boolean) => void;
  readonly phoneAccess?: PhoneAccessState;
  readonly onSetPhoneAccessEnabled: (enabled: boolean) => void;
}

export function SettingsGeneralSection({
  runtime,
  workspaceId,
  modelSettingsScopeMode,
  integratedTerminalShell,
  onSetModelSettingsScopeMode,
  onSetIntegratedTerminalShell,
  onToggleSkillCommands,
  phoneAccess,
  onSetPhoneAccessEnabled,
}: SettingsGeneralSectionProps) {
  const { t } = useTranslation();
  const [terminalShellDraft, setTerminalShellDraft] = useState(integratedTerminalShell);
  const scopeStatuses = useActionStatuses([SETTINGS_MODEL_SCOPE_KEY]);
  const skillCommandsStatuses = useActionStatuses([settingsSkillCommandsKey(workspaceId ?? "")]);
  const shellStatuses = useActionStatuses([SETTINGS_TERMINAL_SHELL_KEY]);
  const phoneAccessStatuses = useActionStatuses([SETTINGS_PHONE_ACCESS_KEY]);
  const shellBusy = isActionBusy(shellStatuses);

  useEffect(() => {
    if (!shellBusy) setTerminalShellDraft(integratedTerminalShell);
  }, [shellBusy, integratedTerminalShell]);

  const commitTerminalShellDraft = () => {
    if (terminalShellDraft !== integratedTerminalShell) {
      onSetIntegratedTerminalShell(terminalShellDraft).catch(logUnexpectedActionError);
    }
  };

  return (
    <>
      <SettingsGroup title={t("settings.general.groupAgent")}>
        <SettingsRow
          title={t("settings.general.modelScope.title")}
          description={t("settings.general.modelScope.description")}
          actionStatuses={scopeStatuses}
        >
          <SettingsSegmented
            label={t("settings.general.modelScope.label")}
            options={[
              { value: "app-global", label: t("settings.general.modelScope.appGlobal") },
              { value: "per-repo", label: t("settings.general.modelScope.perRepo") },
            ]}
            value={modelSettingsScopeMode}
            disabled={isActionBusy(scopeStatuses)}
            onChange={onSetModelSettingsScopeMode}
          />
        </SettingsRow>
        <SettingsRow
          title={t("settings.general.skillCommands.title")}
          description={t("settings.general.skillCommands.description")}
          actionStatuses={skillCommandsStatuses}
        >
          <SettingsSwitch
            checked={runtime?.settings.enableSkillCommands ?? true}
            disabled={isActionBusy(skillCommandsStatuses)}
            label={t("settings.general.skillCommands.label")}
            onChange={onToggleSkillCommands}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t("settings.general.groupTerminal")}>
        <SettingsRow
          title={t("settings.general.shell.title")}
          description={t("settings.general.shell.description")}
          actionStatuses={shellStatuses}
        >
          <input
            aria-label={t("settings.general.shell.label")}
            className="settings-text-input"
            placeholder="/bin/zsh"
            spellCheck={false}
            disabled={shellBusy}
            type="text"
            value={shellBusy ? integratedTerminalShell : terminalShellDraft}
            onBlur={commitTerminalShellDraft}
            onChange={(event) => setTerminalShellDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
            }}
          />
        </SettingsRow>
      </SettingsGroup>

      {phoneAccess ? (
        <SettingsGroup title={t("settings.general.groupPhone")}>
          <SettingsRow
            title={t("settings.general.phoneAccess.title")}
            description={t("settings.general.phoneAccess.status", {
              status: t(PHONE_ACCESS_STATUS_KEYS[phoneAccess.status]),
            })}
            actionStatuses={phoneAccessStatuses}
          >
            <SettingsSwitch
              checked={phoneAccess.enabled}
              disabled={isActionBusy(phoneAccessStatuses)}
              label={t("settings.general.phoneAccess.label")}
              onChange={onSetPhoneAccessEnabled}
            />
          </SettingsRow>
        </SettingsGroup>
      ) : null}
    </>
  );
}
