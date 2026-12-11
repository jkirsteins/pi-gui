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
