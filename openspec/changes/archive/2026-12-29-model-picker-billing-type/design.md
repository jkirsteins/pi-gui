## Context

TASK-470.3 stores a billing type (`plan` or `api`) in each thread's pi session file, as a `pi-gui-billing` entry with the provider it belongs to. `SessionSupervisor.storeBilling` writes it. The credential view reads it on every request. `CreateSessionOptions.billing` sets it at creation. No UI and no IPC call changes it later.

The desktop picker lists `RuntimeSnapshot.models` through `pickerModels` in `apps/desktop/contracts/model-options.ts`. The same function feeds `/model`, the command palette, the model notices and the phone. A provider record says whether some credential exists. It does not say whether a plan and an API key both exist.

Four pi providers serve the two makers:

| pi provider | Maker | Plan credential | API key |
| --- | --- | --- | --- |
| `anthropic` | Anthropic | Claude Pro/Max sign-in | yes |
| `claude-bridge` | Anthropic | the installed Claude Code's sign-in | no |
| `openai-codex` | OpenAI | ChatGPT Plus/Pro sign-in | no |
| `openai` | OpenAI | none (see Decision 4) | yes |

## Goals / Non-Goals

**Goals**

- One list of model choices that every surface uses, with one naming rule.
- One click sets model and billing type, per thread, in the thread's own session file.

**Non-Goals**

- Extra usage (TASK-470.5), default billing settings (TASK-470.7), migration of bridge threads (TASK-470.10).
- A billing choice on the phone. New sign-in flows. New names for other providers.

## Decisions

### 1. Shared billing names

New file `packages/session-driver/src/billing.ts`, exported as `@pi-gui/session-driver/billing`. Move `BillingType`, `PLAN_NAMES` and `API_KEY_NAMES` there from `packages/pi-sdk-driver/src/billing-credentials.ts`, and let that file import them. Add:

```ts
/** Why a thread cannot send: its billing type has no credential. */
export function missingCredentialMessage(provider: string, billing: BillingType): string;
```

It returns the two texts that `ensureSendBilling` throws today, unchanged. For `openai` with `plan` it returns the new text in the `thread-billing` delta spec (Decision 4). `ensureSendBilling` calls it. `PLAN_NAMES` gets `"claude-bridge": "Claude Pro/Max"` and loses `openai`. The renderer cannot import the driver, so the names must live here.

### 2. Provider records say which billing types are ready

`RuntimeProviderRecord` gets `readonly billing?: { readonly plan: boolean; readonly api: boolean }`. `buildProviderRecords` sets it for the four providers above and for no other:

- `anthropic`: `plan` is `hasPlanSignIn(id, authPath)`, `api` is `hasApiKey(id, authPath, providerApiKey)`.
- `openai`: `plan` is `false` (Decision 4), `api` is `hasApiKey`.
- `openai-codex`: `plan` is `hasPlanSignIn`, `api` is `false`.
- `claude-bridge`: `plan` is `claudeCodeReady()`, `api` is `false`.

`claudeCodeReady` is a new optional option of `RuntimeSupervisor` and `PiSdkDriver`, `() => boolean`, default `() => true`. It takes the same path as `providerApiKey`: `RuntimeConfigUpdate.claudeCodeReady?: boolean`, `RuntimeConfigState.claudeCodeReady()`, `runtimeConfig()` in `app-store.ts`, `runtime-entry.ts`, and both sends in `runtime-families.ts`.

Main keeps the value. In `main.ts`, the `publish` callback of `ClaudeCodeCheck` also calls the new `store.setClaudeCodeReady(ready)`. `ready` is `false` for the states `missing` and `logged-out`, and `true` for `ok`, `off` and `failed`. (`off` can mean that the user has an own copy of the bridge. `failed` means that the check found nothing out.) When the value changes, the store calls `runtimeRouter.configChanged()` and refreshes each loaded workspace runtime, like `applyProviderApiKeys` does for one.

### 3. One list of model choices

`apps/desktop/contracts/model-options.ts` gets:

