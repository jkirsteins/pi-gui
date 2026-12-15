Commands used below:

- Core: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "<name>"`. It builds the app first.
- Unit: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "<name>"`.

Payload used by the core tests: build it in main inside `harness.electronApp.evaluate`, store it on `globalThis.__lagProbeTestPayload`, and build it before the handler is replaced, so building it is not part of the reply. For `n` items:

```js
const workspaces = [];
for (let i = 0; i < n; i++)
  workspaces.push({
    id: `id-${i}`,
    title: `thread title number ${i}`,
    tags: ["a", "b", "c"],
    nested: { at: i * 1.5, ok: i % 2 === 0, text: "x".repeat(40) },
  });
globalThis.__lagProbeTestPayload = { workspaces };
```

Replace the handler with `ipcMain.removeHandler("app:ping")` and then `ipcMain.handle("app:ping", ...)`, using the `ipcMain` that `evaluate` passes in. Do not use the test helpers that edit `ipcMain._invokeHandlers` directly: they skip the probe's wrapper.

## 1. Reply encode section

- [x] 1.1 Write the core test "invoke reply encoding is timed by channel" in `apps/desktop/tests/core/lag-probe.spec.ts`, inside `test.describe("lag probe in the app")`. Use `withProbe` (summary interval 500 ms). Steps:
  - Build the 50,000-item payload and set the handler to `() => globalThis.__lagProbeTestPayload`. Note `before = summariesOf(await records(), "main").length`. In the renderer run `const r = await globalThis.window.piApp.ping(); return { count: r.workspaces.length, last: r.workspaces.at(-1) }`, and expect count 50,000 and `last` equal to the last item of the payload (build the expected item in the test with the same shape). Poll `records()` until a main summary at an index of `before` or later has `sections["ipc.encode:app:ping"]`. Its `total` is `small`.
  - Do the same with 400,000 items. Its `total` is `large`. Expect `small > 0` and `large >= 3 * small`.
  - Set the handler to `() => { throw new Error("lag probe test error"); }`. Note `beforeError = summariesOf(await records(), "main").length`. In the renderer, call `ping()` and return the rejection's message. Expect it to contain `lag probe test error`. Poll `records()` until a main summary at an index of `beforeError` or later has `sections["ipc.encode:app:ping"]` with `calls` of at least 1.
  - Set `globalThis.__lagProbeTestPayload = undefined` in main.
  - Poll until a main `block` record has a section `ipc.encode:app:ping` with self time of at least 100 ms. Expect that self time to be at least half of the block's `delay`.
  - Expect the sum over all main summaries of `sections["state.copy"]?.calls ?? 0` to be at least 1 (`store.snapshot()` runs at window creation).
  - Give the test `test.setTimeout(120_000)`.
    Run the core command and see it fail on the missing tag.
- [x] 1.2 Write the core test "the reply path is left alone when the probe is off" in the same `test.describe`. Use `withScene({ PI_GUI_LAG_PROBE: undefined }, ...)`. Set the `app:ping` handler to `(event) => String(event._replyChannel.sendReply)`. Expect the renderer's `ping()` to return exactly `function sendReply() { [native code] }`. Run the core command and see it pass. It must also pass after task 1.3.
- [x] 1.3 In `apps/desktop/electron/diagnostics/lag-probe-core.ts`, add `timeReply` and call it from the `handle` wrapper of `wrapIpcRegistrar`, exactly as `design.md` "Reply encode section" shows. Update the doc comment of `wrapIpcRegistrar` to say it also times reply encoding as `ipc.encode:<channel>`. Run both core tests from 1.1 and 1.2 and see them pass. Run the whole unit file `apps/desktop/tests/unit/lag-probe.spec.ts` and see it pass unchanged.
- [x] 1.4 Commit this change folder with the code, then push and open the draft pull request against `jk`.

## 2. State copy section

