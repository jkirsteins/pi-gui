## 1. Test first

- [x] 1.1 In `apps/desktop/tests/helpers/scripted-openai-server.ts`, add `readonly openConnectionCount: () => number;` to `ScriptedOpenAiServer`, with the doc comment `/** Client connections to the server that are open now, including idle keep-alive ones. */`. In `startScriptedOpenAiServer`, after `createServer(...)`, keep a `Set<Socket>` (`import type { AddressInfo, Socket } from "node:net";`): on the server's `"connection"` event add the socket, and on the socket's `"close"` event delete it. Return `openConnectionCount: () => sockets.size`.
- [x] 1.2 Create `apps/desktop/tests/core/app-quit.spec.ts`. Import `readdir` and `writeFile` from `node:fs/promises`, `join` from `node:path`, `expect` and `test` from `@playwright/test`, `launchDesktop`, `makeUserDataDir`, `makeWorkspace`, `seedAgentDir`, `startThreadViaIpc` from `../helpers/electron-app`, and `startScriptedOpenAiServer` from `../helpers/scripted-openai-server`.
- [x] 1.3 In that file, add the test `"quitting with an open provider connection exits within 5 s"` with `test.setTimeout(120_000)`:
  - Start `const server = await startScriptedOpenAiServer(() => ({ text: "Quit test reply" }))`.
  - Create `userDataDir` with `makeUserDataDir()`, `agentDir = join(userDataDir, "agent")`, and a workspace with `makeWorkspace("app-quit-workspace")`.
  - Call `seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false, enabledModels: ["scripted-test/scripted"] })`.
  - Write `settings.json` and `models.json` into `agentDir` exactly as `cross-project-thread-messages.spec.ts` does (provider `scripted-test`, model `scripted`, `baseUrl: server.baseUrl`, `api: "openai-completions"`, `apiKey: "unused"`).
  - Launch with `launchDesktop(userDataDir, { agentDir, initialWorkspaces: [workspace], scrubProviderEnv: true, testMode: "background" })`.
  - Set `let closed = false;`. In `try`: get the window with `harness.firstWindow()`. Call `startThreadViaIpc(window, { prompt: "Say something", provider: "scripted-test", modelId: "scripted" })`. Expect `window.getByTestId("transcript")` to contain "Quit test reply". Then `await expect.poll(() => server.openConnectionCount()).toBeGreaterThan(0)`. Then `const started = Date.now(); closed = true; await harness.close();` and `expect(Date.now() - started).toBeLessThan(5_000)`.
  - In `finally`: `if (!closed) await harness.close();` then `await server.close();`.
- [x] 1.4 In that file, add the test `"quitting leaves no DIPS bounce-tracking database"`: create `userDataDir` with `makeUserDataDir()` and a workspace with `makeWorkspace("app-quit-dips-workspace")`. Launch with `launchDesktop(userDataDir, { initialWorkspaces: [workspace], testMode: "background" })`. Call `await harness.firstWindow()`, then `await harness.close()` (wrap the `firstWindow` call in `try`/`finally` that closes the harness once, as in 1.3). Then `expect((await readdir(userDataDir)).filter((name) => name.startsWith("DIPS"))).toEqual([])`.
- [x] 1.5 Run both scenario commands from `specs/app-quit/spec.md`. Confirm that "quitting leaves no DIPS bounce-tracking database" fails (the folder has `DIPS`). Record whether "quitting with an open provider connection exits within 5 s" passes; on an unloaded machine it is expected to pass already (design.md, spike S2).

## 2. Switch off DIPS

- [x] 2.1 In `apps/desktop/electron/main.ts`, directly after `app.setName("pi");`, add:
  ```ts
  // Chromium writes its bounce-tracking database last at shutdown; under load that held quit for up to a minute.
  const disabledFeatures = app.commandLine.getSwitchValue("disable-features");
  app.commandLine.appendSwitch(
    "disable-features",
    disabledFeatures ? `${disabledFeatures},DIPS` : "DIPS",
  );
  ```
