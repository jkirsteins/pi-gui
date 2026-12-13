## 1. Test first

- [x] 1.1 Add the test "a backlog created after the view loaded can be chosen" to `apps/desktop/tests/core/backlog-viewer.spec.ts`. Seed the gamma thread with `seedNamedTextSessionFixture(fixture.agentDir, fixture.gamma, { title: "[Build] TASK-1: Beta first task", ... })` before launch. Launch with `repositories: [fixture.alpha, fixture.gamma]`. Wait for `data-backlog-state="ready"`. Check that the gamma row has no `Open TASK-1 in Backlog` button. Open the Backlog view on alpha. Call `writeBacklogFixture(fixture.gamma, "beta")`. Open the picker, check the gamma entry is enabled and contains "3 tasks", click it. Assert the picker reads "gamma", row TASK-1 contains "Beta first task", and the gamma sidebar row shows the `Open TASK-1 in Backlog` button. Run it and confirm it fails on current code.

## 2. One repository list

- [x] 2.1 In `apps/desktop/src/features/backlog/use-backlog-data.ts`, change `useBacklogRepositories` to return `{ repositories, ready, refresh }`, where `refresh(counts: boolean)` calls `api.listBacklogRepositories({ counts })` and stores the result in the existing state with the existing signature check. The initial load and `onWindowFocused` call `refresh(false)`.
- [x] 2.2 In `apps/desktop/src/features/backlog/backlog-view.tsx`, add the prop `onRefreshRepositories: (counts: boolean) => void`. Remove the `pickerRepositories` state and the fetch in `openPicker`. `openPicker` opens the menu and calls `onRefreshRepositories(true)`. The menu renders `repositories`.
- [x] 2.3 In `apps/desktop/src/features/backlog/use-backlog-integration.tsx`, pass the hook's `refresh` as `onRefreshRepositories`.

## 3. Verify

- [x] 3.1 Run `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer` and confirm every test passes, including the new one.
- [x] 3.2 Run `pnpm --filter @pi-gui/desktop run typecheck`.

## Review fix round 1

Finding: an older `listBacklogRepositories` answer can arrive after a newer one and replace it, because `useBacklogRepositories` commits answers in arrival order and its signature check does not tell apart two requests made under the same workspaces. Confirmed on the real app: the new test below fails on head 1e45c6ad with the picker back on "alpha".

How the race happens: picker open #1 starts a count read for alpha and records "gamma has no backlog". Main shares the in-flight alpha read with open #2, so open #2 only stays pending longer when it also reads a repository that #1 did not read (gamma, after its backlog appears). When #1 resolves first, its old list replaces the newer focus list and the guard in `backlog-view.tsx` resets the choice to alpha.

- [x] R1.1 Commit the spec edit in `openspec/changes/backlog-single-repository-list/specs/backlog-viewer/spec.md` (one requirement sentence added, one scenario added) together with the fix below.
- [x] R1.2 Fake CLI hold. In `apps/desktop/tests/helpers/backlog-fixtures.ts`:
  - Add `readonly holdPath: string;` to `BacklogFixture`, with the one-line comment `/** While this file lists a repository path, the fake CLI holds \`task list --json\` there. */`. In `createBacklogFixture` set `holdPath: join(scratch, "hold")`.
  - In `launchBacklogFixture`, add `PI_FAKE_BACKLOG_HOLD: fixture.holdPath,` to `envOverrides`, next to `PI_FAKE_BACKLOG_LOG`.
  - In the `FAKE_BACKLOG` script, right after `const key = args.join(" ");`, insert this (the doubled backslashes are needed because the script is a template literal):
    ```
    const holdPath = process.env.PI_FAKE_BACKLOG_HOLD;
    if (holdPath && key === "task list --json") {
      const { existsSync } = require("node:fs");
      const held = () =>
        existsSync(holdPath) && readFileSync(holdPath, "utf8").split("\\n").includes(process.cwd());
      const pause = new Int32Array(new SharedArrayBuffer(4));
      let waited = false;
      while (held()) {
        waited = true;
        Atomics.wait(pause, 0, 0, 50);
      }
      if (waited && process.env.PI_FAKE_BACKLOG_LOG) {
        appendFileSync(process.env.PI_FAKE_BACKLOG_LOG, JSON.stringify({ cwd: process.cwd(), args, released: true }) + "\\n");
      }
    }
    ```
  - Update the doc comment above `FAKE_BACKLOG` with one sentence: while `$PI_FAKE_BACKLOG_HOLD` lists the folder, `task list --json` waits, then logs a `released` entry.