```ts
export interface ModelSelection {
  readonly provider?: string;
  readonly modelId?: string;
  readonly billing?: BillingType;
}
export interface ModelChoice {
  readonly providerId: string;
  readonly modelId: string;
  /** Set for Anthropic and OpenAI models only. */
  readonly billing?: BillingType;
  /** "Anthropic - Plan"; the provider id for other providers, as today. */
  readonly group: string;
  /** "Opus 5.5"; for other providers, today's picker label with the provider name. */
  readonly name: string;
  /** "Anthropic - Opus 5.5 - Plan"; equal to name for other providers. */
  readonly label: string;
}
export function modelChoices(runtime: RuntimeSnapshot | undefined, current?: ModelSelection): readonly ModelChoice[];
export function pickerModels(runtime: RuntimeSnapshot | undefined, current?: ModelSelection): readonly PickerModel[];
export function modelLabel(runtime: RuntimeSnapshot | undefined, selection: { provider: string; modelId: string; billing?: BillingType }): string;
export function defaultBillingOf(runtime: RuntimeSnapshot | undefined, providerId: string): BillingType | undefined;
```

**Source of a plan group.** Anthropic: `anthropic` when its `billing.plan` is true, else `claude-bridge` when its `billing.plan` is true, else no group. OpenAI: `openai-codex` when its `billing.plan` is true, else no group. The API key group uses `anthropic` or `openai` when `billing.api` is true.

**Current model.** When `current` is on `claude-bridge`, and the bridge is ready and has the model enabled, the line of that model id uses the bridge. So a bridge thread sees its own line as active, and a click on it changes nothing. A pick of another Claude model uses the group's source. That moves the thread off the bridge, because the user asked for a change.

**Enabled models.** A line shows when its record is `available` and its `scope` is not `off`. One addition: when the bridge is hidden because `anthropic` has a plan sign-in, a model enabled under `claude-bridge` also counts as enabled under `Anthropic - Plan`. Without this, a user who enabled only `claude-bridge/...` models and then signs in to the plan would lose every Claude model.

**Names.** The model name is the pi label without a leading `Claude ` and without the trailing ` 1M` that the bridge adds. Nothing else changes, so `Haiku 4.5 (latest)` and `Haiku 4.5` stay two models.

**Order.** The four groups come first, in the order of the spec. Other providers follow in today's order. Lines in a group sort by name.

**`pickerModels`** is `modelChoices` with one entry per provider and model. Of two billing types it keeps `current.billing` when `current.provider` is that provider and that billing type is offered, else `defaultBillingOf`. So the phone's list for a stopped `openai` thread says `API key`, which is what a pick there gives (Decision 4). The phone and the default select in Settings use it. `defaultBillingOf` gives `plan` when `billing.plan` is true, else `api` for `anthropic` and `openai`, else `plan` for the two plan-only providers. It gives `undefined` for other providers. That is the driver's default rule after Decision 4, read from the record.

**`modelLabel`** names any selection, also one that is not offered. Without a billing type it uses `defaultBillingOf`. For a model that the snapshot does not know, it uses the model id as the name. For other providers it gives `provider:modelId`, as today.

### 4. The OpenAI "Sign in with ChatGPT" sign-in is never a plan

pi's `openai` provider also takes a "Sign in with ChatGPT" OAuth sign-in. TASK-470.1 proved plan billing only for `openai-codex`. The decision on this design: `OpenAI - Plan` is only the ChatGPT Plus/Pro sign-in (`openai-codex`). TASK-470.14 tests the other sign-in later. So:

- The `openai` provider record always has `billing.plan: false`. A user with only that sign-in sees no OpenAI models.
- `defaultBilling` in `billing-credentials.ts` returns `api` for `openai`, also when an OAuth sign-in is stored. Today it returns `plan` then. Without this change, a thread with no stored billing type would read `API key` and send with the OAuth sign-in.
- A thread that already has `plan` stored for `openai` is stopped, also when an API key is set. In `ensureSendBilling`, the plan check refuses `openai` always, with the text of `missingCredentialMessage("openai", "plan")`. The thread keeps its history, model and billing type.
- `createBillingCredentials` gives no credential for `openai` when the billing type is `plan`. Messages that start a turn without `ensureSendBilling`, such as a message from another thread, then also send nothing with that sign-in.
- A pick with a billing type stores the new one, as in Decision 5. A pick without one, from the phone, stores `api` when the thread has `plan` stored for `openai`. Without this, a phone user who picks a model again stays stopped.
- `modelLabel` names such a thread without a billing type, for example `OpenAI - GPT-5.6`, because the app must not claim a plan. The composer shows the notice of Decision 6 with the same text. When no model at all is offered, the existing notice "No models available" shows instead, because there is nothing to pick.