- [x] 2.2 Run both scenario commands from `specs/app-quit/spec.md` and confirm both pass.

## 3. Drop the close-order workaround

- [x] 3.1 In `apps/desktop/tests/core/auto-title-fallback.spec.ts`, change `close` in `launchWithExtensionProvider` to `await harness.close(); await threadServer.close(); await titleServer.close();` and delete the comment `// Servers first: with open connections to them the app does not finish quitting.`
- [x] 3.2 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/auto-title-fallback.spec.ts --repeat-each 8` and confirm all 16 runs pass.

## 4. Verify

- [x] 4.1 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-lifecycle.spec.ts apps/desktop/tests/core/cross-project-thread-messages.spec.ts apps/desktop/tests/core/persistence.spec.ts` and confirm it passes.
- [x] 4.2 Run `pnpm check` and confirm it passes.

## Review fix round 1

Both BLOCKING findings from the review of PR #85 at `d8b761bd` are accepted. R1.1 changes the wording of both scenarios in `specs/app-quit/spec.md`. The spec already holds the new wording, listed at the end of this section. R1.3 was added after a user decision: it adds one requirement and one scenario in `specs/action-feedback/spec.md`.

- [x] R1.1 Both checks accept a killed process as a quit (finding 1, `app-quit.spec.ts:63` and `:83-87`). A process killed with SIGKILL, or ended by `process.exit(0)` before `will-quit`, currently passes both tests. Fix: each test also proves a normal quit. A normal quit means three things: the app emitted `will-quit`, the process exit code is `0`, and the exit signal is `null`.
  1. In `apps/desktop/tests/helpers/electron-app.ts`, change `const WILL_QUIT_MARKER = "[test quit] will-quit";` to `export const WILL_QUIT_MARKER = "[test quit] will-quit";`. Change nothing else in the harness.
  2. In `apps/desktop/tests/core/app-quit.spec.ts`, import `WILL_QUIT_MARKER` and the type `DesktopHarness` from `../helpers/electron-app`. Add this helper above the first test:
     ```ts
     /** Records the app's output and exit, so a test can tell a normal quit from a kill. */
     function watchQuit(harness: DesktopHarness): () => void {
       // The process handle is gone once the harness has closed, so keep it now.
       const appProcess = harness.electronApp.process();
       const output: string[] = [];
       appProcess.stderr?.on("data", (chunk: Buffer) => output.push(chunk.toString("utf8")));
       return () => {
         expect(output.join("")).toContain(WILL_QUIT_MARKER);
         expect({ exitCode: appProcess.exitCode, signal: appProcess.signalCode }).toEqual({
           exitCode: 0,
           signal: null,
         });
       };
     }
     ```
  3. In both tests, call `const expectNormalQuit = watchQuit(harness);` directly after `launchDesktop(...)` returns, before the `try`.
  4. In "quitting with an open provider connection exits within 5 s", call `expectNormalQuit();` directly after `expect(Date.now() - started).toBeLessThan(5_000);`.
  5. In "quitting leaves no DIPS bounce-tracking database", call `expectNormalQuit();` after the `try`/`finally` and before the `readdir` check.
  6. Proof that it works. Designer spike in `/tmp/task62-r1/fixed.spec.ts`, with these exact assertions:
     - Normal quit: both tests pass, with `exitCode=0 signal=null` and the marker seen.
     - Reviewer's mutant, `app.quit` replaced by `process.kill(process.pid, "SIGKILL")`: both tests fail, with `exitCode=null signal=SIGKILL` and no marker.
     - Mutant `app.quit` replaced by `process.exit(0)`: both tests fail on the missing marker. The exit code alone (`0`) would pass this mutant, which is why the marker check is needed.
  7. Repeat this proof on the branch. Copy `app-quit.spec.ts` to a scratch folder outside the worktree, with the same `playwright.config.ts` shape as `/tmp/task62-r1/playwright.config.ts`. Before `harness.close()` in both tests, add `await harness.electronApp.evaluate(({ app }) => { app.quit = () => { process.kill(process.pid, "SIGKILL"); }; });`. Confirm both tests fail. Then run both Verified-by commands of `specs/app-quit/spec.md` and confirm they pass.

