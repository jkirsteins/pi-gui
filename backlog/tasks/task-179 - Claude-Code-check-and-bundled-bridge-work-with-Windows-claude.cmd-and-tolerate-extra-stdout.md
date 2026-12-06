---
id: TASK-179
title: >-
  Claude Code check and bundled bridge work with Windows claude.cmd and tolerate
  extra stdout
status: To Do
assignee: []
created_date: '2026-12-06T22:48:25Z'
labels: []
dependencies:
  - TASK-158
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: medium
type: bug
ordinal: 177000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #34 (bundle-claude-bridge, TASK-158). On Windows, a shipped target, an npm-installed Claude Code is `claude.cmd`. Since the CVE-2024-27980 fix, Node refuses to `execFile` a `.cmd` file without a shell (EINVAL). So the startup `claude auth status` check (apps/desktop/electron/claude-code/claude-code-check.ts) would report `failed` and show the badge, and the bundled bridge would get a `.cmd` path it may not be able to spawn. Separately, `parseLoggedIn` requires stdout to be pure JSON, so any extra stdout line turns a logged-in user into `failed`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On Windows with an npm-installed claude.cmd, the check reports logged in or logged out correctly
- [ ] #2 On Windows the bundled bridge can launch the claude it was pointed at
- [ ] #3 A claude auth status output with extra lines around the JSON is still read correctly, covered by a unit test
<!-- AC:END -->
