export interface ComposerSendStamp {
  readonly page: string;
  readonly order: number;
}

export function expectOptionalComposerSendStamp(raw: unknown): ComposerSendStamp | undefined {
  if (raw === undefined) return undefined;
  const value = raw as { page?: unknown; order?: unknown };
  if (
    typeof raw !== "object" ||
    raw === null ||
    typeof value.page !== "string" ||
    value.page.length === 0 ||
    typeof value.order !== "number" ||
    !Number.isSafeInteger(value.order) ||
    value.order < 1
  ) {
    throw new TypeError("Invalid composer send stamp");
  }
  return { page: value.page, order: value.order };
}

export class ComposerSendOrder {
  private readonly bySender = new WeakMap<
    object,
    { page: string; lastSend: Map<string, number> }
  >();

  noteSend(sender: object, stamp: ComposerSendStamp | undefined, sessionKey: string): void {
    if (!stamp) return;
    let entry = this.bySender.get(sender);
    if (!entry || entry.page !== stamp.page) {
      entry = { page: stamp.page, lastSend: new Map() };
      this.bySender.set(sender, entry);
    }
    entry.lastSend.set(sessionKey, Math.max(entry.lastSend.get(sessionKey) ?? 0, stamp.order));
  }

  sentBeforeSend(
    sender: object,
    stamp: ComposerSendStamp | undefined,
    sessionKey: string,
  ): boolean {
    if (!stamp) return false;
    const entry = this.bySender.get(sender);
    if (!entry || entry.page !== stamp.page) return false;
    return stamp.order < (entry.lastSend.get(sessionKey) ?? 0);
  }
}