- [x] R1.2 The test starts its thread through IPC (finding 2, `app-quit.spec.ts:54`). The test calls `startThreadViaIpc` even though the New thread surface can start the same thread. That breaks `apps/desktop/tests/AGENTS.md:18`. Fix: in "quitting with an open provider connection exits within 5 s", replace the `startThreadViaIpc(window, { prompt: "Say something", provider: "scripted-test", modelId: "scripted" })` call with `await startThreadFromSurface(window, { prompt: "Say something" });`. In the import list, replace `startThreadViaIpc` with `startThreadFromSurface`. The seeded `settings.json` already makes `scripted-test/scripted` the default model, so no model needs to be picked. The designer's spike screenshot shows the chip `scripted-test:scripted` on the New thread surface.
  - Then run the first scenario's Verified-by command (`--repeat-each 8`).
  - Known issue that already exists: in the designer's spikes, `startThreadFromSurface` timed out on `getByTestId("composer")` 2 times in 40 runs at load average 40 to 60. The click on Start thread was accepted, but the prompt stayed and no thread started. In 40 more runs with a 90 s wait, every start finished within 2.0 s, so the cause is not a slow start. The same helper is used by more than 10 core specs.
  - If this timeout happens in your run, do not retry it, raise the timeout, or change the helper. Report it to the lead with the trace path. It will become a separate backlog task.

