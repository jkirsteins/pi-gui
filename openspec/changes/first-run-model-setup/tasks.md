## 0. Start

- [x] 0.1 Read `design.md`. Merge `origin/jk` into the branch (never rebase) and run `pnpm install` once. The branch is more than 500 commits behind, so do this before any code.
- [x] 0.2 Commit the change folder with the first passing scenario. Open a draft pull request with `--base jk` at the first push. Commit and push after each passing scenario.

## 1. The saved billing type (design decisions 1, 2 and 5)

- [x] 1.1 Write the first test in `apps/desktop/tests/core/default-billing.spec.ts` and see it fail. Take the plan sign-in and the fake server from `model-picker-billing.spec.ts`; move them to a shared helper, do not copy them. Check the credential of every request, not the number of requests: on `jk` one message sometimes sends two.
- [x] 1.2 Add `defaultModelBilling` to `app-store-persistence.ts` and `defaultBilling` to `RuntimeSettingsSnapshot`. Add `billing` to `setDefaultModel` in `ipc.ts`, `preload.ts`, `register-desktop-ipc.ts` (`expectOptionalBilling`) and `app-store.ts`.
- [x] 1.3 Use it in `newThreadDefaults`, `use-new-thread-controller.tsx`, `buildCreateSessionOptions` and `app-store-worktree.ts`. Check that a start with another model does not get the default's billing type.
- [x] 1.4 Move the default rows to `features/settings/default-model-rows.tsx` and list one line per model and billing type. Make the first test pass.
- [x] 1.5 Write the test for the removed key and make it pass.
- [x] 1.6 Write the phone test in `tests/unit/phone-start.spec.ts`, then change `phone-start.ts`.
- [x] 1.7 Write the Default test in `tests/unit/thread-default.spec.ts`, then change `electron/orchestration/thread-default.ts`.

## 2. The setup decision (design decision 3)

- [x] 2.1 Write `tests/unit/model-setup.spec.ts`, then `electron/application/model-setup.ts`.
- [x] 2.2 Add `modelSetup` to `app-store-persistence.ts`, `modelSetupOpen` to the desktop state, and `finishModelSetup` to `ipc.ts`, `preload.ts`, `register-desktop-ipc.ts` and `app-store.ts`. Add the call to the list in `tests/unit/settings-actions-use-helper.spec.ts`.

## 3. The panel (design decision 4)

- [x] 3.1 Write the two tests in `tests/core/model-setup.spec.ts` and see them fail.
- [x] 3.2 Move the API key dialog and the settings handlers to shared files. Run `provider-api-keys`, `provider-settings`, `responsive-settings-actions` and `remaining-responsive-actions` after the move and before the panel exists.
- [x] 3.3 Add `features/threads/model-setup-panel.tsx` and show it in `new-thread-view.tsx`. Make both tests pass.
- [x] 3.4 Run `node scripts/check-client-core-owner.mjs`. Only moved counts may change.
- [x] 3.5 Put screenshots of the panel in the pull request: closed, both makers open, and a narrow window.

## 4. Existing tests

- [x] 4.1 Add a helper `skipModelSetup(window)` to `tests/helpers/electron-app.ts` that presses "Skip". Use it in each test that starts with no credential and no default model and then needs the message box. Known: "refreshing after a provider becomes available auto-enables that provider's models" and "settings do not show stale enabled-model pills when no providers are connected" in `new-thread-composer.spec.ts`.
- [x] 4.2 Regression run: the core lane for every spec with `withDefaultModel: false`. `design.md` lists the tests that already fail on `jk`.
- [x] 4.3 Run `pnpm check`.
- [x] 4.4 Regression run: `app-quit.spec.ts` and `model-setup.spec.ts`. An exit that is slow only after `will-quit` is TASK-466, not this change.

## Review fix round 1

All 8 blocking findings are accepted. `design.md`, "Review fix round 1", has the evidence. No requirement or scenario changes: each fix makes the code do what the contract already says. Write each test first and see it fail on a00617c00.