### 5. A pick stores model and billing type

- `SessionModelSelection` gets `billing?: BillingType`. In `SessionSupervisor.setSessionModel`, after `appendModelChange`, call `storeBilling(record, { provider, billing })` when `selection.billing` is set and `BILLING_PROVIDER_IDS` has the provider. The bridge is not in that set, so nothing is stored for it. When `billing` is not set, the same provider keeps its billing type, except for a stopped `openai` thread (Decision 4). Another provider gets one at the next send.
- `setSessionModel` does not check the credential. The picker offers only ready ones, and the send refuses a missing one.
- `SessionConfig` gets `billing?: BillingType`. The supervisor sets it from the thread's billing entry when the entry's provider is the current model's provider. Add one helper next to `readBillingEntry` that wraps `deriveSessionConfig`, and use it wherever `record.config` is set. `storeBilling` also updates `record.config`, so the config is right after the first send.
- Desktop: the set-model IPC call, its preload method, `DesktopAppStore.setSessionModel` and `applySessionModel` take an optional `billing`. `syncSessionConfig` sets `billing` to the picked one, else keeps it when the provider stays the same, else clears it. For `openai`, a kept `plan` becomes `api`. The phone path passes no billing type.
- New thread: `StartThreadInput` gets `billing?: BillingType`. The controller holds it in one value with `provider` and `modelId`, sets and clears the three together, and passes it only when the user picked it. `app-store-worktree.ts` passes it to `createSession` only together with `input.provider` and `input.modelId`.
- Until a billing type is stored, the button shows `defaultBillingOf`. The first send stores the same value.

### 6. The picker and the notice

`ModelSelector` takes `billing` and shows `modelLabel` in the button and `modelChoices` in the list. It groups by `group`. A line is active when provider, model and billing type match the current selection. The filter also matches the label. `onSetModel` becomes `(provider, modelId, billing?)`, here and in `/model`, the palette and New thread. `/model` options and palette entries show `label`, and their description is empty for Anthropic and OpenAI models. The picker stays disabled while a thread runs, as today.

`deriveModelOnboardingState` takes `billing` in its selection. A new branch goes after the "No models available" branch and before "Selected model unavailable": when the selection's provider has a `billing` record, and the billing type (`selection.billing`, or `plan` for `claude-bridge`) is set but not ready, the notice has the title `Billing not available`, the text of `missingCredentialMessage` and the action `Open Settings > Providers`. It sets `requiresModelSelection: false`, so the driver's own refusal answers a send. The "No models available" branch stays first, so the scenario of spec `provider-api-keys` that relies on it holds.

Two more changes there. `connectedProviderCount` counts a provider with a `billing` record only when one of its billing types is ready. Otherwise a signed-out bridge would give the wrong hint. The usability checks call `modelChoices` with the checked selection as `current`, so a bridge thread or a bridge default stays usable.

### 7. Settings > Models

- The default select lists `pickerModels(runtime, default)`. Its values stay `provider:modelId`. The billing type in a label is the default rule's result.
- The model list shows one row per record that `modelChoices` can use as a source, so the bridge's rows hide while a plan sign-in is used. The row title is the name. The description lists the billing types: `Anthropic - Plan, API key`. The model id is not shown for these two makers.
- A row's switch is on when either its own entry or the hidden bridge's entry (Decision 3) enables the model. Turning it off removes both entries. The switch label is `Enable <title>`, with the description in brackets when it is one of these two makers.
- The "Not connected" list names its rows the same way: `Anthropic`, `OpenAI` or, for `openai-codex`, `OpenAI - Plan`. It leaves out the bridge.
- The warning about a disabled default takes one `{model}` value, from `modelLabel`, in both languages.

