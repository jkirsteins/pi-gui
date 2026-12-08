import { appendFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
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
