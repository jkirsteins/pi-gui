import { sessionKey, type SessionQueuedMessage } from "@pi-gui/session-driver";
import type { QueuedComposerMessage } from "../../contracts/desktop-state";
import {
  isTopLevel,
  pauseRootOf,
  pauseTreeOf,
  type PauseTopology,
  type ThreadRef,
} from "./pause-tree";
import type { LoadedPauses, SavedPauseTree, ThreadPauseStore } from "./pause-store";

export const RESUMED_NOTE = {
  customType: "pi-gui:pause-resumed",
  text: "Resumed after a pause.",
} as const;
export const CUT_NOTE = {
  customType: "pi-gui:pause-cut",
  text: "Paused: the current step was stopped before it finished.",
} as const;
export const DISK_NOTE = {
  customType: "pi-gui:disk-resumed",
  text: "Resumed after the disk was almost full: the current step was stopped before it finished.",
} as const;

/** What the owner needs from the app; the app store wires these. */
export interface ThreadPauseHost {
  topology(): PauseTopology;
  /** Every thread that has a run active. */
  runningThreads(): readonly ThreadRef[];
  isRunning(ref: ThreadRef): boolean;
  queueOf(ref: ThreadRef): readonly QueuedComposerMessage[];
  /** Thread messages a Stop held in pi for the thread's next run. */
  heldThreadMessagesOf(ref: ThreadRef): readonly SessionQueuedMessage[];
  requestPause(ref: ThreadRef): Promise<void>;
  /** Stop for a pausing thread: closes its open questions and cancels its run, keeping its queue. */
  stopRun(ref: ThreadRef): Promise<void>;
  /** Opens the thread's session, so its saved queue reaches the driver. */
  prepareSession(ref: ThreadRef): Promise<void>;
  resumeAfterPause(ref: ThreadRef, note: { customType: string; text: string }): Promise<void>;
  /** The paused set changed: re-read the turn gate and publish. */
  changed(): void;
}

interface ListedThread {
  readonly ref: ThreadRef;
  cut: boolean;
}

interface PausedTree {
  readonly root: ThreadRef;
  readonly pausedAt: string;
  readonly cause: "user" | "disk";
  stopping: boolean;
  resuming: boolean;
  readonly threads: Map<string, ListedThread>;
}

export interface ThreadPauseView {
  readonly state: "pausing" | "paused";
  readonly cause: "user" | "disk";
  /** The top-level thread, for a thread that is not the root. */
  readonly root?: ThreadRef;
}

/**
 * Owns which top-level trees are pausing or paused, and which of their threads continue on
 * Resume and how. Plain logic over `ThreadPauseHost`; the app store wires it to the driver.
 */
export class ThreadPauseOwner {
  private readonly trees = new Map<string, PausedTree>();
  private queueErrors: ReadonlyMap<string, string> = new Map();
  /** Threads whose saved queue the driver does not hold yet. */
  private readonly unhanded = new Set<string>();
  private resumeInProgress: Promise<unknown> = Promise.resolve();
  private diskCritical = false;
  private treesSaveFailed = false;
  private readonly queueSaveFailed = new Map<string, ThreadRef>();

  constructor(
    private readonly host: ThreadPauseHost,
    private readonly store: ThreadPauseStore,
  ) {}

  /** Loads saved trees; every one of them comes back paused. Returns the saved queues. */
  async load(): Promise<LoadedPauses> {
    const loaded = await this.store.load();
    this.trees.clear();
    for (const saved of loaded.trees) {
      this.trees.set(sessionKey(saved.root), {
        root: saved.root,
        pausedAt: saved.pausedAt,
        cause: saved.cause ?? "user",
        stopping: false,
        resuming: false,
        threads: new Map(
          saved.threads.map((thread) => [
            sessionKey(thread),
            {
              ref: { workspaceId: thread.workspaceId, sessionId: thread.sessionId },
              cut: thread.cut,
            },
          ]),
        ),
      });
    }
    const members = new Set<string>();
    for (const tree of this.trees.values()) {
      for (const ref of this.threadsOf(tree)) members.add(sessionKey(ref));
    }
    const queues = new Map<
      string,
      typeof loaded.queues extends ReadonlyMap<string, infer V> ? V : never
    >();
    const queueErrors = new Map<string, string>();
    const drop = (key: string) =>
      console.warn(`[thread-pause] ${key} belongs to no saved pause; left alone`);
    for (const [key, messages] of loaded.queues) {
      if (members.has(key)) queues.set(key, messages);
      else drop(key);
    }
    for (const [key, error] of loaded.queueErrors) queueErrors.set(key, error);
    this.queueErrors = queueErrors;
    for (const key of queues.keys()) this.unhanded.add(key);
    return { trees: loaded.trees, queues, queueErrors };
  }

