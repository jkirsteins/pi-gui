# Tasks

## 1. The rule

- [x] 1.1 Add the test "archiving the last open thread of a project leads to its New thread screen" to `apps/desktop/tests/unit/archive-family.spec.ts`. Call `selectionAfterArchive` with an empty family for the four states of the scenario. For state (d), give the thread `status: "running"` and `archivePending: true`; this is the state that `moveOffPendingArchive` in `app-store.ts` passes for "Done and archive". Use `stateOf` and `session` from `phone-fake-host.ts`. See it fail.
- [x] 1.2 In `selection_after_archiving` in `crates/pi-client-core/src/thread_actions.rs`, return `Selection::of(root, "", NEW_THREAD)` when there is no candidate. Update the doc comments of this function in `thread_actions.rs` and of `selectionAfterArchiving` in `apps/desktop/contracts/archive-family.ts`. Run `pnpm build:client-core` and see 1.1 pass.
- [x] 1.3 In `apps/desktop/tests/unit/thread-actions-parity.spec.ts`, map the new answer back to the old one before the digest, as design Decision 2 says:
  - Do this only when the project and its worktrees have no other open thread, the place had a thread selected, and the result has none.
  - The old answer has the target's own workspace selected. Its view is "new-thread" when the place showed that view, else "threads". For the direct call of `selectionAfterArchiving` it is always "threads".
  - Map the next selection, the held selection with no move, and the archive patch on all four states (clicked, later, moved, gone), only when the family is empty. For the direct call, the family does not matter.
  - Assert the root project and the view "new-thread" before each mapping. Add a counter `next:last-open` to the list of reached rules.
  - Do not change `thread-actions-digests.json`. Do not run with `RECORD_THREAD_ACTION_DIGESTS`.

## 2. The real app

- [x] 2.1 Add the test "archiving the only open thread shows the New thread screen" to `apps/desktop/tests/core/archive.spec.ts`. The New thread screen is the test id `new-thread-logo`, and the header title is `.chat-header__title`.
- [x] 2.2 Repair "a phone archives a thread with the thread it started and is refused an unknown or archived thread" in `apps/desktop/tests/core/remote-api.spec.ts`:
  - Start the child with the prompt `Role: implementer\nCHILD: hello`.
  - Before "c1", wait until the child is idle, then assert that it has no `archivedAt`.
  - After the answers to "c4" and "c5", assert the screen, the header and the state for "Second thread" as the scenario says.
- [x] 2.3 Run the phone test of 2.2 10 times in a row on the built app. All 10 must pass. Write the result in the pull request.

## 3. Before review

- [x] 3.1 Run every scenario check, `pnpm check`, `pnpm check:rust`, `cargo test --locked -p pi-client-core -p pi-client-wasm`, and the Core specs `archive`, `archive-in-progress`, `archive-finished-task`, `responsive-actions` and `worktree-cleanup`.

## Scenario checks

### thread-archive

#### Archiving the last open thread shows the New thread screen

- The next place depends on the open threads that are left: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-family.spec.ts -g "archiving the last open thread of a project leads to its New thread screen"`
- A desktop archive of the only open thread shows the New thread screen: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/archive.spec.ts -g "archiving the only open thread shows the New thread screen"`

### desktop-remote-api

#### A phone archive command archives the thread like the sidebar

- A phone archives a thread with the thread it started, and an unknown or archived thread is refused: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone archives a thread with the thread it started and is refused an unknown or archived thread"`
