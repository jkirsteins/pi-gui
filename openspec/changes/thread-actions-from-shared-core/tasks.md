## 0. Start

- [x] 0.1 Merge `origin/jk` (never rebase). Read `design.md` first. Do not modify or delete any existing test; new cases go in new files, except the suite, its two surface files and the guard test.
- [x] 0.2 Open a draft pull request with `--base jk` at the first push. Commit after every group below.

## 1. The judge, before any rule moves

- [x] 1.1 Write `apps/desktop/tests/unit/thread-actions-parity.spec.ts` as design Decision 7 says, on the states of `tests/helpers/thread-list-states.ts` (unchanged). Store the digests of today's TypeScript in `apps/desktop/tests/fixtures/thread-actions-digests.json`. Run it with two values of `TZ`. Commit before any other change.
- [x] 1.2 Check that the digests notice a change: swap two menu entries, then make restore never open the thread. See the test fail each time, and undo it.

## 2. The rules in Rust

- [x] 2.1 `crates/pi-client-core/src/thread_actions.rs`: `Action`, `Change`, `change_of`, `edit`, `thread_menu`, `can_stop`, `can_fork`, `name_changes`, `archive_asks`, `question`, `pinned_order` and the selection rules. Add `archive_family` to `ThreadTree`. No new dependency.
- [x] 2.2 `crates/pi-client-core/tests/thread_actions.rs`: truth tables for the small rules, the exact question texts, and that `change_of` answers `None` for mark read, fork, remove project, remove worktree and Stop.
- [x] 2.3 `crates/pi-client-wasm/src/thread_actions.rs`: the JSON types and exports. Input that does not parse throws, as in `thread_list.rs`.

## 3. The desktop calls the core

- [x] 3.1 `apps/desktop/contracts/thread-action-facts.ts`: facts, calls and counters. Re-export the core functions from `contracts/client-core.ts`.
- [x] 3.2 Replace the bodies in `archive-family.ts`. Main's `setSessionPinned` uses `pinnedOrder`. Run the parity test.
- [x] 3.3 In `state-patches.ts`, build the five patches from `change_of` and `edit` with one table from field to value. The patches outside the nine actions stay. Run the parity test.
- [x] 3.4 `buildThreadActions` maps the names of `thread_menu` through a table. The sidebar's archive or restore button uses the same rule. Run the parity test.
- [x] 3.5 The hooks: `nameChanges` in both renames, `question` for the three questions, `canStop` in the composer hook and panel, `canFork` in `App.tsx`. Mark read, fork, remove project, remove worktree and Stop pass the answer of `change_of` on as `optimistic`; it is empty today.
- [x] 3.6 Write `apps/desktop/tests/unit/thread-actions-cost.spec.ts` as the cost scenario says.

## 4. The phone core

- [x] 4.1 `archive.rs`: `PendingArchive` holds the core's `Change`; `archive_asks` and `question` replace the local rule and text. `header.rs`: `name_changes` and `question`. `app.rs`: `can_stop` in `thread_allows`. A project rename still shows only after the desktop answers.
- [x] 4.2 Add the four action cases to the shared suite, to both surfaces and to `scripts/check-client-core-suite.mjs`.

## 5. The guard

- [x] 5.1 Add the `thread-actions` area as design Decision 9 says, and the test "thread action rules" with its five fixtures. See each fixture fail first. Lower the ratchet with `--write` and check in the diff that no count went up.

## 6. Checks

- [ ] 6.1 Run these Core lane specs once, because CI does not run them: `archive`, `thread-hierarchy-archive`, `sidebar-archive-confirm`, `thread-menu`, `responsive-actions`, `visible-action-progress`, `unread-state`, `thread-stop`, `fork-from-message`, `worktrees`, `worktree-cleanup`. Compare any red test with `jk` and list it in the pull request.
- [ ] 6.2 Run every `Verified by` command, `pnpm check`, `pnpm check:rust` and `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.
