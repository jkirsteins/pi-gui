# Tasks

Write each named test first, see it fail, then implement. Commit and push after each group whose scenarios pass. `design.md` has the exact commands, order and report text.

## 1. Turn-end push routine (spec: turn-end-push)

- [ ] 1.1 Write `plugins/lifecycle/test/turn-end-push.test.ts` with a recording fake exec and the tests "only the designer, implementer, babysitter and a thread with no role commit", "commits not on the remote are pushed", "nothing to push runs no commit, push or gh and reports nothing", "a repository with no remote is left alone", "a checkout in the middle of a merge is left alone", "a detached HEAD is never committed and is reported only when it holds unpushed commits", "a primary checkout that is only behind is not pushed", "after a failed push the checkout is left alone until it is pushed by hand", "a failed commit is reported and an index lock is not", "work on a branch whose pull request is merged is reported, not pushed", "a failed push whose branch is already at HEAD on the remote is not reported" and "no case runs a rebase, force push, reset, merge or discard" (the last one runs every other case's exec script and checks every recorded command)
- [ ] 1.2 Add `plugins/lifecycle/src/turn-end-push.ts`: the per-checkout steps (commit only for roles that edit files), the hold file in `<git common dir>/pi-lifecycle/push-holds.json`, the repository queue on `globalThis` (`Symbol.for` key), and the report text; reuse `pushVerdict` from `src/push-guard.ts`
- [ ] 1.3 Write `plugins/lifecycle/test/turn-end-push-git.test.ts` against real temporary repositories with a bare remote (a primary checkout plus a linked task worktree): "a worktree's uncommitted work is committed without ignored files and pushed", "a lead's or reviewer's turn end pushes existing commits and commits nothing", "a branch's first push sets its upstream", "the primary checkout's ahead commits are all pushed, backlog or not", "the primary checkout's uncommitted changes are never committed", "a rejected push keeps the local commits and reports thread, repository, branch, remote and git's output" (a second clone pushes first) and "two threads settling at once push the primary checkout once and report nothing" (two concurrent calls; a slow `pre-receive` hook makes them overlap); put a fake `gh` that prints `[]` first on `PATH`

## 2. Plugin wiring (spec: turn-end-push)

- [ ] 2.1 Write `plugins/lifecycle/test/lifecycle-turn-end-push.test.ts` with a fake pi (as in `lifecycle-merge-card.test.ts`) over real temporary repositories: "threads of every role in every stage push before they settle", "a stopped run still pushes and starts no new turn", "a thread outside a lifecycle task commits and pushes nothing", "a lead's failed push continues its run with the report and an ask_user instruction" and "a worker's failed push is sent to its lead and the worker does not continue" (fake `getFlag` returns a parent id; record `pi.events.emit`)
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, add the `agent_before_settle` handler and the stopped-run path in `agent_settled`, the per-run flag cleared in `agent_start`, and the `pi-gui:report-to-parent` emit

## 3. App delivers the report (spec: turn-end-push)

- [ ] 3.1 Write `apps/desktop/tests/unit/report-to-parent-request.spec.ts` with "a report request is delivered only for the thread that sent it" (modelled on `archive-task-request.spec.ts`); then add `reportToParentEvent` and `reportToParent` to `orchestration-runtime.ts` and implement it in `main.ts` through the parent link and `sendMessageToThreadToolResult`
- [ ] 3.2 Write `apps/desktop/tests/core/push-on-turn-end.spec.ts` with "a worker's rejected push reaches its lead as a message", using `stop-work-rig` helpers: a task worktree whose `origin` is a bare repository with a `pre-receive` hook that exits 1, a fake `gh` printing `[]`; make the worktree commit only after the lead's first reply has settled, then create the child with `createChild`, so the child's turn end is the first to push

## 4. Instructions (spec: role-instructions)

- [ ] 4.1 Add "the always-push rule says the plugin pushes at turn end and agents still push", "the backlog instructions say the plugin pushes backlog commits at turn end", "the designer leaves commits to the plugin at turn end" and "the lead asks the user about work the plugin could not push" to `plugins/lifecycle/test/prompts.test.ts`; then edit `plugins/lifecycle/prompts/always.md` (rule 6: commits only for roles that edit files, pushes for every role), `backlog.md`, `designer.md` and `lead.md` (new section "Work the plugin could not push")

## 5. Wrap-up

- [ ] 5.1 Run `pnpm check`, `node --test "plugins/lifecycle/test/**/*.test.ts"`, `apps/desktop/tests/unit/archive-task-request.spec.ts`, and the existing e2e specs `archive-finished-task.spec.ts`, `task-done-stand-down.spec.ts`, `merge-card.spec.ts` and `orchestration-runtime-tools.spec.ts`; all pass