  private treeOf(ref: ThreadRef): PausedTree | undefined {
    if (this.trees.size === 0) return undefined;
    return this.trees.get(sessionKey(pauseRootOf(this.host.topology(), ref)));
  }

  /** The thread is in a pausing or paused tree: nothing starts in it. */
  isPaused(ref: ThreadRef): boolean {
    return this.treeOf(ref) !== undefined;
  }

  private threadsOf(tree: PausedTree): ThreadRef[] {
    const refs = pauseTreeOf(this.host.topology(), tree.root);
    const known = new Set(refs.map((ref) => sessionKey(ref)));
    for (const [key, listed] of tree.threads) {
      if (!known.has(key)) refs.push(listed.ref);
    }
    return refs;
  }

  private isTreeRunning(tree: PausedTree): boolean {
    return this.threadsOf(tree).some((ref) => this.host.isRunning(ref));
  }

  /** The thread's run is one the pause ended or cut off, which Resume continues. */
  isListed(ref: ThreadRef): boolean {
    return this.treeOf(ref)?.threads.has(sessionKey(ref)) ?? false;
  }

  /** The thread's pause display, or undefined when it has none. */
  viewOf(ref: ThreadRef): ThreadPauseView | undefined {
    const tree = this.treeOf(ref);
    if (!tree) return undefined;
    const isRoot = sessionKey(tree.root) === sessionKey(ref);
    // Every thread of the tree has a view. The top-level thread is pausing while any thread of
    // its tree runs; another thread is paused as soon as its own run has ended, or at once.
    const running = isRoot ? this.isTreeRunning(tree) : this.host.isRunning(ref);
    const state = running ? "pausing" : "paused";
    return isRoot ? { state, cause: tree.cause } : { state, cause: tree.cause, root: tree.root };
  }

  /** The top-level threads whose tree runs and is not paused. */
  private pausableRoots(): ThreadRef[] {
    const topology = this.host.topology();
    const roots = new Map<string, ThreadRef>();
    for (const running of this.host.runningThreads()) {
      const root = pauseRootOf(topology, running);
      if (!this.trees.has(sessionKey(root))) roots.set(sessionKey(root), root);
    }
    return [...roots.values()];
  }

  pauseAllAvailable(): boolean {
    return this.pausableRoots().length > 0;
  }

  /** What the window shows, computed once for the whole state. */
  projection(): {
    readonly views: ReadonlyMap<string, ThreadPauseView>;
    readonly pausable: ReadonlySet<string>;
    readonly pausedCount: number;
  } {
    const views = new Map<string, ThreadPauseView>();
    for (const tree of this.trees.values()) {
      for (const ref of this.threadsOf(tree)) {
        const view = this.viewOf(ref);
        if (view) views.set(sessionKey(ref), view);
      }
    }
    return {
      views,
      pausable: new Set(this.pausableRoots().map((root) => sessionKey(root))),
      pausedCount: this.pausedCount(),
    };
  }

  /** Trees that are paused, not still finishing steps. */
  pausedCount(): number {
    return [...this.trees.values()].filter((tree) => !this.isTreeRunning(tree)).length;
  }

