## 1. Test first

- [ ] 1.1 Add the test "a backlog created after the view loaded can be chosen" to `apps/desktop/tests/core/backlog-viewer.spec.ts`. Seed the gamma thread with `seedNamedTextSessionFixture(fixture.agentDir, fixture.gamma, { title: "[Build] TASK-1: Beta first task", ... })` before launch. Launch with `repositories: [fixture.alpha, fixture.gamma]`. Wait for `data-backlog-state="ready"`. Check that the gamma row has no `Open TASK-1 in Backlog` button. Open the Backlog view on alpha. Call `writeBacklogFixture(fixture.gamma, "beta")`. Open the picker, check the gamma entry is enabled and contains "3 tasks", click it. Assert the picker reads "gamma", row TASK-1 contains "Beta first task", and the gamma sidebar row shows the `Open TASK-1 in Backlog` button. Run it and confirm it fails on current code.

## 2. One repository list

- [ ] 2.1 In `apps/desktop/src/features/backlog/use-backlog-data.ts`, change `useBacklogRepositories` to return `{ repositories, ready, refresh }`, where `refresh(counts: boolean)` calls `api.listBacklogRepositories({ counts })` and stores the result in the existing state with the existing signature check. The initial load and `onWindowFocused` call `refresh(false)`.
- [ ] 2.2 In `apps/desktop/src/features/backlog/backlog-view.tsx`, add the prop `onRefreshRepositories: (counts: boolean) => void`. Remove the `pickerRepositories` state and the fetch in `openPicker`. `openPicker` opens the menu and calls `onRefreshRepositories(true)`. The menu renders `repositories`.
- [ ] 2.3 In `apps/desktop/src/features/backlog/use-backlog-integration.tsx`, pass the hook's `refresh` as `onRefreshRepositories`.

## 3. Verify

- [ ] 3.1 Run `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer` and confirm every test passes, including the new one.
- [ ] 3.2 Run `pnpm --filter @pi-gui/desktop run typecheck`.
