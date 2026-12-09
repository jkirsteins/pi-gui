import type { AppView, ComposerDraftSyncSource } from "../../contracts/desktop-state";

/** Options accepted by the application state projector. */
export interface RefreshStateOptions {
  readonly selectedWorkspaceId?: string;
  readonly selectedSessionId?: string;
  /** Select no thread, instead of falling back to the workspace's first open one. */
  readonly selectNoSession?: boolean;
  readonly composerDraft?: string;
  readonly composerDraftSyncSource?: ComposerDraftSyncSource;
  readonly clearLastError?: boolean;
  readonly refreshWorktrees?: boolean;
  readonly activeView?: AppView;
  readonly markSelectedSessionViewed?: boolean;
  readonly hydrateSelectedSession?: boolean;
  readonly emitState?: boolean;
  readonly persistState?: boolean;
  readonly publishSelectedTranscript?: boolean;
  /** False at launch: runtime snapshots need the workspace runtime, which the window never waits for. */
  readonly loadRuntimes?: boolean;
  /** After the startup scan: select this thread when, as this refresh runs, none is selected. */
  readonly startupSelection?: { readonly workspaceId?: string; readonly sessionId?: string };
}