  async pause(root: ThreadRef, cause: "user" | "disk" = "user"): Promise<void> {
    this.store.assertWritable();
    const topology = this.host.topology();
    if (!isTopLevel(topology, root)) {
      throw new Error("Only a top-level thread can be paused.");
    }
    if (this.trees.has(sessionKey(root))) return;
    const tree: PausedTree = {
      root: { workspaceId: root.workspaceId, sessionId: root.sessionId },
      pausedAt: new Date().toISOString(),
      cause,
      stopping: false,
      resuming: false,
      threads: new Map(),
    };
    const running = pauseTreeOf(topology, root).filter((ref) => this.host.isRunning(ref));
    for (const ref of running) tree.threads.set(sessionKey(ref), { ref, cut: true });
    this.trees.set(sessionKey(root), tree);
    // Every request and every write starts before anything is awaited, so a quit flush that
    // begins during the setup waits for all of them.
    const asking = Promise.all(running.map((ref) => this.requestPause(ref)));
    const treeSave = this.saveTreesOrThrow();
    // Handled below; this keeps an early failure from counting as unhandled meanwhile.
    treeSave.catch(() => undefined);
    const queueSaves = this.threadsOf(tree).flatMap((ref) => {
      const queue = this.savedQueueOf(ref);
      return queue.length > 0 ? [this.saveQueue(ref, queue)] : [];
    });
    this.host.changed();
    await Promise.all([...queueSaves, asking]);
    try {
      await treeSave;
    } catch (error) {
      throw new Error(`The paused threads could not be saved: ${reason(error)}`);
    }
  }

  /** Pauses every top-level tree that runs and is not paused; returns the trees it paused. */
  async pauseAll(): Promise<ThreadRef[]> {
    const roots = this.pausableRoots();
    await Promise.all(roots.map((root) => this.pause(root)));
    return roots;
  }

  /** A run started: one granted just before a pause is asked to pause at once. */
  runStarted(ref: ThreadRef): void {
    const tree = this.treeOf(ref);
    if (!tree || tree.resuming) return;
    const key = sessionKey(ref);
    if (!tree.threads.has(key)) {
      tree.threads.set(key, { ref, cut: true });
      this.saveTrees().catch(() => undefined);
    }
    if (this.diskCritical && tree.cause === "disk") {
      const listed = tree.threads.get(key);
      if (listed) listed.cut = true;
      this.host.stopRun(ref).catch(() => undefined);
    } else {
      this.requestPause(ref).catch(() => undefined);
    }
  }

  /** A resumed thread of a tree that stays paused: stopped at once while critical, else paused after its step. */
  private async holdResumed(ref: ThreadRef): Promise<void> {
    if (!this.diskCritical) return this.requestPause(ref);
    if (this.host.isRunning(ref)) {
      await this.host.stopRun(ref).catch((error: unknown) => {
        console.warn("[thread-pause] stopping a resumed thread failed", error);
      });
    }
  }

  /** A run ended. `endedByPause` says the pause ended it after its step. */
  runEnded(ref: ThreadRef, outcome: { readonly endedByPause: boolean }): void {
    const tree = this.treeOf(ref);
    const key = sessionKey(ref);
    const listed = tree?.threads.get(key);
    if (!tree || !listed) return;
    if (outcome.endedByPause) listed.cut = false;
    else if (!tree.stopping) tree.threads.delete(key);
    this.saveTrees().catch(() => undefined);
    this.host.changed();
    this.continueDiskTrees();
  }

  /** The disk level is critical: every running tree stops with its queues kept. Else the disk trees continue. */
  async setDiskCritical(critical: boolean): Promise<void> {
    const was = this.diskCritical;
    this.diskCritical = critical;
    if (!critical) {
      this.continueDiskTrees();
      return;
    }
    if (was) return;
    for (const tree of this.trees.values()) if (tree.resuming) tree.stopping = true;
    // pause() adds its tree before it awaits, so the stop does not wait for the steps to end.
    const pausing = this.pausableRoots().map((root) => this.pause(root, "disk"));
    const stopping = [...this.trees.values()]
      .filter((tree) => this.isTreeRunning(tree))
      .map((tree) => this.stopNow(tree.root));
    await Promise.all([...pausing, ...stopping]);
  }

  private continueDiskTrees(): void {
    if (this.diskCritical) return;
    for (const tree of [...this.trees.values()]) {
      if (tree.cause !== "disk" || tree.resuming || this.isTreeRunning(tree)) continue;
      this.resume(tree.root, { automatic: true }).catch((error: unknown) => {
        console.warn("[thread-pause] continuing a disk-paused tree failed", error);
      });
    }
  }

