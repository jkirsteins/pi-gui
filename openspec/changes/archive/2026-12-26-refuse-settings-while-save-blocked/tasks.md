## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the exact error text, the `saveSetting` helper, the setter table and the blocked user data the tests use. Use them as written.

## 1. The shared check (Decision 1)

- [x] 1.1 Write `apps/desktop/tests/unit/ui-state-settings-save.spec.ts` with the test "the settings save rejects while not ready and other saves stay silent", from its scenario. Import `UiStatePersistence` from `../../electron/persistence/ui-state-persistence`. Use a folder from `mkdtemp`. Cast the snapshot's `uiState` as `PersistedUiState` with only `themeMode: "dark"`, and `children: []`. Run it and see it fail: today the settings saves resolve.
- [x] 1.2 In `apps/desktop/electron/persistence/ui-state-persistence.ts`, add the module-private constant `SETTINGS_NOT_SAVED_MESSAGE` and, in `flushNow`, reject with `new Error(SETTINGS_NOT_SAVED_MESSAGE)` when `options?.uiStateOnly` is true and readiness is not `"ready"`. Keep the full save's silent return. Update the doc comment of `flushNow`. Run the test from 1.1 and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ui-state-owner.spec.ts`.

## 2. Setters that saved in the background (Decisions 2 and 3)

- [x] 2.1 Write `apps/desktop/tests/core/settings-save-blocked.spec.ts` with the tests "the other app-state settings are refused while saving is blocked" and "with saving working, setting changes are saved and survive a restart", from their scenarios. Use `launchDesktop`, `makeUserDataDir`, `makeWorkspace`, `seedAgentDir` and `getDesktopState` from `../helpers/electron-app`, with `scrubProviderEnv: true` and `testMode: "background"`. Seed the blocked case with `writeFile(join(userDataDir, "ui-state.json"), '{"version":19,"composerDraftsBySession":5}')` and add the folder with `window.evaluate((path) => globalThis.window.piApp.addWorkspacePath(path), workspacePath)`. In the ready case pass the folder as `initialWorkspaces`. Run them and see the blocked test fail.
- [x] 2.2 In `apps/desktop/electron/application/app-store.ts`, add the private method `saveSetting(restore: () => void): Promise<void>` exactly as in Decision 2.
- [x] 2.3 Convert `setThemeMode`, `setThemePresetId`, `setEnableTransparency`, `setNotificationPreferences`, `setIntegratedTerminalShell` and `setModelSettingsScopeMode`: replace `this.schedulePersistUiState()` with `await this.saveSetting(restore)`. Before setting the field, keep the old value in `previous`. `restore` sets the field back to `previous` only when the field still `===` the value this call set. Keep validation, early returns and the final `emit()` or `refreshState(...)` as they are. In `setModelSettingsScopeMode` keep `restoreGlobalModelSettings` before the state change.
- [x] 2.4 Convert `setTurnSlotSettings`: set the state, then `await this.saveSetting(restore)` in place of `await this.persistUiState()`, then call `this.applyTurnSlotSettings()`, then `return this.emit()`. `restore` sets `turnSlotSettings` back to the old value only when it still `===` `settings`.
- [x] 2.5 Run both tests from 2.1 and `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence`.

## 3. The bundled MCP switch (no setter change)

- [x] 3.1 In `apps/desktop/tests/core/settings-save-blocked.spec.ts`, write "a bundled mcp server switch is refused while saving is blocked and stays as it was after a restart", from its scenario. Launch with `envOverrides: { PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify({ switchable: { url: "http://127.0.0.1:9/mcp" } }) }`. Open Settings with `desktopShortcut(",")`, then the "MCP servers" button, and find the row `[data-testid="mcp-server-row"][data-server-name="switchable"]` as `tests/core/bundled-mcp-servers.spec.ts` does. Run it. It passes once task 1.2 is in; before 1.2 the switch turns off.
- [x] 3.2 Run `pnpm --filter @pi-gui/desktop run test:core:bundled-mcp --grep "a switched off bundled server stays off after a restart"` to show the normal save still works.

## 4. Phone access and relay URL (Decision 4)

