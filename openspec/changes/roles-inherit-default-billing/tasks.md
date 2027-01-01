## 1. Base

- [ ] 1.1 Check that pull request #327 is merged into `jk`, and merge `origin/jk` into this branch before the pull request is opened. Stop and tell the lead when it is not merged, or when `savedDefaultBilling`, `roleStartModel` or `defaultBillingOf` no longer exist. Also check that `openspec/specs/thread-billing/spec.md` has the requirement "Default in a running thread uses the saved billing type"; this change modifies it.
- [ ] 1.2 For each scenario below, write or change its test first and see it fail.

## 2. Role table and plugin

- [ ] 2.1 In `plugins/lifecycle/roles.json`, replace the provider `claude-bridge` with `anthropic` in every entry and in the reviewer's fallback. Change the example in the `switch_worker_model` tool description in the same way.
- [ ] 2.2 Add `plugins/lifecycle/src/billing.ts`. It reads the last `pi-gui-billing` entry of the session and gives the sentence that says what is missing for a provider and that billing type: the text of `missingCredentialMessage`, or `This thread bills to an API key, and openai-codex models cannot bill to an API key.` Without a stored type it says that the model has no sign-in and points to Settings > Providers. For a model the registry does not know, the message says that the model is not known.
- [ ] 2.3 Use that sentence in `applyLeadModel` and `assignRole` in `plugins/lifecycle/extensions/lifecycle.ts`, in place of the `/login` text. Put it in the error of a blocked worker too.
- [ ] 2.4 In `gateAgent`, check `ctx.modelRegistry.hasConfiguredAuth(model)` before the call, and throw the sentence when it is false.
- [ ] 2.5 Change the provider names in `roles.test.ts`, `lifecycle-lead-model.test.ts`, `lifecycle-model-fallback.test.ts` and `lifecycle-gate-runs.test.ts`. Replace the test "every role but the reviewer runs through the Claude Code bridge" with one that finds no `claude-bridge` in the table. In the test of the babysitter and the other roles, also check that no entry has another field than `model`, `effort` and `fallback`.
- [ ] 2.6 Add a test that compares the plugin's sentences with `missingCredentialMessage`.

## 3. Driver

- [ ] 3.1 Add `lockedBilling?: BillingType` to `SessionConfig` in `packages/session-driver/src/types.ts`. Set it in `sessionConfigOf` when the last `lifecycle-role` entry has `kind: "role"` and a billing type is stored.
- [ ] 3.2 In `packages/pi-sdk-driver/src/session-supervisor.ts`, store the locked type for the new provider in `adoptSessionNameAndConfig` and in `ensureSendBilling`, when a role thread is on another provider of `BILLING_PROVIDER_IDS` than the stored one.
- [ ] 3.3 In `requireBillingCredential`, refuse `openai-codex` with `api`, with the text in the spec.
- [ ] 3.4 In `checkModelPick`, give a role thread's pick without a type the locked type when its provider is in `BILLING_PROVIDER_IDS`. Do the check of 3.3 first. Then refuse a pick whose type is not the locked type, with the text in the spec.

## 4. Desktop

- [ ] 4.1 In `apps/desktop/electron/application/app-store.ts` and `orchestration/thread-default.ts`, work out the inherited type and the start model as decision 1 of `design.md` says. Remove the comment and the rule that a role never takes the default's type.
- [ ] 4.2 Give `threadDefault` the thread's `lockedBilling`, as decision 5 says.
- [ ] 4.3 Filter `modelChoices` in `apps/desktop/contracts/model-options.ts` on `lockedBilling`. Pass the field to the model picker. Pass the thread's config to `buildModelOptions` in `slashOptionsForCommand` and `slashOptionEmptyState`.
- [ ] 4.4 Add the billing label to the facts in `crates/pi-client-core/src/picker.rs` and `crates/pi-client-wasm/src/picker.rs`, and to `pickerView`. Send it from `model-selector.tsx`.
- [ ] 4.5 In `apps/desktop/tests/core/default-billing.spec.ts`, replace the test "a lifecycle thread runs on its role model when the default's key is gone". This change reverses it.
- [ ] 4.6 In `thread-default.spec.ts`, change the lead's expected result in "Default uses the saved billing type of the default model" and the models in "a role thread starts on its role model".
- [ ] 4.7 Change the other tests that expect the button text `Default` for a model with a billing type, or a `claude-bridge` role model. Look in `new-thread-notice-slot`, `remaining-responsive-actions`, `model-scope-toggle` and `model-picker-billing`.

## 5. Finish

- [ ] 5.1 In `openspec/specs/bundled-claude-bridge/spec.md`, remove "which the lifecycle's roles and gate check use" from the Purpose.
- [ ] 5.2 Note in the backlog task TASK-470.17 that its fix is done for lifecycle role threads only.
- [ ] 5.3 Run every check below, the whole lifecycle plugin test suite, the driver tests and the desktop unit tests.

