import { useEffect, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type {
  DesktopAppState,
  ModelSettingsScopeMode,
  PhoneAccessState,
} from "../../../contracts/desktop-state";
import { useTranslation } from "../../i18n";
import {
  SETTINGS_MODEL_SCOPE_KEY,
  SETTINGS_TERMINAL_SHELL_KEY,
  settingsSkillCommandsKey,
} from "../../app/actions/action-keys";
import { isActionBusy } from "../../app/actions/action-feedback";
import { useShownValue } from "../../app/actions/pending-values";
import {
  logUnexpectedActionError,
  useActionStatuses,
  type ActionOutcome,
} from "../../app/actions/use-desktop-actions";
import { SettingsSegmented, SettingsSwitch } from "./settings-controls";
import { SettingsGroup, SettingsRow } from "./settings-utils";
import { SettingsPhoneSection, type SettingsPhoneSectionProps } from "./settings-phone-section";

interface SettingsGeneralSectionProps {
  readonly runtime?: RuntimeSnapshot;
  readonly workspaceId?: string;
  readonly modelSettingsScopeMode: ModelSettingsScopeMode;
  readonly integratedTerminalShell: string;
  readonly worktreeTotals: DesktopAppState["worktreeTotals"];
  readonly taskStorage: DesktopAppState["taskStorage"];
  readonly onSetModelSettingsScopeMode: (mode: ModelSettingsScopeMode) => void;
  readonly onSetIntegratedTerminalShell: (shellPath: string) => Promise<ActionOutcome>;
  readonly onToggleSkillCommands: (enabled: boolean) => void;
  readonly phoneAccess?: PhoneAccessState;
  readonly phoneActions: Omit<SettingsPhoneSectionProps, "phoneAccess">;
}

export function SettingsGeneralSection({
  runtime,
  workspaceId,
  modelSettingsScopeMode,
  integratedTerminalShell,
  worktreeTotals,
  taskStorage,
  onSetModelSettingsScopeMode,
  onSetIntegratedTerminalShell,
  onToggleSkillCommands,
  phoneAccess,
  phoneActions,
}: SettingsGeneralSectionProps) {
  const { t } = useTranslation();
  const [terminalShellDraft, setTerminalShellDraft] = useState(integratedTerminalShell);
  const scopeStatuses = useActionStatuses([SETTINGS_MODEL_SCOPE_KEY]);
  const skillCommandsKey = settingsSkillCommandsKey(workspaceId ?? "");
  const skillCommandsStatuses = useActionStatuses([skillCommandsKey]);
  const shellStatuses = useActionStatuses([SETTINGS_TERMINAL_SHELL_KEY]);
  const shellBusy = isActionBusy(shellStatuses);
  const shownScopeMode = useShownValue(SETTINGS_MODEL_SCOPE_KEY, modelSettingsScopeMode);
  const skillCommands = useShownValue(
    skillCommandsKey,
    runtime?.settings.enableSkillCommands ?? true,
  );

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
            value={shownScopeMode}
            onChange={onSetModelSettingsScopeMode}
          />
        </SettingsRow>
        <SettingsRow
          title={t("settings.general.skillCommands.title")}
          description={t("settings.general.skillCommands.description")}
          actionStatuses={skillCommandsStatuses}
        >
          <SettingsSwitch
            checked={skillCommands}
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

      <SettingsGroup title={t("settings.general.groupWorktrees")}>
        <SettingsRow
          title={t("settings.general.worktreesCreated.title")}
          description={t("settings.general.worktreesCreated.description")}
        >
          <span data-testid="worktrees-created">{worktreeTotals.created}</span>
        </SettingsRow>
        <SettingsRow
          title={t("settings.general.worktreesRemoved.title")}
          description={t("settings.general.worktreesRemoved.description")}
        >
          <span data-testid="worktrees-removed">{worktreeTotals.removed}</span>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t("settings.general.groupTaskStorage")}>
        {taskStorage.tasks.map((task) => (
          <SettingsRow key={task.path} title={task.title} description={task.project}>
            <span data-testid="task-storage-size">{task.size}</span>
          </SettingsRow>
        ))}
        <SettingsRow
          title={t("settings.general.taskStorage.total.title")}
          description={t("settings.general.taskStorage.total.description")}
        >
          <span data-testid="task-storage-total">{taskStorage.total}</span>
        </SettingsRow>
        {taskStorage.notMeasured.map((count) => (
          <SettingsRow
            key="not-measured"
            title={t("settings.general.taskStorage.notMeasured.title")}
            description={t("settings.general.taskStorage.notMeasured.description")}
          >
            <span data-testid="task-storage-not-measured">{count}</span>
          </SettingsRow>
        ))}
      </SettingsGroup>

      {phoneAccess ? <SettingsPhoneSection phoneAccess={phoneAccess} {...phoneActions} /> : null}
    </>
  );
}
