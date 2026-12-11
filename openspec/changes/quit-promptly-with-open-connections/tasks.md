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
