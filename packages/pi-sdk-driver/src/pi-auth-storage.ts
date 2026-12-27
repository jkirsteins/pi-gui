import type { CredentialStore } from "@earendil-works/pi-ai";

interface PiAuthStorageModule {
  AuthStorage: { create(authPath: string): CredentialStore };
  FileAuthStorageBackend: new (authPath: string) => {
    withLockAsync<T>(
      fn: (current: string | undefined) => Promise<{ result: T; next?: string }>,
    ): Promise<T>;
  };
}

let loaded: Promise<PiAuthStorageModule> | undefined;

/** pi does not export its auth.json store, so load it next to pi's entry file. */
function loadModule(): Promise<PiAuthStorageModule> {
  loaded ??= import(
    new URL("./core/auth-storage.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
  ) as Promise<PiAuthStorageModule>;
  return loaded;
}

/** pi's auth.json store. */
export async function createPiAuthStorage(authPath: string): Promise<CredentialStore> {
  return (await loadModule()).AuthStorage.create(authPath);
}

/** Deletes an auth.json entry under pi's file lock, only when `matches` accepts its current value. */
export async function deleteAuthEntryIf(
  authPath: string,
  providerId: string,
  matches: (entry: unknown) => boolean,
): Promise<boolean> {
  const { FileAuthStorageBackend } = await loadModule();
  return new FileAuthStorageBackend(authPath).withLockAsync(async (content) => {
    const text = content?.replace(/^\uFEFF/, "");
    const data = (text ? JSON.parse(text) : {}) as Record<string, unknown>;
    if (!matches(data[providerId])) return { result: false };
    delete data[providerId];
    return { result: true, next: JSON.stringify(data, null, 2) };
  });
}
