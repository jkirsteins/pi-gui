import type {
  SessionCatalogEntry,
  SessionCatalogSnapshot,
  SessionRef,
  WorkspaceCatalogEntry,
  WorkspaceCatalogSnapshot,
  WorkspaceId,
  WorktreeCatalogEntry,
  WorktreeCatalogSnapshot,
  WorktreeId,
} from "./types.js";

export interface CatalogStorage {
  workspaces: {
    listWorkspaces(): Promise<WorkspaceCatalogSnapshot>;
    getWorkspace(workspaceId: WorkspaceId): Promise<WorkspaceCatalogEntry | undefined>;
    upsertWorkspace(entry: WorkspaceCatalogEntry): Promise<void>;
    deleteWorkspace(workspaceId: WorkspaceId): Promise<void>;
  };
  sessions: {
    listSessions(workspaceId?: WorkspaceId): Promise<SessionCatalogSnapshot>;
    getSession(sessionRef: SessionRef): Promise<SessionCatalogEntry | undefined>;
    /** Writes the entry; its stoppedReplyId is ignored, the stored one is kept. */
    upsertSession(entry: SessionCatalogEntry): Promise<void>;
    /**
     * The only writer of stoppedReplyId: sets it, or clears it with undefined. It is kept
     * apart from the entry, so it holds before the entry exists and through any entry
     * rewrite; only deleting the session removes it.
     */
    setStoppedReplyId(sessionRef: SessionRef, replyId: string | undefined): Promise<void>;
    /** Marks a question card as open for the thread, or removes the mark. */
    setQuestionOpen(sessionRef: SessionRef, requestId: string, open: boolean): Promise<void>;
    /** Lists the open question marks of known threads and removes the marks of threads the catalog no longer has. */
    listOpenQuestions(): Promise<{ sessionRef: SessionRef; requestIds: string[] }[]>;
    deleteSession(sessionRef: SessionRef): Promise<void>;
  };
  worktrees: {
    listWorktrees(workspaceId?: WorkspaceId): Promise<WorktreeCatalogSnapshot>;
    getWorktree(worktreeId: WorktreeId): Promise<WorktreeCatalogEntry | undefined>;
    upsertWorktree(entry: WorktreeCatalogEntry): Promise<void>;
    deleteWorktree(worktreeId: WorktreeId): Promise<void>;
    replaceWorkspaceWorktrees(
      workspaceId: WorkspaceId,
      entries: readonly WorktreeCatalogEntry[],
    ): Promise<void>;
  };
}

export interface SessionFileCatalogStorage extends CatalogStorage {
  getSessionFile(sessionRef: SessionRef): Promise<string | undefined>;
  setSessionFile(sessionRef: SessionRef, sessionFile: string): Promise<void>;
  deleteSessionFile(sessionRef: SessionRef): Promise<void>;
  /** Replaces the workspace's entries; stoppedReplyId marks are not touched. */
  replaceWorkspaceSessions(
    workspaceId: WorkspaceId,
    entries: readonly SessionCatalogEntry[],
    sessionFiles: Readonly<Record<string, string>>,
  ): Promise<void>;
}