- [x] 2.1 Write the unit test "the full state copy is timed as state.copy" in `apps/desktop/tests/unit/lag-probe.spec.ts`, inside its `test.describe`, using its `harness()` helper. Import `setActiveLagProbe` from `../../electron/diagnostics/lag-probe-active`, `copyStateSharingChildren` from `../../electron/application/app-store-utils`, and `createEmptyDesktopAppState` and `WorkspaceRecord` from `../../contracts/desktop-state`. Build the state as `{ ...createEmptyDesktopAppState(), workspaces: [{ id: "ws-1", name: "one", path: "/tmp/one", sessions: [] } as unknown as WorkspaceRecord] }`. Call `setActiveLagProbe(undefined)`, then `const off = copyStateSharingChildren(state)`. Then call `setActiveLagProbe(h.probe)`, then `const on = copyStateSharingChildren(state)`, then `h.fire("summary")`, and call `setActiveLagProbe(undefined)` in a `finally`. Expect the main summary's `sections["state.copy"]` to have `calls` exactly 1, and both `off` and `on` to `toEqual(state)`. Run the unit command and see it fail.
- [x] 2.2 In `apps/desktop/electron/application/app-store-utils.ts`, import `section` from `../diagnostics/lag-probe-active` and wrap the body of `copyStateSharingChildren` in `section("state.copy", () => { ... })`. Change nothing else. Do not edit `apps/desktop/tests/unit/state-copies.spec.ts`. Run the unit test and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-copies.spec.ts`, and see both pass. Run the core test from 1.1 and see it pass.
- [x] 2.3 Commit and push.

## 3. Checks

- [x] 3.1 In `apps/desktop/README.md`, section "Measuring lag", add one sentence: main times invoke reply encoding as `ipc.encode:<channel>` and the full state copy as `state.copy`, and incoming message decoding is not tagged because Electron gives no hook for it.
- [ ] 3.2 Run the whole files: the core command without `-g`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts apps/desktop/tests/unit/lag-report.spec.ts apps/desktop/tests/unit/lag-compare.spec.ts apps/desktop/tests/unit/state-copies.spec.ts`. See every test pass.
- [ ] 3.3 Run `pnpm --dir apps/desktop run typecheck` and `pnpm check`, and fix what fails.
- [ ] 3.4 Merge `jk` into the branch (no rebase). Run 3.2 and 3.3 again, then push.

## Review fix round 1

Contract change: the scenario "The full state copy is timed as state.copy" in `specs/lag-probe/spec.md` is reworded. Its WHEN now says each `structuredClone` call advances the fake clock 40 ms. Its THEN now also requires a total self time of 40 ms. The scenario name and its `Verified by` command are unchanged. The Review bar in `design.md` says the clone runs inside the section. Commit the edits to `specs/lag-probe/spec.md`, `design.md` and this file together with R1.1.

- [x] R1.1 Finding (rule 3, accepted): the checks of `state.copy` count calls only, so they pass when the section times an empty callback and the clone runs outside it. Reproduced in a spike outside the worktree: with that mutation applied to a copy of `copyStateSharingChildren`, the probe recorded `state.copy` as `{ calls: 1, total: 0 }`; with the real code and a clone that advances the fake clock 40 ms, it recorded `{ calls: 1, total: 40 }`.
  - Change only the test "the full state copy is timed as state.copy" in `apps/desktop/tests/unit/lag-probe.spec.ts`. Do not change product code.
  - Directly before the existing `try`, add `const clone = globalThis.structuredClone;`. As the first line inside the `try`, add:
    ```ts
    globalThis.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
      h.clock.time += 40;
      return clone(value, options);
    }) as typeof structuredClone;
    ```
    In the existing `finally`, add `globalThis.structuredClone = clone;` before `setActiveLagProbe(undefined);`.
  - Replace `expect(summary?.sections["state.copy"]?.calls).toBe(1);` with `expect(summary?.sections["state.copy"]).toMatchObject({ calls: 1, total: 40 });`. Keep the two `toEqual(state)` checks.
  - Why it fails before the fix to the check: with the reviewer's mutation (`section("state.copy", () => undefined)` and the clone after it), `total` is 0, not 40. With the real code it is 40, so the test passes now. To see it fail, apply that mutation locally to `copyStateSharingChildren`, run the test, see it fail on `total`, and revert the mutation before committing.
  - Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts` and see every test pass. Then commit with the openspec edits above and push.
