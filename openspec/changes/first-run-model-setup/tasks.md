## 0. Start

- [ ] 0.1 Read `design.md`. Merge `origin/jk` into the branch (never rebase) and run `pnpm install` once. The branch is more than 500 commits behind, so do this before any code.
- [ ] 0.2 Commit the change folder with the first passing scenario. Open a draft pull request with `--base jk` at the first push. Commit and push after each passing scenario.

## 1. The saved billing type (design decisions 1, 2 and 5)

- [ ] 1.1 Write the first test in `apps/desktop/tests/core/default-billing.spec.ts` and see it fail. Take the plan sign-in and the fake server from `model-picker-billing.spec.ts`; move them to a shared helper, do not copy them. Check the credential of every request, not the number of requests: on `jk` one message sometimes sends two.
- [ ] 1.2 Add `defaultModelBilling` to `app-store-persistence.ts` and `defaultBilling` to `RuntimeSettingsSnapshot`. Add `billing` to `setDefaultModel` in `ipc.ts`, `preload.ts`, `register-desktop-ipc.ts` (`expectOptionalBilling`) and `app-store.ts`.
- [ ] 1.3 Use it in `newThreadDefaults`, `use-new-thread-controller.tsx`, `buildCreateSessionOptions` and `app-store-worktree.ts`. Check that a start with another model does not get the default's billing type.
- [ ] 1.4 Move the default rows to `features/settings/default-model-rows.tsx` and list one line per model and billing type. Make the first test pass.
- [ ] 1.5 Write the test for the removed key and make it pass.
- [ ] 1.6 Write the phone test in `tests/unit/phone-start.spec.ts`, then change `phone-start.ts`.
- [ ] 1.7 Write the Default test in `tests/unit/thread-default.spec.ts`, then change `electron/orchestration/thread-default.ts`.

## 2. The setup decision (design decision 3)

- [ ] 2.1 Write `tests/unit/model-setup.spec.ts`, then `electron/application/model-setup.ts`.
- [ ] 2.2 Add `modelSetup` to `app-store-persistence.ts`, `modelSetupOpen` to the desktop state, and `finishModelSetup` to `ipc.ts`, `preload.ts`, `register-desktop-ipc.ts` and `app-store.ts`. Add the call to the list in `tests/unit/settings-actions-use-helper.spec.ts`.

## 3. The panel (design decision 4)

- [ ] 3.1 Write the two tests in `tests/core/model-setup.spec.ts` and see them fail.
- [ ] 3.2 Move the API key dialog and the settings handlers to shared files. Run `provider-api-keys`, `provider-settings`, `responsive-settings-actions` and `remaining-responsive-actions` after the move and before the panel exists.
- [ ] 3.3 Add `features/threads/model-setup-panel.tsx` and show it in `new-thread-view.tsx`. Make both tests pass.
- [ ] 3.4 Run `node scripts/check-client-core-owner.mjs`. Only moved counts may change.
- [ ] 3.5 Put screenshots of the panel in the pull request: closed, both makers open, and a narrow window.

## 4. Existing tests

- [ ] 4.1 Add a helper `skipModelSetup(window)` to `tests/helpers/electron-app.ts` that presses "Skip". Use it in each test that starts with no credential and no default model and then needs the message box. Known: "refreshing after a provider becomes available auto-enables that provider's models" and "settings do not show stale enabled-model pills when no providers are connected" in `new-thread-composer.spec.ts`.
- [ ] 4.2 Regression run: the core lane for every spec with `withDefaultModel: false`. `design.md` lists the tests that already fail on `jk`.
- [ ] 4.3 Run `pnpm check`.
- [ ] 4.4 Regression run: `app-quit.spec.ts` and `model-setup.spec.ts`. An exit that is slow only after `will-quit` is TASK-466, not this change.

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
