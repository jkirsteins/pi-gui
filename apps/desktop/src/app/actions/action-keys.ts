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
export const workspaceCollapseKey = (workspaceId: string) => `workspace-collapse:${workspaceId}`;

export const composerSendKey = (workspaceId: string, sessionId: string) =>
  `composer-send:${workspaceId}:${sessionId}`;
export const composerStopKey = (workspaceId: string, sessionId: string) =>
  `composer-stop:${workspaceId}:${sessionId}`;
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