- [x] F1 One save of the default at a time, and the billing type is on disk first (findings 2 and 3). In `setDefaultModel` in `app-store.ts`, both modes: wait for the save before it, set the entry, `await saveSetting(restore)`, then call the driver. When the driver call fails, restore the entry and schedule a write. A failed write shows the error of `saveSetting` and makes no driver call. The saved format does not change. Tests: new `tests/unit/default-model-save.spec.ts`, "a failed default save does not touch a later one", in both modes, with the store set up as in `overtaken-edit.spec.ts`; in `tests/core/default-billing.spec.ts`, "a default that cannot be saved is not shown as saved" (`chmod 0o555` on the user data folder; the select goes back to `Plan` and an alert shows).
- [x] F2 Read the project settings of the folder the thread runs in (finding 5). With shared settings, `buildCreateSessionOptions` takes the new worktree's path from `app-store-worktree.ts` and reads `.pi/settings.json` there, not in the root. Per-project mode still reads the root. Test: in `default-billing.spec.ts`, "a worktree start ignores a default only the root folder has" (the first request carries `x-api-key`).
- [x] F3 A thread with a lifecycle role starts on its role model (finding 6). Add `roleStartModel` to `thread-default.ts`: the first model of the role's list that is available, with `defaultBillingOf`. Share the role lookup with `threadDefault`; do not copy it. Use it in `buildCreateSessionOptions` (child threads pass their brief) and in `createThreadSession` in `app-store-worktree.ts` when the model-picked flag is not set. There it comes before the model in the input, because New thread also sends the default as a model. With no role, or no role model available, nothing changes. Tests: in `default-billing.spec.ts`, "a lifecycle thread runs on its role model when the default's key is gone" (fake `claude` as in `claude-bridge-models.spec.ts`; the thread runs on `claude-bridge/claude-opus-5-6` and no request asks for Haiku 4.5); in `tests/unit/thread-default.spec.ts`, "a role thread starts on its role model" (lead; reviewer with only the fallback available; helper and freeform get none).
- [x] F4 Keep a default whose credential is gone (findings 7 and 8). In `contracts/new-thread.ts`, `newThreadDefaults` also keeps the default when its saved billing type has no credential, but not when the model is switched off. In `model-onboarding.ts`, the missing-credential notice comes before the "No models available" return. Add `defaultModelReady(runtime)`, a default model and no missing billing, and use it for "Done" in `model-setup-panel.tsx`. Tests: in `tests/unit/model-onboarding.spec.ts`, "a default whose only credential is gone is named"; in `tests/unit/model-setup.spec.ts`, "Done needs a default that can send" (both credentials, plan only, no credential, model switched off).
- [x] F5 Decide the setup from the settings of all open projects (finding 4). Call `decideModelSetup` in `refreshState` after the scoped settings are read. `nextModelSetup` takes all loaded runtimes, the app-wide settings and the scoped settings; a default in any of them gives `"done"`. With no providers known it stays undecided. Test: in `tests/unit/model-setup.spec.ts`, "a default in a project that is not loaded counts"; the existing test only changes its call. Also run `tests/core/model-setup.spec.ts`.
- [x] F6 Refuse a phone start whose model or billing type changed since the phone was told (finding 1). `phone-start.ts` keeps, per project, the last options it sent. Compare the provider, model and billing type of the pick, or of the default without a pick. When they differ, refuse with "The model or its billing changed on the desktop. Check it and start again.", send the options again, and keep the refusal as the answer to a repeat of the same start id. A pick with no options sent since the app started is refused too; a start without a pick is not, because older phones never ask for options. No protocol change. Test: in `tests/unit/phone-start.spec.ts`, "a phone start is refused when its billing changed after the list was sent". Tests there that send a pick must ask for the options first.
- [x] F7 Regression run: `pnpm check`, the scenario checks below, `phone-start-live.spec.ts`, `new-thread-composer.spec.ts` and `model-picker-billing.spec.ts`.

## Review fix round 2

All 4 blocking findings are accepted. `design.md`, "Review fix round 2", has the evidence and what each fix reads. No requirement or scenario changes. Write each test first and see it fail on 89b498964. Run single tests with the unit or core form of the scenario checks below.

