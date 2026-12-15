import { join } from "node:path";
import type { PhoneRecord } from "../../../../crates/pi-remote-node/generated/pi-remote-node";
import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";

/** The bridge's saved phones: its device registry, the paired phone and the phone awaiting confirmation. */
export interface RemotePhonesFile {
  readonly version: 1;
  readonly saved: {
    readonly registry: Record<string, unknown>;
    readonly phone?: PhoneRecord;
    readonly awaiting?: PhoneRecord;
  };
}

const PHONE_KEY = /^[A-Za-z0-9_-]{43}$/;
const NAME_MAX = 64;

export function remotePhonesPath(userDataDir: string): string {
  return join(userDataDir, "remote-phones.json");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function decodeRecord(value: unknown, field: string): PhoneRecord {
  if (
    !isPlainObject(value) ||
    typeof value.key !== "string" ||
    !PHONE_KEY.test(value.key) ||
    !(
      value.name === undefined ||
      (typeof value.name === "string" && value.name.length <= NAME_MAX)
    ) ||
    !isCount(value.paired_at_ms) ||
    !isCount(value.last_seen_ms)
  ) {
    throw new Error(`remote-phones.json has an invalid ${field}`);
  }
  return value as unknown as PhoneRecord;
}

export function decodeRemotePhonesFile(value: unknown): RemotePhonesFile {
  if (!isPlainObject(value) || value.version !== 1 || !isPlainObject(value.saved)) {
    throw new Error("remote-phones.json does not hold version 1 saved phones");
  }
  const saved = value.saved;
  if (!isPlainObject(saved.registry)) {
    throw new Error("remote-phones.json has no registry");
  }
  return {
    version: 1,
    saved: {
      registry: saved.registry,
      ...(saved.phone === undefined ? {} : { phone: decodeRecord(saved.phone, "phone") }),
      ...(saved.awaiting === undefined
        ? {}
        : { awaiting: decodeRecord(saved.awaiting, "awaiting phone") }),
    },
  };
}

/** The saved phones, or undefined when none were saved. Throws when neither the file nor its backup is usable. */
export async function readRemotePhones(userDataDir: string): Promise<RemotePhonesFile | undefined> {
  const result = await readJsonWithBackup(remotePhonesPath(userDataDir));
  if (result.corrupted && !result.recovered) {
    throw new Error("remote-phones.json cannot be read");
  }
  return result.value === undefined ? undefined : decodeRemotePhonesFile(result.value);
}

export async function writeRemotePhones(
  userDataDir: string,
  file: RemotePhonesFile,
): Promise<void> {
  await writeFileAtomicQueued(
    remotePhonesPath(userDataDir),
    `${JSON.stringify(file)}\n`,
    decodeRemotePhonesFile,
  );
}
