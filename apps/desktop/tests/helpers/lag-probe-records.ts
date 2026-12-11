import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { LagRecord } from "../../electron/diagnostics/lag-probe-format";

export async function readRecordings(userDataDir: string): Promise<LagRecord[]> {
  const directory = join(userDataDir, "lag-probe");
  if (!existsSync(directory)) return [];
  const names = (await readdir(directory)).filter((name) => name.endsWith(".jsonl")).sort();
  const records: LagRecord[] = [];
  for (const name of names) {
    const text = await readFile(join(directory, name), "utf8");
    for (const line of text.split("\n")) {
      if (line.trim()) records.push(JSON.parse(line) as LagRecord);
    }
  }
  return records;
}
