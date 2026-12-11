## 1. Revert the wait-outside-the-queue code

- [x] 1.1 Run `git fetch origin` and `git merge origin/jk` (no rebase). Then restore the files this branch changed from `origin/jk`: `git checkout origin/jk -- apps/desktop/electron/application/app-store.ts apps/desktop/electron/conversation/app-store-composer.ts apps/desktop/electron/ipc/register-desktop-ipc.ts apps/desktop/src/features/conversation/hooks/use-session-composer.tsx apps/desktop/tests/core/runtime-process.spec.ts`. This removes `waitForComposerCommands`, `draftAtSend`, `composerDraftFor`, `keepComposerDraft`, the renderer thread guard, the IPC handler change and the 4 extra tests. Check with `git diff origin/jk -- apps/desktop` that only OpenSpec files differ.

## 2. Test first

- [x] 2.1 In `apps/desktop/tests/core/runtime-process.spec.ts`, rename the test "a slash command sent while pi starts runs once it is ready" to "a slash command sent while pi starts is kept until pi is ready". Keep its setup (thread "Command A", relaunch with `PI_APP_TEST_RUNTIME_START_GATE` held).
- [x] 2.2 Its body, after the header shows "Command A":
  - Read `const aId = await sessionIdOf(rig.window, "Command A")`.
  - Fill the composer with `/record-run` and press Enter.
  - Expect `status(rig.window)` to contain "Starting pi...".
  - Expect the composer to have the value "/record-run".
  - Expect `rig.window.getByTestId("composer-error-banner")` to contain "Send the command again".
  - Press `desktopShortcut(",")` and expect `settings-surface` visible with `{ timeout: 5_000 }`. Press Escape.
  - Expect `existsSync(startGate)` to be true and `runs()` to be 0.
  - Remove the gate file. Expect `status(rig.window)` to have count 0.
  - Focus the composer and press Enter. `expect.poll(runs).toBe(1)`.
  - Find A's family pid with `(await processes(rig.harness)).find((p) => p.kind === "family" && p.family.endsWith("::" + aId))`. Expect the trimmed content of `command-runs.log` to equal `run <that pid>`.
  - Expect the composer value "".
- [x] 2.3 Run it on the restored code and confirm it fails: on `jk` the composer is empty after the first Enter.

## 3. Refuse until pi is ready

- [x] 3.1 In `apps/desktop/electron/runtime/runtime-families.ts`, add `acceptsCommands(ref: SessionRef): boolean` to `RuntimeRouter`, next to `statusOf`. It returns true only when `this.families.get(this.familyKeyOf(ref))?.state` is `"ready"` or `"busy"`.
- [x] 3.2 In `apps/desktop/electron/conversation/app-store-composer.ts`, add `runtimeAcceptsCommands(sessionRef: SessionRef): boolean` to the `ComposerStore` interface. In `apps/desktop/electron/application/app-store.ts`, where the composer store object is built (next to `mcpSendBlock`), add `runtimeAcceptsCommands: (sessionRef) => this.runtimeRouter.acceptsCommands(sessionRef)`.
- [x] 3.3 In `submitComposer` in `app-store-composer.ts`, right after the MCP-block `if`, add:
  ```ts
  // A slash command needs the thread's commands from a ready pi. Refuse it instead of waiting,
  // so it never holds the window queue; the text stays for the user to send again.
  if (text.startsWith("/") && !store.runtimeAcceptsCommands(sessionRef)) {
    store.conversationState.composerDraftsBySession.set(sessionKey(sessionRef), textInput);
    return store.withSessionError(sessionRef, SLASH_COMMAND_BEFORE_READY_ERROR);
  }
  ```
  Define `const SLASH_COMMAND_BEFORE_READY_ERROR = "pi is not ready yet. Send the command again once it is.";` near `SHELL_FROM_AGENT_ERROR`.
- [x] 3.4 Run the test from 2.1 and confirm it passes.

## 4. Verify

