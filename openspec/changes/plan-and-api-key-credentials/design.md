## Context

pi 1.8.0 keeps one credential per provider id in `~/.pi/agent/auth.json` (pi's `AuthStorage`, a JSON file guarded by a `proper-lockfile` lock). The provider `anthropic` takes either the Claude Pro/Max OAuth sign-in or an API key. The provider `openai` takes either a "Sign in with ChatGPT" OAuth sign-in or an API key. The provider `openai-codex` takes only the ChatGPT Plus/Pro OAuth sign-in. Today pi-gui saves API keys with `modelRuntime.login(providerId, "api_key")` in `RuntimeSupervisor.setProviderApiKey` (`packages/pi-sdk-driver/src/runtime-supervisor.ts`), so the key replaces the sign-in in the same slot, in plain text.

pi runs in Electron utility processes (spec `runtime-processes`): one per thread family, plus one workspace runtime for Settings. `safeStorage` exists only in Electron main. Main pushes values to runtimes with the `config` message (`RuntimeConfigUpdate` in `packages/pi-sdk-driver/src/process/protocol.ts`, `RuntimeConfigState` in `runtime-host.ts`, `pushConfig` and `configChanged` in `apps/desktop/electron/runtime/runtime-families.ts`). The small-model helpers (thread titles, workspace icons, prompt refine) run in main.

Every model request of a pi session resolves its auth through the session's `ModelRuntime.getAuth`, which reads the runtime's `CredentialStore` (`credentials` option of `ModelRuntime.create`). Today each session builds its own ModelRuntime inside `createAgentSessionServices`, from `auth.json`.

## Goals / Non-Goals

**Goals**

- A plan sign-in and an API key exist side by side for `anthropic` and for `openai`.
- Each thread has a billing type, and every request of the thread uses only that billing type's credential.
- The two API keys live in secure storage. Settings adds, replaces and removes them and shows only the last 4 characters.

**Non-Goals**

- A UI to change a thread's billing type (TASK-470.4) or user-chosen defaults (TASK-470.7).
- Extra usage as a billing type, or detecting a billing mismatch (TASK-470.5).
- Secure storage for any other provider's key. Custom endpoint keys stay as they are.
- Changes to the plan sign-in flows, to the model picker, or to other providers.

## Decisions

### 1. Where each credential lives

```mermaid
flowchart LR
  S[Settings] -->|IPC setProviderApiKey / removeProviderApiKey| M[Main: ProviderApiKeyStore]
  M -->|safeStorage| F[userData/provider-api-keys]
  M -->|config message: providerApiKeys| R[Runtime processes]
  A[auth.json: plan sign-ins] --> V
  R --> V[Billing credential view]
  V -->|plan| P[OAuth from auth.json]
  V -->|api| K[Key from main, else non-literal auth.json key, else env]
```

- Plan sign-ins stay in `auth.json`, written and refreshed by pi as today.
- The `anthropic` and `openai` API keys live in main's `ProviderApiKeyStore`, saved to the file `provider-api-keys` in the app's user data folder (`app.getPath("userData")`). The file content is `safeStorage.encryptString(JSON.stringify({ version: 1, keys: { [providerId]: key } }))`, written with `writeFileAtomic` from `@pi-gui/catalogs/node/atomic-write`, like `apps/desktop/electron/remote/remote-identity.ts`.
- `auth.json` never holds an `anthropic` or `openai` API key written by pi-gui.

### 2. Reuse pi's own `auth.json` store

The view needs pi's file store, with its lock, so that OAuth refresh stays coordinated with the pi CLI and with the other runtime processes. pi 1.8.0 does not export `AuthStorage` from its package entry, and its `exports` map has only `.`. pi keeps `@earendil-works/pi-coding-agent` external in the Electron build, so the file is on disk next to the entry.

New file `packages/pi-sdk-driver/src/pi-auth-storage.ts`:

```ts
import type { CredentialStore } from "@earendil-works/pi-ai";
interface PiAuthStorageModule { AuthStorage: { create(authPath: string): CredentialStore } }
let loaded: Promise<PiAuthStorageModule> | undefined;
/** pi's auth.json store. pi does not export it, so load it next to pi's entry file. */
export async function createPiAuthStorage(authPath: string): Promise<CredentialStore> {
  loaded ??= import(new URL("./core/auth-storage.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href) as Promise<PiAuthStorageModule>;
  return (await loaded).AuthStorage.create(authPath);
}
```

A pnpm patch that adds the export was the alternative. It changes pi's files and must be redone at every pi upgrade. The deep import changes nothing in pi. A unit test fails when pi moves the file (task 1.2).

### 3. The billing credential view

New file `packages/pi-sdk-driver/src/billing-credentials.ts`:

```ts
export type BillingType = "plan" | "api";
export const BILLING_PROVIDER_IDS: ReadonlySet<string> = new Set(["anthropic", "openai", "openai-codex"]);
export const SECURE_API_KEY_PROVIDER_IDS: ReadonlySet<string> = new Set(["anthropic", "openai"]);
export type ProviderApiKeyLookup = (providerId: string) => string | undefined;
export function createBillingCredentials(
  file: CredentialStore,
  apiKeyOf: ProviderApiKeyLookup,
  billing: () => BillingType | undefined,
): CredentialStore;
```

`read(providerId)`:

- Provider not in `BILLING_PROVIDER_IDS`: `file.read(providerId)`, unchanged.
- `billing()` is `"plan"`: the file credential when its type is `oauth`, otherwise `undefined`.
- `billing()` is `"api"`: `{ type: "api_key", key }` when `apiKeyOf(providerId)` gives a key; otherwise the file credential when its type is `api_key`; otherwise `undefined`.
- `billing()` is `undefined` (Settings, small models, a session before its first send): the file credential when its type is `oauth`; otherwise the same as `"api"`.

`list()`: the `file.list()` entries of providers not in `BILLING_PROVIDER_IDS`, plus one `{ providerId, type }` entry for each provider in `BILLING_PROVIDER_IDS` whose `read` gives a credential, with that credential's type. `modify` and `delete` call the file store unchanged: OAuth refresh and plan sign-out work on `auth.json` as today, and a sign-out never touches the key.

When `read` gives `undefined`, pi falls back to the provider's environment variable (`resolveProviderAuth` in pi-ai `auth/resolve.js`). For an `api` thread that is wanted: an environment key is an API key. For a `plan` thread Decision 5 blocks it.

`read` never throws for a missing credential. A spike (below) showed that a throwing `read` makes pi's whole availability pass fail, so a reopened thread would lose its model.

### 4. Every ModelRuntime pi-gui makes uses the view

- Sessions: `SessionSupervisor` passes `modelRuntime` in the options of `createSession`, `openSession` and `forkSession` (through `baseCreateOptions`, which `createAgentSessionResultWithNpmFallback` already forwards). It builds a new ModelRuntime for each session, the same way `createAgentSessionServices` does: `ModelRuntime.create({ credentials: createBillingCredentials(await createPiAuthStorage(authPath), providerApiKey, () => holder.billing?.billing), modelsPath: join(agentDir, "models.json") })`, where `authPath` is `join(agentDir, "auth.json")`. A new runtime per session keeps the cwd isolation that the comment on `baseCreateOptions` asks for. `holder` is a `{ billing?: ThreadBilling }` object made before the runtime and stored on the session record as `record.billing`.
- Workspace runtime: `RuntimeSupervisor.buildWorkspaceModelRuntime` uses `createBillingCredentials(file, providerApiKey, () => undefined)`.
- Small models: `createSmallModelRuntime` in `small-model-session.ts` takes `providerApiKey` from its `deps` and uses the same `undefined` view. `runSmallModelPrompt`, `completeWithFallbackModel`, `generateThreadTitle`, `pickWorkspaceIcon` and `refinePrompt` add `providerApiKey?: ProviderApiKeyLookup` to their `deps`. Main passes `(id) => this.providerApiKeys.get(id)`.
- `PiSdkDriver` takes a new option `providerApiKey?: ProviderApiKeyLookup` and hands it to `SessionSupervisor` and `RuntimeSupervisor`. Without it the lookup gives `undefined`.

### 5. The thread's billing type

- Type: `interface ThreadBilling { readonly provider: string; readonly billing: BillingType }`.
- Stored as a pi session custom entry: `sessionManager.appendCustomEntry("pi-gui-billing", { provider, billing })`, then `forcePersistPiSession`. On open, `record.billing` is the data of the last `pi-gui-billing` entry on the branch (`sessionManager.getBranch()`), or `undefined`.
- `CreateSessionOptions.billing?: BillingType` (in `packages/session-driver/src/types.ts`). When set and `initialModel` is set, `createSession` stores `{ provider: initialModel.provider, billing }` before it returns.
- Default rule, in `billing-credentials.ts`: `export function defaultBilling(providerId: string, authPath: string): BillingType`. It returns `"api"` when `SECURE_API_KEY_PROVIDER_IDS` has the provider and `readStoredCredential(providerId, authPath)?.type !== "oauth"` (pi's exported sync reader), otherwise `"plan"`.
- Check before each send: new private method `SessionSupervisor.ensureSendBilling(record)`, called at the start of `sendReadyMessage`, before anything is queued or prompted. When `session.model.provider` is not in `BILLING_PROVIDER_IDS`, it does nothing. When `record.billing?.provider` differs from `session.model.provider`, it sets and stores `{ provider, billing: defaultBilling(provider, authPath) }`. Then, when the billing is `"plan"` and `readStoredCredential(provider, authPath)?.type !== "oauth"`, it throws `new Error(\`This thread bills to your ${PLAN_NAMES[provider]} plan, but you are not signed in to it. Sign in under Settings > Providers.\`)` with `PLAN_NAMES = { anthropic: "Claude Pro/Max", openai: "ChatGPT", "openai-codex": "ChatGPT Plus/Pro" }`.
- A thread stored as `plan` whose sign-in is gone stays blocked until the user signs in again or starts a new thread. TASK-470.4 adds the picker that changes it.

### 6. Main's key store and the move out of `auth.json`

New file `apps/desktop/electron/providers/provider-api-keys.ts`:

```ts
export interface SecretBox { isEncryptionAvailable(): boolean; encryptString(text: string): Buffer; decryptString(data: Buffer): string; getSelectedStorageBackend?(): string }
export class ProviderApiKeyStore {
  constructor(userDataDir: string, box: SecretBox = safeStorage);
  load(): Promise<void>;                 // reads the file; a missing file means no keys
  get(providerId: string): string | undefined;
  all(): Readonly<Record<string, string>>;
  set(providerId: string, key: string): Promise<void>;   // rejects providers outside SECURE_API_KEY_PROVIDER_IDS and empty keys
  delete(providerId: string): Promise<void>;
}
export async function moveAuthFileApiKeys(authPath: string, store: ProviderApiKeyStore): Promise<void>;
```

- `set` refuses with `Secure storage is not available, so the API key was not saved.` when `isEncryptionAvailable()` is false, or when `process.platform === "linux"`, `getSelectedStorageBackend()` is `"basic_text"` and the app is not in test mode. `basic_text` encrypts with a fixed password, which is plain text in effect.
- In test mode on Linux, main appends the switch `password-store=basic` next to the existing `use-mock-keychain` switch, so Linux CI runs the same flows.
- `moveAuthFileApiKeys`: for `anthropic` and `openai`, read the raw entry with `readStoredCredential(providerId, authPath)`. When it is `{ type: "api_key" }` with a `key` that does not start with `!` and holds no `$` (a literal key, not a pi command or environment reference), call `store.set(providerId, key)` and then `(await createPiAuthStorage(authPath)).delete(providerId)`. Other entries stay. When `set` refuses, the entry stays in `auth.json`, and `api` threads still use it (Decision 3).
- Main creates the store, runs `load()` and then `moveAuthFileApiKeys` in the `whenReady` handler, before the app store starts any runtime. `authPath` is `join(dirname(resolveGlobalSettingsPath()), "auth.json")`, the folder main already passes as `agentDir`.

### 7. Keys reach the runtimes in memory

- `RuntimeConfigUpdate` gets `providerApiKeys?: Readonly<Record<string, string>>`. A push carries the full map; an empty map means no keys.
- The app store's `runtimeConfig()` adds `providerApiKeys: this.providerApiKeys.all()`. `pushConfig` and the first send at `ready` in `runtime-families.ts` copy the field like `disabledBuiltins`.
- `RuntimeConfigState` stores the map and adds `providerApiKey = (providerId: string): string | undefined`. `runtime-entry.ts` passes `providerApiKey: services.config.providerApiKey` to `PiSdkDriver`.
- Keys never go into `RuntimeStaticConfig` or any environment variable: the runtime's child processes (tools, shells) inherit its environment.
- After `set` or `delete`, main calls `this.runtimeRouter.configChanged()`, then `runtimeSupervisor.refreshRuntime(ws)` for the Settings workspace, so the snapshot and the next request use the new keys.

### 8. Settings

- `RuntimeProviderRecord` gets `apiKeyLast4?: string` (`packages/session-driver/src/runtime-types.ts`). `RuntimeSupervisor.buildProviderRecords` sets it to the last 4 characters of `providerApiKey(id)` for `anthropic` and `openai`.
- `"anthropic"` joins `DESKTOP_API_KEY_PROVIDER_IDS`. `RuntimeSupervisor.setProviderApiKey` throws `API keys for <id> are saved by the app.` for providers in `SECURE_API_KEY_PROVIDER_IDS`, so nothing writes them to `auth.json`.
- `DesktopAppStore.setProviderApiKey`: for providers in `SECURE_API_KEY_PROVIDER_IDS`, `withRuntimeUpdate(workspaceId, async (ws) => { await this.providerApiKeys.set(providerId, apiKey.trim()); this.runtimeRouter.configChanged(); return this.driver.runtimeSupervisor.refreshRuntime(ws); })`. Other providers keep today's path.
- New IPC `removeProviderApiKey(workspaceId, providerId)` in `register-desktop-ipc.ts`, `preload.ts` and `DesktopAppStore.removeProviderApiKey`. For providers in `SECURE_API_KEY_PROVIDER_IDS` it deletes the key the same way. For other providers it calls `runtimeSupervisor.logout` as today. `handleRemoveProviderApiKey` in `secondary-surfaces.tsx` calls it.
- `ProviderRow` (`apps/desktop/src/features/settings/settings-utils.tsx`):
  - Description: when `apiKeyLast4` is set, `OAuth · connected · API key ending in 1234` when `authSource` is `oauth`, otherwise `API key ending in 1234`. Otherwise today's text.
  - Actions: a row with `authSource` `oauth` and `apiKeySetupSupported` shows `Logout` and then `Manage` (when `apiKeyLast4` is set) or `Set API key`. Rows with `apiKeyLast4` set show `Manage`. Other rows keep today's actions.
- `ProviderApiKeyDialog` shows `Remove` when `apiKeyLast4` is set or `authSource` is `auth_file`, and opens with an empty draft (today's behaviour).
- New string `settings.provider.status.apiKeyEnding`: English `API key ending in {{last4}}`, and a Chinese entry in `zh-CN.ts`.

## Spikes and assumptions

All spikes ran on pi 1.8.0 from the primary checkout's `node_modules`, in `/tmp/spike-470-3`, with a local HTTP server as the provider (`models.json` overrides `baseUrl`), retries off.

1. A custom `CredentialStore` passed as `credentials` to `ModelRuntime.create`, used by `createAgentSession`, decides the credential on the wire. `anthropic` with an OAuth credential sent `Authorization: Bearer sk-ant-oat01-...` to `/v1/messages`. The same model with `{ type: "api_key" }` sent `x-api-key`. Confirmed.
2. When the store gives `undefined` and `ANTHROPIC_API_KEY` is set, pi sends `x-api-key` with the environment key. So a `plan` thread without a sign-in would bill to the API. This is why Decision 5 checks before each send.
3. When `read` throws, the send fails with the thrown message and no request is sent, but `getAvailable()` for all providers also rejects. pi then cannot mark any provider configured, and `sdk.js` drops a reopened session's model when its provider is not configured. Rejected; `read` returns `undefined` instead.
4. `openai` with `{ type: "api_key" }` sent `Authorization: Bearer <key>` to `/v1/responses`, while `auth.json` held a ChatGPT OAuth entry for `openai`. `openai-codex` with a fake JWT access token and a `baseUrl` override sent `Authorization: Bearer <jwt>` and `chatgpt-account-id` to `/codex/responses`. Confirmed: the driver test can serve both makers locally.
5. `import(new URL("./core/auth-storage.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href)` from `packages/pi-sdk-driver` loads pi's `AuthStorage` with a working `create`. Electron 37 ships Node 22, which has `import.meta.resolve`.
6. A temp `auth.json` held `!echo resolved-from-cmd`, `$SPIKE_VAR` (set to `resolved-from-env`) and `sk-literal`. `readStoredCredential` returned the raw values `!echo resolved-from-cmd`, `$SPIKE_VAR` and `sk-literal`. `AuthStorage.read` returned `resolved-from-cmd`, `resolved-from-env` and `sk-literal`. Confirmed: the move must use `readStoredCredential` to tell literal keys from references.

Assumptions kept from the brief:

- Keys set in pi-gui are not visible to the pi CLI in a terminal.
- An environment variable API key keeps working for `api` threads, as pi reads it today.
- On Linux CI, `safeStorage` with `password-store=basic` reports encryption as available. Not run here (macOS only); task 4.1 runs the e2e file on the pull request's Linux Core shards.

## Risks / Trade-offs

- [The deep import breaks when pi moves `core/auth-storage.js`] -> the unit test of task 1.2 fails on the pi upgrade, before release.
- [A plan thread whose sign-in is removed while a run is going may send that run's next requests with an environment key] -> the check runs at each send, not at each request. The window is one run, only with an environment key set, and only after the user signs out during that run. Accepted.
- [A `plan` thread stays blocked after its sign-in is removed] -> the message says to sign in again. TASK-470.4 adds the picker.
- [The default e2e seed puts an `openai` API key in `auth.json`] -> the move puts it in secure storage at start, and the `undefined` view still finds it, so existing tests keep their models.
- [`provider-settings.spec.ts` saves an OpenAI key and expects `API key` in the row] -> the new row text `API key ending in ...` still contains it.

## Review bar

The checks prove:

- the credential that each billing type puts on the wire for `anthropic`, `openai` and `openai-codex`, read from the request headers at a local fake server, through the real driver and pi sessions;
- that no request goes out for a `plan` thread without its sign-in, and that an `api` thread never sends the plan token;
- the default billing type and that it is kept across reopen and credential changes;
- on the real Electron app: the Settings flow (add, replace, remove, last 4 characters), that a saved key reaches a thread's runtime process without a restart, that `auth.json` keeps the plan sign-in, the move out of `auth.json`, and that no file, app output or window state holds a saved key.

They leave out, as accepted risk:

- real provider billing (TASK-470.1 proved it; TASK-470.2 records it per response);
- OAuth refresh through the view (it calls pi's own store unchanged);
- the real macOS Keychain, Windows DPAPI and Linux keyrings: tests run against the mock keychain on macOS and the basic store on Linux;
- the Linux `basic_text` refusal outside test mode;
- the mid-run race in Risks;
- the packaged app.
