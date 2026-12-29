## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Read `design.md` first and use its names, signatures and texts as written. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Shared types and the driver

- [x] 1.1 Add `packages/session-driver/src/billing.ts` and its package export (Decision 1). Make `billing-credentials.ts` and `ensureSendBilling` use it. The two existing texts do not change.
- [x] 1.2 Add `billing` to `RuntimeProviderRecord`, `SessionModelSelection` and `SessionConfig` in `packages/session-driver/src`.
- [x] 1.3 Set `billing` in `buildProviderRecords`. Add the `claudeCodeReady` option and its config path to the runtime processes (Decision 2).
- [x] 1.4 Store the billing type in `setSessionModel`. Fill `SessionConfig.billing` everywhere `record.config` is set, and in `storeBilling` (Decision 5).
- [x] 1.5 In `packages/pi-sdk-driver/test/thread-billing.test.mts`, write the test "a thread on openai defaults to the API key although a ChatGPT sign-in is stored". Run it and see it fail. Then make `defaultBilling` return `api` for `openai` (Decision 4).
- [x] 1.6 In the same file, write the test "a thread with a stored plan on openai sends nothing until a model is picked again". Create the threads with `billing: "plan"`. Run it and see it fail. Then change `ensureSendBilling`, `createBillingCredentials` and `setSessionModel` (Decision 4).
- [x] 1.7 Run `pnpm build:shared && node --test packages/pi-sdk-driver/test/thread-billing.test.mts packages/pi-sdk-driver/test/billing-credentials.test.mts`.

## 2. The list of model choices

- [x] 2.1 In `apps/desktop/tests/unit/model-options.spec.ts`, write the test "the offered groups and their sources follow the credentials". Run it and see it fail.
- [x] 2.2 Write `modelChoices`, `pickerModels`, `modelLabel` and `defaultBillingOf` in `apps/desktop/contracts/model-options.ts` (Decisions 3 and 4). Make `buildModelOptions` use `modelChoices`. Run the test.
- [x] 2.3 Give the `anthropic` and `openai` provider records in existing unit fixtures a `billing` value. Do not change what the existing phone scenarios say.

## 3. Picking model and billing type

- [x] 3.1 Write `apps/desktop/tests/core/model-picker-billing.spec.ts` with one test per scenario of `specs/model-picker/spec.md` that names this file. Base it on `provider-api-keys.spec.ts`: the recording server, `seedAnthropicServer` and `saveKey`. Record the `authorization` header too. Write an `anthropic` entry with `type: "oauth"`, `access: "sk-ant-oat01-TESTPLAN"`, `refresh: "refresh-unused"` and `expires: Date.now() + 86_400_000` to `auth.json`. For the names test, enable a second model, so the default can be turned off.
- [x] 3.2 Pass `billing` through the set-model IPC call, the preload method, the store and `applySessionModel`, and through `StartThreadInput`, the New thread controller and `app-store-worktree.ts` (Decision 5).
- [x] 3.3 Change `ModelSelector`, `composer-panel.tsx`, `new-thread-view.tsx`, `use-slash-menu.tsx`, the palette and `App.tsx` to the new choices (Decision 6). Run the two tests of "One pick sets the thread's model and billing type".
- [x] 3.4 Change `deriveModelOnboardingState` and its callers (Decision 6). Run the test "removing the API key leaves an API key thread on its choice with a notice".

- [x] 3.5 When `instant-model-thinking-settings` is on `jk`, add `billing` to the held model value and store the billing type inside the thread's pick order (Decision 9). (Not applicable: it was not on `jk`.)

## 4. Names on the other surfaces

- [x] 4.1 Use `modelLabel` in "Model set to", in `formatSessionConfigStatus` (give it the runtime) and in the default-model notice. Change Settings > Models and its warning text in `en.ts` and `zh-CN.ts` (Decision 7). Run the test "the same model name shows on every desktop surface".
- [x] 4.2 Pass the current selection to `pickerModels` in `phone-start.ts` and `phone-commands.ts` (Decision 8). Write the test "the phone gets one named entry per model" in `apps/desktop/tests/unit/phone-thread-model.spec.ts` and run it.

## 5. The Claude bridge

- [x] 5.1 In `main.ts`, pass the Claude Code state to `store.setClaudeCodeReady`, and refresh the loaded runtimes when it changes (Decision 2).
- [x] 5.2 Change `apps/desktop/tests/core/claude-bridge-models.spec.ts` to the scenario in `specs/bundled-claude-bridge/spec.md`. Run `pnpm --filter @pi-gui/desktop run test:core:claude-bridge-models`.

## 6. Existing tests

