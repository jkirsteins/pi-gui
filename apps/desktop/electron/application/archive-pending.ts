/** In-memory marks for threads that wait for their lead's run to end before they are archived. */
export class ArchivePendingMarks {
  private readonly entries = new Map<
    string,
    { threads: Set<string>; sawRunning: boolean; requested: boolean }
  >();

  /** Adds or widens the lead's mark. An existing mark keeps its `sawRunning` and `requested`. */
  announce(leadKey: string, threadKeys: readonly string[], running: boolean): void {
    const entry = this.entries.get(leadKey);
    if (!entry) {
      this.entries.set(leadKey, {
        threads: new Set(threadKeys),
        sawRunning: running,
        requested: false,
      });
      return;
    }
    for (const key of threadKeys) entry.threads.add(key);
    entry.sawRunning = entry.sawRunning || running;
  }

  noteRequested(leadKey: string): void {
    const entry = this.entries.get(leadKey);
    if (entry) entry.requested = true;
  }

  /** Running sets `sawRunning`. Any other status drops the mark when `sawRunning && !requested`. */
  noteStatus(leadKey: string, status: string): void {
    const entry = this.entries.get(leadKey);
    if (!entry) return;
    if (status === "running") entry.sawRunning = true;
    else if (entry.sawRunning && !entry.requested) this.entries.delete(leadKey);
  }

  clear(leadKey: string): void {
    this.entries.delete(leadKey);
  }

  has(leadKey: string): boolean {
    return this.entries.has(leadKey);
  }

  isMarked(threadKey: string): boolean {
    for (const entry of this.entries.values()) if (entry.threads.has(threadKey)) return true;
    return false;
  }

  get size(): number {
    return this.entries.size;
  }
}
