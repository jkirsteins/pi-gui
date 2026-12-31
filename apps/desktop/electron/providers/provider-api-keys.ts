import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { safeStorage } from "electron";
import {
  SECURE_API_KEY_PROVIDER_IDS,
  deleteAuthEntryIf,
  readStoredCredential,
} from "@pi-gui/pi-sdk-driver";
import { writeFileAtomic } from "@pi-gui/catalogs/node/atomic-write";

export interface SecretBox {
  isEncryptionAvailable(): boolean;
  encryptString(text: string): Buffer;
  decryptString(data: Buffer): string;
  getSelectedStorageBackend?(): string;
}

const UNAVAILABLE_MESSAGE = "Secure storage is not available, so the API key was not saved.";

export function providerApiKeysPath(userDataDir: string): string {
  return join(userDataDir, "provider-api-keys");
}

/** The Anthropic and OpenAI API keys, encrypted with the operating system's secure storage. */
export class ProviderApiKeyStore {
  private keys: Record<string, string> = {};
  private writes: Promise<void> = Promise.resolve();

  constructor(
    private readonly userDataDir: string,
    private readonly box: SecretBox = safeStorage,
  ) {}

  /** Reads the file; a missing file means no keys. Throws when the file cannot be used. */
  async load(): Promise<void> {
    let encrypted: Buffer;
    try {
      encrypted = await readFile(providerApiKeysPath(this.userDataDir));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    if (!this.box.isEncryptionAvailable()) {
      throw new Error("Secure storage is not available, so the saved API keys cannot be read.");
    }
    const parsed = JSON.parse(this.box.decryptString(encrypted)) as {
      version?: unknown;
      keys?: Record<string, unknown>;
    };
    if (parsed.version !== 1 || typeof parsed.keys !== "object" || parsed.keys === null) {
      throw new Error("provider-api-keys does not hold a version 1 key file");
    }
    const keys: Record<string, string> = {};
    for (const [providerId, key] of Object.entries(parsed.keys)) {
      if (SECURE_API_KEY_PROVIDER_IDS.has(providerId) && typeof key === "string" && key) {
        keys[providerId] = key;
      }
    }
    this.keys = keys;
  }

  get(providerId: string): string | undefined {
    return this.keys[providerId];
  }

  all(): Readonly<Record<string, string>> {
    return { ...this.keys };
  }

  set(providerId: string, key: string): Promise<void> {
    if (!SECURE_API_KEY_PROVIDER_IDS.has(providerId)) {
      return Promise.reject(
        new Error(`API keys for ${providerId} are not kept in secure storage.`),
      );
    }
    if (!key) return Promise.reject(new Error("API key is required."));
    return this.write((keys) => ({ ...keys, [providerId]: key }));
  }

  delete(providerId: string): Promise<void> {
    return this.write((keys) => {
      const { [providerId]: _removed, ...rest } = keys;
      return rest;
    });
  }

  private write(
    change: (current: Readonly<Record<string, string>>) => Record<string, string>,
  ): Promise<void> {
    const run = this.writes.then(async () => {
      if (!this.canEncrypt()) throw new Error(UNAVAILABLE_MESSAGE);
      const next = change(this.keys);
      const encrypted = this.box.encryptString(JSON.stringify({ version: 1, keys: next }));
      await writeFileAtomic(providerApiKeysPath(this.userDataDir), encrypted);
      this.keys = next;
    });
    this.writes = run.catch(() => undefined);
    return run;
  }

  private canEncrypt(): boolean {
    if (!this.box.isEncryptionAvailable()) return false;
    // basic_text encrypts with a fixed password, which is plain text in effect.
    return !(
      process.platform === "linux" &&
      !process.env.PI_APP_TEST_MODE &&
      this.box.getSelectedStorageBackend?.() === "basic_text"
    );
  }
}

/** Moves literal Anthropic and OpenAI API keys out of pi's auth.json; `!command` and `$VAR` entries stay. */
export async function moveAuthFileApiKeys(
  authPath: string,
  store: ProviderApiKeyStore,
): Promise<void> {
  for (const providerId of SECURE_API_KEY_PROVIDER_IDS) {
    const entry = readStoredCredential(providerId, authPath);
    if (entry?.type !== "api_key") continue;
    const key = entry.key;
    if (typeof key !== "string" || !key || key.startsWith("!") || key.includes("$")) continue;
    try {
      await store.set(providerId, key);
    } catch (error) {
      console.warn(`[provider-api-keys] ${providerId} key stays in auth.json: ${String(error)}`);
      continue;
    }
    await deleteAuthEntryIf(
      authPath,
      providerId,
      (current) =>
        typeof current === "object" &&
        current !== null &&
        (current as { type?: unknown }).type === "api_key" &&
        (current as { key?: unknown }).key === key,
    );
  }
}
