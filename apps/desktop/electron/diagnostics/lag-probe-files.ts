import {
  appendFileSync,
  mkdirSync,
  openSync,
  readdirSync,
  rmSync,
  writeSync,
  write as writeAsync,
} from "node:fs";
import { join } from "node:path";
import {
  LAG_PROBE_KEEP_RECORDINGS,
  isRecordingFileName,
  recordingFileName,
  recordingsToPrune,
} from "./lag-probe-format";

/** Creates the recording folder and file, deleting the oldest recordings (and only those) beyond the limit. */
export function openRecording(directory: string, pid: number, nowMs: number): string {
  mkdirSync(directory, { recursive: true });
  const name = recordingFileName(nowMs, pid);
  const existing = readdirSync(directory).filter(
    (entry) => isRecordingFileName(entry) && entry !== name,
  );
  for (const stale of recordingsToPrune([...existing, name], LAG_PROBE_KEEP_RECORDINGS)) {
    if (stale !== name) rmSync(join(directory, stale), { force: true });
  }
  const path = join(directory, name);
  appendFileSync(path, "");
  return path;
}

export interface RecordingIo {
  /** Writes `text` at byte `position` of the recording; calls back when done. */
  writeAt(position: number, text: string, done: (error: Error | null) => void): void;
  writeAtSync(position: number, text: string): void;
}

export function fileRecordingIo(path: string): RecordingIo {
  const fd = openSync(path, "r+");
  return {
    writeAt: (position, text, done) =>
      writeAsync(fd, text, position, "utf8", (error) => done(error)),
    writeAtSync: (position, text) => void writeSync(fd, text, position, "utf8"),
  };
}

/**
 * Appends records without blocking. Every batch owns a byte range of the file, so a batch still
 * in flight when the app quits cannot land after the synchronous final write; the final write
 * repeats the in-flight ranges so none is lost.
 */
export class RecordingSink {
  private offset = 0;
  private readonly inFlight = new Map<number, string>();

  constructor(
    private readonly io: RecordingIo,
    private readonly onError: (error: Error) => void = () => undefined,
  ) {}

  write(records: readonly unknown[]): void {
    const text = serialize(records);
    if (text === "") return;
    const position = this.offset;
    this.offset += Buffer.byteLength(text);
    this.inFlight.set(position, text);
    this.io.writeAt(position, text, (error) => {
      this.inFlight.delete(position);
      if (error) this.onError(error);
    });
  }

  writeSync(records: readonly unknown[]): void {
    for (const [position, text] of this.inFlight) this.io.writeAtSync(position, text);
    this.inFlight.clear();
    const text = serialize(records);
    if (text === "") return;
    this.io.writeAtSync(this.offset, text);
    this.offset += Buffer.byteLength(text);
  }
}

const serialize = (records: readonly unknown[]) =>
  records.map((record) => `${JSON.stringify(record)}\n`).join("");
