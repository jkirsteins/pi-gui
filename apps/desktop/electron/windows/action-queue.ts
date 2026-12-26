import { runWithLease, type ActionQueueLease } from "../application/action-queue-lease";

export interface ActionQueueHooks {
  onPause(): void;
  onResume(): void;
}

export class SerializedActionQueue {
  private tail: Promise<void> = Promise.resolve();

  private takeSlot(): { start: Promise<void>; release: () => void } {
    let release!: () => void;
    const done = new Promise<void>((resolve) => {
      release = resolve;
    });
    const start = this.tail;
    this.tail = start.then(
      () => done,
      () => done,
    );
    return { start, release };
  }

  async run<T>(action: () => Promise<T>, hooks?: ActionQueueHooks): Promise<T> {
    let slot = this.takeSlot();
    await slot.start;
    let pauses = 0;
    let active = true;
    let holding = true;
    let resuming: Promise<void> | undefined;
    const lease: ActionQueueLease = {
      get active() {
        return active;
      },
      pause: () => {
        pauses += 1;
        if (pauses === 1 && holding) {
          holding = false;
          hooks?.onPause();
          slot.release();
        }
      },
      resume: async () => {
        pauses -= 1;
        if (pauses !== 0 || !active || holding) return;
        resuming ??= (async () => {
          const mine = this.takeSlot();
          await mine.start;
          resuming = undefined;
          if (!active) {
            mine.release();
            return;
          }
          slot = mine;
          holding = true;
          hooks?.onResume();
        })();
        await resuming;
      },
    };
    try {
      return await runWithLease(lease, action);
    } finally {
      active = false;
      if (holding) {
        slot.release();
      }
    }
  }
}
