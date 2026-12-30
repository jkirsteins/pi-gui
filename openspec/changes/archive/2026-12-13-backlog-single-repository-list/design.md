## Context

`BacklogView` gets `repositories` from `useBacklogRepositories` (fetched with `counts: false`). Its picker fetched its own list with `counts: true` into local state `pickerRepositories`. The menu rendered `pickerRepositories ?? repositories`. The guard effect resets `repositoryId` when `repositories` does not list the chosen repository with `hasBacklog`. Main computes `hasBacklog` the same way for both calls. Only the age of the two lists differs.

## Goals / Non-Goals

**Goals:**

- One repository list in the renderer, read by the picker, the guard and the sidebar.
- Opening the picker refreshes that list with counts.
- Only the answer to the newest list request replaces the list.

**Non-Goals:**

- Refreshing the list when pi-gui's `backlog_init` tool creates a backlog.
- Watching other repositories for a new backlog.
- Any change to main's count cache or the IPC contract.

## Decisions

- `useBacklogRepositories(api, workspaceSignature)` returns `{ repositories, ready, refresh }`. `refresh(counts: boolean)` calls `api.listBacklogRepositories({ counts })` and stores the answer in the same state as today. Each call takes the next number from `latestRequestRef`. An answer is stored only when its number is still the newest and the workspace signature has not changed. Answers can arrive out of order: main shares an in-flight count read between picker opens, and a later open can also wait on a repository the earlier one did not read. Without this rule a late older answer replaced a newer list and the guard reset the choice. A failed newest request keeps the last stored list. The initial load and the window-focus reload call `refresh(false)`.
- `BacklogView` gets a new prop `onRefreshRepositories: (counts: boolean) => void`. `use-backlog-integration.tsx` passes the hook's `refresh`. `openPicker` calls `onRefreshRepositories(true)`. The menu renders `repositories`.
- Alternative rejected: make the guard trust the picker's list. That keeps two lists, and the sidebar would still be stale.

## Spikes

All run on a copy of HEAD (`git archive HEAD` into `/tmp/spike-backlog`, `pnpm install --offline`, `pnpm build`), with the real Electron app through the existing backlog fixtures.

1. Reproduction on current code. Launch with repositories "alpha" (has a backlog) and "gamma" (none). Seed a gamma thread titled `[Build] TASK-1: Beta first task`. Open the Backlog view on alpha. Then write the "beta" fixture backlog into gamma with `writeBacklogFixture(fixture.gamma, "beta")`. Open the picker. Result: the gamma entry is enabled and reads "3 tasks". Clicking it leaves the picker on "alpha". The gamma row has no "Open TASK-1 in Backlog" button. This matches the user's report.
2. Same test with the design above applied (hook `refresh(counts)`, new prop, picker state removed). Result: the picker reads "gamma", TASK-1 "Beta first task" shows, and the gamma row gets the "Open TASK-1 in Backlog" button. `tsc -p tsconfig.json --noEmit` passed.
3. The full existing `tests/core/backlog-viewer.spec.ts` with the design applied: 31 passed. This includes "repo picker lists repositories with and without a backlog", which checks the counts in the menu.

Spike notes for the test:

- The unlinked sidebar task ID is a plain `span.session-row__backlog-task`. The linked one is a button named `Open TASK-1 in Backlog`. Check the button, not the class.
- No window-focus event refreshed the cached list during the background-mode run, so the test fails on current code.

## Risks / Trade-offs

- After a refresh without counts, the picker shows no counts until the next open answers. The user accepted this. Main caches counts, so the refetch on open is cheap after the first time.
