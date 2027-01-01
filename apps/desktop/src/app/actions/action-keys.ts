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
export const threadPauseKey = (workspaceId: string, sessionId: string) =>
  `thread-pause:${workspaceId}:${sessionId}`;
export const PAUSE_ALL_KEY = "thread-pause-all";
export const RESUME_ALL_KEY = "thread-resume-all";
/** The actions a sidebar row reports. The header's pause chip reports the pause itself. */
export const threadRowActionKeys = (workspaceId: string, sessionId: string): readonly string[] => [
  ...threadActionKeys(workspaceId, sessionId),
  threadPauseKey(workspaceId, sessionId),
];
export const mergeQueueLeaveKey = (workspaceId: string, sessionId: string) =>
  `merge-queue-leave:${workspaceId}:${sessionId}`;
export const mergeLaneResumeKey = (laneId: string) => `merge-lane-resume:${laneId}`;

export const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed";
export const THREAD_GROUPING_KEY = "thread-grouping";
export const PICK_WORKSPACE_KEY = "pick-workspace";
export const DESIGN_APPROVAL_ORIGIN = "design-approval";
export const SIDEBAR_REORDER_KEY = "sidebar-reorder";
export const forkThreadKey = (workspaceId: string, sessionId: string) =>
  `fork-thread:${workspaceId}:${sessionId}`;
export const newThreadRefineKey = (workspaceId: string) => `new-thread-refine:${workspaceId}`;
export const newThreadStartKey = (generation: number) => `new-thread-start:${generation}`;

export const workspaceRenameKey = (workspaceId: string) => `workspace-rename:${workspaceId}`;
export const workspaceRemoveKey = (workspaceId: string) => `workspace-remove:${workspaceId}`;
export const workspaceIconKey = (workspaceId: string) => `workspace-icon:${workspaceId}`;
export const worktreeRemoveKey = (worktreeId: string) => `worktree-remove:${worktreeId}`;

export const workspaceActionKeys = (
  workspaceId: string,
  worktreeId?: string,
): readonly string[] => [
  workspaceRenameKey(workspaceId),
  workspaceRemoveKey(workspaceId),
  workspaceIconKey(workspaceId),
  ...(worktreeId ? [worktreeRemoveKey(worktreeId)] : []),
];

export const threadStartKey = (startId: string) => `thread-start:${startId}`;
export const scriptRunKey = (runId: string) => `script-run:${runId}`;
export const projectScriptKey = (workspaceId: string, scriptId: string) =>
  `project-script:${workspaceId}:${scriptId}`;

export const ACTIVE_VIEW_KEY = "active-view";
export const workspaceCollapseKey = (workspaceId: string) => `workspace-collapse:${workspaceId}`;

export const composerSendKey = (workspaceId: string, sessionId: string) =>
  `composer-send:${workspaceId}:${sessionId}`;
export const composerEditFailedKey = (workspaceId: string, sessionId: string, messageId: string) =>
  `composer-edit-failed:${workspaceId}:${sessionId}:${messageId}`;
export const composerStopKey = (workspaceId: string, sessionId: string) =>
  `composer-stop:${workspaceId}:${sessionId}`;
export const composerClearAnsweredDraftKey = (workspaceId: string, sessionId: string) =>
  `composer-clear-answered-draft:${workspaceId}:${sessionId}`;
export const composerPickAttachmentsKey = (workspaceId: string, sessionId: string) =>
  `composer-pick-attachments:${workspaceId}:${sessionId}`;
export const composerAddAttachmentsKey = (workspaceId: string, sessionId: string) =>
  `composer-add-attachments:${workspaceId}:${sessionId}`;
export const composerRemoveAttachmentKey = (
  workspaceId: string,
  sessionId: string,
  attachmentId: string,
) => `composer-remove-attachment:${workspaceId}:${sessionId}:${attachmentId}`;

export const queuedMessageEditKey = (workspaceId: string, sessionId: string, messageId: string) =>
  `queued-edit:${workspaceId}:${sessionId}:${messageId}`;
