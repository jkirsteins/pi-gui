---
id: TASK-333
title: >-
  Base branch sync status: topbar chip showing ahead/behind origin, with
  fast-forward Pull and Push (experimental flag)
status: Done
assignee: []
created_date: '2026-12-11T16:26:56Z'
updated_date: '2026-12-11T20:34:45Z'
labels:
  - desktop
  - git
  - experimental
dependencies: []
references:
  - apps/desktop/src/app/topbar.tsx
  - apps/desktop/src/features/settings/settings-experimental-section.tsx
  - apps/desktop/src/features/extensions/spec-layout-preference.ts
  - apps/desktop/electron/workflows/app-store-workflows.ts
  - apps/desktop/electron/platform/files/git-environment.ts
  - plugins/lifecycle/src/state.ts
priority: medium
type: feature
ordinal: 363000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user wants to see at a glance whether a project's base branch matches origin, and to fix it easily. That means seeing commits on origin that are missing locally, seeing local commits that are not pushed, and seeing a clear "up to date" state. Example: right now `jk` is 7 commits ahead of `origin/jk` (unpushed backlog commits), while `main` matches `origin/main`. A check that only looked at `main` would wrongly say "up to date".

Decisions from the UX research (2026-12-11, with the user):
- **Branch compared:** the project's base branch against its upstream (`<base>...@{upstream}`). The base branch is the same one the lifecycle plugin uses (`plugins/lifecycle/src/state.ts`): the configured `base`, or else the branch checked out in the primary checkout. It is not `origin/HEAD`.
- **Placement:** a chip in the topbar, next to `project / branch` (`apps/desktop/src/app/topbar.tsx`), for the selected project only. Clicking it opens a popover. There is no sidebar indicator in this task.
- **Scope is deliberately minimal.** The user does not want much code for fragile cases.

Best practices this follows (from VS Code, GitHub Desktop, JetBrains, Tower and Fork):
- The status is always visible but calm when in sync. Counts show how big the gap is (up arrow N, down arrow M).
- Each action button names what it will do ("Pull 3 commits", "Push 7 commits"), not a vague "Sync".
- The time of the last fetch is always shown, so "up to date" is never presented as fresh when the data is old.
- Each state has a one-sentence plain-language explanation in the popover. The state is not shown by colour or icon alone.

Behaviour:
- **Counts:** `git rev-list --left-right --count <base>...@{upstream}`. This is local and cheap.
- **States:**
  - In sync: a check mark and "Up to date with origin/<base>".
  - Behind N: explanation and a **Pull** button. Pull only fast-forwards (`git merge --ff-only @{upstream}` in the primary checkout).
  - Ahead N: explanation and a **Push** button (plain `git push`).
  - Diverged: an explanation only, with no button. The user fixes it themselves.
- **Fetching:** only when the popover opens or the user clicks Refresh. It runs `git fetch origin <base>` with a timeout and `GIT_TERMINAL_PROMPT=0`. Reuse the existing fetch in `apps/desktop/electron/workflows/app-store-workflows.ts` and `isolatedGitEnvironment` where it fits. There is no background polling.
- **Errors:** any git refusal (dirty tree blocks the fast-forward, rejected push, push guard, network or auth failure) shows git's message in the popover and does nothing else.
- **Hidden:** the chip is hidden when the project is not a git repository, the base branch has no upstream, or HEAD is detached.
- **Feature flag:** a toggle in Settings > Experimental (`settings-experimental-section.tsx`), off by default. It is stored like the existing spec-layout preference.

Out of scope (possible follow-ups): merge or rebase, conflict handling, status for every project in the sidebar, automatic or periodic fetch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the Experimental setting off (the default), no sync chip appears and no extra git commands run
- [ ] #2 With the setting on, the topbar shows a chip for the selected project's base branch compared to its upstream, with ahead and behind counts
- [ ] #3 In sync, the chip shows a calm up-to-date state, and the popover explains it in words together with the last fetch time
- [ ] #4 Behind only: the popover says how many origin commits are missing locally and offers a Pull button that only fast-forwards
- [ ] #5 Ahead only: the popover says how many local commits are not pushed and offers a Push button
- [ ] #6 Diverged: the popover explains the state and offers no Pull or Push button
- [ ] #7 Opening the popover or clicking Refresh fetches the base branch with a timeout and never waits on a credential prompt
- [ ] #8 Any git failure during fetch, pull or push is shown as git's message in the popover, and the chip then shows the state again
- [ ] #9 The chip is hidden for a non-git project, a base branch with no upstream, or a detached HEAD
- [ ] #10 Each state is conveyed by text or an accessible label, not by colour or icon alone
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: base-branch-sync-chip. Scope decision (2026-12-11, user): show counts only; Pull and Push buttons removed from scope (AC #4/#5 become explanation-only).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #94: https://github.com/jkirsteins/pi-gui/pull/94
<!-- SECTION:FINAL_SUMMARY:END -->