- [x] R1.3 A thread start in progress shows nothing (user decision; design.md "Review fix round 1: the New thread start shows its progress"). This adds the scenario "A start held while pi starts shows its progress, then the thread opens" in `specs/action-feedback/spec.md`. Do the steps in order: test first, then the fix.
  1. Test first. Create `apps/desktop/tests/core/new-thread-start.spec.ts` with one test, "a start held while pi starts shows its progress, then the thread opens", with `test.setTimeout(120_000)`:
     - Set up exactly as the first test of `app-quit.spec.ts`: scripted server with `{ text: "Start test reply" }`, `makeUserDataDir`, `agentDir`, `makeWorkspace("new-thread-start-workspace")`, `seedAgentDir`, and the same `settings.json` and `models.json`.
     - Before launch, `const gate = join(userDataDir, "start-gate"); await writeFile(gate, "");`. Launch with `launchDesktop(userDataDir, { agentDir, initialWorkspaces: [workspace], scrubProviderEnv: true, testMode: "background", envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: gate } })`.
     - In `try`: `const window = await harness.firstWindow(); await openNewThread(window);`. Click `getByRole("button", { name: "Local", exact: true })`. Fill `getByLabel("New thread prompt")` with "Say something". Expect `getByRole("button", { name: "Start thread", exact: true })` to be enabled, then click it.
     - Then: `const pending = window.getByRole("button", { name: "Starting thread...", exact: true });`. Expect `pending` to be disabled and to have the attribute `aria-busy` with value `"true"`. Expect `getByLabel("New thread prompt")` to have the value "Say something".
     - Then `await rm(gate);`. Expect `window.getByTestId("composer")` to be visible with `{ timeout: 30_000 }`. Expect `pending` to have count 0.
     - In `finally`: `await rm(gate, { force: true }); await harness.close(); await server.close();`.
     - Import `rm` and `writeFile` from `node:fs/promises`, `join` from `node:path`, `expect` and `test` from `@playwright/test`, `launchDesktop`, `makeUserDataDir`, `makeWorkspace`, `openNewThread`, `seedAgentDir` from `../helpers/electron-app`, and `startScriptedOpenAiServer` from `../helpers/scripted-openai-server`.
     - Run the scenario's Verified-by command and confirm it fails: on today's code no button is named "Starting thread..." after the click (designer spike T6: the button stays enabled with no `aria-busy`).
  2. In `apps/desktop/src/app/actions/action-keys.ts`, add `export const newThreadStartKey = (generation: number) => \`new-thread-start:${generation}\`;`.
  3. In `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`:
     - Add `readonly runStateAction: RunStateAction;` to `UseNewThreadControllerParams` (import the type from `../../../app/actions/use-desktop-actions`) and destructure it.
     - Delete `startingGenerationRef` and every use of it.
     - In `startThread`, change the first guard to `if (!api) return;`.
     - Replace the `updateSnapshot(setSnapshot, () => api.startThread(input))` chain (from `startingGenerationRef.current = generation;` to the end of its `.finally`) with:
       ```ts
       const key = newThreadStartKey(generation);
       void runStateAction({ key, label: "Starting thread...", run: () => api.startThread(input) })
         .then((outcome) => {
           if (outcome.kind === "skipped") return;
           if (outcome.kind === "failed") {
             dismissAction(key);
             if (!outcome.state) {
               setComposerError(outcome.error);
               return;
             }
           }
           if (surfaceGenerationRef.current !== generation) return;
           // the same eight resets as today: setPrompt(""), setAttachments([]), setProvider(undefined),
           // setModelId(undefined), setThinkingLevel(undefined), setExtensionFlagEdits({}),
           // setTaskKind("spec"), setEnvironment("worktree")
         })
         .catch(logUnexpectedActionError);
       ```
       Import `dismissAction` and `logUnexpectedActionError` from `../../../app/actions/use-desktop-actions`, and `newThreadStartKey` from `../../../app/actions/action-keys`. Replace `setSnapshot` with `runStateAction` in the `startThread` dependency list. Remove the `updateSnapshot` import only if nothing else in the file uses it.
     - Before the returned `useMemo`, add `const startKey = newThreadStartKey(surfaceGenerationRef.current);` and `const starting = usePendingKeys([startKey]).has(startKey);` (import `usePendingKeys` from `../../../app/actions/use-desktop-actions`). Add `starting` to the returned object and to its dependency list.
  4. In `apps/desktop/src/app/App.tsx`, pass `runStateAction` to `useNewThreadController(...)`, and pass `starting={newThread.starting}` to `<NewThreadView`.
  5. In `apps/desktop/src/features/threads/new-thread-view.tsx`:
     - Add `readonly starting: boolean;` to the props of `NewThreadView` and of `NewThreadComposerFooter`, and pass it from the first to the second, next to `onSubmit`.
     - On the Start thread button, set:
       - `aria-label={starting ? "Starting thread..." : "Start thread"}`
       - `title={starting ? "Starting thread..." : undefined}`
       - `aria-busy={starting || undefined}`
       - `disabled={starting || !hasContent || modelOnboarding.requiresModelSelection}`
     - Make its content `{starting ? <span className="action-indicator__spinner" aria-hidden="true" /> : <ArrowUpIcon />}`.
  6. In `apps/desktop/tests/helpers/electron-app.ts`, in `startThreadFromSurface`, replace the two lines after `await startButton.click();` that expect the composer to be visible and focused with:
     ```ts
     const pending = window.getByRole("button", { name: "Starting thread...", exact: true });
     const composer = window.getByTestId("composer");
     // A registered click shows the start as pending at once, or the thread has already opened.
     await expect(
       pending.or(composer),
       "The Start thread click did not register: the button never showed the start as pending",
     ).toBeVisible();
     try {
       await expect(composer).toBeVisible({ timeout: 15_000 });
     } catch (error) {
       if (await pending.isVisible()) {
         throw new Error(
           "The thread start is still in progress 15 s after clicking Start thread (the button still reads Starting thread...)",
           { cause: error },
         );
       }
       throw error;
     }
     await expect(composer).toBeFocused({ timeout: 15_000 });
     ```
  7. Run the scenario's Verified-by command and confirm it passes.
  8. 40-run check: run the scenario's Verified-by command with `--repeat-each 40 --workers 4` added, and confirm 40 passed, 0 failed. Then run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-project-picker.spec.ts --repeat-each 10 --workers 4`, which starts threads through `startThreadFromSurface`, and confirm 0 failures. A failure reads "did not register" or "still in progress". Report it to the lead with the trace path; do not retry it.
  9. Run the specs that use the Start thread button, and confirm they pass: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-composer.spec.ts apps/desktop/tests/core/new-thread-environment.spec.ts apps/desktop/tests/core/responsive-actions.spec.ts apps/desktop/tests/core/smoke.spec.ts`. Then run `pnpm check`.

### Scenario wording changed in this round

Both Verified-by commands stay the same. Only these lines in `specs/app-quit/spec.md` changed:

- "Closing the app before its provider server", THEN:
  - Old: "the app process has exited within 5 s of the quit request, without the harness killing it"
  - New: "the app has emitted `will-quit` and its process has exited with code 0 and no signal, within 5 s of the quit request"
- "A fresh profile has no DIPS database after quit", WHEN:
  - Old: "the app quits and its process has exited"
  - New: "the app quits, emits `will-quit`, and its process exits with code 0 and no signal"

R1.2 changes no scenario text. The GIVEN line "a thread got its reply from a scripted provider server" does not say how the thread starts.

R1.3 adds the requirement "Starting a thread shows its progress until the thread opens" with the scenario "A start held while pi starts shows its progress, then the thread opens" in `specs/action-feedback/spec.md`.

## Review fix round 2

Both BLOCKING findings from the second review pass of PR #85 at `6c941c01` are accepted. No scenario text and no Verified-by command changes. The new tests are regression tests for the approved requirement "Starting a thread shows its progress until the thread opens" (`specs/action-feedback/spec.md`) and for the shared test helper.

Designer spike: a throwaway worktree at `6c941c01` ran the tests and fixes below exactly as written.

- Without the fixes, both new tests failed. The failed-start test got `""` for the prompt. The helper test got "The Start thread click did not register".
- With the fixes, all 3 tests in `new-thread-start.spec.ts` passed in 9 of 9 runs (`--repeat-each 3 --workers 3`).
- `new-thread-project-picker.spec.ts` and `app-quit.spec.ts` passed (11 of 11).

- [x] R2.0 Test setup shared by R2.1 and R2.2. In `apps/desktop/tests/core/new-thread-start.spec.ts`:
  - Add the imports `desktopIpc` from `../../contracts/ipc`, and `getDesktopState`, `makeGitWorkspace`, `readMainIpcCalls`, `slowMainIpc`, `startThreadFromSurface`, `waitForWorkspaceByPath` from `../helpers/electron-app`.
  - Add `async function launchWithScriptedModel(workspace: string)` below the existing test. It does the existing test's setup without the start gate:
    - a scripted server with `{ text: "Start test reply" }`, `makeUserDataDir()` and `agentDir`;
    - the same `seedAgentDir`, `settings.json` and `models.json`;
    - `launchDesktop(userDataDir, { agentDir, initialWorkspaces: [workspace], scrubProviderEnv: true, testMode: "background" })`.
  - It returns `{ server, harness }`. Leave the existing test unchanged.

- [x] R2.1 A failed start that main answers with a state clears the prompt (finding 1, `use-new-thread-controller.tsx:359`).
  - **Confirmed.** Main's `startThread` catches the failure in `withErrorHandling` and returns a state with `lastError`, and with `actionError` through the IPC error scope. The runner then returns `{ kind: "failed", state }`. The code only returns early when there is no state, so it falls through to the success reset and clears the prompt. The New thread surface shows only `composerError`, so the error is not shown either.
  - **The code before R1.3 did the same.** At `d8b761bd`, `updateSnapshot(...).then(...)` resolved with that state and ran the same reset. So this bug is older than R1.3, but it breaks the approved requirement. design.md had wrongly described it as intended; that line is now corrected.
  - **Test first.** In `new-thread-start.spec.ts`, add the test "a start that main reports as failed keeps the prompt and shows the error", with `test.setTimeout(120_000)`:
    - `const workspace = await makeGitWorkspace("new-thread-start-failure"); const { server, harness } = await launchWithScriptedModel(workspace);`
    - In `try`: `const window = await harness.firstWindow(); await openNewThread(window); await waitForWorkspaceByPath(window, workspace);`. Expect the button `{ name: "Worktree", exact: true }` to be enabled, then click it.
    - Then `await writeFile(join(workspace, ".git", "worktrees"), "blocks worktree creation", { flag: "wx" });`, with the comment `// A file where git worktree add needs a folder makes main's real start fail and return a state.`
    - Fill "New thread prompt" with "Say something" and click `{ name: "Start thread", exact: true }`.
    - `await expect.poll(async () => (await getDesktopState(window)).lastError).toContain("worktree add");` (main has answered).
    - Then expect: the prompt has the value "Say something"; `getByTestId("composer-error-banner")` contains the text "worktree add"; `getByTestId("composer")` has count 0; the Start thread button is enabled.
    - In `finally`: `await harness.close(); await server.close();`.
    - Run it and confirm it fails on the current code: the prompt is `""`.
  - **Fix.** In `use-new-thread-controller.tsx`, in `startThread`, change the failed branch to:
    ```ts
    if (outcome.kind === "failed") {
      // The thread did not open: keep what the user typed and show why next to it.
      dismissAction(key);
      setComposerError(outcome.error);
      return;
    }
    ```
    Run the test and confirm it passes.