### 8. The phone

`phone-start.ts` and `phone-commands.ts` keep `pickerModels`. The thread calls pass the thread's config as `current`, and the New thread calls pass the default. Provider and model ids on the wire stay. The phone's chip for a thread's current model keeps today's `provider:model` text, because that text is a wire field of the thread list and not a model list.

### 9. TASK-473.18 changes the same picker

TASK-473.18 (change `instant-model-thinking-settings`) is in build and is likely to merge first. It holds the picked value `{ provider, modelId }` under `sessionModelKey` until the desktop answers, and it runs picks and messages of one thread in order. When it is on `jk`:

- The held value for the model button gets `billing`. Without it, a pick that changes only the billing type shows the old name until the desktop answers.
- `setSessionModel` stores the billing type inside the same step of the thread's pick order. So a message sent right after a pick uses the picked credential.

When it is not on `jk` yet, this change needs nothing from it.

### 10. Where the logic lives

`apps/desktop/AGENTS.md` says that client logic goes in the Rust core. The model list is an exception that exists today: main builds the phone's lists with the same function as the window, and main does not load the Rust core. So the list stays in `contracts/model-options.ts`, next to the code it replaces. *Alternative: write the list in `crates/pi-client-core`.* Rejected here. Main would need the core first, which is a change of its own.

No count in `scripts/client-core-ratchet.json` may rise. So:

- The rules sit in `contracts/model-options.ts`: also the rows of Settings > Models, and `missingBilling(runtime, selection): string | undefined`, which gives the notice text of Decision 6.
- The New thread controller holds `{ provider, modelId, billing }` in one state value instead of today's two.
- The window's files only show these results.

## Spike results

Spikes ran on pi 1.12.0, outside the worktree.

1. **Model lists per credential.** Availability does not depend on the credential type: `anthropic` and `openai` list the same models with a sign-in and with an API key. `openai-codex` lists 11 models. All of them are also in `openai`'s 39.
2. **Changing the billing type of a live thread** (real driver, fake server). After `storeBilling`, the next request of the same live session used the new credential, from plan to API key and back. No session rebuild was needed. The new type was still there after close and reopen.
3. **Changing the provider.** `anthropic` on plan to `openai`, then to `openai-codex`: each request carried the right credential.
4. **Switching away from a missing credential.** With the plan sign-in removed and an API key saved, `setSessionModel` succeeded on the plan thread. After `storeBilling` with `api`, the request carried the key. The other direction worked too. So the order of model change and billing change does not matter.
5. **What the UI knows today.** `SessionConfig` has no billing type, and provider records have no field per billing type. That is why Decisions 2 and 5 add them.

## Risks / Trade-offs

- [A bridge-only model, such as a gated one, has no line once the user has a plan sign-in] -> This follows the user's rule of one source per group. A thread already on such a model keeps its line.
- [The user signs in to Claude Code in a terminal, and the app still thinks it is signed out] -> The notice opens Settings > Providers, where "Check again" already exists. A send is not blocked while other models are offered.
- [`Haiku 4.5 (latest)` and `Haiku 4.5` look alike] -> These are pi's names, and both exist today.

- [The model list stays in TypeScript, outside the Rust core] -> Decision 10 says why. The ratchet check still guards the window's files.

## Review bar

The checks prove, on the real Electron app with a fake Anthropic server, which credential each request carries after a pick, after a restart and on a new thread. They prove the notice and the names on each desktop surface. Unit tests prove the choice of groups and sources, and the phone's lists.

The checks leave out: real Anthropic and OpenAI accounts, OpenAI requests after a pick (the driver tests of `thread-billing` cover the credential), the composer's notice on a stopped `openai` thread (the driver test covers the refusal and its text, and the notice uses the same code as the one for a missing key), the look and layout of the picker, the Chinese text, and the iOS app's screen. These are accepted risks.

## Size

The change has 15 scenarios. Six are existing scenarios copied unchanged, because the text of their requirement or a sibling scenario changes. Nine are new or changed. Keep it as one change. The picker, the names and the stored billing type depend on each other: names without the choice do not solve the problem, and a choice without the driver's rules could bill the wrong way.
