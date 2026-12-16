---
id: TASK-268
title: Keep pnpm format:check green on jk (119 files fail as of 2026-12-16)
status: To Do
assignee: []
created_date: '2026-12-09T11:21:51Z'
updated_date: '2026-12-16T09:16:46Z'
labels:
  - ci
  - testing
dependencies: []
priority: high
type: chore
ordinal: 277000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #59 (TASK-219, epic workflow). `pnpm format:check` failed on jk for files no feature touched (turn-changes-card.spec.ts, Backlog viewer fixtures, archived OpenSpec design.md files). To pass the baseline, PR #59 reformatted six unrelated files in fix round 2, which added noise to its diff. Fix the formatting on jk once (or exclude files that should not be formatted, such as archived OpenSpec changes and .pi/task/), and keep it green in CI, so later PRs only change their own files.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm format:check exits 0 on a clean checkout of jk
- [ ] #2 Archived OpenSpec changes and .pi/task/ files either pass the check or are excluded from it on purpose
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-194: Formatter-only reflows in lifecycle.ts and gates.ts from PR #40
Review note from PR #40: plugins/lifecycle/extensions/lifecycle.ts:920-950 and plugins/lifecycle/src/gates.ts:212-217 contain formatter-only reflows unrelated to that change. They are harmless. Check whether the lifecycle plugin files are covered by `pnpm format:check`. If not, add them so reflows stop leaking into unrelated PRs.

Acceptance criteria of TASK-194:
- [ ] #1 plugins/lifecycle source files are either covered by the repository format check or explicitly excluded, and the choice is documented in docs/ci-baseline.md

### TASK-199: Fix Prettier failures on jk that break pnpm check
`pnpm check` fails on a clean origin/jk because Prettier flags 6 files: apps/desktop/src/features/threads/stage-title.ts, apps/desktop/tests/core/sidebar-stage-badge.spec.ts, apps/desktop/tests/helpers/electron-app.ts, openspec/changes/archive/2026-12-06-close-task-without-merging/design.md, plugins/lifecycle/extensions/lifecycle.ts, plugins/lifecycle/src/gates.ts. Found by the PR #38 (TASK-82) babysitter after merging jk; confirmed on a detached origin/jk worktree with `prettier --check`. Every PR that merges jk inherits the failure. Fix by running Prettier --write on these files on jk.

Acceptance criteria of TASK-199:
- [ ] #1 pnpm check exits 0 on jk

### TASK-337: Record accepted format:check exception in sidebar-highlight tasks.md
Review NOTE from PR #97 (sidebar-highlight-only-on-thread-view): tasks.md:43 says `pnpm check` passes, but its format step fails on files that already fail on origin/jk (accepted). Record the exception rather than a clean pass. More broadly, origin/jk has ~38 files failing prettier format:check (including apps/desktop/src/features/threads/sidebar.tsx); consider a repo-wide format fix so `pnpm check` is green.

Acceptance criteria of TASK-337:
- [ ] #1 `pnpm check` format:check passes on jk
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-16T09:16:46Z

---

Seen again 2026-12-16 by the implementer of PR #161 (validate-mermaid-diagrams): `pnpm format:check` over the repo reports 119 files, for example plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts and files under packages/pi-sdk-driver/test/. None are touched by PR #161. The count grew from 72 on 2026-12-13, so unformatted files keep landing on jk. Priority raised to High at the user's request. Related: TASK-364 (pnpm check exits 0 on a clean jk).

---
<!-- COMMENTS:END -->
