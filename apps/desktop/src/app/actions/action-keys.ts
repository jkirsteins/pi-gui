export const threadRenameKey = (workspaceId: string, sessionId: string) =>
  `thread-rename:${workspaceId}:${sessionId}`;
export const threadPinKey = (workspaceId: string, sessionId: string) =>
  `thread-pin:${workspaceId}:${sessionId}`;
export const threadArchiveKey = (workspaceId: string, sessionId: string) =>
  `thread-archive:${workspaceId}:${sessionId}`;
export const threadReadKey = (workspaceId: string, sessionId: string) =>
  `thread-read:${workspaceId}:${sessionId}`;

export const threadActionKeys = (workspaceId: string, sessionId: string): readonly string[] => [
  threadRenameKey(workspaceId, sessionId),
  threadPinKey(workspaceId, sessionId),
  threadArchiveKey(workspaceId, sessionId),
  threadReadKey(workspaceId, sessionId),
];

export const turnResumeKey = (workspaceId: string, sessionId: string) =>
  `turn-resume:${workspaceId}:${sessionId}`;
export const TURN_SLOT_SETTINGS_KEY = "turn-slot-settings";

export const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed";
export const THREAD_GROUPING_KEY = "thread-grouping";
export const PICK_WORKSPACE_KEY = "pick-workspace";
export const newThreadStartKey = (generation: number) => `new-thread-start:${generation}`;

export const workspaceRenameKey = (workspaceId: string) => `workspace-rename:${workspaceId}`;
export const workspaceRemoveKey = (workspaceId: string) => `workspace-remove:${workspaceId}`;
export const workspaceIconKey = (workspaceId: string) => `workspace-icon:${workspaceId}`;
export const worktreeCreateKey = (workspaceId: string) => `worktree-create:${workspaceId}`;
export const worktreeRemoveKey = (worktreeId: string) => `worktree-remove:${worktreeId}`;

export const workspaceActionKeys = (
  workspaceId: string,
  worktreeId?: string,
): readonly string[] => [
  workspaceRenameKey(workspaceId),
  workspaceRemoveKey(workspaceId),
  workspaceIconKey(workspaceId),
  worktreeCreateKey(workspaceId),
  ...(worktreeId ? [worktreeRemoveKey(worktreeId)] : []),
];

export const scriptRunKey = (runId: string) => `script-run:${runId}`;
export const projectScriptKey = (workspaceId: string, scriptId: string) =>
  `project-script:${workspaceId}:${scriptId}`;

export const ACTIVE_VIEW_KEY = "active-view";

// Settings, Skills and Extensions
export const SETTINGS_THEME_MODE_KEY = "settings-theme-mode";
export const SETTINGS_THEME_PRESET_KEY = "settings-theme-preset";
export const SETTINGS_TRANSPARENCY_KEY = "settings-transparency";
export const notificationPreferenceKey = (field: string) =>
  `settings-notification-preference:${field}`;
export const NOTIFICATION_PERMISSION_REQUEST_KEY = "notification-permission-request";
export const NOTIFICATION_SETTINGS_OPEN_KEY = "notification-settings-open";
export const SETTINGS_MODEL_SCOPE_KEY = "settings-model-scope";
export const SETTINGS_TERMINAL_SHELL_KEY = "settings-terminal-shell";
export const settingsSkillCommandsKey = (workspaceId: string) =>
  `settings-skill-commands:${workspaceId}`;
export const settingsDefaultModelKey = (workspaceId: string) =>
  `settings-default-model:${workspaceId}`;
export const settingsThinkingLevelKey = (workspaceId: string) =>
  `settings-thinking-level:${workspaceId}`;
export const settingsModelPatternsKey = (workspaceId: string) =>
  `settings-model-patterns:${workspaceId}`;
export const providerAuthKey = (providerId: string) => `provider-auth:${providerId}`;
export const providerApiKeyKey = (providerId: string) => `provider-api-key:${providerId}`;
export const CUSTOM_PROVIDER_SAVE_KEY = "custom-provider-save";
export const customProviderDeleteKey = (providerId: string) =>
  `custom-provider-delete:${providerId}`;
export const customProviderProbeKey = (dialogId: number) => `custom-provider-probe:${dialogId}`;
export const mcpAddServerKey = (workspaceId: string) => `mcp-add-server:${workspaceId}`;
export const mcpRemoveServerKey = (workspaceId: string, name: string) =>
  `mcp-remove-server:${workspaceId}:${name}`;
export const mcpToggleKey = (workspaceId: string, scope: string, name: string) =>
  `mcp-toggle:${workspaceId}:${scope}:${name}`;
export const mcpCodemodeKey = (workspaceId: string) => `mcp-codemode:${workspaceId}`;
export const mcpSignInKey = (workspaceId: string, scope: string, name: string) =>
  `mcp-sign-in:${workspaceId}:${scope}:${name}`;
export const mcpCancelSignInKey = (workspaceId: string, scope: string, name: string) =>
  `mcp-cancel-sign-in:${workspaceId}:${scope}:${name}`;
export const skillToggleKey = (workspaceId: string, filePath: string) =>
  `skill-toggle:${workspaceId}:${filePath}`;
export const skillOpenFolderKey = (workspaceId: string, filePath: string) =>
  `skill-open-folder:${workspaceId}:${filePath}`;
export const extensionToggleKey = (workspaceId: string, path: string) =>
  `extension-toggle:${workspaceId}:${path}`;
export const extensionOpenFolderKey = (workspaceId: string, path: string) =>
  `extension-open-folder:${workspaceId}:${path}`;
export const customizeRefreshKey = (workspaceId: string) => `customize-refresh:${workspaceId}`;
export const mcpCheckAgainKey = (workspaceId: string) => `mcp-check-again:${workspaceId}`;
export const CLAUDE_CODE_CHECK_KEY = "claude-code-check";
