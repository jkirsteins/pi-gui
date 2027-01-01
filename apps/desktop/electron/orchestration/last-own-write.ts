import { open, type FileHandle } from "node:fs/promises";

const CHUNK_BYTES = 64 * 1024;

/**
 * When the thread of a session file last wrote itself: the newest assistant or tool result
 * message. Reads from the end; undefined when the file is missing or holds neither.
 */
export async function lastOwnWrite(path: string): Promise<number | undefined> {
  let file: FileHandle;
  try {
    file = await open(path, "r");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    let position = (await file.stat()).size;
    // The pieces of the line that starts before the bytes read so far, in file order.
    let pieces: Buffer[] = [];
    while (position > 0) {
      const length = Math.min(CHUNK_BYTES, position);
      position -= length;
      const chunk = Buffer.alloc(length);
      await file.read(chunk, 0, length, position);
      let end = length;
      for (let index = chunk.lastIndexOf(10); index >= 0; index = chunk.lastIndexOf(10, end - 1)) {
        const found = ownTime(Buffer.concat([chunk.subarray(index + 1, end), ...pieces]));
        if (found !== undefined) return found;
        pieces = [];
        end = index;
        if (end === 0) break;
      }
      pieces.unshift(chunk.subarray(0, end));
    }
    return ownTime(Buffer.concat(pieces));
  } finally {
    await file.close();
  }
}

function ownTime(line: Buffer): number | undefined {
  let entry: { type?: unknown; timestamp?: unknown; message?: { role?: unknown } } | null;
  try {
    entry = JSON.parse(line.toString("utf8")) as typeof entry;
  } catch {
    return undefined;
  }
  const role = entry?.message?.role;
  if (entry?.type !== "message" || (role !== "assistant" && role !== "toolResult"))
    return undefined;
  const time = Date.parse(String(entry.timestamp));
  return Number.isNaN(time) ? undefined : time;
}
