## 0. Start

- [ ] 0.1 Merge `origin/jk` (never rebase). Read `design.md` first. Do not modify or delete any existing test file; new cases go in new files, except the suite macro, the guard test and the two suite surface files.
- [ ] 0.2 Open a draft pull request with `--base jk` at the first push. Commit after every group below.

## 1. The judge, before any rule moves

- [ ] 1.1 Write a seeded state generator in `apps/desktop/tests/helpers/thread-list-states.ts`: messy states with missing parents, link cycles, pinned and archived threads, removed worktrees, starts, script runs, wake-ups, merge queue lanes, open cards of every kind, decision settings, workflows with dependency cycles, equal titles and unreadable times. Build times from local dates.
- [ ] 1.2 Write `apps/desktop/tests/unit/thread-list-parity.spec.ts` as design Decision 7 says, with one digest per state for 200 states in `apps/desktop/tests/fixtures/thread-list-digests.json`. Record the digests from today's TypeScript. Run the test with two values of `TZ`. Commit before any other change.
- [ ] 1.3 Check that the digests notice a change: swap two marks in `threadIndicator`, see the test fail, and undo it.

## 2. The rules in Rust

- [ ] 2.1 `thread_marks.rs` in `crates/pi-client-core/src`: the mark order with its source, the top-row rule, the activity rule, the finished stages and the rolled-up workers text. Port the rule tests to `crates/pi-client-core/tests`.
- [ ] 2.2 `thread_tree.rs`: `ThreadTree` with the lookups of Decision 4 and the archive order.
- [ ] 2.3 `thread_cards.rs`: the settings order, cards, routes, the notification target and a lead's cards for the user.
- [ ] 2.4 `workflow_order.rs`: steps, blockers, queued, related tasks, milestones, plan shape, node kind, counts and progress text.
- [ ] 2.5 `thread_list.rs`: folders, rows, nesting, order, recency sections, pinned order, preview limit, shortcut order and tree flattening.
- [ ] 2.6 `crates/pi-client-wasm/src/thread_list.rs`: the JSON types and the exports. `pi-client-core` keeps no dependencies.

## 3. TypeScript calls the core

- [ ] 3.1 `apps/desktop/contracts/thread-list-facts.ts`: facts, ranks, row building, the four kept trees and the counters.
- [ ] 3.2 Marks and lookups: replace the bodies in `thread-groups.ts`, `task-threads.ts`, `archive-family.ts` and `stage-title.ts`. Run the parity test.
- [ ] 3.3 Cards and order: replace the bodies in `workflow-cards.ts`, `lead-decisions.ts`, `workflow-order.ts`, `workflow-progress.ts` and `blockingDependencies`. Run the parity test.
- [ ] 3.4 The list: replace `buildThreadSidebarModel` and `thread-recency.ts`. Delete the old code. Run the parity test.
- [ ] 3.5 Write `apps/desktop/tests/unit/thread-list-cost.spec.ts`. Measure old and new side by side at 300 and 1,000 threads and put the numbers in the pull request. Stop and report if the new median is more than 1.25 times the old one.

## 4. The phone core

- [ ] 4.1 Replace the copies in `mirror.rs`, `header.rs` and `archive.rs` as Decision 6 says.
- [ ] 4.2 Add the three list cases to `client_core_suite!`, to both surfaces and to `scripts/check-client-core-suite.mjs`.

## 5. The guard

- [ ] 5.1 Add the `thread-list` area, the ratchet files and the test "thread list rules" with its three fixtures. See each fixture fail first. Write the ratchet once with `--write` and check that no other count went up.

## 6. Checks

- [ ] 6.1 Run `sidebar-*`, `task-pills` and `epic-workflow` of the Core lane once, because CI does not run them. Compare any red test with `jk`. Red before this change on 2026-12-28: `sidebar-recency` "groups seeded Last 7 Days, …" and `task-pills` "the pills follow the task's live threads" failed in two runs of two. Under heavy load, two `epic-workflow` restart tests failed because the app did not exit within 120 s, and "a rolled-up spinner is muted" failed once and passed once.
- [ ] 6.2 Run every `Verified by` command, `pnpm check`, `pnpm check:rust` and `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.
