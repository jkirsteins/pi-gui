---
id: TASK-516
title: >-
  Pre-push hook skips files when a branch is fast-forwarded to commits already
  on the remote
status: To Do
assignee: []
created_date: '2026-12-27T10:47:16Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 722000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #282 (TASK-515). In scripts/git-hooks.mjs, prePush picks the pushed files with `git log <localOid> --not --remotes=<remote>`. If a commit is already on another branch of the same remote (for example, a published topic branch), a target branch fast-forwarded to it and pushed gets no files. Prettier, the client-core ratchet, the iOS lint and check:rust then all skip. A no-ff merge push of the same change is blocked correctly. CI on the target branch still catches it after the push. A possible fix: compare against the remote's old tip of the ref being pushed (the remote sha in the pre-push stdin) when there is one.

Related tasks: TASK-515
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A push that fast-forwards a branch to commits already on another branch of the remote runs the hook checks on the files that changed against the target's old remote tip, with a test in scripts/git-hooks.test.mjs
<!-- AC:END -->