  /** Runtime processes ended: their threads stay in the tree as they were, and need their queue again. */
  processLost(refs: readonly ThreadRef[]): void {
    for (const ref of refs) {
      if (!this.treeOf(ref)) continue;
      const key = sessionKey(ref);
      if (this.host.queueOf(ref).length > 0) this.unhanded.add(key);
    }
    this.host.changed();
  }

  /** Interrupts the current steps of the tree at once; the tree stays resumable. */
  async stopNow(root: ThreadRef): Promise<void> {
    const tree = this.trees.get(sessionKey(root));
    if (!tree) throw new Error("That thread is not paused.");
    tree.stopping = true;
    const running = this.threadsOf(tree).filter((ref) => this.host.isRunning(ref));
    for (const ref of running) {
      const key = sessionKey(ref);
      const listed = tree.threads.get(key);
      if (listed) listed.cut = true;
      else tree.threads.set(key, { ref, cut: true });
    }
    await this.saveTrees();
    await Promise.all(running.map((ref) => this.host.stopRun(ref)));
    this.host.changed();
  }

  /** Continues every thread whose run the pause ended, as the user's start. */
  resume(root: ThreadRef, options: { readonly automatic?: boolean } = {}): Promise<void> {
    const run = this.resumeInProgress
      .catch(() => undefined)
      .then(() => this.resumeNow(root, options));
    this.resumeInProgress = run;
    return run;
  }

  async resumeAll(): Promise<void> {
    let firstError: unknown;
    for (const tree of [...this.trees.values()]) {
      if (this.isTreeRunning(tree)) continue;
      try {
        await this.resume(tree.root);
      } catch (error) {
        firstError ??= error;
      }
    }
    if (firstError) throw firstError;
  }

  /** Resolves when a Resume in progress has finished, and the pause files are written. */
  async flush(): Promise<void> {
    await this.resumeInProgress.catch(() => undefined);
    // A write that failed is tried again, so a quit does not leave the pause unsaved.
    if (this.treesSaveFailed) this.saveTrees().catch(() => undefined);
    for (const [key, ref] of [...this.queueSaveFailed]) {
      if (this.treeOf(ref)) this.saveQueue(ref, this.savedQueueOf(ref)).catch(() => undefined);
      else this.queueSaveFailed.delete(key);
    }
    await this.store.flush();
  }

  private async resumeNow(
    root: ThreadRef,
    options: { readonly automatic?: boolean },
  ): Promise<void> {
    const tree = this.trees.get(sessionKey(root));
    if (!tree) return;
    this.store.assertWritable();
    if (this.isTreeRunning(tree)) throw new Error("The thread is still finishing its step.");
    const threads = this.threadsOf(tree);
    for (const ref of threads) {
      const error = this.queueErrors.get(sessionKey(ref));
      if (error) throw new Error(error);
    }
    tree.resuming = true;
    tree.stopping = false;
    // An automatic continue gives way to a new critical level; the user's Resume does not.
    const gaveWay = () => options.automatic === true && this.diskCritical;
    try {
      for (const ref of threads) {
        if (tree.threads.has(sessionKey(ref)) || this.host.queueOf(ref).length > 0) {
          await this.host.prepareSession(ref);
        }
      }
    } catch (error) {
      tree.resuming = false;
      throw error;
    }
    let firstError: unknown;
    let interrupted = false;
    const resumed: ThreadRef[] = [];
    for (const listed of tree.threads.values()) {
      if (gaveWay() || tree.stopping) {
        interrupted = true;
        break;
      }
      try {
        await this.host.resumeAfterPause(
          listed.ref,
          listed.cut ? (tree.cause === "disk" ? DISK_NOTE : CUT_NOTE) : RESUMED_NOTE,
        );
        resumed.push(listed.ref);
      } catch (error) {
        firstError ??= error;
      }
    }
    if (gaveWay()) interrupted = true;
    if (firstError === undefined && !interrupted && !tree.stopping) {
      const cleared: ThreadRef[] = [];
      for (const ref of threads) {
        this.unhanded.delete(sessionKey(ref));
        await this.store.writeQueue(sessionKey(ref), []).catch((error: unknown) => {
          console.warn("[thread-pause] removing a saved queue failed", error);
        });
        cleared.push(ref);
        if (tree.stopping) break;
      }
      if (tree.stopping) {
        tree.resuming = false;
        for (const ref of cleared) await this.saveQueue(ref, this.savedQueueOf(ref));
      } else {
        this.trees.delete(sessionKey(root));
      }
    } else {
      // Keep the tree and every queue file. The threads that did resume stop after their first
      // step, so the tree is paused again and the failed ones can be resumed next time.
      tree.resuming = false;
      for (const ref of resumed) {
        const listed = tree.threads.get(sessionKey(ref));
        if (listed) listed.cut = true;
        await this.holdResumed(ref);
      }
    }
    await this.saveTrees();
    this.host.changed();
    if (firstError !== undefined) throw firstError;
  }