- [x] R1.3 Test first. In `apps/desktop/tests/core/backlog-viewer.spec.ts`, change the first import to `import { readFile, rm, writeFile } from "node:fs/promises";`. Add this test right after "a backlog created after the view loaded can be chosen":
  ```ts
  test("an older repository list answer does not undo a newer one", async () => {
    const fixture = await createBacklogFixture({});
    const { harness, window } = await launchBacklogFixture(fixture, {
      repositories: [fixture.alpha, fixture.gamma],
    });
    try {
      await openBacklogOn(window, "alpha");
      await writeFile(fixture.holdPath, [fixture.alpha, fixture.gamma].join("\n"));
      await picker(window).click();
      const menu = window.getByRole("menu", { name: "Repository" });
      const gamma = menu.getByRole("menuitemradio", { name: /^gamma/ });
      await expect(gamma).toBeDisabled();
      await picker(window).click();
      await expect(menu).toHaveCount(0);
      await writeBacklogFixture(fixture.gamma, "beta");
      await harness.electronApp.evaluate(({ BrowserWindow }) => {
        for (const win of BrowserWindow.getAllWindows()) win.emit("focus");
      });
      await picker(window).click();
      await expect(gamma).toBeEnabled();
      await gamma.click();
      await expect(picker(window)).toHaveText("gamma");
      await writeFile(fixture.holdPath, fixture.gamma);
      await expect
        .poll(async () =>
          (await readFakeBacklogCalls(fixture)).some(
            (call) => call.cwd === fixture.alpha && (call as { released?: boolean }).released,
          ),
        )
        .toBe(true);
      // An older answer can only show up as a later reset, so give it time to arrive.
      await window.waitForTimeout(1_000);
      await expect(picker(window)).toHaveText("gamma");
      await rm(fixture.holdPath);
      await expect(taskRow(window, "TASK-1")).toContainText("Beta first task");
      await expect(picker(window)).toHaveText("gamma");
    } finally {
      await harness.close();
    }
  });
  ```
  Run `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "an older repository list answer does not undo a newer one"` before the fix. It must fail at the `toHaveText("gamma")` right after `waitForTimeout(1_000)`, with "alpha" received. It fails because answer #1 (gamma without a backlog) is committed after the newer focus answer, and the guard resets the choice.
- [x] R1.4 Fix. In `apps/desktop/src/features/backlog/use-backlog-data.ts`, in `useBacklogRepositories`:
  - Add `const latestRequestRef = useRef(0);` right after `signatureRef.current = workspaceSignature;`.
  - In `refresh`, after `const signature = signatureRef.current;`, add `const request = ++latestRequestRef.current;`.
  - Change the commit condition to `if (request === latestRequestRef.current && signature === signatureRef.current) setLoaded({ signature, repositories });`. Keep the signature check: `ready` depends on the stored signature.
  - Change the doc comment above the hook to add one sentence: only the newest request's answer is kept.
  - Make no other change. A failed newest request keeps the last committed list; that is intended.
- [x] R1.5 Run `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer` (all tests must pass, 33 at the time of writing) and `pnpm --filter @pi-gui/desktop run typecheck`. Commit and push.

