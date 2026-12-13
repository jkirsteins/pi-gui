---
id: TASK-36
title: Offer the fork patches upstream (optional)
status: To Do
assignee: []
created_date: '2026-12-05T18:06:02Z'
updated_date: '2026-12-13T17:23:49Z'
labels:
  - fork
milestone: m-1
dependencies:
  - TASK-33
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - https://github.com/minghinmatthewlam/pi-gui
priority: low
type: task
ordinal: 36000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: every patch the fork carries makes each upstream merge a little dearer. A patch that upstream accepts stops being a patch. The design lists "contributing the patches upstream" as a non-goal for now, but adds: "Patches are kept as separate focused commits so this stays possible later." This task keeps that option on record. It is optional.

Candidates:
- The live refresh of a session name and model set by an extension (commit `0d02b5d`, 14 lines in `packages/pi-sdk-driver/src/session-supervisor.ts`). It is a general fix: any extension that calls `pi.setSessionName()`, `pi.setModel()` or `pi.setThinkingLevel()` as a run starts benefits. It should carry a unit test first (see the driver unit test task).
- Later patches, once they exist: start-thread options for agents (target project, worktree, model, effort, extension flags), which only expose what pi-gui's internal `startThread` already does, and the child-finished notification.
- The pi 1.8.0 bump. Upstream ships pi 1.4.0 and had its own PR #324 for 1.5.0 open when the design was written.

What is known about upstream (`minghinmatthewlam/pi-gui`): all PRs merge to `main`; releases are tags from `main`; the last merge when the design was written was 2026-10-28. The repo has a `CONTRIBUTING.md`.

Guard rails that stay in force:
- `gh` on this clone defaults to the fork, and the lifecycle never opens a PR against upstream. An upstream PR is opened only by the user or on the user's explicit request, one patch at a time.
- An upstream PR is cut from `upstream/main`, not from `jk`, so it contains only that patch.
- No force-push and no rebase of shared branches.

Open questions:
- Does the user want to do this at all, and for which patches?
- Does upstream want changes of this kind? Not asked.
- After upstream accepts a patch, how the fork's own copy is dropped on the next sync (a merge should resolve it, with `git rerere` remembering the resolution).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 For each patch offered, the user has explicitly asked for the upstream PR
- [ ] #2 git diff --stat upstream/main...<branch> for the offered branch lists only that patch's files and its test
- [ ] #3 pnpm check exits 0 on the offered branch
- [ ] #4 gh repo set-default --view still prints jkirsteins/pi-gui after the upstream PR is opened
- [ ] #5 After upstream merges a patch and the fork syncs by merging main into jk, pnpm check exits 0 on jk and the test for that patch's behaviour still passes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:23:49Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. The repo is now a hard fork that will not contribute upstream (TASK-102).

---
<!-- COMMENTS:END -->
