import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PhoneRecord } from "../../../../crates/pi-remote-node/generated/pi-remote-node";
import { writeFileAtomic } from "@pi-gui/catalogs/node/atomic-write";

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

function isCanonicalBase64Url(value: unknown, bytes: number): boolean {
  if (typeof value !== "string") return false;
  const decoded = Buffer.from(value, "base64url");
  return decoded.length === bytes && decoded.toString("base64url") === value;
}

function decodeRegistry(value: unknown): Record<string, unknown> {
  const invalid = () => new Error("remote-phones.json has an invalid registry");
  if (!isPlainObject(value)) throw invalid();
  for (const list of [value.known, value.revoked]) {
    if (!Array.isArray(list) || !list.every((item) => isCanonicalBase64Url(item, 32))) {
      throw invalid();
    }
  }
  if (
    !Array.isArray(value.pairings) ||
    !value.pairings.every(
      (pairing) =>
        isPlainObject(pairing) &&
        isCanonicalBase64Url(pairing.secret, 16) &&
        isCount(pairing.expires_at_ms),
    )
  ) {
    throw invalid();
  }
  return value;
}

function decodeRecord(value: unknown, field: string): PhoneRecord {
  if (
    !isPlainObject(value) ||
    typeof value.key !== "string" ||
    !PHONE_KEY.test(value.key) ||
    !(
      value.name === undefined ||
      (typeof value.name === "string" && [...value.name].length <= NAME_MAX)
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
  return {
    version: 1,
    saved: {
      registry: decodeRegistry(saved.registry),
      ...(saved.phone === undefined ? {} : { phone: decodeRecord(saved.phone, "phone") }),
      ...(saved.awaiting === undefined
        ? {}
        : { awaiting: decodeRecord(saved.awaiting, "awaiting phone") }),
    },
  };
}

/** The saved phones, or undefined when there is no file. Throws when the file cannot be read or checked. The backup is never used. */
export async function readRemotePhones(userDataDir: string): Promise<RemotePhonesFile | undefined> {
  let text: string;
  try {
    text = await readFile(remotePhonesPath(userDataDir), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  return decodeRemotePhonesFile(JSON.parse(text) as unknown);
}

export async function writeRemotePhones(
  userDataDir: string,
  file: RemotePhonesFile,
): Promise<void> {
  // Throws when the existing file does not read or check, so it is never overwritten.
  await readRemotePhones(userDataDir);
  await writeFileAtomic(
    remotePhonesPath(userDataDir),
    `${JSON.stringify(decodeRemotePhonesFile(file))}\n`,
  );
}