- [x] G1 The setup is decided wherever a runtime is shown (finding 2). Cause: only `refreshState` decides, but New thread loads its runtime with `loadWorkspaceRuntime`. Fix: move the `decideModelSetup` call from `refreshState` to the start of `serializeEffectiveRuntimeState`, with the app-wide and the scoped settings it already gets. No `loadRuntimes` check: with no providers the decision stays open. Test: in `tests/core/model-setup.spec.ts`, "a project the app already knows opens the setup" and "a project the app already knows with a default elsewhere opens no setup". Start once with an empty profile, quit, remove `modelSetup` from `ui-state.json`, start with no folder argument, and open New thread. Each project needs a `favicon.svg`, and the test waits for `iconUrl` before it quits: without a saved icon the icon scan hides the fault. In the second test the app is in `per-repo` mode, the first project has the default in `.pi/settings.json`, and a project added later is the one New thread loads; check that only that one is in `runtimeByWorkspace`. The second test also passes without the fix; it guards round 1. `setupBillingApp` needs its user data folder and a start without a folder. Command: core form, `model-setup.spec.ts -g "already knows"`.
- [ ] G2 One saved billing type per settings owner and model (finding 1). Cause: the new model's entry replaces the old one while pi still names the old model. Fix, in `default-model-billing.ts`: the key of a record is the owner, provider and model. `savedDefaultBilling` looks up the default's model for the owner, then for `"app"`. `withDefaultBilling` changes only that model's entry. In `setDefaultModel`, `restore` puts the records from before the save back; saves run one at a time, so this is safe. The value format and its validation do not change. Test: in `tests/unit/default-model-save.spec.ts`, "a start keeps its billing type while another default is saved", in both modes: save `old` with `api`, hold the driver call for `new` with `plan`, and call `buildCreateSessionOptions` with pi's default at `old` (`api`) and at `new` (`plan`); then fail the save and check `old` again. Command: unit form, `default-model-save.spec.ts`.
- [ ] G3 The role check loads the runtime it needs (finding 3). Cause: it reads the runtime from memory, and a project that no window has shown has none. Fix: `roleStartModelFor` in `app-store.ts` becomes async. For a thread with a role it awaits `ensureRuntimeLoaded(workspaceId)`; without a role it returns at once and loads nothing. Export `roleOf` for that. Await it in `buildCreateSessionOptions` and in `app-store-worktree.ts`, and change the type in `app-store-workspace.ts` and the fakes. Tests: in `default-model-save.spec.ts`, "a role thread of a project that is not loaded starts on its role model"; in `tests/core/default-billing.spec.ts`, extend "a lifecycle thread runs on its role model when the default's key is gone": select the worktree thread, start again with no folder argument, check that only the worktree's runtime is loaded, and start a second thread in the root. Commands: unit form, `default-model-save.spec.ts`; core form, `default-billing.spec.ts -g "lifecycle thread runs"`.
- [ ] G4 The phone's default has the billing type of its label (finding 4). Cause: with no saved billing type the comparison sees none on both sides, and the driver chooses at the start. Fix: in `optionsOf` in `phone-start.ts`, the default's billing type is the saved one, else that of its entry in `pickerModels`. The saved one stays first: a saved `API key` whose key is gone must not become the plan. Also refuse a start without a pick when no list was sent since the app started and the phone shows options (protocol version 6 or later, from `phoneVersion` in `phone-view.ts`): its form can be from before a restart. Test: in `tests/unit/phone-start.spec.ts`, "a default without a saved billing type is refused when the one its label showed changed", with an older phone, no list sent, and a plan added after the list. Use a project that no other test there uses, because the sent lists stay in memory. "a valid phone start ..." now expects `billing: "api"`. `phone-start-live.spec.ts` must ask for the options before it starts. Command: unit form, `phone-start.spec.ts`.
- [ ] G5 Regression run: `pnpm check`, the scenario checks below, `default-billing.spec.ts`, `model-setup.spec.ts` and `phone-start-live.spec.ts`.

## Scenario checks

### model-setup

#### A first start without a usable maker opens the setup panel

- The credentials and the saved default decide: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-setup.spec.ts -g "the credentials and the saved default decide whether setup opens"`

#### The setup panel takes the user from makers to defaults

- A new user sets up Anthropic and starts a thread: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-setup.spec.ts -g "a new user sets up Anthropic and starts a thread"`

#### Skip and Done close the setup for good

- A skipped setup stays away: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-setup.spec.ts -g "a skipped setup stays away after a restart"`

### thread-billing

#### The default model has a saved billing type

- New threads bill to the default the user picked in Settings: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/default-billing.spec.ts -g "new threads bill to the default picked in Settings"`

#### A default without its credential is kept and named

- The default's API key is gone: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/default-billing.spec.ts -g "a default whose API key is gone sends nothing"`

#### A phone start bills to the type its label shows

- The phone starts a thread with the billing type it shows: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a phone start bills to the type its label shows"`

#### Default in a running thread uses the saved billing type

- Default in a running thread uses the saved billing type: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-default.spec.ts -g "Default uses the saved billing type of the default model"`