- [x] R2.2 `startThreadFromSurface` reports a fast failed start as a click that did not register (finding 2, `electron-app.ts:2035`).
  - **Confirmed.** When the start fails fast, the pending button is gone before the poll sees it. No composer opens, so `pending.or(composer)` never becomes visible. The error is shown in `composer-error-banner`, which the helper does not look at.
  - **Test first.** In `new-thread-start.spec.ts`, add the test "startThreadFromSurface reports a rejected start as a failed start", with `test.setTimeout(120_000)`:
    - `const workspace = await makeWorkspace("new-thread-start-rejected"); const { server, harness } = await launchWithScriptedModel(workspace);`
    - In `try`: `const window = await harness.firstWindow(); await slowMainIpc(harness, { channels: [desktopIpc.startThread], failWith: "start fixture rejected" });`
    - `const failure = await startThreadFromSurface(window, { prompt: "Say something" }).then(() => "the start succeeded", (error: unknown) => String(error));`
    - Expect `await readMainIpcCalls(harness, desktopIpc.startThread)` to be 1, and expect `failure` to contain "The thread start failed: start fixture rejected".
    - In `finally`: close the harness and the server.
    - Run it and confirm it fails on the current helper with "The Start thread click did not register".
  - **Fix.** In `apps/desktop/tests/helpers/electron-app.ts`, `startThreadFromSurface`:
    - add `const startError = window.getByTestId("composer-error-banner");` after `composer`;
    - change the comment to `// A registered click shows the start as pending, opens the thread, or shows why it failed.`;
    - change `pending.or(composer)` to `pending.or(composer).or(startError)`, keeping its message;
    - in the `try`, change `expect(composer).toBeVisible({ timeout: 15_000 })` to `expect(composer.or(startError)).toBeVisible({ timeout: 15_000 })`, keeping the `catch` as it is;
    - after the `try`/`catch` and before `toBeFocused`, add:
      ```ts
      if (!(await composer.isVisible())) {
        throw new Error(`The thread start failed: ${(await startError.innerText()).trim()}`);
      }
      ```
    Run the test and confirm it passes.