## Scenario checks

### role-models

#### Role models and default efforts

- The designer and the lead default to Opus at medium: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the designer and the lead run on Opus at medium by default"`
- The babysitter runs on Sonnet and the other roles keep their models: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the babysitter runs on Sonnet at medium and the other roles keep their models"`

#### A designer brief starts a designer at medium by default

- A designer at high needs a reason: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a designer brief at high needs a Reason line and a designer at medium does not"`

#### A lead runs on the role table's lead model and effort

- A lead with untouched pickers gets the table model and effort: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead started with untouched pickers runs on the table's lead model and effort"`
- A picked model is kept: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose model was picked in the composer keeps it and takes the table effort"`
- A picked effort is kept: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose effort was picked in the composer keeps it and takes the table model"`
- Workflow and start_thread leads get the table model and effort: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a workflow subtask lead and a start_thread lead run on the table's lead model and effort"`

#### A missing lead model does not block the lead

- The table's lead model is not available: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-lead-model.test.ts "a lead whose table model is not available keeps its model, leads, and says so"`

#### The reviewer falls back to Opus 5.6 when its model cannot be used

- Only the reviewer has a fallback: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "only the reviewer has a fallback model, and it is Opus on anthropic"`
- Reviewer model has no sign-in or is unknown: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer whose OpenAI model cannot be set runs on Opus and says so" && node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer whose OpenAI model is unknown runs on Opus and says so"`
- Reviewer model is available: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer with its OpenAI model available runs on it without a fallback message"`
- Neither model can be used: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "a reviewer is blocked when neither its model nor its fallback can be set"`
- Other roles do not fall back: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "an implementer whose model cannot be set is blocked and tries no fallback"`

#### A role says which sign-in is missing

- Each role names what is missing for its billing type: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-model-fallback.test.ts "each role names what is missing for its billing type"`

### gate-runs

#### A gate call uses the role table's gate model and effort

- A gate call carries the gate model and its effort: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-gate-runs.test.ts "a gate call uses the role table's gate model and effort"`
- A gate without the sign-in fails and says so: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-gate-runs.test.ts "a gate without the sign-in fails and says so"`

### thread-billing

#### A thread's billing type has a default and is kept

- A thread's billing type follows the plan sign-in at its first send and then stays: `pnpm build:shared && node --test --test-name-pattern "a thread's billing type follows the plan sign-in at its first send and then stays" packages/pi-sdk-driver/test/thread-billing.test.mts`
- A thread on openai defaults to the API key although a ChatGPT sign-in is stored: `pnpm build:shared && node --test --test-name-pattern "a thread on openai defaults to the API key although a ChatGPT sign-in is stored" packages/pi-sdk-driver/test/thread-billing.test.mts`

#### Default in a running thread uses the saved billing type

- Default in a running thread uses the saved billing type: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-default.spec.ts -g "Default uses the saved billing type of the default model"`

#### A lifecycle role thread inherits the default's billing type

- A lead and its worker bill to the default's API key: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/default-billing.spec.ts -g "a lead and its worker bill to the default's API key"`
- A picked lead keeps its billing type and its worker takes the default's: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/default-billing.spec.ts -g "a picked lead keeps its billing type and its worker takes the default's"`
- A role thread without the default's credential sends nothing: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/default-billing.spec.ts -g "a role thread without the default's credential sends nothing"`
- The start model follows the inherited billing type: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-default.spec.ts -g "the start model follows the inherited billing type"`

#### A lifecycle role thread keeps its billing type

- No route changes a role thread's billing type: `pnpm build:shared && node --test --test-name-pattern "no route changes a role thread's billing type" packages/pi-sdk-driver/test/thread-billing.test.mts`
- The lists offer only the thread's own billing type: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-options.spec.ts -g "the lists offer only the thread's own billing type"`
- Default keeps a lead's billing type after the default changed: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/default-billing.spec.ts -g "Default keeps a lead's billing type after the default changed"`

### model-picker

#### One pick sets the thread's model and billing type

- A thread started on the API key bills to the API key from its first request: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread started on the API key bills to the API key from its first request"`
- A thread switched to the API key stays on it after a restart: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread switched to the API key stays on it after a restart"`
- A thread on Extra usage stays on it after a restart: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-picker-billing.spec.ts -g "a thread on Extra usage stays on it after a restart"`

#### The model and effort pickers have a Default line

- The user picks values and goes back to Default: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/picker-default.spec.ts -g "the user picks values and goes back to Default"`
- New thread asks for a model when there is no default model: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-composer.spec.ts -g "new thread hides the onboarding notice after picking a thread model"`

#### Default gives a running thread the value pi-gui would use now

- Each kind of thread has its own default: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-default.spec.ts -g "each kind of thread has its own default"`
