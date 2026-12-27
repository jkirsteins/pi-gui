import type {
  AuthOperationOptions,
  Credential,
  CredentialInfo,
  CredentialStore,
} from "@earendil-works/pi-ai";
import { readStoredCredential } from "@earendil-works/pi-coding-agent";

export type BillingType = "plan" | "api";

export interface ThreadBilling {
  readonly provider: string;
  readonly billing: BillingType;
}

export const BILLING_PROVIDER_IDS: ReadonlySet<string> = new Set([
  "anthropic",
  "openai",
  "openai-codex",
]);
export const SECURE_API_KEY_PROVIDER_IDS: ReadonlySet<string> = new Set(["anthropic", "openai"]);

export const PLAN_NAMES: Readonly<Record<string, string>> = {
  anthropic: "Claude Pro/Max",
  openai: "ChatGPT",
  "openai-codex": "ChatGPT Plus/Pro",
};

export type ProviderApiKeyLookup = (providerId: string) => string | undefined;

/** A view over pi's auth.json that gives each billing type only its own credential. */
export function createBillingCredentials(
  file: CredentialStore,
  apiKeyOf: ProviderApiKeyLookup,
  billing: () => BillingType | undefined,
): CredentialStore {
  const read = async (
    providerId: string,
    options?: AuthOperationOptions,
  ): Promise<Credential | undefined> => {
    if (!BILLING_PROVIDER_IDS.has(providerId)) return file.read(providerId, options);
    const stored = await file.read(providerId, options);
    const mode = billing();
    if (mode === "plan") return stored?.type === "oauth" ? stored : undefined;
    if (mode === undefined && stored?.type === "oauth") return stored;
    const key = SECURE_API_KEY_PROVIDER_IDS.has(providerId) ? apiKeyOf(providerId) : undefined;
    if (key) return { type: "api_key", key };
    return stored?.type === "api_key" ? stored : undefined;
  };
  return {
    read,
    async list(options) {
      const entries = (await file.list(options)).filter(
        (entry) => !BILLING_PROVIDER_IDS.has(entry.providerId),
      );
      const result: CredentialInfo[] = [...entries];
      for (const providerId of BILLING_PROVIDER_IDS) {
        const credential = await read(providerId, options);
        if (credential) result.push({ providerId, type: credential.type });
      }
      return result;
    },
    modify: (providerId, fn, options) => file.modify(providerId, fn, options),
    delete: (providerId, options) => file.delete(providerId, options),
  };
}

/** `api` for anthropic and openai without a plan sign-in, otherwise `plan`. */
export function defaultBilling(providerId: string, authPath: string): BillingType {
  return SECURE_API_KEY_PROVIDER_IDS.has(providerId) &&
    readStoredCredential(providerId, authPath)?.type !== "oauth"
    ? "api"
    : "plan";
}

export function hasPlanSignIn(providerId: string, authPath: string): boolean {
  return readStoredCredential(providerId, authPath)?.type === "oauth";
}