- [x] R2.1a The R2.1 test waits on main's `lastError`, which is flaky. The R2.1 code fix stays as it is; only its test changes.
  - **Cause.** Main's `lastError` is a global, short-lived field, and many refresh paths clear it (`clearLastError: true`). `getDesktopState` can report it unset while the banner already shows, or after a later refresh has cleared it. Designer spike (48 runs that polled `getDesktopState` every 100 ms after the click): in 46 runs the banner was already shown while `lastError` still read unset. So `lastError` is the wrong readiness signal. The banner is the right one. It is set in the same handling of main's answer that, before the R2.1 fix, cleared the prompt. Once the banner shows, that handling has run, and the prompt check after it is meaningful.
  - **Change the test.** In "a start that main reports as failed keeps the prompt and shows the error" (`new-thread-start.spec.ts`), replace the Start thread click and the next three statements (the `expect.poll(... lastError ...)`, the prompt check and the banner check) with:
    ```ts
    // Counts main's start calls without changing them, so a failure below says where the start was lost.
    await slowMainIpc(harness, { channels: [desktopIpc.startThread] });
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    // The banner comes from the same handling of main's answer that, before the fix, cleared the prompt.
    await expect(window.getByTestId("composer-error-banner"))
      .toContainText("worktree add")
      .catch(async (error: unknown) => {
        const calls = await readMainIpcCalls(harness, desktopIpc.startThread);
        throw new Error(`No start error was shown; main received ${calls} start call(s)`, {
          cause: error,
        });
      });
    expect(await readMainIpcCalls(harness, desktopIpc.startThread)).toBe(1);
    await expect(window.getByLabel("New thread prompt")).toHaveValue("Say something");
    ```
    - Keep the two checks after them (`composer` count 0, and Start thread enabled).
    - Remove `getDesktopState` from the imports if nothing else in the file uses it.
    - The `catch` only adds the start-call count to the failure, then throws again. It is not a retry.
  - **Designer spike results.**
    - On the code at `6c941c01` (old controller), the test fails 3 of 3 with "No start error was shown; main received 1 start call(s)".
    - On `bc3dfb14` with this test, it passes 40 of 40 (`--repeat-each 20 --workers 8`, twice, load 100 to 140).
  - **Check.** Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts -g "reports as failed" --repeat-each 20 --workers 8` twice, and confirm 0 failures.
  - **The run with no banner and no thread in the implementer's spike** (1 of 4) is not classified, and nothing in this round changes for it:
    - The designer did not reproduce it in 152 instrumented runs (6 to 10 workers, load 45 to 74, with and without the 100 ms state poll).
    - Every run logged the start reaching main, main answering in about 0.1 s, and the banner showing with the prompt kept.
    - Nothing in the controller clears `composerError` without a user action. Typing, a workspace choice, a new surface and attachments clear it. A new surface would also have cleared the prompt, which was kept.
    - The failed run's trace does not show whether the start reached main.
    - If it happens again, the test now fails with "No start error was shown; main received N start call(s)". 0 calls means the click never sent a start. 1 call means the answer's error was lost on the way to the surface.

- [x] R2.3 Verify.
  - Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts --repeat-each 3 --workers 3` and confirm 0 failures.
  - Run the Verified-by commands of all three scenarios (two in `specs/app-quit/spec.md`, one in `specs/action-feedback/spec.md`).
  - Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-project-picker.spec.ts apps/desktop/tests/core/new-thread-composer.spec.ts apps/desktop/tests/core/new-thread-environment.spec.ts`.
  - Then run `pnpm check`.
  - Commit this tasks.md and design.md with the fixes.