export const queuedMessageDeleteKey = (workspaceId: string, sessionId: string, messageId: string) =>
  `queued-delete:${workspaceId}:${sessionId}:${messageId}`;
export const queuedMessageSteerKey = (workspaceId: string, sessionId: string, messageId: string) =>
  `queued-steer:${workspaceId}:${sessionId}:${messageId}`;
export const queuedEditCancelKey = (workspaceId: string, sessionId: string) =>
  `queued-edit-cancel:${workspaceId}:${sessionId}`;

export const queuedMessageActionKeys = (
  workspaceId: string,
  sessionId: string,
  messageId: string,
): readonly string[] => [
  queuedMessageEditKey(workspaceId, sessionId, messageId),
  queuedMessageDeleteKey(workspaceId, sessionId, messageId),
  queuedMessageSteerKey(workspaceId, sessionId, messageId),
];

export const sessionModelKey = (workspaceId: string, sessionId: string) =>
  `session-model:${workspaceId}:${sessionId}`;
export const sessionThinkingKey = (workspaceId: string, sessionId: string) =>
  `session-thinking:${workspaceId}:${sessionId}`;
export const threadComposerScope = (workspaceId: string, sessionId: string) =>
  `${workspaceId}:${sessionId}`;
export const newThreadComposerScope = (workspaceId: string) => `new-thread:${workspaceId}`;
export const composerAuthKey = (scope: string) => `composer-auth:${scope}`;
export const mentionExtensionKey = (scope: string) => `mention-extension:${scope}`;

export const scheduledTaskStatusKey = (taskId: string) => `scheduled-task-status:${taskId}`;
export const scheduledTaskDeleteKey = (taskId: string) => `scheduled-task-delete:${taskId}`;
export const scheduledTaskSaveKey = (taskId: string | undefined) =>
  taskId === undefined ? "scheduled-task-create" : `scheduled-task-save:${taskId}`;
export const SCHEDULED_TASK_INTERVIEW_KEY = "scheduled-task-interview";

export const hostUiResponseKey = (workspaceId: string, sessionId: string, requestId: string) =>
  `host-ui-response:${workspaceId}:${sessionId}:${requestId}`;

export const quickAnswerKey = (workspaceId: string, sessionId: string) =>
  `quick-answer:${workspaceId}:${sessionId}`;

// Settings, Skills and Extensions
export const SETTINGS_THEME_MODE_KEY = "settings-theme-mode";
export const SETTINGS_THEME_PRESET_KEY = "settings-theme-preset";
export const SETTINGS_TRANSPARENCY_KEY = "settings-transparency";
export const SETTINGS_QUICK_ANSWERS_KEY = "settings-quick-answers";
export const MODEL_SETUP_KEY = "model-setup";
export const leadDecisionDefaultKey = (workspaceId: string, type: string) =>
  `lead-decision-default:${workspaceId}:${type}`;
export const threadLeadDecisionKey = (workspaceId: string, sessionId: string, type: string) =>
  `thread-lead-decision:${workspaceId}:${sessionId}:${type}`;
export const notificationPreferenceKey = (field: string) =>
  `settings-notification-preference:${field}`;
export const NOTIFICATION_PERMISSION_REQUEST_KEY = "notification-permission-request";
export const NOTIFICATION_SETTINGS_OPEN_KEY = "notification-settings-open";
export const SETTINGS_MODEL_SCOPE_KEY = "settings-model-scope";
export const SETTINGS_TERMINAL_SHELL_KEY = "settings-terminal-shell";
export const SETTINGS_PHONE_ACCESS_KEY = "settings-phone-access";
export const SETTINGS_REMOTE_RELAY_URL_KEY = "settings-remote-relay-url";
export const PHONE_PAIRING_KEY = "phone-pairing";
export const PHONE_REVOKE_KEY = "phone-revoke";
export const PHONE_CONFIRM_KEY = "phone-confirm";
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
export const phonePairingCancelKey = (id: string) => `phone-pairing-cancel:${id}`;
export const mcpCancelSignInKey = (workspaceId: string, name: string) =>
  `mcp-cancel-sign-in:${workspaceId}:${name}`;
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
