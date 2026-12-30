import type { BillingType } from "@pi-gui/session-driver/billing";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { AppView, DesktopAppState, WorkspaceRecord } from "../../contracts/desktop-state";
import {
  CUSTOM_PROVIDER_SAVE_KEY,
  NOTIFICATION_PERMISSION_REQUEST_KEY,
  NOTIFICATION_SETTINGS_OPEN_KEY,
  SETTINGS_MODEL_SCOPE_KEY,
  PHONE_PAIRING_KEY,
  PHONE_REVOKE_KEY,
  phonePairingCancelKey,
  SETTINGS_PHONE_ACCESS_KEY,
  SETTINGS_REMOTE_RELAY_URL_KEY,
  SETTINGS_TERMINAL_SHELL_KEY,
  SETTINGS_THEME_MODE_KEY,
  SETTINGS_THEME_PRESET_KEY,
  SETTINGS_QUICK_ANSWERS_KEY,
  leadDecisionDefaultKey,
  SETTINGS_TRANSPARENCY_KEY,
  TURN_SLOT_SETTINGS_KEY,
  customProviderDeleteKey,
  customizeRefreshKey,
  extensionOpenFolderKey,
  extensionToggleKey,
  mcpAddServerKey,
  mcpCodemodeKey,
  mcpRemoveServerKey,
  mcpToggleKey,
  notificationPreferenceKey,
  providerApiKeyKey,
  providerAuthKey,
  settingsDefaultModelKey,
  settingsModelPatternsKey,
  settingsSkillCommandsKey,
  settingsThinkingLevelKey,
  skillOpenFolderKey,
  skillToggleKey,
} from "./actions/action-keys";
import {
  logUnexpectedActionError,
  runAction,
  type ActionOutcome,
  type RunStateAction,
} from "./actions/use-desktop-actions";
import { getEffectiveModelRuntime } from "../../contracts/model-runtime";
import {
  type CustomProviderConfig,
  type DesktopNotificationPermissionStatus,
} from "../../contracts/ipc";
import { CustomizePage } from "../features/extensions/customize-page";
import type { LeadDecisionType, LeadDecisionValue } from "../../contracts/lead-decisions";
import { SettingsView, type SettingsSection } from "../features/settings/settings-view";
import {
  CUSTOMIZE_SECTION_ID,
  SETTINGS_SECTIONS,
  settingsNavItems,
} from "../features/settings/settings-sections";
import { SettingsSelect } from "../features/settings/settings-controls";
import type { McpSettingsActions } from "../features/settings/settings-mcp-section";
import { useTranslation } from "../i18n";
import { SecondarySurface } from "./secondary-surface";

interface SecondarySurfacesProps {
  readonly api: NonNullable<typeof window.piApp>;
  readonly snapshot: DesktopAppState;
  readonly runStateAction: RunStateAction;
  readonly activeView: Extract<AppView, "settings" | "skills" | "extensions">;
  readonly rootWorkspaceOptions: readonly WorkspaceRecord[];
  readonly settingsSection: SettingsSection;
  readonly onSelectSettingsSection: (section: SettingsSection) => void;
  readonly settingsWorkspaceId: string;
  readonly onSelectSettingsWorkspace: (workspaceId: string) => void;
  readonly skillsWorkspaceId: string;
  readonly onSelectSkillsWorkspace: (workspaceId: string) => void;
  readonly extensionsWorkspaceId: string;
  readonly onSelectExtensionsWorkspace: (workspaceId: string) => void;
  readonly onBack: () => void;
  /** Settings and the Skills and extensions page are separate app views. */
  readonly onSelectView: (view: Extract<AppView, "settings" | "skills" | "extensions">) => void;
  readonly onTrySkill: (command: string) => void;
}

