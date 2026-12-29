import type {
  SessionCatalogSnapshot,
  SessionFileCatalogStorage,
  WorkspaceCatalogSnapshot,
  WorkspaceId,
} from "@pi-gui/catalogs";
import type {
  GenerateThreadTitleOptions,
  PickWorkspaceIconOptions,
  PiSdkDriver,
  RuntimeSupervisor,
  SyncWorkspaceResult,
} from "@pi-gui/pi-sdk-driver";
import {
  RUNTIME_SUPERVISOR_METHODS,
  runtimeSupervisorMethod,
  type RuntimeSupervisorMethod,
} from "@pi-gui/pi-sdk-driver/process";
import type {
  CreateSessionOptions,
  ForkSessionOptions,
  ForkSessionResult,
  HostUiResponse,
  NavigateSessionTreeOptions,
  NavigateSessionTreeResult,
  QuestionRecordWrite,
  SessionEventListener,
  SessionModelSelection,
  SessionConfig,
  SessionModelPickOptions,
  SendMessageOptions,
  SessionMessageInput,
  SessionQueuedMessage,
  SessionRef,
  SessionSnapshot,
  SessionTreeSnapshot,
  Unsubscribe,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import type { RuntimeCommandRecord } from "@pi-gui/session-driver/runtime-types";
import type { RuntimeRouter } from "./runtime-families";

/** The workspace runtime's methods, as main calls them: every result arrives asynchronously. */
export type AsyncRuntimeSupervisor = {
  [K in RuntimeSupervisorMethod]: (
    ...args: Parameters<RuntimeSupervisor[K]>
  ) => Promise<Awaited<ReturnType<RuntimeSupervisor[K]>>>;
};

export interface RuntimeDriverOptions {
  readonly catalog: SessionFileCatalogStorage;
  /** Both run a small model session with no extensions, so they stay in main. */
  readonly generateThreadTitle: (
    workspace: WorkspaceRef,
    options: GenerateThreadTitleOptions,
  ) => Promise<string | null>;
  readonly pickWorkspaceIcon: (
    workspace: WorkspaceRef,
    options: PickWorkspaceIconOptions,
  ) => Promise<string | null>;
}

/**
 * What main uses in place of an in-process driver: the same methods, each sent to the runtime
 * process of the thread's family. Catalog lists and title and icon generation stay in main.
 */
export class RuntimeDriver {
  readonly runtimeSupervisor: AsyncRuntimeSupervisor;

  constructor(
    readonly router: RuntimeRouter,
    private readonly options: RuntimeDriverOptions,
  ) {
    this.runtimeSupervisor = Object.fromEntries(
      RUNTIME_SUPERVISOR_METHODS.map((name) => [
        name,
        (...args: unknown[]) => router.requestWorkspace(runtimeSupervisorMethod(name), args),
      ]),
    ) as unknown as AsyncRuntimeSupervisor;
  }

  private forSession<T>(ref: SessionRef, method: string, ...params: unknown[]): Promise<T> {
    return this.router.request<T>(ref, method, params);
  }

  createSession(
    workspace: WorkspaceRef,
    options?: CreateSessionOptions,
    context?: { readonly parent?: SessionRef },
  ): Promise<SessionSnapshot> {
    return this.router.createSession<SessionSnapshot>(workspace, options, context);
  }

  validateForkSession(sourceRef: SessionRef, options: ForkSessionOptions): Promise<void> {
    return this.forSession(sourceRef, "validateForkSession", sourceRef, options);
  }

  forkSession(sourceRef: SessionRef, options: ForkSessionOptions): Promise<ForkSessionResult> {
    return this.router.forkSession<ForkSessionResult>(sourceRef, options);
  }

  openSession(ref: SessionRef): Promise<SessionSnapshot> {
    return this.forSession(ref, "openSession", ref);
  }

  async archiveSession(ref: SessionRef): Promise<void> {
    await this.forSession(ref, "archiveSession", ref);
    await this.router.archived(ref);
  }

  async archiveSessionIfIdle(ref: SessionRef): Promise<void> {
    await this.forSession(ref, "archiveSessionIfIdle", ref);
    await this.router.archived(ref);
  }

  unarchiveSession(ref: SessionRef): Promise<void> {
    return this.forSession(ref, "unarchiveSession", ref);
  }

  sendUserMessage(
    ref: SessionRef,
    input: SessionMessageInput,
    options?: SendMessageOptions,
  ): Promise<void> {
    return this.forSession(ref, "sendUserMessage", ref, input, options);
  }

  replaceQueuedMessages(
    ref: SessionRef,
    messages: readonly SessionQueuedMessage[],
    options?: { readonly restoresArchived?: boolean; readonly editedMessageId?: string },
  ): Promise<void> {
    return this.forSession(ref, "replaceQueuedMessages", ref, messages, options);
  }

  cancelCurrentRun(ref: SessionRef, options?: { readonly keepQueue?: boolean }): Promise<void> {
    return this.forSession(ref, "cancelCurrentRun", ref, options);
  }

  requestPause(ref: SessionRef): Promise<void> {
    return this.forSession(ref, "requestPause", ref);
  }

  resumeAfterPause(
    ref: SessionRef,
    note: { readonly customType: string; readonly text: string },
  ): Promise<void> {
    return this.forSession(ref, "resumeAfterPause", ref, note);
  }

  appendThreadNote(
    ref: SessionRef,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<void> {
    return this.forSession(ref, "appendThreadNote", ref, note);
  }

  appendThreadNoteOnce(
    ref: SessionRef,
    id: string,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<boolean> {
    return this.forSession(ref, "appendThreadNoteOnce", ref, id, note);
  }

  appendQuestionRecord(ref: SessionRef, write: QuestionRecordWrite): Promise<void> {
    return this.forSession(ref, "appendQuestionRecord", ref, write);
  }

  setSessionModel(
    ref: SessionRef,
    selection: SessionModelSelection,
    options?: SessionModelPickOptions,
  ): Promise<SessionConfig> {
    return this.forSession(ref, "setSessionModel", ref, selection, options);
  }

  setSessionThinkingLevel(ref: SessionRef, thinkingLevel: string | undefined): Promise<string> {
    return this.forSession(ref, "setSessionThinkingLevel", ref, thinkingLevel);
  }

  renameSession(
    ref: SessionRef,
    title: string,
    options?: { readonly overPlaceholders?: readonly string[] },
  ): Promise<void> {
    return this.forSession(ref, "renameSession", ref, title, options);
  }

  compactSession(ref: SessionRef, customInstructions?: string): Promise<void> {
    return this.forSession(ref, "compactSession", ref, customInstructions);
  }

  reloadSession(ref: SessionRef): Promise<void> {
    return this.forSession(ref, "reloadSession", ref);
  }

  reloadSessionWhenIdle(ref: SessionRef): Promise<"reloaded" | "deferred"> {
    return this.forSession(ref, "reloadSessionWhenIdle", ref);
  }

  getSessionTree(ref: SessionRef): Promise<SessionTreeSnapshot> {
    return this.forSession(ref, "getSessionTree", ref);
  }

  navigateSessionTree(
    ref: SessionRef,
    targetId: string,
    options?: NavigateSessionTreeOptions,
  ): Promise<NavigateSessionTreeResult> {
    return this.forSession(ref, "navigateSessionTree", ref, targetId, options);
  }

  getSessionCommands(ref: SessionRef): Promise<readonly RuntimeCommandRecord[]> {
    return this.forSession(ref, "getSessionCommands", ref);
  }

  respondToHostUiRequest(ref: SessionRef, response: HostUiResponse): Promise<void> {
    return this.forSession(ref, "respondToHostUiRequest", ref, response);
  }

  restoreQuestions(ref: SessionRef, requestIds: readonly string[]): Promise<readonly string[]> {
    return this.forSession(ref, "restoreQuestions", ref, requestIds);
  }

  closeSession(ref: SessionRef): Promise<void> {
    return this.forSession(ref, "closeSession", ref);
  }

  hasUserMessage(ref: SessionRef, messageId: string): Promise<boolean> {
    return this.forSession(ref, "hasUserMessage", ref, messageId);
  }

  getTranscript(ref: SessionRef): ReturnType<PiSdkDriver["getTranscript"]> {
    return this.forSession(ref, "getTranscript", ref);
  }

  getSessionSchemaInfo(ref: SessionRef): ReturnType<PiSdkDriver["getSessionSchemaInfo"]> {
    return this.forSession(ref, "getSessionSchemaInfo", ref);
  }

  subscribe(ref: SessionRef, listener: SessionEventListener): Unsubscribe {
    return this.router.subscribe(ref, listener);
  }

  // Answered from main's catalog: no extension code runs for these.
  listWorkspaces(): Promise<WorkspaceCatalogSnapshot> {
    return this.options.catalog.workspaces.listWorkspaces();
  }

  listSessions(workspaceId?: WorkspaceId): Promise<SessionCatalogSnapshot> {
    return this.options.catalog.sessions.listSessions(workspaceId);
  }

  // Workspace-level work, run in the workspace runtime.
  syncWorkspace(path: string, displayName?: string): Promise<SyncWorkspaceResult> {
    return this.router.requestWorkspace("syncWorkspace", [path, displayName]);
  }

  getSessionFilePath(ref: SessionRef): Promise<string | undefined> {
    return this.router.requestWorkspace("getSessionFilePath", [ref]);
  }

  renameWorkspace(
    workspaceId: WorkspaceId,
    displayName: string,
  ): ReturnType<PiSdkDriver["renameWorkspace"]> {
    return this.router.requestWorkspace("renameWorkspace", [workspaceId, displayName]);
  }

  async removeWorkspace(workspaceId: WorkspaceId): Promise<void> {
    await Promise.all(
      this.router
        .openSessionsOf(workspaceId)
        .map((ref) => this.closeSession(ref).catch(() => undefined)),
    );
    await this.router.requestWorkspace("removeWorkspace", [workspaceId]);
  }

  generateThreadTitle(
    workspace: WorkspaceRef,
    options: GenerateThreadTitleOptions,
  ): Promise<string | null> {
    return this.options.generateThreadTitle(workspace, options);
  }

  pickWorkspaceIcon(
    workspace: WorkspaceRef,
    options: PickWorkspaceIconOptions,
  ): Promise<string | null> {
    return this.options.pickWorkspaceIcon(workspace, options);
  }
}