  /** The thread's queue changed: a pausing or paused tree saves it at once. */
  queueChanged(ref: ThreadRef): void {
    if (!this.treeOf(ref)) return;
    const messages = this.savedQueueOf(ref);
    if (this.unhanded.has(sessionKey(ref)) && this.host.queueOf(ref).length === 0) return;
    this.saveQueue(ref, messages).catch(() => undefined);
  }

  /** What a thread's queue file holds: held thread messages first, then the queue, no id twice. */
  private savedQueueOf(ref: ThreadRef): QueuedComposerMessage[] {
    const saved: QueuedComposerMessage[] = this.host.heldThreadMessagesOf(ref).map((held) => ({
      id: held.id,
      mode: "steer",
      text: held.text,
      attachments: [],
      ...(held.threadMessage ? { threadMessage: held.threadMessage } : {}),
      ...(held.literal ? { literal: true } : {}),
      createdAt: held.createdAt,
      updatedAt: held.updatedAt,
    }));
    const seen = new Set(
      saved.flatMap((entry) => (entry.threadMessage ? [entry.threadMessage.id] : [])),
    );
    for (const entry of this.host.queueOf(ref)) {
      if (entry.threadMessage && seen.has(entry.threadMessage.id)) continue;
      saved.push(entry);
    }
    return saved;
  }

  /** The thread holds a saved queue the driver does not have; an empty snapshot is not the queue. */
  holdsSavedQueue(ref: ThreadRef): boolean {
    return this.unhanded.has(sessionKey(ref)) && this.treeOf(ref) !== undefined;
  }

  /** The thread's session was opened and its queue given to the driver. */
  queueHandedOver(ref: ThreadRef): void {
    this.unhanded.delete(sessionKey(ref));
  }

  private async requestPause(ref: ThreadRef): Promise<void> {
    await this.host.requestPause(ref).catch((error: unknown) => {
      console.warn("[thread-pause] asking a thread to pause failed", error);
    });
  }

  private serialize(): SavedPauseTree[] {
    return [...this.trees.values()].map((tree) => ({
      root: tree.root,
      pausedAt: tree.pausedAt,
      ...(tree.cause === "disk" ? { cause: "disk" as const } : {}),
      threads: [...tree.threads.values()].map((listed) => ({
        workspaceId: listed.ref.workspaceId,
        sessionId: listed.ref.sessionId,
        cut: listed.cut,
      })),
    }));
  }

  private async saveTreesOrThrow(): Promise<void> {
    const saving = this.store.saveTrees(this.serialize());
    try {
      await saving;
      this.treesSaveFailed = false;
    } catch (error) {
      this.treesSaveFailed = true;
      throw error;
    }
  }

  private saveTrees(): Promise<void> {
    return this.saveTreesOrThrow().catch((error: unknown) => {
      console.warn("[thread-pause] saving the paused trees failed", error);
    });
  }

  private saveQueue(ref: ThreadRef, messages: readonly QueuedComposerMessage[]): Promise<void> {
    const key = sessionKey(ref);
    return this.store.writeQueue(key, messages).then(
      () => {
        this.queueSaveFailed.delete(key);
      },
      (error: unknown) => {
        this.queueSaveFailed.set(key, ref);
        console.warn("[thread-pause] saving a queue failed", error);
      },
    );
  }
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