Spike results (real Electron, copy of head 1e45c6ad in /tmp/spike-backlog with R1.2 and R1.3 applied):
- Before R1.4: the new test failed 2 of 2 runs, at the step after the release, with "alpha".
- After R1.4: the new test passed 3 of 3 runs. The full `backlog-viewer.spec.ts` passed 33 of 33. `tsc -p tsconfig.json --noEmit` was clean.

Why not a hook-level unit test: the repository has no DOM test library (no jsdom, happy-dom or testing-library), so a hook test would need a new dependency or a React shim that does not prove the real wiring. The Electron test drives the real race and fails without the fix.

## Review fix round 2

Both findings are accepted. No product code changes. The hook fix from round 1 stays as it is.

- Finding A (backlog-viewer.spec.ts:227, fixed sleep): accepted. The test proved the order of answers only with `waitForTimeout(1_000)`, against the rule in `apps/desktop/tests/AGENTS.md`. The new signals: (1) the fake CLI logs a `held` entry when a held read starts, which proves main checked every repository before the read; (2) `waitForMainIpcReplies` counts the answers main has sent on the list channel; (3) the existing `waitForRendererToApplyReplies` makes one more IPC round trip, which arrives after every earlier answer on the same pipe, then waits two frames. An exact call count of 3 guards against an extra refresh standing in for the old answer.
- Finding B (backlog-fixtures.ts:48, ENOENT between `existsSync` and `readFileSync`): accepted. The fake CLI now reads the file once and treats ENOENT as a release. The same race existed for a half-written file when the test narrowed the hold, which could release gamma early. The new helper `holdBacklogReads` writes a temp file and renames it into place.

- [x] R2.1 Commit the reworded scenario "An older list answer does not undo a newer one" in `openspec/changes/backlog-single-repository-list/specs/backlog-viewer/spec.md` together with R2.2 and R2.3. Its WHEN and THEN changed; its title and Verified by line did not.
- [x] R2.2 In `apps/desktop/tests/helpers/backlog-fixtures.ts`:
  - Change the `node:fs/promises` import to `import { cp, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";`.
  - In the doc comment above `FAKE_BACKLOG`, replace the last sentence with: `While $PI_FAKE_BACKLOG_HOLD lists the folder, \`task list --json\` logs a \`held\` entry and waits.`
  - Replace the whole `if (holdPath && key === "task list --json") { ... }` block in the `FAKE_BACKLOG` template with this text, exactly as written (the doubled backslashes are needed inside the template literal):
    ```
    if (holdPath && key === "task list --json") {
      const held = () => {
        let text;
        try {
          text = readFileSync(holdPath, "utf8");
        } catch (error) {
          if (error.code === "ENOENT") return false;
          throw error;
        }
        return text.split("\\n").includes(process.cwd());
      };
      const pause = new Int32Array(new SharedArrayBuffer(4));
      if (held() && process.env.PI_FAKE_BACKLOG_LOG) {
        appendFileSync(process.env.PI_FAKE_BACKLOG_LOG, JSON.stringify({ cwd: process.cwd(), args, held: true }) + "\\n");
      }
      while (held()) Atomics.wait(pause, 0, 0, 50);
    }
    ```
  - Append at the end of the file:
    ```ts
    /** Makes the fake CLI hold `task list --json` in exactly these repositories; an empty list releases all. */
    export async function holdBacklogReads(
      fixture: BacklogFixture,
      repositories: readonly string[],
    ): Promise<void> {
      if (repositories.length === 0) {
        await rm(fixture.holdPath, { force: true });
        return;
      }
      // Rename so a polling fake CLI never reads a half-written file.
      const next = `${fixture.holdPath}.next`;
      await writeFile(next, repositories.join("\n"));
      await rename(next, fixture.holdPath);
    }
    ```
