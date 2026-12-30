# Design

## Context

`selection_after_archive` in `crates/pi-client-core/src/thread_actions.rs` decides where the window goes after an archive. Main uses it for the real archive (through `selectionAfterHeldArchive`) and for "Done and archive" (`moveOffPendingArchive` calls `selectionAfterArchive`). The window uses it for the early result at the click. All call it through wasm.

- With archived started threads, `selection_after_family` gives the New thread screen of the root project.
- With none, `selection_after_archiving` gives the next open thread of the project and its worktrees. When there is none, it gives the view "threads" with an empty thread. This is the defect: `App.tsx` then draws `selectedWorkspace.sessions[0]`, the archived thread.

## Decisions

1. **Change the shared rule only.** When `selection_after_archiving` has no candidate, it returns the root project, no thread and the view "new-thread". The function already computes `root`. Main, the window and the phone archive need no change.
2. **Keep the stored parity digests.** `thread-actions-parity.spec.ts` compares the core with digests of the old TypeScript rules, and its header forbids a new recording. The rule change alters some of them. The test maps the new answer back to the old one before it makes the digest, and only when no open thread is left. It also asserts the new answer there. The digest file does not change, so every other result is still compared with the old rules. This follows the way the test already leaves out the later pause entries.
3. **Keep the child open with a role.** A child whose prompt has no `Role:` header is archived when its report reaches the parent. The phone test starts its child with `Role: implementer`, as `archive-in-progress.spec.ts` does.
4. **No delta on `shared-client-core` or `action-feedback`.** The parity scenario stays true for every other case. The four cases of "The window's archive change follows main's rules" stay true, because each has another open thread or a started thread. The active change `instant-list-and-project-actions` changes `shared-client-core`, so a delta there could conflict.

## Why the empty selection survives the refresh

`refreshState` picks the first open thread of the selected project when it gets no thread. That cannot undo this rule. The rule gives the New thread screen only when the root project and all its worktrees have no open thread, so there is nothing to pick. Threads that wait to be archived count as not open in both places. If the root project has an open thread, the rule goes to that thread.

## Spike results

Run in a clone of `ee4b4659b` with decisions 1 to 3 applied and the app built.

| Check | Result |
|---|---|
| `cargo test -p pi-client-core -p pi-client-wasm` | passes, no existing test changes |
| Unit test of the rule: only thread, worktree thread, other open thread, thread held for "Done and archive" | passes |
| The same unit test without the rule change | fails for the only thread, the worktree thread and the held thread. The state with another open thread passes, as it does today |
| Parity test without the mapping | fails: some digests differ |
| Parity test with the mapping | passes, digest file unchanged |
| Real app, desktop archive of the only thread | passes: New thread screen, no old header |
| Real app, phone test with the child still open and the second archive | passes |
| Core specs that archive threads | no failure comes from the rule change, see below |

The lead ran the clean code before design. The phone test failed at the view check, and the window showed the archived thread after a desktop archive.

### Core specs with the rule change

- All tests pass in `archive`, `archive-in-progress`, `archive-finished-task`, `thread-hierarchy-archive`, `sidebar-archive-confirm` and `thread-menu`.
- `worktree-cleanup`: 10 of 11 pass. "an archived owner's removed worktree stays under its project without the tracking file" failed once: the app did not exit within 120 s of quitting. The machine had a load average of about 900. The test then passed 2 of 2 with the rule change and 2 of 2 on clean `ee4b4659b`.
- `responsive-actions`: the first run was cut off after "an unpinned thread leaves Pinned at once" had failed, so its error is not known. A full second run passed 24 of 24. That test also passed 2 more times with the rule change and 2 of 2 on clean `ee4b4659b`.
- `archived-schedules-removed`: "archive_child_threads deletes the archived child's schedules" fails with the rule change (3 of 3) and on clean `ee4b4659b` (2 of 2), with the same error: "Cannot bind a scheduled task to an archived thread." The rule change does not cause it, and this change does not fix it.

## Review bar

The checks prove:

- the rule for a project, a worktree, another open thread, and a thread held for "Done and archive"
- the visible screen in the real app after a desktop archive and after a phone archive of the only open thread
- that the phone archives a started thread that is still open with its parent
- that no other result of the action rules changes, over the 200 fixed states

The checks leave out, as accepted risk:

- a real app run of "Done and archive" on a task with no worker. The unit test covers the next place, with the function that `moveOffPendingArchive` calls. The existing test in `archive-finished-task.spec.ts` covers the rest of the path in the real app, with a worker.
- a real app run with a worktree thread. Only the rule is tested.
- the exact moment at which the screen changes, and animation
- a second window that shows the same thread. It is out of scope.

## Review fix round 1

The finding is accepted. The plan is in `tasks.md` under "Review fix round 1". It corrects "Why the empty selection survives the refresh" above, which assumed that the root project is always in the app.

**Cause.** Removing a project deletes its own entry but keeps the entries of its worktrees. Such an orphan worktree keeps the ID of the missing root. The rule returned that ID, and `refreshState` replaces an unknown ID with the first workspace in the list.

**Two kinds of orphan.**

- The archive leaves the worktree in the app. This needs a worktree with no entry in `tracked-worktrees.json`. The rule now returns the worktree itself. The New thread screen works for it: the project picker already lists an orphan as its own project, and a start from there makes a new worktree.
- The archive takes the worktree out of the app. This is the usual case, because pi-gui retires a worktree when the thread that owns it is archived, and does not list a retired worktree without its project. Then no project of the user's is left to show. The New thread screen shows the first project that is left, as it did before this round.

**Why the screen needs a fix too.** With only the rule fix, the second kind leaves an empty window. The early result puts the worktree in the New thread form. Main then removes the worktree, and the form keeps the old ID. The form must use the project that it resolved from the current list.

**Spike** in the clone, with the pull request's code as the base:

| Check | Pull request as it is | Rule fix only | Rule and screen fix |
|---|---|---|---|
| Unit test with state (e) | fails: "removed" | passes | not run again, same rule |
| Parity test with R1.2 | fails | passes, digest file unchanged | not run again, same rule |
| Real app, orphan stays | goes to the unrelated project | not run | New thread screen of the worktree, a start works |
| Real app, orphan leaves | New thread screen of the first project | empty window | New thread screen of the first project, a start works |
| Extended test in `worktrees.spec.ts` | not run | fails: no New thread screen | passes |

With both fixes, `archive`, `worktrees`, `new-thread-project-picker`, `new-thread-environment` and the Rust tests also pass. `new-project` (3 tests) and `new-thread-start` (2 tests) have failures: the reply text is found twice. The same five tests fail with the same error on clean `ee4b4659b`; one of them passed there 1 time in 5. For the orphan that stays, the spike deleted `tracked-worktrees.json` and started the app again.

**Accepted risk.** When the orphan leaves, the app state has the first project's open thread selected under the view "new-thread". The screen is right. The requirement does not cover this case. The orphan that stays has a unit test and a spike run, but no real app test.
