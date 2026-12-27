import type { CredentialStore } from "@earendil-works/pi-ai";

interface PiAuthStorageModule {
  AuthStorage: { create(authPath: string): CredentialStore };
}

let loaded: Promise<PiAuthStorageModule> | undefined;

/** pi's auth.json store. pi does not export it, so load it next to pi's entry file. */
export async function createPiAuthStorage(authPath: string): Promise<CredentialStore> {
  loaded ??= import(
    new URL("./core/auth-storage.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
  ) as Promise<PiAuthStorageModule>;
  return (await loaded).AuthStorage.create(authPath);
}
