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

## Review fix round 1

Source: reviewer findings on PR #129 at head `e10b6252`. All three were checked in a spike (`/tmp/stale-prune-spike`, synced to `e10b6252`). The contract does not change: the scenario text and its `Verified by` command stay the same. The fork test below is a regression test, not a new scenario.

- [x] R1.1 (finding 1, accepted, rule 2: a reachable race with material data loss) A fork does not go through `seedSession`, so a stale prune deletes the fork's inherited extension flags.
  - Reproduced: the fork test in R1.4 fails on `e10b6252` with `extensionFlagsBySession[forkKey]` = `undefined` (expected `{ plan: true }`). With the fix below it passes.
  - In `apps/desktop/electron/workspace/app-store-workspace.ts`, add `noteSessionCreated(sessionRef: SessionRef): void;` to `WorkspaceOwnerHost`, on the line after `updateSessionConfig(sessionRef: SessionRef, config: SessionConfig | undefined): void;`.
  - In `apps/desktop/electron/application/app-store.ts`, in the workspace owner host object, add `noteSessionCreated: (sessionRef) => this.noteSessionCreated(sessionRef),` on the line after `updateSessionConfig: (sessionRef, config) => this.updateSessionConfig(sessionRef, config),`. Use the one that directly follows `clearPendingAutoTitle: (sessionRef) => this.clearPendingAutoTitle(sessionRef),` (around line 831).
  - In `forkThread` in `apps/desktop/electron/workspace/app-store-worktree.ts`, add `store.noteSessionCreated(session.ref);` as the line right before `store.updateSessionConfig(session.ref, session.config);`.
  - Leave the other session-creating paths alone. Every other path calls `seedSession`, except the `createWorktree` path that creates a session from `fromSessionId` (around line 48). That path writes no per-session state, so a prune has nothing of it to delete.
- [x] R1.2 (finding 2, accepted, rule 3: the review bar says the title reaches the sidebar, and the check passed with an empty sidebar title) In the title test, after the header assertion, add:
      `await expect(window.locator(".session-row__select", { hasText: "Stale prune title" })).toBeVisible();`
  - Checked: with this line, the reviewer's mutation (`sidebar.tsx` renders "" when the title is "Stale prune title") fails the test with "element(s) not found". Without the mutation it passes.
- [x] R1.3 (finding 3, accepted, rule 5: `apps/desktop/tests/AGENTS.md` "Simulate user behavior through Playwright first. Do not add IPC/state shortcuts for visible behavior") In the title test, replace the `startThreadViaIpc` call and the later `await started;` with the visible New thread flow:
  ```ts
  await openNewThread(window);
  const composer = window.getByTestId("new-thread-composer");
  await composer.fill("Fix the stale prune title race");
  await expect(window.getByRole("button", { name: "Start thread" })).toBeEnabled();
  await composer.press("Enter");
  ```
  - Checked in the spike: it passes, and the `pendingAutoTitleCount` wait is reached before the release. The fork test in R1.4 also uses the visible fork button and dialog.
