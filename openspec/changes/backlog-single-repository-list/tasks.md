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