- [x] 6.1 Update the old names, and only those, in these core tests: `remaining-responsive-actions`, `sidebar-model-mark`, `provider-settings`, `new-thread-composer`, `model-change-keeps-draft`, `workbench-tabs`, `model-scope-toggle`, `enabled-model-globs`, `new-thread-notice-slot`. Run each changed file, and `provider-api-keys.spec.ts` and `claude-code-check.spec.ts`, with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <file>`.
- [x] 6.2 Run the unit tests `model-options`, `phone-start`, `phone-thread-model` and `phone-projection`, and the baseline checks of `docs/ci-baseline.md`.
- [x] 6.3 Run `node scripts/check-client-core-owner.mjs`. No count in `scripts/client-core-ratchet.json` may rise (Decision 10).

## Review fix round 1

Review of PR #297 at `a5188885f`. The reviewer's repro scripts are in the scratch folder `review-297.pEBhE4`. The designer ran all four, and each one shows its defect. Run `pnpm build:shared` before each driver test. Commit and push after each task.

- [x] R1.1 (finding 1, rule 1) The title request of a new thread uses the thread's billing type, and no request uses the `openai` sign-in.
  - `packages/pi-sdk-driver/src/billing-credentials.ts`: change the third parameter of `createBillingCredentials` to `billing: (providerId: string) => BillingType | undefined`, and call `billing(providerId)` in `stored` and `read`. In `stored`, never return an `oauth` entry for `openai`, in any mode. The line `if (mode === undefined && entry?.type === "oauth") return entry;` becomes `if (mode === undefined && entry?.type === "oauth" && providerId !== "openai") return entry;`. `sessionModelRuntime` in `session-supervisor.ts` keeps `() => holder.billing?.billing` unchanged.
  - `packages/pi-sdk-driver/src/small-model-session.ts`: `createSmallModelRuntime(agentDir, providerApiKey, model?: SessionModelSelection)` passes `(providerId) => (providerId === model?.provider ? model.billing : undefined)`. `runSmallModelPrompt` passes `options.model`. `completeWithFallbackModel` passes nothing.
  - `apps/desktop/electron/workspace/app-store-worktree.ts`: when `input.provider`, `input.modelId` and `input.billing` are all set, `initialModel` is `{ provider, modelId, billing }`. `createSession` keeps getting `billing` from `input.billing` as now. The title request already gets `initialModel`, so it now carries the billing type.
  - Test: in `packages/pi-sdk-driver/test/thread-billing.test.mts`, add "a thread title request uses the thread's billing credential". Build it from `title-repro.mts`, with the fake server and both credentials for each maker. Call `driver.generateThreadTitle` three times: with `anthropic` and billing `api`, with `openai` and billing `api`, and with `openai` and no billing type. Assert that each request carries the API key, and that no request carries a plan or OAuth token. It fails before the fix, because the title runtime uses an unscoped view that prefers OAuth.
- [x] R1.2 (finding 2, rule 1) The auth check in `setSessionModel` uses the picked billing type.
  - `packages/pi-sdk-driver/src/session-supervisor.ts`, `setSessionModel`: compute `billing` (the existing expression, `selection.billing ?? ...`) before `registry.getApiKeyAndHeaders(model)`. Save `const previousBilling = record.billingHolder.billing;`. When `billing` is set and `BILLING_PROVIDER_IDS.has(model.provider)`, set `record.billingHolder.billing = { provider: model.provider, billing }` before the auth check. When the check fails, set `record.billingHolder.billing = previousBilling` and then throw. `storeBilling` stays where it is and persists the value after the model change.
  - Test: in `thread-billing.test.mts`, add "picking the API key recovers a stopped openai thread when models.json sets authHeader". Build it from `repick-repro.mts`: `models.json` gives `openai` `authHeader: true`, `auth.json` holds an `openai` OAuth sign-in, a key is saved, and the thread has billing `plan`. The pick with billing `api` succeeds, and the next send carries `Authorization: Bearer sk-proj-TESTKEY2222`. A pick with billing `api` while no key is saved throws, and the thread still has billing `plan`. It fails before the fix with `No API key found for "openai"`.
- [x] R1.3 (finding 3, rule 2) The bridge does not count as plan-ready while Claude Code would bill an API key.
  - `packages/pi-sdk-driver/src/runtime-supervisor.ts`, `billingReadiness`, case `claude-bridge`: `plan` is `this.claudeCodeReady() && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN`. Add a one-line comment: Claude Code bills these environment credentials instead of its sign-in, and the bridge's `claude` inherits this process's environment.
  - Test: in `packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`, add "the bridge is not plan-ready while an Anthropic key is in the environment". Build it from `bridge-env-repro.mts`. With a logged-in stand-in `claude` and no `anthropic` sign-in: `claude-bridge` has `billing.plan: true` without the variables, and `false` with `ANTHROPIC_API_KEY` set and with `ANTHROPIC_AUTH_TOKEN` set. Restore the environment in `finally`. It fails before the fix, because the record says `plan: true`.
- [x] R1.4 (finding 4, rule 1) A phone pick sets the billing type that the entry's name shows. This changes the contract (see below).
  - `apps/desktop/contracts/model-options.ts`: add `readonly billing?: BillingType` to `PickerModel`. `pickerModels` copies `choice.billing` into each entry. Change `wanted`: use `current.billing` only when `current.provider === choice.providerId` and some choice for that provider has `billing === current.billing`. Otherwise use `defaultBillingOf`.
  - `apps/desktop/electron/remote/phone-commands.ts`, `set_model`: replace `.some(...)` with `.find(...)` and pass `entry.billing` as a fourth argument to `host.setModel(found.ref, provider, model, entry.billing)`. Add `billing?: BillingType` to `host.setModel` and to `setSessionModelFromPhone` in `app-store-composer.ts`, and pass it to `applySessionModel`. Change nothing on the wire. The New thread path from the phone does not change.
  - The driver's rule for a pick without a billing type on a stopped `openai` thread stays. Its scenario still covers it.
  - Test: update "the phone gets one named entry per model" in `apps/desktop/tests/unit/phone-thread-model.spec.ts` to the reworded scenario. The first pick expects `billing: "api"` in `r.fake.modelChanges`. Then set `anthropic.billing` to `{ plan: true, api: false }`, ask for the thread options again, expect labels ending in ` - Plan`, pick, and expect `billing: "plan"`. Make the fake `setModel` record `billing`. It fails before the fix, because no billing type is passed.
- [x] R1.5 Commit the reworded spec `specs/model-picker/spec.md` with R1.4. Then run the four tests above, `thread-billing.test.mts`, `billing-credentials.test.mts`, the unit tests `model-options`, `phone-start`, `phone-thread-model` and `phone-projection`, and `pnpm check`.

Refuted findings: none.

## Review fix round 2

Review of PR #297 at `ad4e51a87`. The reviewer's repro scripts are in the scratch folder `review-297-round2.qZEPOz`. The designer ran both, and each one shows its defect. Run `pnpm build:shared` before each driver test. Commit and push after each task.

- [x] R2.1 (finding 1, rule 1) A title request whose selection carries a billing type never falls back to another model.
  - `packages/pi-sdk-driver/src/small-model-session.ts`: give `resolveSmallModel` a third parameter, `allowFallback: boolean`. When it is false, `candidates` holds only the selected model. `runSmallModelPrompt` passes `allowFallback = options.model?.billing === undefined`. `completeWithFallbackModel` passes `true`. When the selected model has no credential, the function returns `null` and logs the existing "skipped" line, so the thread keeps its placeholder title.
  - Test: in `packages/pi-sdk-driver/test/thread-billing.test.mts`, add "a title request with a billing type sends nothing when that credential is missing". Build it from `title-fallback-repro.mts`. `auth.json` holds the `anthropic` plan sign-in, and no `openai` key is set. Call `driver.generateThreadTitle` with `{ provider: "openai", modelId: "gpt-5.4-mini", billing: "api" }`. Assert that the fake server receives no request. It fails before the fix, because the fallback sends an Anthropic plan request.
- [ ] R2.2 (finding 2, rule 1) A pick with a billing type changes nothing a send can see until it succeeds.
  - `packages/pi-sdk-driver/src/session-supervisor.ts`: move the credential check at the end of `ensureSendBilling` into a new private method, `requireBillingCredential(provider: string, billing: BillingType): void`. It throws `missingCredentialMessage(provider, billing)` under the same conditions as today. `ensureSendBilling` calls it with the thread's billing type.
  - In `setSessionModel`: when `picked` is set, call `this.requireBillingCredential(picked.provider, picked.billing)` and do not call `registry.getApiKeyAndHeaders`. When `picked` is not set, keep the `getApiKeyAndHeaders` check as before round 1. Remove the line that sets `record.billingHolder.billing = picked` before the check, and the restore line. `storeBilling` alone changes the holder, after `appendModelChange`, as today. The check reads files only, without touching the live view. So it also needs no `authHeader` workaround, and the R1.2 test still passes.
  - Test: in `thread-billing.test.mts`, add "a pending billing pick does not change the credential of a send". Build it from `repick-race-repro.mts`. Save an `anthropic` key and create an `anthropic` thread with billing `plan`. Replace `record.session.modelRuntime.getAuth` with a version that waits on a promise and then throws, for `claude-sonnet-4-6` only. Start `setSessionModel` to that model with billing `api`, without awaiting it. `await Promise.race([started, pick])`, where `started` resolves when the held `getAuth` runs.
    - If `started` won: send, and assert that the request carries the plan token and no `x-api-key`. Then release the hold, and assert that the pick rejects and the config still has billing `plan`.
    - If the pick won: assert that it succeeded and the config has billing `api`.
    - It fails before the fix: the held branch runs, and the send carries the API key.
- [ ] R2.3 Run the two new tests, `thread-billing.test.mts`, `bundled-claude-bridge.test.mts`, `thread-title-generator.test.mts`, `generated-title.test.mts` and `pnpm check`.

Refuted findings: none. No scenario changes in this round.
