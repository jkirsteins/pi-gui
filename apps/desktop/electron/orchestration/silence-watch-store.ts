import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";
import type { SilenceRecord } from "./silence-watch";

const VERSION = 1;

function decode(value: unknown): { readonly records: readonly SilenceRecord[] } {
  const file = value as { version?: unknown; records?: unknown } | null;
  if (file?.version !== VERSION || !Array.isArray(file.records)) {
    throw new Error("Invalid silence-watch.json; original data was retained.");
  }
  return { records: file.records as SilenceRecord[] };
}

export async function readSilenceFile(filePath: string): Promise<readonly SilenceRecord[]> {
  const result = await readJsonWithBackup(filePath);
  if (result.value === undefined && !result.corrupted) return [];
  if (result.corrupted && !result.recovered) {
    throw new Error(`Invalid silence watch at ${filePath}; original data was retained.`);
  }
  return decode(result.value).records;
}

export async function writeSilenceFile(
  filePath: string,
  records: readonly SilenceRecord[],
): Promise<void> {
  const payload = { version: VERSION, records };
  await writeFileAtomicQueued(filePath, `${JSON.stringify(payload, null, 2)}\n`, decode);
}
