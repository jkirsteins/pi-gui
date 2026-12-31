# Tasks

## 0. Start

- [ ] 0.1 Read `design.md` first and use its names. Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install`, then `pnpm --filter @pi-gui/desktop run build:deps`. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. The failed load (Decision 1)

- [ ] 1.1 In `apps/desktop/tests/unit/phone-fake-host.ts`, add `loadModels: async () => undefined` to the host. In `apps/desktop/tests/unit/phone-thread-model.spec.ts`, write "a failed model load still gets an answer, and loaded models are not loaded again". Use `stateOf()` of that file with `runtimeByWorkspace: {}`, a `loadModels` that records the workspace id and rejects, the thread "W1:s1" and the project "W0". For the second part, use `fake.setState` with the full `stateOf()`. See it fail.
- [ ] 1.2 In `apps/desktop/electron/remote/phone-view.ts`, add `loadModels` to `PhoneViewHost`, add `answerModelOptions`, use it in both request cases, and let `answer` take `undefined` from a promise. In `apps/desktop/electron/main.ts`, add `loadModels` to the `PhoneView` host.

## 2. The running app (Decisions 1 and 2)

- [ ] 2.1 In `apps/desktop/tests/core/remote-api.spec.ts`, write "the phone lists and picks models of projects the desktop has not opened". Give `launchPhoneApp` an optional `extraWorkspaces` and pass it to `startStopWorkRig`. In `seed`, add the model "scripted-two" to the provider "scripted-test" in the agent folder's `models.json`, add "scripted-test/scripted-two" to `enabledModels` in its `settings.json`, and make B's thread with `seedLongSessionFixture`. Create a thread in A with `createNamedThread`, so that the window shows A. Before the phone asks, expect that `getDesktopState(window).runtimeByWorkspace` has no entry for B or C. A thread's phone id is `<workspace id>:<session id>`.
- [ ] 2.2 Check that the test fails without the change: remove the `loadModels` call for a moment, run `pnpm --filter @pi-gui/desktop build`, and run the test. Then put the call back, build again and see it pass.

## 3. Finish

- [ ] 3.1 Run every command under "Scenario checks", all `apps/desktop/tests/unit/phone-*.spec.ts` files and the baseline checks in `docs/ci-baseline.md`. Review the diff for unused code. Commit and push.

## Scenario checks

### desktop-remote-api

#### The desktop loads a project's models before it sends them to the phone

- The phone lists and picks models of projects the desktop has not opened: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/remote-api.spec.ts --grep "the phone lists and picks models of projects the desktop has not opened"`
- A failed load still gets an answer, and loaded models are not loaded again: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts --grep "a failed model load still gets an answer, and loaded models are not loaded again"`
