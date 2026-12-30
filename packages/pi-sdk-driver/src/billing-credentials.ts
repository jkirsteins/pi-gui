import type {
  AuthOperationOptions,
  Credential,
  CredentialInfo,
  CredentialStore,
} from "@earendil-works/pi-ai";
import { readStoredCredential } from "@earendil-works/pi-coding-agent";
import type { BillingType } from "@pi-gui/session-driver/billing";

export type { BillingType };

export interface ThreadBilling {
  readonly provider: string;
  readonly billing: BillingType;
  /** Set in the session file while the thread is stopped for its billing. */
  readonly stopped?: string;
}

export const BILLING_PROVIDER_IDS: ReadonlySet<string> = new Set([
  "anthropic",
  "openai",
  "openai-codex",
]);
export const SECURE_API_KEY_PROVIDER_IDS: ReadonlySet<string> = new Set(["anthropic", "openai"]);

export const API_KEY_ENV: Readonly<Record<string, string>> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
};
function envApiKey(providerId: string): string | undefined {
  const name = API_KEY_ENV[providerId];
  return (name && process.env[name]) || undefined;
}

export type ProviderApiKeyLookup = (providerId: string) => string | undefined;

// pi resolves only oauth and api_key, and skips its env lookup when another type is stored.
const NO_CREDENTIAL = { type: "pi-gui-no-credential" } as unknown as Credential;

/** A view over pi's auth.json that gives each billing type only its own credential. */
export function createBillingCredentials(
  file: CredentialStore,
  apiKeyOf: ProviderApiKeyLookup,
  billing: (providerId: string) => BillingType | undefined,
): CredentialStore {
  const savedKey = (providerId: string): Credential | undefined => {
    const key = SECURE_API_KEY_PROVIDER_IDS.has(providerId) ? apiKeyOf(providerId) : undefined;
    return key ? { type: "api_key", key } : undefined;
  };
  // What is stored: the file's sign-in or key and the saved key, never the environment.
  const stored = async (
    providerId: string,
    options?: AuthOperationOptions,
  ): Promise<Credential | undefined> => {
    const entry = await file.read(providerId, options);
    const mode = billing(providerId);
    // "Sign in with ChatGPT" on openai is never a plan: its billing is not proven.
    if (mode === "plan" || mode === "extra_usage") {
      return providerId !== "openai" && entry?.type === "oauth" ? entry : undefined;
    }
    if (mode === undefined && entry?.type === "oauth" && providerId !== "openai") return entry;
    const key = savedKey(providerId);
    if (key) return key;
    return entry?.type === "api_key" && entry.key ? entry : undefined;
  };
  const read = async (
    providerId: string,
    options?: AuthOperationOptions,
  ): Promise<Credential | undefined> => {
    if (!BILLING_PROVIDER_IDS.has(providerId)) return file.read(providerId, options);
    const found = await stored(providerId, options);
    const mode = billing(providerId);
    if (found || mode === undefined) return found;
    const envKey = mode === "api" ? envApiKey(providerId) : undefined;
    return envKey ? { type: "api_key", key: envKey } : NO_CREDENTIAL;
  };
  return {
    read,
    async list(options) {
      const entries = (await file.list(options)).filter(
        (entry) => !BILLING_PROVIDER_IDS.has(entry.providerId),
      );
      const result: CredentialInfo[] = [...entries];
      for (const providerId of BILLING_PROVIDER_IDS) {
        const credential = await stored(providerId, options);
        if (credential) result.push({ providerId, type: credential.type });
      }
      return result;
    },
    modify: (providerId, fn, options) => file.modify(providerId, fn, options),
    delete: (providerId, options) => file.delete(providerId, options),
  };
}

/** `api` for openai, and for anthropic without a plan sign-in, otherwise `plan`. */
export function defaultBilling(providerId: string, authPath: string): BillingType {
  return providerId === "openai" ||
    (providerId === "anthropic" && !hasPlanSignIn(providerId, authPath))
    ? "api"
    : "plan";
}

export function hasPlanSignIn(providerId: string, authPath: string): boolean {
  return readStoredCredential(providerId, authPath)?.type === "oauth";
}

/** Whether an API thread on this provider has a key: saved, in auth.json, or in the environment. */
export function hasApiKey(
  providerId: string,
  authPath: string,
  apiKeyOf: ProviderApiKeyLookup,
): boolean {
  const stored = readStoredCredential(providerId, authPath);
  return Boolean(
    apiKeyOf(providerId) || (stored?.type === "api_key" && stored.key) || envApiKey(providerId),
  );
}