- [x] R1.4 Test hook and regression test for R1.1.
  - In `app-store.ts`, add a method right above `pendingAutoTitleCountForTest()`:
    ```ts
    extensionFlagSessionCountForTest(): number {
      return this.sessionState.extensionFlagsBySession.size;
    }
    ```
  - In `apps/desktop/electron/main.ts`, add `extensionFlagSessionCount: () => store.extensionFlagSessionCountForTest(),` to `__PI_APP_TEST_HOOKS` on the line after `pendingAutoTitleCount: ...`.
  - Replace the whole file `apps/desktop/tests/core/stale-prune-auto-title.spec.ts` with the content below. It covers R1.2, R1.3 and the new fork test "a fork made during the held startup refresh keeps its extension flags". Before R1.1 the fork test fails at the `extensionFlagsBySession[forkKey]` assertion (received `undefined`). The prune deletes the flags that the fork recorded, and the `extensionFlagSessionCount` wait proves they were recorded before the release.
  - Run `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/stale-prune-auto-title.spec.ts apps/desktop/tests/core/fork-from-message.spec.ts`. All 4 tests must pass (they passed in the spike). Also run `pnpm --dir apps/desktop run typecheck` (clean in the spike).
  - Commit this `tasks.md` edit with the fix.

  ```ts
  import { readFile, writeFile } from "node:fs/promises";
  import { join } from "node:path";
  import { expect, test, type ElectronApplication } from "@playwright/test";
  import { sessionKey } from "@pi-gui/session-driver";
  import {
    getDesktopState,
    launchDesktop,
    makeUserDataDir,
    makeWorkspace,
    openNewThread,
    resolveDeferredThreadTitle,
    seedAgentDir,
    seedForkSessionFixture,
    selectSession,
    setDeferredThreadTitleMode,
    waitForDeferredThreadTitleRequest,
    waitForSessionByTitle,
    waitForWorkspaceByPath,
    writeProjectExtension,
  } from "../helpers/electron-app";

  type TestHooks = {
    startupRefreshHeld: () => boolean;
    releaseStartupRefresh: () => void;
    pendingAutoTitleCount: () => number;
    extensionFlagSessionCount: () => number;
  };

  function hooks(electronApp: ElectronApplication) {
    return <K extends keyof TestHooks>(name: K) =>
      electronApp.evaluate(
        (_, hookName) =>
          (globalThis as unknown as { __PI_APP_TEST_HOOKS: Record<string, () => unknown> })
            .__PI_APP_TEST_HOOKS[hookName as string]!(),
        name,
      ) as Promise<ReturnType<TestHooks[K]>>;
  }

  test("a thread started during the held startup refresh gets its generated title", async () => {
    test.setTimeout(90_000);
    const harness = await launchDesktop(await makeUserDataDir("pi-app-user-data-"), {
      initialWorkspaces: [await makeWorkspace("stale-prune-auto-title")],
      testMode: "background",
      envOverrides: { PI_APP_TEST_HOLD_STARTUP_REFRESH: "1" },
    });
    const hook = hooks(harness.electronApp);
    try {
      const window = await harness.firstWindow();
      await expect.poll(() => hook("startupRefreshHeld")).toBe(true);
      await setDeferredThreadTitleMode(harness);
      await openNewThread(window);
      const composer = window.getByTestId("new-thread-composer");
      await composer.fill("Fix the stale prune title race");
      await expect(window.getByRole("button", { name: "Start thread" })).toBeEnabled();
      await composer.press("Enter");
      await expect.poll(() => hook("pendingAutoTitleCount")).toBe(1);
      await hook("releaseStartupRefresh");
      await waitForDeferredThreadTitleRequest(harness);
      await resolveDeferredThreadTitle(harness, "Stale prune title");
      await expect(window.locator(".chat-header__title")).toHaveText("Stale prune title");
      await expect(
        window.locator(".session-row__select", { hasText: "Stale prune title" }),
      ).toBeVisible();
      await expect(window.locator(".session-row__select", { hasText: "New thread" })).toHaveCount(
        0,
      );
    } finally {
      await harness.close();
    }
  });

  const planFlagExtension = String.raw`
  export default function planFlagExtension(pi) {
    pi.registerFlag("plan", { type: "boolean", default: false, description: "Plan without editing files" });
  }
  `;

  test("a fork made during the held startup refresh keeps its extension flags", async () => {
    test.setTimeout(150_000);
    const userDataDir = await makeUserDataDir("pi-app-user-data-");
    const agentDir = join(userDataDir, "agent");
    const workspacePath = await makeWorkspace("stale-prune-fork-flags");
    await seedAgentDir(agentDir);
    await writeProjectExtension(workspacePath, "plan-flag.ts", planFlagExtension);
    const fixture = await seedForkSessionFixture(agentDir, workspacePath);

    const firstRun = await launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      testMode: "background",
    });
    let sourceKey: string;
    try {
      const window = await firstRun.firstWindow();
      const workspace = await waitForWorkspaceByPath(window, workspacePath);
      const source = await waitForSessionByTitle(window, workspace.id, fixture.title);
      sourceKey = sessionKey({ workspaceId: workspace.id, sessionId: source.id });
    } finally {
      await firstRun.close();
    }
    const uiStatePath = join(userDataDir, "ui-state.json");
    const saved = JSON.parse(await readFile(uiStatePath, "utf8")) as Record<string, unknown>;
    saved.extensionFlagsBySession = { [sourceKey]: { plan: true } };
    await writeFile(uiStatePath, `${JSON.stringify(saved, null, 2)}\n`);

    const harness = await launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      testMode: "background",
      envOverrides: { PI_APP_TEST_HOLD_STARTUP_REFRESH: "1" },
    });
    const hook = hooks(harness.electronApp);
    try {
      const window = await harness.firstWindow();
      await expect.poll(() => hook("startupRefreshHeld")).toBe(true);
      await selectSession(window, fixture.title);
      const transcript = window.getByTestId("transcript");
      await expect(transcript).toContainText("Third fork question");
      await transcript
        .locator(".timeline-item--assistant", { hasText: "Second fork answer" })
        .getByTestId("fork-from-message")
        .click();
      await window.getByTestId("fork-modal-confirm").click();
      await expect.poll(() => hook("extensionFlagSessionCount")).toBe(2);
      await hook("releaseStartupRefresh");
      await expect(window.getByTestId("fork-modal")).toHaveCount(0);
      await expect
        .poll(async () => (await getDesktopState(window)).selectedSessionId)
        .not.toBe(sourceKey.split("::").at(-1));
      const state = await getDesktopState(window);
      const forkKey = sessionKey({
        workspaceId: state.selectedWorkspaceId,
        sessionId: state.selectedSessionId,
      });
      expect(state.extensionFlagsBySession[forkKey]).toEqual({ plan: true });
      await expect(window.getByTestId("extension-flags-session-badge")).toBeVisible();
    } finally {
      await harness.close();
    }
  });
  ```

Refuted findings: none.
