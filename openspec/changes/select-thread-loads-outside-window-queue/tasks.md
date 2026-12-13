## 1. Tests first

- [x] 1.1 In `apps/desktop/tests/core/runtime-process.spec.ts`, right after the test "a slash command sent while pi starts is kept until pi is ready", add this helper. It uses `setUp`, `tearDown`, `send`, `reply` and the imports the file already has.

  ```ts
  /** Saved threads with one exchange each, then the app opens again with the start gate set. */
  async function relaunchWithThreads(
    titles: readonly string[],
    gateFileExists: boolean,
  ): Promise<{ rig: Rig; startGate: string }> {
    const first = await setUp();
    const { userDataDir, dir, workspacePath } = first;
    try {
      for (const title of titles) {
        await createNamedThread(first.window, title);
        await send(first.window, `say in ${title}`);
        await expect(reply(first.window, `said: in ${title}`)).toBeVisible();
      }
      await createNamedThread(first.window, "Select A");
    } finally {
      await tearDown(first);
    }
    const startGate = (await makeUserDataDir("pi-gui-start-gate-")) + "/gate";
    if (gateFileExists) await writeFile(startGate, "");
    const rig = await setUp({
      userDataDir,
      dir,
      workspacePath,
      env: { PI_APP_TEST_RUNTIME_START_GATE: startGate },
    });
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Select A");
    return { rig, startGate };
  }
  ```

- [x] 1.2 Below it, add the test "selecting a thread while pi starts leaves the window free and loads its history" with `test.setTimeout(150_000)`:

  ```ts
  const { rig, startGate } = await relaunchWithThreads(["Select B"], true);
  const main = () => getDesktopState(rig.window);
  try {
    const bId = await sessionIdOf(rig.window, "Select B");
    await selectSession(rig.window, "Select B");
    await expect(status(rig.window)).toContainText("Starting pi...");
    await expect(rig.window.getByTestId("transcript-skeleton")).toBeVisible();
    // The window shows Settings at once by itself; main's state shows whether main got there.
    await rig.window.keyboard.press(desktopShortcut(","));
    await expect.poll(async () => (await main()).activeView, { timeout: 5_000 }).toBe("settings");
    await rig.window.keyboard.press("Escape");
    await expect.poll(async () => (await main()).activeView, { timeout: 5_000 }).toBe("threads");
    expect(existsSync(startGate)).toBe(true);
    await rm(startGate);
    await expect(reply(rig.window, "said: in Select B")).toBeVisible({ timeout: 30_000 });
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Select B");
    expect((await main()).selectedSessionId).toBe(bId);
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
  ```

- [x] 1.3 Below it, add the test "a late history load does not replace a newer selection" with `test.setTimeout(150_000)`:

  ```ts
  const { rig, startGate } = await relaunchWithThreads(["Select B", "Select C"], false);
  const main = () => getDesktopState(rig.window);
  try {
    const bId = await sessionIdOf(rig.window, "Select B");
    const cId = await sessionIdOf(rig.window, "Select C");
    const workspaceId = (await main()).selectedWorkspaceId;
    await selectSession(rig.window, "Select B");
    await expect(reply(rig.window, "said: in Select B")).toBeVisible({ timeout: 30_000 });
    // From here a runtime start waits, so C's history load ends after B is selected again.
    await writeFile(startGate, "");
    await selectSession(rig.window, "Select C");
    await expect(status(rig.window)).toContainText("Starting pi...");
    await selectSession(rig.window, "Select B");
    await expect.poll(async () => (await main()).selectedSessionId, { timeout: 5_000 }).toBe(bId);
    await expect(reply(rig.window, "said: in Select B")).toBeVisible();
    await rig.window.evaluate(() => {
      const log: Array<[string, boolean]> = [];
      (window as unknown as { __lateLoadLog: Array<[string, boolean]> }).__lateLoadLog = log;
      new MutationObserver(() => {
        log.push([
          document.querySelector(".chat-header__title")?.textContent ?? "",
          (document.querySelector('[data-testid="transcript"]')?.textContent ?? "").includes(
            "said: in Select C",
          ),
        ]);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    });
    await rm(startGate);
    // C's commands arrive at the end of C's history load.
    await expect
      .poll(
        async () => ((await main()).sessionCommandsBySession[`${workspaceId}:${cId}`] ?? []).length,
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await rig.window.waitForTimeout(1_000);
    await expect(rig.window.locator(".chat-header__title")).toHaveText("Select B");
    expect((await main()).selectedSessionId).toBe(bId);
    await expect(reply(rig.window, "said: in Select C")).toHaveCount(0);
    const log = await rig.window.evaluate(
      () => (window as unknown as { __lateLoadLog: Array<[string, boolean]> }).__lateLoadLog,
    );
    for (const entry of log) {
      expect(entry).toEqual(["Select B", false]);
    }
  } finally {
    await rm(startGate, { force: true });
    await tearDown(rig);
  }
  ```

