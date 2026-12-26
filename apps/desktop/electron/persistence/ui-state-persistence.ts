import { join } from "node:path";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import { tagOwnMethods } from "../diagnostics/lag-probe-active";
import {
  readPersistedUiState,
  type LegacyPersistedUiState,
  type PersistedUiState,
} from "./app-store-persistence";
import { OrchestrationChildStore, settleAll } from "./orchestration-child-store";
import { SaveScheduler } from "./save-scheduler";
import { writePersistedUiState } from "./ui-state-file";

/** What one save writes: ui-state.json without children, and each child in its persisted form. */
export interface UiStateSnapshot {
  readonly uiState: PersistedUiState;
  readonly children: readonly OrchestrationChildThread[];
}

const SETTINGS_NOT_SAVED_MESSAGE = "Settings cannot change while saved settings cannot be written.";

/**
 * The only writer of ui-state.json and the child store. Callers ask for a save with
 * `requestSave()` (debounced) or `flushNow()` (waits until the files are durable).
 */
export class UiStatePersistence {
  readonly #uiStateFilePath: string;
  readonly #children: OrchestrationChildStore;
  readonly #snapshot: () => UiStateSnapshot;
  readonly #scheduler: SaveScheduler;
  #readiness: "pending" | "ready" | "blocked" = "pending";
  #scheduledSavesHeld = false;

  constructor(userDataDir: string, snapshot: () => UiStateSnapshot) {
    this.#uiStateFilePath = join(userDataDir, "ui-state.json");
    this.#children = new OrchestrationChildStore(userDataDir);
    this.#snapshot = snapshot;
    this.#scheduler = new SaveScheduler(() => {
      if (this.#scheduledSavesHeld) return;
      void this.flushNow().catch((error: unknown) => {
        console.error("[ui-state] save failed", error);
      });
    });
    tagOwnMethods(this, { flushNow: "ui-state.write" });
  }

  get ready(): boolean {
    return this.#readiness === "ready";
  }

  /** Reads ui-state.json and the child store. Throws on data it cannot use; never writes. */
  async load(): Promise<{
    readonly persisted: LegacyPersistedUiState;
    readonly storedChildren: OrchestrationChildThread[];
  }> {
    const persisted = await readPersistedUiState(this.#uiStateFilePath);
    const storedChildren = await this.#children.load();
    return { persisted, storedChildren };
  }

  /** Startup only: writes the children to their store, and only then ui-state.json without them. */
  async migrateLegacyChildren(): Promise<void> {
    if (this.#readiness !== "pending") throw new Error("ui-state migration runs only at startup");
    const { uiState, children } = this.#snapshot();
    await this.#children.save(children);
    await writePersistedUiState(this.#uiStateFilePath, uiState);
  }

  markReady(): void {
    this.#readiness = "ready";
  }

  block(): void {
    this.#readiness = "blocked";
    this.#scheduler.cancel();
  }

  /** Saves 250 ms after the last request, and at most 1 s after the first request of a burst. */
  requestSave(): void {
    if (this.#readiness === "ready") this.#scheduler.request();
  }

  /**
   * Saves now and resolves when the files are durable. With `uiStateOnly`, writes only
   * ui-state.json, for settings that live only there and roll back when that write fails.
   * It rejects while saving is not ready; the full save returns silently instead.
   * All CPU work runs before the first await, so the lag probe tag measures it.
   */
  async flushNow(options?: { readonly uiStateOnly?: boolean }): Promise<void> {
    if (!options?.uiStateOnly) this.#scheduler.cancel();
    if (this.#readiness !== "ready") {
      if (options?.uiStateOnly) throw new Error(SETTINGS_NOT_SAVED_MESSAGE);
      return;
    }
    const { uiState, children } = this.#snapshot();
    const uiStateWrite = writePersistedUiState(this.#uiStateFilePath, uiState);
    if (options?.uiStateOnly) return uiStateWrite;
    // The child store is always asked: it writes only changed children, and it makes this save
    // wait for (and report) every child write still in flight, which quit relies on.
    await settleAll([uiStateWrite, this.#children.save(children)]);
  }

  holdScheduledSavesForTest(): void {
    this.#scheduledSavesHeld = true;
  }
}
