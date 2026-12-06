## Why

Two changes merged on the same day each added their own "a worker is running" signal to lead rows in the sidebar. A collapsed lead with one busy worker now shows a grey spinner in its status slot and also a "1" with a green spinner in a trailing worker summary. Grey reads as "disabled" or "stuck", and two spinners in one row for one fact is noise. On top of that, the expand chevron sits about 2px from the status mark, and the hover actions on the right (pin, archive) have off-centre hover boxes that cover the worktree icon.

What the user actually wants from a row is three things: is anything in this task being worked on (lead or worker does not matter), what stage it is in (the stage badge already does this), and does it need me.

One "needs me" case has no signal at all: a task in Monitor whose pull request is ready to merge. The lead has stopped and waits for the user to say "merge", but the row looks like any idle thread.

## What Changes

- A row's single status mark rolls up running state from the whole thread tree: it shows the normal (green) running spinner when the thread or any thread nested under it is running, expanded or collapsed. The separate grey "children working" mark is removed. **BREAKING** for the `children-running` indicator value, which goes away.
- The "waiting for your answer" mark keeps rolling up from nested threads and keeps priority over running, so "needs you" is always visible on the lead row.
- The trailing worker summary on collapsed parents (count plus spinner) is removed. The chevron already says the row has workers, and the status mark covers activity.
- The expand/collapse chevron gets a visible gap of at least 6px before the status mark.
- Row hover actions (pin, archive) get square hit areas with the icon centred, and no longer overlap the worktree icon.
- The lifecycle plugin checks the pull request with `gh pr view` whenever a lead turn settles in Monitor, and names the lead "[Ready] <task>" while the PR is ready to merge.
- The sidebar shows "[Ready]" as a neutral "Ready" stage badge and puts a static check mark in the status slot. The check wins over a worker's running spinner but not over the lead's own run or a question waiting for an answer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-child-activity`: running state of nested threads rolls up as the normal running spinner instead of a distinct "children working" mark; a row has exactly one status mark.
- `sidebar-stage-badge`: "[Ready]" is a recognised stage tag with a neutral badge.
- `task-stages`: a merge-ready lead in Monitor is named "[Ready] <task>".
- `sidebar-thread-hierarchy`: the collapsed-parent worker summary is removed; the chevron is spaced from the status mark; row hover actions are centred and clear of the worktree icon.

## Impact

- `apps/desktop/src/features/threads/thread-groups.ts` (`ThreadIndicator`, `threadIndicator`)
- `apps/desktop/src/features/threads/sidebar.tsx` (status slot, `WorkerSummary`)
- `apps/desktop/src/styles/sidebar.css` (status mark styles, disclosure column, trailing action cluster)
- `apps/desktop/src/features/threads/stage-title.ts`, stage badge CSS
- `plugins/lifecycle/src/roles.ts` (`sessionName`), `plugins/lifecycle/src/state.ts` (`TaskState`), a new readiness module, and an `agent_settled` hook in `plugins/lifecycle/extensions/lifecycle.ts`
- Tests: `plugins/lifecycle/test/roles.test.ts`, `plugins/lifecycle/test/merge-ready.test.ts`, `apps/desktop/tests/unit/stage-title.spec.ts`, `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, `apps/desktop/tests/unit/thread-groups.spec.ts`, `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, `apps/desktop/tests/core/sidebar-hierarchy.spec.ts`
