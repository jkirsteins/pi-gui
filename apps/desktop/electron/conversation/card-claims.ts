import type { QuestionRecordOutcome } from "@pi-gui/session-driver";

export type CardAnswerer = "desktop" | "phone";

export interface CardClaim {
  readonly by: CardAnswerer;
  readonly outcome: QuestionRecordOutcome;
  done: boolean;
}

const MAX_FINISHED = 100;

/** Lets only the first answer to a question card act. Keys are `<session key>:<request id>`. */
export class CardClaims {
  private readonly claims = new Map<string, CardClaim>();

  /** Undefined when the claim was taken now; else the claim that holds or decided the card. */
  take(key: string, claim: Omit<CardClaim, "done">): CardClaim | undefined {
    const held = this.claims.get(key);
    if (held) return held;
    this.claims.set(key, { ...claim, done: false });
    return undefined;
  }

  /** The answer left the card open: the next answer may act. */
  release(key: string): void {
    if (this.claims.get(key)?.done === false) this.claims.delete(key);
  }

  /** The card closed. The claim stays, so a later answer can name the winner. */
  finish(key: string): void {
    const claim = this.claims.get(key);
    if (!claim) return;
    claim.done = true;
    this.claims.delete(key);
    this.claims.set(key, claim);
    const finished = [...this.claims].filter(([, entry]) => entry.done);
    for (const [oldKey] of finished.slice(0, Math.max(0, finished.length - MAX_FINISHED))) {
      this.claims.delete(oldKey);
    }
  }

  decided(key: string): CardClaim | undefined {
    return this.claims.get(key);
  }
}

export function lostMessage(claim: CardClaim | undefined): string {
  if (!claim) return "This card is already closed.";
  const place = claim.by === "desktop" ? "the desktop" : "the phone";
  if (claim.outcome.type === "picked") return `Answered on ${place}: ${claim.outcome.option}`;
  return claim.outcome.type === "replied"
    ? `Answered on ${place} in text.`
    : `Closed on ${place} without an answer.`;
}