- [x] 4.1 Rerun in `runtime-process.spec.ts`: "new thread shows Starting pi and starts the thread once pi is ready", "opening a thread shows Starting pi until its runtime is ready", "the window keeps reacting while an extension blocks its family's process", and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-submit-dispatch.spec.ts apps/desktop/tests/unit/runtime-families.spec.ts`.
- [x] 4.2 Run typecheck, lint and prettier for `apps/desktop` as in `docs/ci-baseline.md`.

## Review round 1 findings (PR #79 at 1eb897f1)

- Finding 1 (cached commands survive a crash): closed by construction. A crashed family is not `ready`, so the command is refused at once; the next use restarts pi as today.
- Finding 2 (a newer draft is erased): closed by construction. No submit is in flight after the refusal, so nothing writes the draft later.
- Finding 3 (a failed wait puts the text in another thread): closed by construction. The refusal returns at once, before the user can switch threads.
- Finding 4 (the run is not tied to thread A): closed. Task 2.2 checks that the one run was in A's runtime process.
- Finding 5 (threads created through `createNamedThread`): refuted earlier. Thread creation is setup in a first app run, and `createNamedThread` is the shared helper used across this spec file.

## Review fix round 2 (PR #79 at 9947e3c8)

- [x] R2.1 Readiness uses the same existing-family lookup as request routing (finding 1).
  - In `apps/desktop/electron/runtime/runtime-families.ts`, change `RuntimeRouter.acceptsCommands` to read the family as `familyFor` does, without creating one: `const key = this.familyKeyOf(ref); const state = (this.families.get(key) ?? this.homes.get(key))?.state;`. Keep `return state === "ready" || state === "busy";`. Do not change `statusOf`.
  - Test, written first, in `apps/desktop/tests/unit/runtime-families.spec.ts`: "a thread an extension created in a ready process accepts commands". Build a `World` and router. Set `world.onRequest` so that when the request method is `"openSession"` for `ref("lead")`, it calls `world.call(process, "views.changed", [{ target: ref("made"), generation: "g" }])`, as the fork test does. Await `router.request(ref("lead"), "openSession", [ref("lead")])`. Expect `router.acceptsCommands(ref("lead"))` to be true and `router.acceptsCommands(ref("made"))` to be true. Also expect `router.acceptsCommands(ref("elsewhere"))` to be false.
  - Fails before the fix: `ref("made")` is only in `homes`, so `acceptsCommands` returns false.
  - Run: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts`.

- [x] R2.2 The scenario check proves the resend caused the run (finding 2).
  - In the test "a slash command sent while pi starts is kept until pi is ready", after `await expect(status(rig.window)).toHaveCount(0);` and before the second Enter, add:
    - poll `getDesktopState(rig.window)` until `sessionCommandsBySession["<A's workspace id>:" + aId]` contains a command named `record-run` (pi is ready and its commands are loaded);
    - `await rig.window.waitForTimeout(1_000);`
    - `expect(await runs()).toBe(0);`
    - focus the composer and expect the `slash-menu` test id to be visible: A's commands are loaded, so the slash menu opens for "/record-run";
    - press Enter, then expect `slash-menu` to be gone and the composer value to be "/record-run " (Enter on an open menu, in `use-slash-menu.tsx`, only applies the selection);
    - press Enter again, then `expect.poll(runs).toBe(1)` as before.
  - The menu makes the resend deterministic. Before, the first Enter either sent the command or only picked it from the menu, depending on whether A's commands had reached the renderer yet. Waiting for the commands first means the menu is always open, so the steps above always take two Enters. Do not change `use-slash-menu.tsx`.
  - Read the workspace id from `getDesktopState(rig.window).selectedWorkspaceId` while A is selected.
  - Fails before the fix only against the reviewer's mutant (`/tmp/pi-pr79-r1.zvHS3O/mutation.config.ts`), which runs the command on readiness: the new check sees 1 run. Rerun that mutation config after the change and confirm it now exits non-zero.

- [x] R2.3 Rerun the scenario check, `apps/desktop/tests/unit/runtime-families.spec.ts`, and typecheck, lint and prettier for `apps/desktop`.

No scenario text changes. Finding 1 is already covered by "while a thread's runtime is neither ready nor busy": the fix makes the code match that wording. Finding 2 only makes the existing check enforce the existing AND, "sending the command again with Enter makes it run".
