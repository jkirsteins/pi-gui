# Tasks

## 0. Start

- [x] 0.1 Read `design.md` first and use its names. Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install`, then `pnpm --filter @pi-gui/desktop run build:deps`. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. The failed load (Decision 1)

- [x] 1.1 In `apps/desktop/tests/unit/phone-fake-host.ts`, add `loadModels: async () => undefined` to the host. In `apps/desktop/tests/unit/phone-thread-model.spec.ts`, write "a failed model load still gets an answer, and loaded models are not loaded again". Use `stateOf()` of that file with `runtimeByWorkspace: {}`, a `loadModels` that records the workspace id and rejects, the thread "W1:s1" and the project "W0". For the second part, use `fake.setState` with the full `stateOf()`. See it fail.
- [x] 1.2 In `apps/desktop/electron/remote/phone-view.ts`, add `loadModels` to `PhoneViewHost`, add `answerModelOptions`, use it in both request cases, and let `answer` take `undefined` from a promise. In `apps/desktop/electron/main.ts`, add `loadModels` to the `PhoneView` host.

## 2. The running app (Decisions 1 and 2)

- [x] 2.1 In `apps/desktop/tests/core/remote-api.spec.ts`, write "the phone lists and picks models of projects the desktop has not opened". Give `launchPhoneApp` an optional `extraWorkspaces` and pass it to `startStopWorkRig`. In `seed`, add the model "scripted-two" to the provider "scripted-test" in the agent folder's `models.json`, add "scripted-test/scripted-two" to `enabledModels` in its `settings.json`, and make B's thread with `seedLongSessionFixture`. Create a thread in A with `createNamedThread`, so that the window shows A. Before the phone asks, expect that `getDesktopState(window).runtimeByWorkspace` has no entry for B or C. A thread's phone id is `<workspace id>:<session id>`.
- [x] 2.2 Check that the test fails without the change: remove the `loadModels` call for a moment, run `pnpm --filter @pi-gui/desktop build`, and run the test. Then put the call back, build again and see it pass.

## 3. Finish

- [x] 3.1 Run every command under "Scenario checks", all `apps/desktop/tests/unit/phone-*.spec.ts` files and the baseline checks in `docs/ci-baseline.md`. Review the diff for unused code. Commit and push.

## Review fix round 1

All four findings of the review at f3a2ac011 are accepted. No requirement, scenario text or check command changes. The races in 4.1 to 4.3 also exist on `jk` through other callers of the same functions, but the phone load is a new way to reach them. Prototyped in a scratch clone: each regression test failed before its fix and passed after it. Write each test first and see it fail.

- [x] 4.1 Finding 1, `loadWorkspaceRuntime` in `apps/desktop/electron/application/app-store.ts`. Remember `this.state.runtimeByWorkspace` before `await this.serializeRuntimeStateForCurrentWorkspaces()`. Repeat both steps (`do ... while`) until `this.state.runtimeByWorkspace` is still the same object after the await. Then publish as today. A refresh always publishes a new object, so a newer publish makes the load read the settings again. Keep the loop in this function, not in the shared helper: nothing may run between the comparison and the assignment.
  - Test, in `apps/desktop/tests/unit/workspace-runtime-loads.spec.ts`: `a runtime load does not bring back model settings saved while it waits`. Hold the first serialization, publish `{ A: "new" }` in the state, release the first one with `{ A: "old", B }` and the second one with `{ A: "new", B }`. Expect A new and B present.
- [x] 4.2 Finding 2, driver: `packages/pi-sdk-driver/src/runtime-supervisor.ts`. Add `removals`, a map from workspace id to a count. `removeWorkspace` adds one. `ensureContext` reads the count before its first await and puts the context in `contexts` only when the count is the same at the end. It still returns the context to its caller.
  - Test, in `packages/pi-sdk-driver/test/runtime-supervisor-extension-providers.test.mts`: `a workspace removed during its first load does not keep that load's extension providers`. The project extension waits on a promise before `registerProvider`. Start `getRuntimeSnapshot`, wait until the extension runs, call `removeWorkspace`, release it and await the load. Delete the extension file and ask again with the same workspace id. Expect no provider of that extension.
- [x] 4.3 Finding 2, store: `app-store.ts` and `apps/desktop/electron/workspace/app-store-workspace.ts`. Add `runtimeRemovals` (id to count), `workspacesBeingRemoved` (a set) and `whileRemovingWorkspace<T>(workspaceId, remove: () => Promise<T>): Promise<T>`: add one to the count, put the id in the set, run `remove`, and take the id out in `finally`. Keep the method private, add it to `WorkspaceOwnerHost`, and pass it in the `createWorkspaceOwner({...})` call in the constructor. The owner's `removeWorkspace` runs its driver call and its `refreshState` inside it. `ensureRuntimeLoaded` returns at once for an id in the set. It reads the count before its load, does not enter or repeat the generation loop once the count changed, and then returns without filling `runtimeByWorkspace`.
  - Add the two new fields to the `ensureRuntimeLoaded` stubs in `workspace-runtime-loads.spec.ts`.
  - Test, in the same file: `a workspace removed during its first load does not get that load's models`. Cover both cases: the project stays removed (no entry), and the project is added again and loaded before the old load ends (the entry of the new load stays). Also expect that no load starts while `remove` runs.
- [x] 4.4 Finding 3, the test "a failed model load still gets an answer, and loaded models are not loaded again" in `apps/desktop/tests/unit/phone-thread-model.spec.ts`. In both parts, expect that the `thread_model_options` answer has `content.thread` "W1:s1" and the `new_thread_options` answer has `content.project` "W0". Check that it fails with the reviewer's `wrong-project.cjs`.
- [x] 4.5 Finding 4: the cost lines are under "Scenario checks". The core check was measured by the implementer, the unit check in this round (2.5 s).
- [ ] 4.6 Run both scenario checks, `workspace-runtime-loads.spec.ts`, all `apps/desktop/tests/unit/phone-*.spec.ts` files, `pnpm --filter @pi-gui/pi-sdk-driver test` and `pnpm check`. Commit and push.

## Scenario checks

### desktop-remote-api

#### The desktop loads a project's models before it sends them to the phone

- The phone lists and picks models of projects the desktop has not opened: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/remote-api.spec.ts --grep "the phone lists and picks models of projects the desktop has not opened"`
  (about 56 s)
- A failed load still gets an answer, and loaded models are not loaded again: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts --grep "a failed model load still gets an answer, and loaded models are not loaded again"`
  (about 3 s)