- [x] R2.3 In `apps/desktop/tests/core/backlog-viewer.spec.ts`:
  - Imports: change the first line to `import { readFile } from "node:fs/promises";`. Add `import { desktopIpc } from "../../contracts/ipc";` after the `@playwright/test` import. Add `holdBacklogReads,` to the `../helpers/backlog-fixtures` import. Add `readMainIpcCalls, slowMainIpc, waitForMainIpcReplies, waitForRendererToApplyReplies,` to the `../helpers/electron-app` import.
  - Replace the body of the test "an older repository list answer does not undo a newer one" with:
    ```ts
      const fixture = await createBacklogFixture({});
      const { harness, window } = await launchBacklogFixture(fixture, {
        repositories: [fixture.alpha, fixture.gamma],
      });
      const heldIn = async (repository: string): Promise<boolean> =>
        (await readFakeBacklogCalls(fixture)).some(
          (call) => call.cwd === repository && (call as { held?: boolean }).held,
        );
      try {
        await openBacklogOn(window, "alpha");
        await slowMainIpc(harness, { channels: [desktopIpc.listBacklogRepositories] });
        await holdBacklogReads(fixture, [fixture.alpha, fixture.gamma]);
        await picker(window).click();
        const menu = window.getByRole("menu", { name: "Repository" });
        const gamma = menu.getByRole("menuitemradio", { name: /^gamma/ });
        await expect(gamma).toBeDisabled();
        // Main checked every repository for a backlog before it started alpha's count read.
        await expect.poll(() => heldIn(fixture.alpha)).toBe(true);
        await picker(window).click();
        await expect(menu).toHaveCount(0);
        await writeBacklogFixture(fixture.gamma, "beta");
        await harness.electronApp.evaluate(({ BrowserWindow }) => {
          for (const win of BrowserWindow.getAllWindows()) win.emit("focus");
        });
        await waitForMainIpcReplies(harness, desktopIpc.listBacklogRepositories, 1);
        await picker(window).click();
        await expect(gamma).toBeEnabled();
        await gamma.click();
        await expect(picker(window)).toHaveText("gamma");
        await expect.poll(() => heldIn(fixture.gamma)).toBe(true);
        await holdBacklogReads(fixture, [fixture.gamma]);
        // Reply 1 answered the focus refresh; reply 2 is the first picker open's older list.
        await waitForMainIpcReplies(harness, desktopIpc.listBacklogRepositories, 2);
        expect(await readMainIpcCalls(harness, desktopIpc.listBacklogRepositories)).toBe(3);
        await waitForRendererToApplyReplies(window);
        await expect(picker(window)).toHaveText("gamma");
        await holdBacklogReads(fixture, []);
        await expect(taskRow(window, "TASK-1")).toContainText("Beta first task");
        await expect(picker(window)).toHaveText("gamma");
      } finally {
        await harness.close();
      }
    ```
  - The file must contain no `waitForTimeout` and no `released` entry.
- [x] R2.4 Prove that the test still catches the bug. Temporarily change the commit condition in `useBacklogRepositories` (`apps/desktop/src/features/backlog/use-backlog-data.ts`) to `if (signature === signatureRef.current)`. Run `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "an older repository list answer does not undo a newer one"`. It must fail at the `toHaveText("gamma")` right after `waitForRendererToApplyReplies`, with "alpha" received. Restore the condition and do not commit the temporary change.
- [x] R2.5 Run `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer` (34 tests, all must pass) and `pnpm --filter @pi-gui/desktop run typecheck`. Commit and push.

Spike results (real Electron, copy of head 62c62db2 in /tmp/spike-backlog with R2.2 and R2.3 applied):
- With the round 1 hook fix removed, the new test failed 3 of 3 runs, at the step after `waitForRendererToApplyReplies`, with "alpha" received.
- With the hook fix, it passed 5 of 5 runs, with no fixed sleep.
- Every spec that uses the backlog fixtures (backlog-viewer, sidebar-backlog-task, sidebar-nav, instant-view-switching, shared-mcp-servers, epic-workflow): 74 passed and 1 failed. The failure is epic-workflow "... no card and no waiting mark". It fails the same way with the base commit's fixture helper, so it is an existing failure on `jk`, not caused by this change.
- `pnpm typecheck` passed.
