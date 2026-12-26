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
    let reserved: { start: Promise<void>; release: () => void } | undefined;
    const waiters: (() => void)[] = [];
    const wake = () => {
      for (const waiter of waiters.splice(0)) waiter();
    };
    // Holds the queue exactly when the action is active and no slow step is open.
    const sync = () => {
      if (!active) {
        if (holding) {
          holding = false;
          slot.release();
        }
        wake();
        return;
      }
      if (pauses > 0 && holding) {
        holding = false;
        hooks?.onPause();
        slot.release();
        return;
      }
      if (pauses === 0 && !holding && !reserved) {
        const mine = this.takeSlot();
        reserved = mine;
        mine.start
          .then(() => {
            reserved = undefined;
            if (active && pauses === 0) {
              slot = mine;
              holding = true;
              hooks?.onResume();
              wake();
            } else {
              mine.release();
              sync();
            }
          })
          .catch(() => undefined);
      }
    };
    const lease: ActionQueueLease = {
      get active() {
        return active;
      },
      pause: () => {
        pauses += 1;
        sync();
      },
      resume: async () => {
        pauses -= 1;
        sync();
        if (holding || !active) return;
        await new Promise<void>((resolve) => waiters.push(resolve));
      },
    };
    try {
      return await runWithLease(lease, action);
    } finally {
      active = false;
      sync();
    }
  }
}