- [x] 4.1 In `apps/desktop/tests/core/remote-bridge.spec.ts`, test "phone access stays off while saved settings cannot be written": change the expected message to "Settings cannot change while saved settings cannot be written.", and add the relay URL call and checks from its scenario (`window.piApp.setRemoteRelayUrl("ws://127.0.0.1:10")` resolves with that `actionError`; after quit `remoteRelayUrl` is still "ws://127.0.0.1:9"). On macOS run it and see it fail on the message.
- [x] 4.2 In `setPhoneAccessEnabled`, remove `const ready` and the `if (!ready)` refusal, and change the early return to `if (process.platform !== "darwin" || this.phoneAccessEffective() === enabled)`. In `setRemoteRelayUrl`, remove the `if (!this.uiStatePersistence.ready)` block. Leave `phoneAccessEffective()` as it is. Run the test from 4.1 on macOS.

## 5. Finish

- [x] 5.1 Run every `Verified by` command in `specs/ui-state-persistence/spec.md`, then `pnpm check`.
- [x] 5.2 Review the diff for unused code. `persistUiState()` is still used by `flushPersistence` and the orchestration owner; keep it.

## Review fix round 1

- [x] R1.1 (finding 1, accepted, blocking rule 2 and reproduced) Serialize transparency changes in the store, so a second change waits for the first save.
  - Repro (designer spike against head `98e355098`): fresh user data, app started, user data folder made read-only with `chmod 0o555`, then from one window `Promise.allSettled([piApp.setEnableTransparency(true), piApp.setEnableTransparency(true)])`. Result: first call rejected with EACCES, second call fulfilled with `enableTransparency: true`, final state `false`. The IPC handler in `register-desktop-ipc.ts` calls `capabilities.setTransparency(enabled)` for the fulfilled call, so native vibrancy stays on while the setting is off.
  - Cause: the IPC handler uses `windows.runUnscopedStateAction`, which is not in the window action queue, and `setEnableTransparency` now awaits the save after it sets the field. A second call during the await sees the unsaved `true` and takes the no-op return.
  - Fix, in `apps/desktop/electron/application/app-store.ts`. Leave the IPC handler unchanged.
    - Add the field `private transparencyChange: Promise<unknown> = Promise.resolve();`.
    - Rename the current body of `setEnableTransparency` (from `await this.initialize();` to `return this.emit();`) to a new method `private async applyEnableTransparency(enabled: boolean): Promise<DesktopAppState>`, unchanged.
    - New `setEnableTransparency(enabled: boolean): Promise<DesktopAppState>`:
      ```ts
      const change = this.transparencyChange.then(() => this.applyEnableTransparency(enabled));
      this.transparencyChange = change.catch(() => undefined);
      return change;
      ```
    - Add a one-line comment: the IPC handler runs outside the window queue and applies native vibrancy after this returns, so a change must not see another change's unsaved value.
  - Test: in `apps/desktop/tests/core/settings-save-blocked.spec.ts`, add the test "two transparency changes at once both fail when the save fails". Fresh user data with `seedAgentDir` and one folder in `initialWorkspaces`. Wait until `getDesktopState(window)` resolves. Then `chmod(userDataDir, 0o555)`, and run the two calls above with `Promise.allSettled` inside one `window.evaluate`. Restore with `chmod(userDataDir, 0o755)` in `finally` before `harness.close()`. Expect both results to be `rejected`, and `getDesktopState(window)` to show `enableTransparency` false. Skip it on Windows (`test.skip(process.platform === "win32", ...)`), where chmod does not make a folder read-only. Before the fix, the second result is `fulfilled` (as in the repro), so the test fails.
  - Run the new test, then the three `settings-save-blocked.spec.ts` scenario commands.

- [x] R1.2 (finding 2, accepted, blocking rule 3) Check the exact error text in `apps/desktop/tests/unit/ui-state-settings-save.spec.ts`. The regex is built from the message without escaping, so the final `.` matches any character. The reviewer showed that `!` in place of `.` still passes.
  - Fix: replace each of the two `await expect(owner.flushNow({ uiStateOnly: true })).rejects.toThrow(new RegExp(`^${MESSAGE}$`));` lines with
    ```ts
    const error = await owner.flushNow({ uiStateOnly: true }).then(() => undefined, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(MESSAGE);
    ```
    (name the second one `blockedError`). `toBe` compares the text exactly, and a save that resolves gives `undefined`, which fails `toBeInstanceOf`. Keep the `MESSAGE` constant.
  - Prove it: in a scratch edit, change the final `.` of `SETTINGS_NOT_SAVED_MESSAGE` in `ui-state-persistence.ts` to `!`. Run the scenario command and see it fail. Revert the edit, then run it again and see it pass.

No finding refuted. The contract is unchanged: no scenario text or `Verified by` command changes. R1.1 adds a regression test outside the scenarios.
