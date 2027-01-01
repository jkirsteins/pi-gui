import type { SessionRef } from "@pi-gui/session-driver";

/** How long a thread gets to clean up before its task is archived anyway. */
export const CLOSING_LIMIT_MS = 300_000;

/** Test mode only: a shorter limit, from PI_APP_TEST_CLOSING_LIMIT_MS. */
export function closingLimitMs(): number {
  const value = Number(process.env.PI_APP_TEST_CLOSING_LIMIT_MS);
  return Number.isSafeInteger(value) && value > 0 ? value : CLOSING_LIMIT_MS;
}

/** The message a thread gets before pi-gui archives its task and removes the task's folders. */
export function closingNotice(folders: readonly string[], limitMs: number): string {
  const minutes = Math.max(1, Math.round(limitMs / 60_000));
  return [
    "pi-gui is archiving this task. When this turn ends, it removes the task's folders:",
    ...folders.map((folder) => `- ${folder}`),
    "",
    "Before that, stop or delete what this task started outside those folders and that would otherwise stay on this computer: for example servers and other background processes, simulators or emulators, and containers.",
    "",
    "- Touch a thing only when you can tie it to this task's folders: it runs from one of them, or the project's scripts name it after one of them. Read the project's scripts to see how they name what they start.",
    "- Leave everything else as it is, also when it looks unused or old. Other tasks and the user have their own, and some things are shared by every task.",
    "- Do this yourself in this turn. Start no thread, send no message to another thread and ask no question.",
    "- Do not delete or change files in the task's folders, and do not commit or push. pi-gui removes the folders itself.",
    `- You have about ${minutes} ${minutes === 1 ? "minute" : "minutes"}. After that pi-gui stops this turn and archives anyway.`,
    "",
    "End with a short list: what you stopped or deleted, and what you found and left because you could not tie it to this task. When there was nothing to clean up, say so.",
  ].join("\n");
}

export interface ClosingTurnHost {
  /** The folders pi-gui removes when this thread is archived; none when it owns no task folders. */
  taskFoldersOf(ref: SessionRef): readonly string[];
  /** False when a message to the thread would only wait in its queue. */
  canStartTurn(ref: SessionRef): boolean;
  isRunning(ref: SessionRef): boolean;
  /** Sends the message as pi-gui's own and starts the thread's turn. */
  deliver(ref: SessionRef, text: string): Promise<void>;
  stopRun(ref: SessionRef): Promise<void>;
}

const keyOf = (ref: SessionRef) => `${ref.workspaceId}:${ref.sessionId}`;

/** Gives a thread one turn to clean up after its task, before the task is archived. */
export class ClosingTurns {
  private readonly waiting = new Map<string, { sawRunning: boolean; settle(): void }>();
  /** The threads that got their closing message, with the turn while it is still going. */
  private readonly turns = new Map<string, Promise<void> | "over">();

  constructor(
    private readonly host: ClosingTurnHost,
    private readonly limitMs: number = CLOSING_LIMIT_MS,
    /** How long a thread that still shows as running is waited for before it is skipped. */
    private readonly settleMs: number = 5_000,
  ) {}

  ownsTaskFolders(ref: SessionRef): boolean {
    return this.host.taskFoldersOf(ref).length > 0;
  }

  /** Whether the thread got its closing message and that turn is over. */
  hadTurn(ref: SessionRef): boolean {
    return this.turns.get(keyOf(ref)) === "over";
  }

  /** A thread's run status changed. */
  noteStatus(ref: SessionRef, status: string): void {
    const waiter = this.waiting.get(keyOf(ref));
    if (!waiter) return;
    if (status === "running") waiter.sawRunning = true;
    else if (waiter.sawRunning) waiter.settle();
  }

  /**
   * Starts the closing turn of an idle thread behind the caller. True while the turn is going:
   * the caller archives later. False when the thread gets none or has had it: archive now.
   */
  begin(ref: SessionRef): boolean {
    if (!this.turns.has(keyOf(ref)) && !this.host.isRunning(ref))
      this.run(ref).catch((error: unknown) => console.warn("[closing-turn] failed", error));
    const turn = this.turns.get(keyOf(ref));
    return turn !== undefined && turn !== "over";
  }

  /**
   * Runs the closing turn of a thread and returns when it ends or its time is up. A thread gets
   * one closing turn, whatever asks for it and however often. A thread that owns no task folders,
   * that cannot start a turn, or that keeps running gets none. Never throws: the archive goes on
   * whatever happens here.
   */
  run(ref: SessionRef): Promise<void> {
    const key = keyOf(ref);
    const known = this.turns.get(key);
    if (known) return known === "over" ? Promise.resolve() : known;
    const folders = this.host.taskFoldersOf(ref);
    if (folders.length === 0 || !this.host.canStartTurn(ref)) return Promise.resolve();
    const turn = this.turn(ref, folders).then((sent) => {
      // A thread that got no message can still get its closing turn at a later archive.
      if (sent) this.turns.set(key, "over");
      else this.turns.delete(key);
    });
    this.turns.set(key, turn);
    return turn;
  }

  /** Whether the closing message was sent. */
  private async turn(ref: SessionRef, folders: readonly string[]): Promise<boolean> {
    // A run that was just stopped may still show as running for a moment.
    for (let waited = 0; this.host.isRunning(ref); waited += 100) {
      if (waited >= this.settleMs) return false;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const key = keyOf(ref);
    let timer: NodeJS.Timeout | undefined;
    let grace: NodeJS.Timeout | undefined;
    const ended = new Promise<"ended" | "late">((resolve) => {
      this.waiting.set(key, { sawRunning: false, settle: () => resolve("ended") });
      timer = setTimeout(() => resolve("late"), this.limitMs);
    });
    try {
      // The send can stay open for the whole turn, so the time limit must not wait for it.
      void this.host.deliver(ref, closingNotice(folders, this.limitMs)).then(
        () => {
          // A turn that is over sends no further status. One that has not started gets a moment to.
          const over = () => {
            if (!this.host.isRunning(ref)) this.waiting.get(key)?.settle();
          };
          if (this.waiting.get(key)?.sawRunning) over();
          else grace = setTimeout(over, this.settleMs);
        },
        (error: unknown) => {
          console.warn("[closing-turn] the thread got no closing turn", error);
          this.waiting.get(key)?.settle();
        },
      );
      if ((await ended) === "late") await this.host.stopRun(ref);
    } catch (error) {
      console.warn("[closing-turn] the closing turn could not be stopped", error);
    } finally {
      clearTimeout(timer);
      clearTimeout(grace);
      this.waiting.delete(key);
    }
    return true;
  }
}
