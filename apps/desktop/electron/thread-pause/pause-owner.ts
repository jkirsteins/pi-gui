import { sessionKey } from "@pi-gui/session-driver";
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

/** What the owner needs from the app; the app store wires these. */
export interface ThreadPauseHost {
  topology(): PauseTopology;
  /** Every thread that has a run active. */
  runningThreads(): readonly ThreadRef[];
  isRunning(ref: ThreadRef): boolean;
  queueOf(ref: ThreadRef): readonly QueuedComposerMessage[];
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
  stopping: boolean;
  resuming: boolean;
  readonly threads: Map<string, ListedThread>;
}

export interface ThreadPauseView {
  readonly state: "pausing" | "paused";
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
    for (const [key, error] of loaded.queueErrors) {
      if (members.has(key)) queueErrors.set(key, error);
      else drop(key);
    }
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

  /** The thread's pause display, or undefined when it has none. */
  viewOf(ref: ThreadRef): ThreadPauseView | undefined {
    const tree = this.treeOf(ref);
    if (!tree) return undefined;
    const isRoot = sessionKey(tree.root) === sessionKey(ref);
    if (!isRoot && !tree.threads.has(sessionKey(ref))) return undefined;
    // The top-level thread is pausing while any thread of its tree runs; another thread is
    // paused as soon as its own run has ended.
    const running = isRoot ? this.isTreeRunning(tree) : this.host.isRunning(ref);
    const state = running ? "pausing" : "paused";
    return isRoot ? { state } : { state, root: tree.root };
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
      for (const ref of [tree.root, ...[...tree.threads.values()].map((entry) => entry.ref)]) {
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

  async pause(root: ThreadRef): Promise<void> {
    this.store.assertWritable();
    const topology = this.host.topology();
    if (!isTopLevel(topology, root)) {
      throw new Error("Only a top-level thread can be paused.");
    }
    if (this.trees.has(sessionKey(root))) return;
    const tree: PausedTree = {
      root: { workspaceId: root.workspaceId, sessionId: root.sessionId },
      pausedAt: new Date().toISOString(),
      stopping: false,
      resuming: false,
      threads: new Map(),
    };
    const running = pauseTreeOf(topology, root).filter((ref) => this.host.isRunning(ref));
    for (const ref of running) tree.threads.set(sessionKey(ref), { ref, cut: true });
    this.trees.set(sessionKey(root), tree);
    // The requests go out before anything is awaited, so a slow save cannot delay the pause.
    const asking = Promise.all(running.map((ref) => this.requestPause(ref)));
    await this.saveTrees();
    await this.saveQueues(tree);
    this.host.changed();
    await asking;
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
    this.requestPause(ref).catch(() => undefined);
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
  resume(root: ThreadRef): Promise<void> {
    const run = this.resumeInProgress.catch(() => undefined).then(() => this.resumeNow(root));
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
    await this.store.flush();
  }

  private async resumeNow(root: ThreadRef): Promise<void> {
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
    const resumed: ThreadRef[] = [];
    for (const listed of tree.threads.values()) {
      try {
        await this.host.resumeAfterPause(listed.ref, listed.cut ? CUT_NOTE : RESUMED_NOTE);
        resumed.push(listed.ref);
      } catch (error) {
        firstError ??= error;
      }
    }
    if (firstError === undefined) {
      for (const ref of threads) {
        this.unhanded.delete(sessionKey(ref));
        await this.store.writeQueue(sessionKey(ref), []).catch((error: unknown) => {
          console.warn("[thread-pause] removing a saved queue failed", error);
        });
      }
      this.trees.delete(sessionKey(root));
    } else {
      // Keep the tree and every queue file. The threads that did resume stop after their first
      // step, so the tree is paused again and the failed ones can be resumed next time.
      tree.resuming = false;
      for (const ref of resumed) {
        const listed = tree.threads.get(sessionKey(ref));
        if (listed) listed.cut = true;
        await this.requestPause(ref);
      }
    }
    await this.saveTrees();
    this.host.changed();
    if (firstError !== undefined) throw firstError;
  }

  /** The thread's queue changed: a pausing or paused tree saves it at once. */
  queueChanged(ref: ThreadRef, messages: readonly QueuedComposerMessage[]): void {
    if (!this.treeOf(ref)) return;
    if (this.unhanded.has(sessionKey(ref)) && messages.length === 0) return;
    if (this.skipUnreadableQueue(ref)) return;
    this.store.writeQueue(sessionKey(ref), messages).catch((error: unknown) => {
      console.warn("[thread-pause] saving a queue failed", error);
    });
  }

  /** The thread holds a saved queue the driver does not have; an empty snapshot is not the queue. */
  holdsSavedQueue(ref: ThreadRef): boolean {
    return this.unhanded.has(sessionKey(ref)) && this.treeOf(ref) !== undefined;
  }

  /** The thread's session was opened and its queue given to the driver. */
  queueHandedOver(ref: ThreadRef): void {
    this.unhanded.delete(sessionKey(ref));
  }

  /** A queue file that could not be read is never overwritten. */
  private skipUnreadableQueue(ref: ThreadRef): boolean {
    const key = sessionKey(ref);
    if (!this.queueErrors.has(key)) return false;
    console.warn(`[thread-pause] not saving the queue of ${key}: its saved file could not be read`);
    return true;
  }

  private async saveQueues(tree: PausedTree): Promise<void> {
    for (const ref of this.threadsOf(tree)) {
      const queue = this.host.queueOf(ref);
      if (queue.length === 0 || this.skipUnreadableQueue(ref)) continue;
      await this.store.writeQueue(sessionKey(ref), queue).catch((error: unknown) => {
        console.warn("[thread-pause] saving a queue failed", error);
      });
    }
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
      threads: [...tree.threads.values()].map((listed) => ({
        workspaceId: listed.ref.workspaceId,
        sessionId: listed.ref.sessionId,
        cut: listed.cut,
      })),
    }));
  }

  private saveTrees(): Promise<void> {
    return this.store.saveTrees(this.serialize()).catch((error: unknown) => {
      console.warn("[thread-pause] saving the paused trees failed", error);
    });
  }
}
