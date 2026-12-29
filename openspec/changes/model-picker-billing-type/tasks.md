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