export function SecondarySurfaces({
  api,
  snapshot,
  runStateAction,
  activeView,
  rootWorkspaceOptions,
  settingsSection,
  onSelectSettingsSection,
  settingsWorkspaceId,
  onSelectSettingsWorkspace,
  skillsWorkspaceId,
  onSelectSkillsWorkspace,
  extensionsWorkspaceId,
  onSelectExtensionsWorkspace,
  onBack,
  onSelectView,
  onTrySkill,
}: SecondarySurfacesProps) {
  const { t } = useTranslation();
  const turnSettingsSaves = useRef<Promise<void>>(Promise.resolve());
  // Rebuilt only when the locale changes, so the nav list keeps a stable identity.
  const navItems = useMemo(() => settingsNavItems(t), [t]);
  const [notificationPermissionStatus, setNotificationPermissionStatus] =
    useState<DesktopNotificationPermissionStatus>("unknown");

  const settingsWorkspace = settingsWorkspaceId
    ? rootWorkspaceOptions.find((workspace) => workspace.id === settingsWorkspaceId)
    : undefined;
  const skillsWorkspace = skillsWorkspaceId
    ? rootWorkspaceOptions.find((workspace) => workspace.id === skillsWorkspaceId)
    : undefined;
  const extensionsWorkspace = extensionsWorkspaceId
    ? rootWorkspaceOptions.find((workspace) => workspace.id === extensionsWorkspaceId)
    : undefined;
  const settingsRuntime = settingsWorkspace
    ? snapshot.runtimeByWorkspace[settingsWorkspace.id]
    : undefined;
  const settingsModelRuntime = getEffectiveModelRuntime(snapshot, settingsWorkspace);
  const skillsRuntime = skillsWorkspace
    ? snapshot.runtimeByWorkspace[skillsWorkspace.id]
    : undefined;
  const extensionsRuntime = extensionsWorkspace
    ? snapshot.runtimeByWorkspace[extensionsWorkspace.id]
    : undefined;
  const extensionsCommandCompatibility = extensionsWorkspace
    ? (snapshot.extensionCommandCompatibilityByWorkspace[extensionsWorkspace.id] ?? [])
    : [];

  useEffect(() => {
    const piApi = window.piApp;
    if (!piApi?.onNotificationPermissionStatusChanged) {
      return;
    }
    return piApi.onNotificationPermissionStatusChanged((status) => {
      setNotificationPermissionStatus(status);
    });
  }, []);

  const refreshNotificationPermissionStatus = useCallback(() => {
    if (!api.getNotificationPermissionStatus) {
      return Promise.resolve("unknown" as DesktopNotificationPermissionStatus);
    }
    return api.getNotificationPermissionStatus().then((status) => {
      setNotificationPermissionStatus(status);
      return status;
    });
  }, [api]);

  useEffect(() => {
    if (activeView !== "settings" || settingsSection !== "notifications") {
      return;
    }
    void refreshNotificationPermissionStatus().catch((error: unknown) => {
      console.error("[renderer] refreshNotificationPermissionStatus failed", error);
    });
  }, [activeView, refreshNotificationPermissionStatus, settingsSection]);

  const handleSetDefaultModel = (provider: string, modelId: string, billing?: BillingType) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: settingsDefaultModelKey(settingsWorkspace.id),
      label: "Saving default model...",
      value: { provider, modelId, billing },
      replacePending: true,
      run: () => api.setDefaultModel(settingsWorkspace.id, provider, modelId, billing),
    }).catch(logUnexpectedActionError);
  };

  const handleSetThinkingLevel = (
    thinkingLevel: RuntimeSnapshot["settings"]["defaultThinkingLevel"],
  ) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: settingsThinkingLevelKey(settingsWorkspace.id),
      label: "Saving reasoning level...",
      value: thinkingLevel,
      replacePending: true,
      run: () => api.setDefaultThinkingLevel(settingsWorkspace.id, thinkingLevel),
    }).catch(logUnexpectedActionError);
  };

  const handleToggleSkillCommands = (enabled: boolean) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: settingsSkillCommandsKey(settingsWorkspace.id),
      label: "Saving skill commands...",
      value: enabled,
      replacePending: true,
      run: () => api.setEnableSkillCommands(settingsWorkspace.id, enabled),
    }).catch(logUnexpectedActionError);
  };

  const handleSetScopedModelPatterns = (
    patterns: readonly string[],
    enabled: readonly string[],
  ) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: settingsModelPatternsKey(settingsWorkspace.id),
      label: "Saving enabled models...",
      value: { patterns, enabled },
      replacePending: true,
      run: () => api.setScopedModelPatterns(settingsWorkspace.id, patterns),
    }).catch(logUnexpectedActionError);
  };

  const handleSetModelSettingsScopeMode = (mode: "app-global" | "per-repo") => {
    void runStateAction({
      key: SETTINGS_MODEL_SCOPE_KEY,
      label: "Saving model scope...",
      value: mode,
      replacePending: true,
      run: () => api.setModelSettingsScopeMode(mode),
    }).catch(logUnexpectedActionError);
  };

  const noWorkspaceOutcome = (): Promise<ActionOutcome> =>
    Promise.resolve({ kind: "failed", error: t("settings.selectWorkspaceFirst") });

  const handleLoginProvider = (providerId: string) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: providerAuthKey(providerId),
      label: "Signing in...",
      run: () => api.loginProvider(settingsWorkspace.id, providerId),
    }).catch(logUnexpectedActionError);
  };

  const handleLogoutProvider = (providerId: string) => {
    if (!settingsWorkspace) {
      return;
    }
    void runStateAction({
      key: providerAuthKey(providerId),
      label: "Signing out...",
      run: () => api.logoutProvider(settingsWorkspace.id, providerId),
    }).catch(logUnexpectedActionError);
  };

  const handleSetProviderApiKey = (providerId: string, apiKey: string) =>
    settingsWorkspace
      ? runStateAction({
          key: providerApiKeyKey(providerId),
          label: "Saving API key...",
          run: () => api.setProviderApiKey(settingsWorkspace.id, providerId, apiKey),
        })
      : noWorkspaceOutcome();

  const handleRemoveProviderApiKey = (providerId: string) =>
    settingsWorkspace
      ? runStateAction({
          key: providerApiKeyKey(providerId),
          label: "Removing API key...",
          run: () => api.removeProviderApiKey(settingsWorkspace.id, providerId),
        })
      : noWorkspaceOutcome();

  const handleSaveCustomProvider = (config: CustomProviderConfig) =>
    settingsWorkspace
      ? runStateAction({
          key: CUSTOM_PROVIDER_SAVE_KEY,
          label: "Saving endpoint...",
          run: () => api.setCustomProvider(settingsWorkspace.id, config),
        })
      : noWorkspaceOutcome();

  const handleDeleteCustomProvider = (providerId: string) =>
    settingsWorkspace
      ? runStateAction({
          key: customProviderDeleteKey(providerId),
          label: "Removing endpoint...",
          run: () => api.deleteCustomProvider(settingsWorkspace.id, providerId),
        })
      : noWorkspaceOutcome();

  const mcpActions: McpSettingsActions = {
    onAddServer: (server) =>
      settingsWorkspace
        ? runStateAction({
            key: mcpAddServerKey(settingsWorkspace.id),
            label: "Adding server...",
            run: () => api.addMcpServer(settingsWorkspace.id, server),
          })
        : noWorkspaceOutcome(),
    onRemoveServer: (name) =>
      settingsWorkspace
        ? runStateAction({
            key: mcpRemoveServerKey(settingsWorkspace.id, name),
            label: "Removing server...",
            run: () => api.removeMcpServer(settingsWorkspace.id, name),
          })
        : noWorkspaceOutcome(),
    onSetServerEnabled: (scope, name, enabled) =>
      settingsWorkspace
        ? runStateAction({
            key: mcpToggleKey(settingsWorkspace.id, scope, name),
            label: enabled ? "Turning server on..." : "Turning server off...",
            value: enabled,
            readBack: true,
            replacePending: true,
            run: () => api.setMcpServerEnabled(settingsWorkspace.id, scope, name, enabled),
          })
        : noWorkspaceOutcome(),
    onSetBundledServerEnabled: (name, enabled) =>
      settingsWorkspace
        ? runStateAction({
            key: mcpToggleKey(settingsWorkspace.id, "bundled", name),
            label: enabled ? "Turning server on..." : "Turning server off...",
            value: enabled,
            readBack: true,
            replacePending: true,
            run: () => api.setBundledMcpServerEnabled(settingsWorkspace.id, name, enabled),
          })
        : noWorkspaceOutcome(),
    onSetCodemodeAlwaysOn: (alwaysOn) =>
      settingsWorkspace
        ? runStateAction({
            key: mcpCodemodeKey(settingsWorkspace.id),
            label: "Saving code mode...",
            value: alwaysOn,
            readBack: true,
            replacePending: true,
            run: () => api.setCodemodeAlwaysOn(settingsWorkspace.id, alwaysOn),
          })
        : noWorkspaceOutcome(),
  };

  const handleToggleSkill = (filePath: string, enabled: boolean) => {
    if (!skillsWorkspace) {
      return;
    }
    void runStateAction({
      key: skillToggleKey(skillsWorkspace.id, filePath),
      label: enabled ? "Turning skill on..." : "Turning skill off...",
      value: enabled,
      replacePending: true,
      run: () => api.setSkillEnabled(skillsWorkspace.id, filePath, enabled),
    }).catch(logUnexpectedActionError);
  };

  const handleOpenSkillFolder = (filePath: string) => {
    if (!skillsWorkspace) {
      return;
    }
    void runAction({
      key: skillOpenFolderKey(skillsWorkspace.id, filePath),
      label: "Opening folder...",
      run: () => api.openSkillInFinder(skillsWorkspace.id, filePath),
    }).catch(logUnexpectedActionError);
  };

  const handleToggleExtension = (filePath: string, enabled: boolean) => {
    if (!extensionsWorkspace) {
      return;
    }
    void runStateAction({
      key: extensionToggleKey(extensionsWorkspace.id, filePath),
      label: enabled ? "Turning extension on..." : "Turning extension off...",
      value: enabled,
      replacePending: true,
      run: () => api.setExtensionEnabled(extensionsWorkspace.id, filePath, enabled),
    }).catch(logUnexpectedActionError);
  };

  const handleOpenExtensionFolder = (filePath: string) => {
    if (!extensionsWorkspace) {
      return;
    }
    void runAction({
      key: extensionOpenFolderKey(extensionsWorkspace.id, filePath),
      label: "Opening folder...",
      run: () => api.openExtensionInFinder(extensionsWorkspace.id, filePath),
    }).catch(logUnexpectedActionError);
  };

  const handleSetThemeMode = (mode: "system" | "light" | "dark") => {
    void runStateAction({
      key: SETTINGS_THEME_MODE_KEY,
      label: "Saving theme...",
      optimistic: (state) => ({ ...state, themeMode: mode }),
      run: () => api.setThemeMode(mode),
    }).catch(logUnexpectedActionError);
  };

  const handleSetThemePresetId = (presetId: DesktopAppState["themePresetId"]) => {
    void runStateAction({
      key: SETTINGS_THEME_PRESET_KEY,
      label: "Saving color preset...",
      optimistic: (state) => ({ ...state, themePresetId: presetId }),
      run: () => api.setThemePresetId(presetId),
    }).catch(logUnexpectedActionError);
  };

  const handleSetEnableTransparency = (enabled: boolean) => {
    void runStateAction({
      key: SETTINGS_TRANSPARENCY_KEY,
      label: "Saving transparency...",
      optimistic: (state) => ({ ...state, enableTransparency: enabled }),
      run: () => api.setEnableTransparency(enabled),
    }).catch(logUnexpectedActionError);
  };

  const handleSetQuickAnswers = (on: boolean) => {
    void runStateAction({
      key: SETTINGS_QUICK_ANSWERS_KEY,
      label: "Saving quick answers...",
      optimistic: (state) => ({ ...state, quickAnswers: on }),
      run: () => api.setQuickAnswers(on),
    }).catch(logUnexpectedActionError);
  };

  const handleSetLeadDecisionDefault = (type: LeadDecisionType, value: LeadDecisionValue) => {
    if (!settingsWorkspace) return;
    void runStateAction({
      key: leadDecisionDefaultKey(settingsWorkspace.id, type),
      label: "Saving lead decision...",
      run: () => api.setLeadDecisionDefault(settingsWorkspace.id, type, value),
    }).catch(logUnexpectedActionError);
  };

  const handleSetPhoneAccessEnabled = (enabled: boolean) => {
    void runStateAction({
      key: SETTINGS_PHONE_ACCESS_KEY,
      label: "Saving phone access...",
      value: enabled,
      replacePending: true,
      run: () => api.setPhoneAccessEnabled(enabled),
    }).catch(logUnexpectedActionError);
  };

  const phoneActions = {
    onSetPhoneAccessEnabled: handleSetPhoneAccessEnabled,
    onSetRemoteRelayUrl: (url: string) =>
      runStateAction({
        key: SETTINGS_REMOTE_RELAY_URL_KEY,
        label: "Saving relay URL...",
        run: () => api.setRemoteRelayUrl(url),
      }),
    onCreatePhonePairing: () =>
      runAction({
        key: PHONE_PAIRING_KEY,
        label: "Making a pairing code...",
        run: () => api.createPhonePairing(),
      }),
    onCancelPhonePairing: (id: string) => {
      void runAction({
        key: phonePairingCancelKey(id),
        label: "Cancelling pairing code...",
        run: () => api.cancelPhonePairing(id),
      }).catch(logUnexpectedActionError);
    },
    onRevokePhone: (key: string) => {
      void runAction({
        key: PHONE_REVOKE_KEY,
        label: "Revoking phone...",
        run: () => api.revokePhone(key),
      }).catch(logUnexpectedActionError);
    },
  };

  const handleSetNotificationPreferences = (
    preferences: Partial<DesktopAppState["notificationPreferences"]>,
  ) => {
    void runStateAction({
      key: notificationPreferenceKey(Object.keys(preferences).join(",")),
      label: "Saving notification setting...",
      optimistic: (state) => ({
        ...state,
        notificationPreferences: { ...state.notificationPreferences, ...preferences },
      }),
      run: () => api.setNotificationPreferences(preferences),
    }).catch(logUnexpectedActionError);
  };

  const handleSetTurnSlotSettings = (settings: Partial<DesktopAppState["turnSlotSettings"]>) => {
    // One save after another: the action key allows a single save at a time, and a second one
    // started meanwhile would be dropped.
    turnSettingsSaves.current = turnSettingsSaves.current.then(() =>
      runStateAction({
        key: TURN_SLOT_SETTINGS_KEY,
        label: "Save agent turn settings",
        run: () => api.setTurnSlotSettings(settings),
      }).then(() => undefined, logUnexpectedActionError),
    );
  };

  const handleSetIntegratedTerminalShell = (shellPath: string) =>
    runStateAction({
      key: SETTINGS_TERMINAL_SHELL_KEY,
      label: "Saving shell...",
      run: () => api.setIntegratedTerminalShell(shellPath),
    });

  const handleRequestNotificationPermission = () => {
    if (!api.requestNotificationPermission) {
      return;
    }
    void runAction({
      key: NOTIFICATION_PERMISSION_REQUEST_KEY,
      label: "Asking macOS...",
      run: () => api.requestNotificationPermission(),
    })
      .then((outcome) => {
        if (outcome.kind === "succeeded") {
          setNotificationPermissionStatus(outcome.value);
        }
      })
      .catch(logUnexpectedActionError);
  };

  const handleOpenSystemNotificationSettings = () => {
    if (!api.openSystemNotificationSettings) {
      return;
    }
    void runAction({
      key: NOTIFICATION_SETTINGS_OPEN_KEY,
      label: "Opening System Settings...",
      run: () => api.openSystemNotificationSettings(),
    }).catch(logUnexpectedActionError);
  };

  const customizeTab = activeView === "settings" ? undefined : activeView;
  const customizeWorkspace = customizeTab === "extensions" ? extensionsWorkspace : skillsWorkspace;
  const workspacePicker = (
    value: WorkspaceRecord | undefined,
    onChange: (workspaceId: string) => void,
  ) =>
    rootWorkspaceOptions.length > 0 ? (
      <SettingsSelect
        label={t("settings.workspace.label")}
        options={rootWorkspaceOptions.map((workspace) => ({
          value: workspace.id,
          label: workspace.name,
        }))}
        value={value?.id}
        onChange={onChange}
      />
    ) : null;

  return (
    <SecondarySurface
      activeNavId={customizeTab ? CUSTOMIZE_SECTION_ID : settingsSection}
      navItems={navItems}
      onBack={onBack}
      onSelectNav={(id) => {
        if (id === CUSTOMIZE_SECTION_ID) {
          if (!customizeTab) onSelectView("skills");
          return;
        }
        const section = SETTINGS_SECTIONS.find((definition) => definition.id === id);
        if (!section) return;
        onSelectSettingsSection(section.id);
        if (customizeTab) onSelectView("settings");
      }}
      testId={customizeTab ? `${customizeTab}-surface` : "settings-surface"}
      title={t("settings.title")}
    >
      {snapshot.workspaceRuntimeStatus ? (
        <div className="runtime-status" role="status" data-testid="runtime-status">
          <span className="runtime-status__text">
            {snapshot.workspaceRuntimeStatus === "restarting"
              ? t("runtime.restarting")
              : t("runtime.starting")}
          </span>
        </div>
      ) : null}
      {customizeTab ? (
        <CustomizePage
          commandCompatibility={extensionsCommandCompatibility}
          extensionsRuntime={extensionsRuntime}
          skillsRuntime={skillsRuntime}
          tab={customizeTab}
          workspace={customizeWorkspace}
          workspacePicker={
            customizeTab === "extensions"
              ? workspacePicker(extensionsWorkspace, onSelectExtensionsWorkspace)
              : workspacePicker(skillsWorkspace, onSelectSkillsWorkspace)
          }
          onOpenExtensionFolder={handleOpenExtensionFolder}
          onOpenSkillFolder={handleOpenSkillFolder}
          onRefresh={() => {
            if (!customizeWorkspace) return;
            void runStateAction({
              key: customizeRefreshKey(customizeWorkspace.id),
              label: "Refreshing...",
              run: () => api.refreshRuntime(customizeWorkspace.id),
            }).catch(logUnexpectedActionError);
          }}
          onSelectTab={onSelectView}
          onToggleExtension={handleToggleExtension}
          onToggleSkill={handleToggleSkill}
          onTryCommand={onTrySkill}
        />
      ) : (
        <SettingsView
          workspace={settingsWorkspace}
          runtime={
            // Providers reads the default model to flag its provider, so it needs the same
            // effective model settings as the Models page.
            settingsSection === "models" || settingsSection === "providers"
              ? settingsModelRuntime
              : settingsRuntime
          }
          platform={api.platform}
          headerAccessory={
            settingsSection === "providers" ||
            settingsSection === "mcp" ||
            settingsSection === "lead-decisions" ||
            (settingsSection === "models" && snapshot.modelSettingsScopeMode === "per-repo")
              ? workspacePicker(settingsWorkspace, onSelectSettingsWorkspace)
              : undefined
          }
          section={settingsSection}
          notificationPreferences={snapshot.notificationPreferences}
          turnSlotSettings={snapshot.turnSlotSettings}
          onSetTurnSlotSettings={handleSetTurnSlotSettings}
          notificationPermissionStatus={notificationPermissionStatus}
          modelSettingsScopeMode={snapshot.modelSettingsScopeMode}
          integratedTerminalShell={snapshot.integratedTerminalShell}
          worktreeTotals={snapshot.worktreeTotals}
          themeMode={snapshot.themeMode}
          themePresetId={snapshot.themePresetId}
          enableTransparency={snapshot.enableTransparency}
          quickAnswers={snapshot.quickAnswers}
          leadDecisions={snapshot.leadDecisions}
          onSetLeadDecisionDefault={handleSetLeadDecisionDefault}
          onLoginProvider={handleLoginProvider}
          onSelectSection={onSelectSettingsSection}
          onLogoutProvider={handleLogoutProvider}
          onSetProviderApiKey={handleSetProviderApiKey}
          onRemoveProviderApiKey={handleRemoveProviderApiKey}
          onSaveCustomProvider={handleSaveCustomProvider}
          onDeleteCustomProvider={handleDeleteCustomProvider}
          onSetModelSettingsScopeMode={handleSetModelSettingsScopeMode}
          onSetDefaultModel={handleSetDefaultModel}
          onSetNotificationPreferences={handleSetNotificationPreferences}
          onSetIntegratedTerminalShell={handleSetIntegratedTerminalShell}
          phoneAccess={snapshot.phoneAccess}
          phoneActions={phoneActions}
          onRequestNotificationPermission={handleRequestNotificationPermission}
          onOpenSystemNotificationSettings={handleOpenSystemNotificationSettings}
          onSetScopedModelPatterns={handleSetScopedModelPatterns}
          onSetThemeMode={handleSetThemeMode}
          onSetThemePresetId={handleSetThemePresetId}
          onSetThinkingLevel={handleSetThinkingLevel}
          onToggleSkillCommands={handleToggleSkillCommands}
          mcpActions={mcpActions}
          onSetEnableTransparency={handleSetEnableTransparency}
          onSetQuickAnswers={handleSetQuickAnswers}
        />
      )}
    </SecondarySurface>
  );
}
