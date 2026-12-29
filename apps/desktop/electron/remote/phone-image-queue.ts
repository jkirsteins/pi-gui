import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { ImageAnswer } from "./phone-images";

export const PAGE_BURST = 32;
export const PAGES_PER_SECOND = 30;

/**
 * The image answers of one phone. The answers of one image go in the order asked; reading and
 * sending is one at a time, paced so that the relay's budget keeps room for everything else.
 */
export class PhoneImageQueue {
  private readonly preparing = new Map<string, Promise<void>>();
  private readonly answers: ImageAnswer[] = [];
  /** The next answer, read and waiting for its token. */
  private ready: Message | undefined;
  private tokens = PAGE_BURST;
  private filled: number;
  private sending = false;
  private timer: unknown;
  private disposed = false;

  constructor(
    private readonly send: (message: Message) => void,
    private readonly clock: {
      readonly now: () => number;
      readonly setTimer: (callback: () => void, ms: number) => unknown;
      readonly clearTimer: (handle: unknown) => void;
    },
  ) {
    this.filled = clock.now();
  }

  /** `prepare` runs outside the queue, so a slow copy holds up no other image. */
  add(image: string, prepare: () => Promise<ImageAnswer | undefined>): void {
    const next: Promise<void> = (this.preparing.get(image) ?? Promise.resolve())
      .then(prepare)
      .then((answer) => {
        if (answer) this.answers.push(answer);
        this.kick();
      })
      .catch((error: unknown) => console.error("[phone] image failed", error))
      .finally(() => {
        if (this.preparing.get(image) === next) this.preparing.delete(image);
      });
    this.preparing.set(image, next);
  }

  dispose(): void {
    this.disposed = true;
    this.answers.length = 0;
    this.ready = undefined;
    if (this.timer !== undefined) this.clock.clearTimer(this.timer);
  }

  private kick(): void {
    this.drain().catch((error: unknown) => console.error("[phone] image failed", error));
  }

  private async drain(): Promise<void> {
    if (this.sending || this.timer !== undefined || this.disposed) return;
    this.sending = true;
    try {
      while ((this.ready !== undefined || this.answers.length > 0) && !this.disposed) {
        // Read first: a token taken before a slow read would let the bucket refill past it.
        if (this.ready === undefined) {
          const answer = this.answers.shift();
          if (!answer) break;
          try {
            this.ready = await answer();
          } catch (error) {
            console.error("[phone] image failed", error);
          }
          continue;
        }
        const now = this.clock.now();
        this.tokens = Math.min(
          PAGE_BURST,
          this.tokens + ((now - this.filled) * PAGES_PER_SECOND) / 1000,
        );
        this.filled = now;
        if (this.tokens < 1) {
          this.timer = this.clock.setTimer(
            () => {
              this.timer = undefined;
              this.kick();
            },
            Math.ceil(((1 - this.tokens) * 1000) / PAGES_PER_SECOND),
          );
          return;
        }
        this.tokens -= 1;
        const message = this.ready;
        this.ready = undefined;
        this.send(message);
      }
    } finally {
      this.sending = false;
    }
  }
}
