import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { safeStorage } from "electron";
import { writeFileAtomic } from "@pi-gui/catalogs/node/atomic-write";

/** The desktop's keys, unpadded base64url: a Noise private key and an Ed25519 relay seed. */
export interface RemoteIdentity {
  readonly noiseKey: string;
  readonly relayKey: string;
}

export function remoteIdentityPath(userDataDir: string): string {
  return join(userDataDir, "remote-identity");
}

function is32Bytes(value: unknown): value is string {
  return typeof value === "string" && Buffer.from(value, "base64url").length === 32;
}

function decode(encrypted: Buffer): RemoteIdentity {
  const parsed = JSON.parse(safeStorage.decryptString(encrypted)) as Record<string, unknown>;
  if (parsed.version !== 1 || !is32Bytes(parsed.noiseKey) || !is32Bytes(parsed.relayKey)) {
    throw new Error("remote-identity does not hold a version 1 identity");
  }
  return { noiseKey: parsed.noiseKey, relayKey: parsed.relayKey };
}

/** The saved identity, or undefined when none was made yet. Throws when the file cannot be used. */
export async function readRemoteIdentity(userDataDir: string): Promise<RemoteIdentity | undefined> {
  let encrypted: Buffer;
  try {
    encrypted = await readFile(remoteIdentityPath(userDataDir));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("safeStorage is not available, so remote-identity cannot be read");
  }
  return decode(encrypted);
}

/** Loads the identity, making and saving one the first time. Never replaces an unusable file. */
export async function loadOrCreateRemoteIdentity(userDataDir: string): Promise<RemoteIdentity> {
  const existing = await readRemoteIdentity(userDataDir);
  if (existing) return existing;
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("safeStorage is not available, so no remote identity can be made");
  }
  const identity: RemoteIdentity = {
    noiseKey: randomBytes(32).toString("base64url"),
    relayKey: randomBytes(32).toString("base64url"),
  };
  const encrypted = safeStorage.encryptString(JSON.stringify({ version: 1, ...identity }));
  await writeFileAtomic(remoteIdentityPath(userDataDir), encrypted);
  return identity;
}
