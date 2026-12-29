import type {
  SessionCatalogSnapshot,
  WorkspaceCatalogSnapshot,
  WorkspaceId,
} from "@pi-gui/catalogs";
import type {
  NavigateSessionTreeOptions,
  NavigateSessionTreeResult,
  SessionQueuedMessage,
  SessionTreeSnapshot,
} from "@pi-gui/session-driver/types";
import type {
  CreateSessionOptions,
  ForkSessionOptions,
  ForkSessionResult,
  HostUiResponse,
  QuestionRecordWrite,
  SessionDriver,
  SessionEventListener,
  SessionModelSelection,
  SessionConfig,
  SessionModelPickOptions,
  SessionRef,
  SessionSnapshot,
  SendMessageOptions,
  SessionMessageInput,
  Unsubscribe,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import type { ProviderApiKeyLookup } from "./billing-credentials.js";
import {
  SessionSupervisor,
  type PiSdkDriverOptions,
  type SyncWorkspaceResult,
} from "./session-supervisor.js";
import { RuntimeSupervisor, type RuntimeSupervisorOptions } from "./runtime-supervisor.js";
import { createRuntimeDependencies } from "./runtime-deps.js";
import { generateThreadTitle, type GenerateThreadTitleOptions } from "./thread-title-generator.js";
import { pickWorkspaceIcon, type PickWorkspaceIconOptions } from "./workspace-icon-picker.js";

export interface PiSdkDriverConfig extends PiSdkDriverOptions, RuntimeSupervisorOptions {}

export class PiSdkDriver implements SessionDriver {
  private readonly supervisor: SessionSupervisor;
  private readonly agentDir: string;
  private readonly keyDeps: { readonly providerApiKey?: ProviderApiKeyLookup };
  private readonly generateThreadTitleOverride:
    | ((
        workspace: WorkspaceRef,
        options: GenerateThreadTitleOptions,
      ) => Promise<string | null | undefined>)
    | undefined;
  private readonly pickWorkspaceIconOverride:
    | ((
        workspace: WorkspaceRef,
        options: PickWorkspaceIconOptions,
      ) => Promise<string | null | undefined>)
    | undefined;
  readonly runtimeSupervisor: RuntimeSupervisor;

  constructor(options: PiSdkDriverConfig = {}) {
    const deps = createRuntimeDependencies(options);
    this.agentDir = deps.agentDir;
    this.keyDeps = options.providerApiKey ? { providerApiKey: options.providerApiKey } : {};
    this.generateThreadTitleOverride = options.generateThreadTitleOverride;
    this.pickWorkspaceIconOverride = options.pickWorkspaceIconOverride;

    this.supervisor = new SessionSupervisor({ ...options, agentDir: deps.agentDir });
    this.runtimeSupervisor = new RuntimeSupervisor({ ...options, ...deps });
  }

  createSession(workspace: WorkspaceRef, options?: CreateSessionOptions): Promise<SessionSnapshot> {
    return this.supervisor.createSession(workspace, options);
  }

  validateForkSession(sourceRef: SessionRef, options: ForkSessionOptions): Promise<void> {
    return this.supervisor.validateForkSession(sourceRef, options);
  }

  forkSession(sourceRef: SessionRef, options: ForkSessionOptions): Promise<ForkSessionResult> {
    return this.supervisor.forkSession(sourceRef, options);
  }

  openSession(sessionRef: SessionRef): Promise<SessionSnapshot> {
    return this.supervisor.openSession(sessionRef);
  }

  archiveSession(sessionRef: SessionRef): Promise<void> {
    return this.supervisor.archiveSession(sessionRef);
  }

  archiveSessionIfIdle(sessionRef: SessionRef): Promise<void> {
    return this.supervisor.archiveSessionIfIdle(sessionRef);
  }

  unarchiveSession(sessionRef: SessionRef): Promise<void> {
    return this.supervisor.unarchiveSession(sessionRef);
  }

  sendUserMessage(
    sessionRef: SessionRef,
    input: SessionMessageInput,
    options?: SendMessageOptions,
  ): Promise<void> {
    return this.supervisor.sendUserMessage(sessionRef, input, options);
  }

  replaceQueuedMessages(
    sessionRef: SessionRef,
    messages: readonly SessionQueuedMessage[],
    options?: { readonly restoresArchived?: boolean; readonly editedMessageId?: string },
  ): Promise<void> {
    return this.supervisor.replaceQueuedMessages(sessionRef, messages, options);
  }

  cancelCurrentRun(
    sessionRef: SessionRef,
    options?: { readonly keepQueue?: boolean },
  ): Promise<void> {
    return this.supervisor.cancelCurrentRun(sessionRef, options);
  }

  /** Ends the active run after its current step; see SessionSupervisor.requestPause. */
  requestPause(sessionRef: SessionRef): Promise<void> {
    return this.supervisor.requestPause(sessionRef);
  }

  /** Continues a paused run with a saved note; see SessionSupervisor.resumeAfterPause. */
  resumeAfterPause(
    sessionRef: SessionRef,
    note: { readonly customType: string; readonly text: string },
  ): Promise<void> {
    return this.supervisor.resumeAfterPause(sessionRef, note);
  }

  /** A note shown in the thread's transcript and read by its model, starting no turn. */
  appendThreadNote(
    sessionRef: SessionRef,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<void> {
    return this.supervisor.appendThreadNote(sessionRef, note);
  }

  /** `appendThreadNote` once per id; true when the thread's session has the note. */
  appendThreadNoteOnce(
    sessionRef: SessionRef,
    id: string,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<boolean> {
    return this.supervisor.appendThreadNoteOnce(sessionRef, id, note);
  }

  /** One half of a question's record written into a thread that did not ask it. */
  appendQuestionRecord(sessionRef: SessionRef, write: QuestionRecordWrite): Promise<void> {
    return this.supervisor.appendQuestionRecord(sessionRef, write);
  }

  /** Thread messages kept out of sight until the thread's next run. */
  holdThreadMessagesForNextRun(
    sessionRef: SessionRef,
    messages: readonly SessionQueuedMessage[],
  ): Promise<void> {
    return this.supervisor.holdThreadMessagesForNextRun(sessionRef, messages);
  }

  setSessionModel(
    sessionRef: SessionRef,
    selection: SessionModelSelection,
    options?: SessionModelPickOptions,
  ): Promise<SessionConfig> {
    return this.supervisor.setSessionModel(sessionRef, selection, options);
  }

  setSessionThinkingLevel(
    sessionRef: SessionRef,
    thinkingLevel: string | undefined,
  ): Promise<string> {
    return this.supervisor.setSessionThinkingLevel(sessionRef, thinkingLevel);
  }

  renameSession(
    sessionRef: SessionRef,
    title: string,
    options?: { readonly overPlaceholders?: readonly string[] },
  ): Promise<void> {
    return this.supervisor.renameSession(sessionRef, title, options);
  }

  compactSession(sessionRef: SessionRef, customInstructions?: string): Promise<void> {
    return this.supervisor.compactSession(sessionRef, customInstructions);
  }

  reloadSession(sessionRef: SessionRef): Promise<void> {
    return this.supervisor.reloadSession(sessionRef);
  }

  /** Reloads now, or when the running turn or compaction ends. */
  reloadSessionWhenIdle(sessionRef: SessionRef): Promise<"reloaded" | "deferred"> {
    return this.supervisor.reloadSessionWhenIdle(sessionRef);
  }

  getSessionTree(sessionRef: SessionRef): Promise<SessionTreeSnapshot> {
    return this.supervisor.getSessionTree(sessionRef);
  }

  navigateSessionTree(
    sessionRef: SessionRef,
    targetId: string,
    options?: NavigateSessionTreeOptions,
  ): Promise<NavigateSessionTreeResult> {
    return this.supervisor.navigateSessionTree(sessionRef, targetId, options);
  }

  getSessionCommands(sessionRef: SessionRef) {
    return this.supervisor.getSessionCommands(sessionRef);
  }

  respondToHostUiRequest(sessionRef: SessionRef, response: HostUiResponse): Promise<void> {
    return this.supervisor.respondToHostUiRequest(sessionRef, response);
  }

  /** Shows marked questions again from their records; see SessionSupervisor.restoreQuestions. */
  restoreQuestions(
    sessionRef: SessionRef,
    requestIds: readonly string[],
  ): Promise<readonly string[]> {
    return this.supervisor.restoreQuestions(sessionRef, requestIds);
  }

  subscribe(sessionRef: SessionRef, listener: SessionEventListener): Unsubscribe {
    return this.supervisor.subscribe(sessionRef, listener);
  }

  closeSession(sessionRef: SessionRef): Promise<void> {
    return this.supervisor.closeSession(sessionRef);
  }

  closeAllSessions(): Promise<void> {
    return this.supervisor.closeAllSessions();
  }

  listWorkspaces(): Promise<WorkspaceCatalogSnapshot> {
    return this.supervisor.listWorkspaces();
  }

  listSessions(workspaceId?: WorkspaceId): Promise<SessionCatalogSnapshot> {
    return this.supervisor.listSessions(workspaceId);
  }

  syncWorkspace(path: string, displayName?: string): Promise<SyncWorkspaceResult> {
    return this.supervisor.syncWorkspace(path, displayName);
  }

  getSessionFilePath(sessionRef: SessionRef): Promise<string | undefined> {
    return this.supervisor.getSessionFilePath(sessionRef);
  }

  renameWorkspace(workspaceId: WorkspaceId, displayName: string) {
    return this.supervisor.renameWorkspace(workspaceId, displayName);
  }

  async removeWorkspace(workspaceId: WorkspaceId): Promise<void> {
    await this.supervisor.removeWorkspace(workspaceId);
    this.runtimeSupervisor.removeWorkspace(workspaceId);
  }

  hasUserMessage(sessionRef: SessionRef, messageId: string) {
    return this.supervisor.hasUserMessage(sessionRef, messageId);
  }

  getTranscript(sessionRef: SessionRef) {
    return this.supervisor.getTranscript(sessionRef);
  }

  getSessionSchemaInfo(sessionRef: SessionRef) {
    return this.supervisor.getSessionSchemaInfo(sessionRef);
  }

  generateThreadTitle(
    workspace: WorkspaceRef,
    options: GenerateThreadTitleOptions,
  ): Promise<string | null> {
    if (this.generateThreadTitleOverride) {
      return Promise.resolve(this.generateThreadTitleOverride(workspace, options)).then(
        (override) =>
          override !== undefined
            ? override
            : generateThreadTitle(workspace, options, {
                agentDir: this.agentDir,
                ...this.keyDeps,
              }),
      );
    }
    return generateThreadTitle(workspace, options, {
      agentDir: this.agentDir,
      ...this.keyDeps,
    });
  }

  async pickWorkspaceIcon(
    workspace: WorkspaceRef,
    options: PickWorkspaceIconOptions,
  ): Promise<string | null> {
    const override = await this.pickWorkspaceIconOverride?.(workspace, options);
    if (override !== undefined) {
      return override;
    }
    return pickWorkspaceIcon(workspace, options, { agentDir: this.agentDir, ...this.keyDeps });
  }
}

export function createPiSdkDriver(options?: PiSdkDriverConfig): PiSdkDriver {
  return new PiSdkDriver(options);
}
