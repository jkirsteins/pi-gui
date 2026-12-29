## 0. Start

- [x] 0.1 Merge `origin/jk` (never rebase). Read `design.md` first. Open a draft pull request with `--base jk` at the first push. Commit after every group.

## 1. The core

- [x] 1.1 `crates/pi-client-core/src/thread_actions.rs`: the new actions, fields and `removal`, as design Decisions 1 and 2 say. Reuse `Follow::Move`.
- [x] 1.2 `crates/pi-client-core/tests/thread_actions.rs`: change the "show nothing early" test to fork and Stop only. Add cases for each new result, and for `removal`: selected and unselected project, with a kept and a removed worktree, last project, worktree with and without a listed project, selection moved since the click.
- [x] 1.3 `crates/pi-client-wasm/src/thread_actions.rs`: the JSON for them.

## 2. The window's early results

- [x] 2.1 `thread-action-facts.ts` and `state-patches.ts`: map the new results to fields. A removal takes its folders and next selection from the core at the click. The digests of `thread-actions-parity.spec.ts` must not change.
- [x] 2.2 `quiet` on the request and in `action-tracker.ts`, with a case in `action-tracker.spec.ts`.
- [x] 2.3 Pass the early result and `quiet` for mark read, remove project, remove worktree, run archive and restore, and task pause, resume and delete. Add `ActionErrorAlert` to `run-row.tsx`.
- [x] 2.4 Add a pending project removal to `thread-actions-cost.spec.ts`. Its call must stay the same size with 100 and 1,000 threads.
- [x] 2.5 Extend `responsive-actions.spec.ts` and `remaining-responsive-actions.spec.ts` as the `action-feedback` scenarios say. Reuse their hold and release helpers.

## 3. The fork

- [ ] 3.1 Driver: `sessionId` in `ForkSessionOptions` and in `forkSession`, as design Decision 4 says. Add a driver test for the same folder, another folder and an empty fork: chosen id, history, and no extra session file.
- [ ] 3.2 `app-store-worktree.ts`: split `beginThreadStart` into the shared runner, share the worktree part, and build `forkThread` on them. `thread-start.spec.ts` must pass unchanged.
- [ ] 3.3 `ThreadStartRecord.title`, the step "Reading thread", and an empty prompt left out in the window and in `phone-projection.ts`.
- [ ] 3.4 `use-tree-fork-modals.tsx`: focus the composer when the fork opens, not when the dialog closes.
- [ ] 3.5 The test hook `failNextFork`, written like `failArchiveForTest`.
- [ ] 3.6 Tests: `fork-from-message.spec.ts` and `slow-work-outside-queue.spec.ts` as the scenarios say, with a second fork that the user moves away from. In `runtime-process.spec.ts` and `worktree-cleanup.spec.ts`, wait until the fork is no longer starting, and keep every assertion.

## 4. The phone core

- [ ] 4.1 `archive.rs`, `header.rs`, `app.rs`, `runs.rs`: the early change and the one function for shown projects, as design Decision 5 says.
- [ ] 4.2 `tests/project_header.rs`: the new test, and the changed lines of `header_actions_send_one_command_per_project_and_show_the_answer`.

## 5. Checks

- [ ] 5.1 Run `node scripts/check-client-core-owner.mjs --area ratchet`. Lower counts with `--write`, and check in the diff that no count went up.
- [ ] 5.2 Run these Core lane specs once, because CI does not run them: `responsive-actions`, `remaining-responsive-actions`, `visible-action-progress`, `fork-from-message`, `new-thread-start`, `slow-work-outside-queue`, `worktrees`, `worktree-cleanup`, `runtime-process`, `project-runs`, `scheduled-tasks`, `workspace-menu`, `thread-menu`, `unread-state`. Compare any red test with `jk` and list it in the pull request.
- [ ] 5.3 Run every `Verified by` command, `pnpm check`, `pnpm check:rust` and `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.