- [x] 1.4 Run both tests on the unchanged code and confirm they fail:
  - "selecting a thread while pi starts leaves the window free and loads its history" fails at the `"settings"` poll (it receives `"threads"`).
  - "a late history load does not replace a newer selection" fails at the poll for `bId`.

  Command: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "selecting a thread while pi starts|a late history load"`

## 2. Load the selected thread's history outside the window queue

- [x] 2.1 In `apps/desktop/electron/application/app-store.ts`, change the body of `selectSessionFast` after the `if (!this.sessionFromState(sessionRef))` block to:

  ```ts
  return this.withErrorHandling(async () => {
    this.applyFastSessionSelection(sessionRef);
    // Not awaited: the load waits for the thread's pi, and the caller holds the window's action queue.
    this.startSelectedSessionHydration(sessionRef);
    return structuredClone(this.state);
  });
  ```

  Keep `startSelectedSessionHydration`, `hydrateSelectedSessionAfterSelection`, `handleSelectedSessionHydrationError` and `isCurrentSelectionEpoch` as they are.

- [x] 2.2 Rerun the two tests. The first passes. The second now fails at the second `reply(rig.window, "said: in Select B")` check: the window shows "Loading history..." for B. Task 3 fixes this.

## 3. Push the transcript again after the window changed threads

- [x] 3.1 In `apps/desktop/electron/windows/window-owner.ts`, in `publishTranscript`, replace

  ```ts
  const payload = await this.stateOwner.getSelectedTranscriptForView(this.viewForWindow(window));
  ```

  with

  ```ts
  const view = this.viewForWindow(window);
  // The window drops its transcript when it gets a state for another thread, so the next
  // push for a thread must be a full one, even when that thread's transcript did not change.
  const sent = this.lastPublishedTranscript.get(webContentsId);
  if (
    sent &&
    (sent.workspaceId !== view.selectedWorkspaceId || sent.sessionId !== view.selectedSessionId)
  ) {
    this.lastPublishedTranscript.delete(webContentsId);
  }
  const payload = await this.stateOwner.getSelectedTranscriptForView(view);
  ```

- [x] 3.2 Rerun the two tests and confirm both pass. Commit the OpenSpec change with the tests and the code, and push.

## 4. Verify

- [ ] 4.1 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts apps/desktop/tests/core/runtime-process.spec.ts`. Every test passes except "queued messages go back to the composer after a crash and are not sent". That test already fails on unchanged `jk` (design.md, spike 7; backlog TASK-327). Report it, and do not fix it in this change.
- [ ] 4.2 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/window-owner-pushes.spec.ts`.
- [ ] 4.3 Run `pnpm format:check`, `pnpm lint` and `pnpm typecheck` as in `docs/ci-baseline.md`.

## Review fix round 1

- [x] R1.1 The late-load observer checks that B's transcript stays on screen (finding 1, accepted under rule 3: the review bar says C's late load must not change B's transcript, and the check missed a run where it did).
  - File: `apps/desktop/tests/core/runtime-process.spec.ts`, test "a late history load does not replace a newer selection". Change only the observer and its final loop. Leave everything else in the test as it is.
  - Replace the `rig.window.evaluate` block that installs the observer with:

    ```ts
    await rig.window.evaluate(() => {
      const log: Array<[string, boolean, boolean, boolean]> = [];
      (
        window as unknown as { __lateLoadLog: Array<[string, boolean, boolean, boolean]> }
      ).__lateLoadLog = log;
      new MutationObserver(() => {
        const transcript = document.querySelector('[data-testid="transcript"]')?.textContent ?? "";
        log.push([
          document.querySelector(".chat-header__title")?.textContent ?? "",
          transcript.includes("said: in Select B"),
          transcript.includes("said: in Select C"),
          Boolean(document.querySelector('[data-testid="transcript-skeleton"]')),
        ]);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    });
    ```

  - Replace the final read and loop with:

    ```ts
    const log = await rig.window.evaluate(
      () =>
        (window as unknown as { __lateLoadLog: Array<[string, boolean, boolean, boolean]> })
          .__lateLoadLog,
    );
    for (const entry of log) {
      expect(entry).toEqual(["Select B", true, false, false]);
    }
    ```

  - Why it fails before the fix: with the existing thread-match rejection in `WindowOwner.publishTranscript` turned off (the `if (payload) { if (projected.selectedWorkspaceId !== payload.workspaceId || projected.selectedSessionId !== payload.sessionId) return; }` branch), C's held push lands after B is selected again. The renderer then shows the skeleton instead of B's reply until B's transcript comes back. The old observer looked only for C's text and passed. The new one records `["Select B", false, false, true]` and fails. The designer ran both in a scratch copy of 46dc3ddb: the mutant failed 1 of 1, and the PR code passed 3 of 3.
  - Do not change `window-owner.ts` or `app-store.ts`. The PR code already meets the check.
  - Run: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a late history load does not replace a newer selection"`, then `pnpm exec prettier --check apps/desktop/tests/core/runtime-process.spec.ts`. Commit and push.

No scenario changes. The scenario already says "every header title and transcript recorded from the removal until then is B's", and its `Verified by` command stays the same. This round only makes the check enforce that wording.
