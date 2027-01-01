import type { ReactNode } from "react";
import type {
  RuntimeSettingsSnapshot,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import type {
  DesktopAppState,
  ModelSettingsScopeMode,
  NotificationPreferences,
  PhoneAccessState,
  ThemePresetId,
  TurnSlotSettings,
  WorkspaceRecord,
} from "../../../contracts/desktop-state";
import type {
  LeadDecisionType,
  LeadDecisionValue,
  LeadDecisionSettings,
} from "../../../contracts/lead-decisions";
import type {
  CustomProviderConfig,
  DesktopNotificationPermissionStatus,
} from "../../../contracts/ipc";
import type { ActionOutcome } from "../../app/actions/use-desktop-actions";
import { useTranslation } from "../../i18n";
import { SettingsAppearanceSection } from "./settings-appearance-section";
import { SettingsGeneralSection } from "./settings-general-section";
import { type McpSettingsActions, SettingsMcpSection } from "./settings-mcp-section";
import { SettingsLeadDecisionsSection } from "./settings-lead-decisions-section";
import { SettingsModelsSection } from "./settings-models-section";
import { SettingsExperimentalSection } from "./settings-experimental-section";
import { SettingsNotificationsSection } from "./settings-notifications-section";
import { SettingsProvidersSection } from "./settings-providers-section";
import { type SettingsSection, settingsSectionDefinition } from "./settings-sections";
import { SettingsTurnsSection } from "./settings-turns-section";
import type { SettingsPhoneSectionProps } from "./settings-phone-section";
import { SettingsShortcutsSection } from "./settings-shortcuts-section";

export type { SettingsSection } from "./settings-sections";

interface SettingsViewProps {
  readonly workspace?: WorkspaceRecord;
  readonly runtime?: RuntimeSnapshot;
  readonly section: SettingsSection;
  readonly platform: NodeJS.Platform;
  /** Shown beside the page title, such as the workspace a page edits. */
  readonly headerAccessory?: ReactNode;
  readonly onSelectSection: (section: SettingsSection) => void;
  readonly notificationPreferences: NotificationPreferences;
  readonly turnSlotSettings: TurnSlotSettings;
  readonly onSetTurnSlotSettings: (settings: Partial<TurnSlotSettings>) => void;
  readonly notificationPermissionStatus: DesktopNotificationPermissionStatus;
  readonly modelSettingsScopeMode: ModelSettingsScopeMode;
  readonly integratedTerminalShell: string;
  readonly worktreeTotals: DesktopAppState["worktreeTotals"];
  readonly taskStorage: DesktopAppState["taskStorage"];
  readonly themeMode: "system" | "light" | "dark";
  readonly themePresetId: ThemePresetId;
  readonly enableTransparency: boolean;
  readonly quickAnswers: boolean;
  readonly leadDecisions: LeadDecisionSettings;
  readonly onSetLeadDecisionDefault: (type: LeadDecisionType, value: LeadDecisionValue) => void;
  readonly onSetModelSettingsScopeMode: (mode: ModelSettingsScopeMode) => void;
  readonly onSetDefaultModel: (provider: string, modelId: string) => void;
  readonly onSetThinkingLevel: (
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ) => void;
  readonly onToggleSkillCommands: (enabled: boolean) => void;
  readonly onSetScopedModelPatterns: (
    patterns: readonly string[],
    enabled: readonly string[],
  ) => void;
  readonly onLoginProvider: (providerId: string) => void;
  readonly onLogoutProvider: (providerId: string) => void;
  readonly onSetProviderApiKey: (providerId: string, apiKey: string) => Promise<ActionOutcome>;
  readonly onRemoveProviderApiKey: (providerId: string) => Promise<ActionOutcome>;
  readonly onSaveCustomProvider: (config: CustomProviderConfig) => Promise<ActionOutcome>;
  readonly onDeleteCustomProvider: (providerId: string) => Promise<ActionOutcome>;
  readonly onSetNotificationPreferences: (preferences: Partial<NotificationPreferences>) => void;
  readonly onSetIntegratedTerminalShell: (shellPath: string) => Promise<ActionOutcome>;
  readonly phoneAccess?: PhoneAccessState;
  readonly phoneActions: Omit<SettingsPhoneSectionProps, "phoneAccess">;
  readonly onRequestNotificationPermission: () => void;
  readonly onOpenSystemNotificationSettings: () => void;
  readonly onSetThemeMode: (mode: "system" | "light" | "dark") => void;
  readonly onSetThemePresetId: (presetId: ThemePresetId) => void;
  readonly onSetEnableTransparency: (enabled: boolean) => void;
  readonly onSetQuickAnswers: (on: boolean) => void;
  readonly mcpActions: McpSettingsActions;
}

export function SettingsView({
  workspace,
  runtime,
  section,
  platform,
  headerAccessory,
  onSelectSection,
  notificationPreferences,
  turnSlotSettings,
  onSetTurnSlotSettings,
  notificationPermissionStatus,
  modelSettingsScopeMode,
  integratedTerminalShell,
  worktreeTotals,
  taskStorage,
  themeMode,
  themePresetId,
  enableTransparency,
  quickAnswers,
  leadDecisions,
  onSetLeadDecisionDefault,
  onSetModelSettingsScopeMode,
  onSetDefaultModel,
  onSetThinkingLevel,
  onToggleSkillCommands,
  onSetScopedModelPatterns,
  onLoginProvider,
  onLogoutProvider,
  onSetProviderApiKey,
  onRemoveProviderApiKey,
  onSaveCustomProvider,
  onDeleteCustomProvider,
  onSetNotificationPreferences,
  onSetIntegratedTerminalShell,
  phoneAccess,
  phoneActions,
  onRequestNotificationPermission,
  onOpenSystemNotificationSettings,
  onSetThemeMode,
  onSetThemePresetId,
  onSetEnableTransparency,
  onSetQuickAnswers,
  mcpActions,
}: SettingsViewProps) {
  const { t } = useTranslation();
  const definition = settingsSectionDefinition(section);
  const header = (
    <header className="view-header">
      <div>
        <h1 className="view-header__title">{t(definition.titleKey)}</h1>
        <p className="view-header__body">
          {t(definition.descriptionKey, {
            workspace: workspace?.name ?? t("settings.thisWorkspace"),
          })}
        </p>
      </div>
      {headerAccessory ? <div className="view-header__actions">{headerAccessory}</div> : null}
    </header>
  );

  if (!workspace && definition.needsWorkspace) {
    return (
      <section className="canvas">
        <div className="conversation settings-view">
          {header}
          <div className="settings-group">
            <div className="settings-row">
              <div className="settings-row__label">
                <div className="settings-row__title">{t("settings.selectWorkspace.title")}</div>
                <div className="settings-row__description">
                  {t("settings.selectWorkspace.body")}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="canvas">
      <div className="conversation settings-view">
        {header}

        <div className="settings-grid">
          {section === "appearance" ? (
            <SettingsAppearanceSection
              themeMode={themeMode}
              themePresetId={themePresetId}
              onSetThemeMode={onSetThemeMode}
              onSetThemePresetId={onSetThemePresetId}
              enableTransparency={enableTransparency}
              onSetEnableTransparency={onSetEnableTransparency}
            />
          ) : null}

          {section === "general" ? (
            <SettingsGeneralSection
              runtime={runtime}
              workspaceId={workspace?.id}
              modelSettingsScopeMode={modelSettingsScopeMode}
              integratedTerminalShell={integratedTerminalShell}
              worktreeTotals={worktreeTotals}
              taskStorage={taskStorage}
              onSetModelSettingsScopeMode={onSetModelSettingsScopeMode}
              onSetIntegratedTerminalShell={onSetIntegratedTerminalShell}
              phoneAccess={phoneAccess}
              phoneActions={phoneActions}
              onToggleSkillCommands={onToggleSkillCommands}
            />
          ) : null}

          {section === "lead-decisions" && workspace ? (
            <SettingsLeadDecisionsSection
              workspaceId={workspace.id}
              settings={leadDecisions}
              onSetDefault={onSetLeadDecisionDefault}
            />
          ) : null}

          {section === "shortcuts" ? <SettingsShortcutsSection platform={platform} /> : null}

          {section === "providers" ? (
            <SettingsProvidersSection
              runtime={runtime}
              onLoginProvider={onLoginProvider}
              onLogoutProvider={onLogoutProvider}
              onSetProviderApiKey={onSetProviderApiKey}
              onRemoveProviderApiKey={onRemoveProviderApiKey}
              onSaveCustomProvider={onSaveCustomProvider}
              onDeleteCustomProvider={onDeleteCustomProvider}
            />
          ) : null}

          {section === "models" ? (
            <SettingsModelsSection
              runtime={runtime}
              workspaceId={workspace?.id}
              onOpenProviders={() => onSelectSection("providers")}
              onSetDefaultModel={onSetDefaultModel}
              onSetScopedModelPatterns={onSetScopedModelPatterns}
              onSetThinkingLevel={onSetThinkingLevel}
            />
          ) : null}

          {section === "mcp" && workspace ? (
            <SettingsMcpSection actions={mcpActions} workspaceId={workspace.id} />
          ) : null}

          {section === "experimental" ? (
            <SettingsExperimentalSection
              quickAnswers={quickAnswers}
              onSetQuickAnswers={onSetQuickAnswers}
            />
          ) : null}

          {section === "turns" ? (
            <SettingsTurnsSection
              settings={turnSlotSettings}
              onSetTurnSlotSettings={onSetTurnSlotSettings}
            />
          ) : null}

          {section === "notifications" ? (
            <SettingsNotificationsSection
              notificationPreferences={notificationPreferences}
              notificationPermissionStatus={notificationPermissionStatus}
              onSetNotificationPreferences={onSetNotificationPreferences}
              onRequestNotificationPermission={onRequestNotificationPermission}
              onOpenSystemNotificationSettings={onOpenSystemNotificationSettings}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
