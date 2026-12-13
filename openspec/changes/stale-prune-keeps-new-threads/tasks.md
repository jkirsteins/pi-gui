## 0. Bring the branch up to date

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario.

## 1. Test hooks

- [x] 1.1 In `apps/desktop/electron/application/app-store.ts`, add `readonly holdStartupRefresh?: () => Promise<void>;` to `DesktopAppStoreOptions`, with the one-line comment `/** Tests hold the background startup refresh after it reads the session list. */`. Add a field `private readonly holdStartupRefresh: DesktopAppStoreOptions["holdStartupRefresh"];` next to `onBuiltinExtensionToggled` (around line 421), and set `this.holdStartupRefresh = options.holdStartupRefresh;` in the constructor next to `this.onBuiltinExtensionToggled = options.onBuiltinExtensionToggled;`.
- [x] 1.2 In `refreshStateNow`, right after the `await Promise.all([listWorkspaces(), listSessions()])` line, add: `if (options.startupSelection) await this.holdStartupRefresh?.();`.
- [x] 1.3 Add a public method `pendingAutoTitleCountForTest(): number` next to `holdSessionEventsForTest`. It returns `this.sessionState.pendingAutoTitleBySession.size`.
- [x] 1.4 In `apps/desktop/electron/main.ts`, near `generateThreadTitleOverride`, add `let startupRefreshHeld = false;` and `let releaseStartupRefresh: (() => void) | undefined;`. When creating the store, pass `holdStartupRefresh` only if `appTestMode && process.env.PI_APP_TEST_HOLD_STARTUP_REFRESH === "1"`. Its body: `() => new Promise<void>((resolve) => { releaseStartupRefresh = resolve; startupRefreshHeld = true; })`.
- [x] 1.5 In `__PI_APP_TEST_HOOKS`, add `startupRefreshHeld: () => startupRefreshHeld`, `releaseStartupRefresh: () => releaseStartupRefresh?.()` and `pendingAutoTitleCount: () => store.pendingAutoTitleCountForTest()`.

## 2. Test first (fails before section 3)

- [x] 2.1 New file `apps/desktop/tests/core/stale-prune-auto-title.spec.ts` with the test "a thread started during the held startup refresh gets its generated title". Set `test.setTimeout(90_000)`.
  - Launch with `launchDesktop(await makeUserDataDir("pi-app-user-data-"), { initialWorkspaces: [await makeWorkspace("stale-prune-auto-title")], testMode: "background", envOverrides: { PI_APP_TEST_HOLD_STARTUP_REFRESH: "1" } })`. Close the harness in `finally`.
  - `const window = await harness.firstWindow();`
  - `expect.poll` until the hook `startupRefreshHeld()` returns true (read it with `harness.electronApp.evaluate` on `globalThis.__PI_APP_TEST_HOOKS`).
  - `await setDeferredThreadTitleMode(harness);`
  - `const started = startThreadViaIpc(window, { prompt: "Fix the stale prune title race" });` Do not await it yet.
  - `expect.poll` until the hook `pendingAutoTitleCount()` returns 1.
  - Call the hook `releaseStartupRefresh()`. Then `await started;`
  - `await waitForDeferredThreadTitleRequest(harness);` then `await resolveDeferredThreadTitle(harness, "Stale prune title");`
  - Expect `window.locator(".chat-header__title")` to have text "Stale prune title".
  - Expect `window.locator(".session-row__select", { hasText: "New thread" })` to have count 0.
  - Run it before section 3 and confirm that it fails with the header still "New thread". This was proven in a spike (see design.md).

## 3. Fix

- [x] 3.1 In `DesktopAppStore`, add private fields `private catalogReadCount = 0;` and `private readonly sessionCreatedAtRead = new Map<string, number>();`, and a private method `noteSessionCreated(sessionRef: SessionRef): void` that runs `this.sessionCreatedAtRead.set(sessionKey(sessionRef), this.catalogReadCount);`. Put them right above `pruneStaleSessionSubscriptions`.
- [x] 3.2 In each of the three `seedSession: (snapshot) => { ... }` callbacks in `app-store.ts`, add `this.noteSessionCreated(snapshot.ref);` as the first statement.
- [x] 3.3 In `refreshStateNow`, add `const catalogRead = ++this.catalogReadCount;` on the line right before `const [workspacesSnapshot, sessionsSnapshot] = await Promise.all([`. Change the prune call to `await this.pruneStaleSessionSubscriptions(sessionsSnapshot.sessions, catalogRead);`.
- [x] 3.4 Change `pruneStaleSessionSubscriptions` to take `catalogRead: number` as its second parameter. Right after it builds `activeKeys`, add:
  ```ts
  for (const [key, createdAt] of this.sessionCreatedAtRead) {
    if (createdAt >= catalogRead) activeKeys.add(key);
    else this.sessionCreatedAtRead.delete(key);
  }
  ```
  Add a one-line comment above the loop: `// A session created after this list was read is not in it, but it is not gone.`
- [x] 3.5 Run the test from 2.1 and confirm that it passes.

## 4. Checks

- [x] 4.1 Run `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/new-thread-auto-title.spec.ts` and confirm that all tests pass.
- [x] 4.2 Run `pnpm test:desktop-unit` and the repository typecheck from `docs/ci-baseline.md`, and confirm that they pass.
