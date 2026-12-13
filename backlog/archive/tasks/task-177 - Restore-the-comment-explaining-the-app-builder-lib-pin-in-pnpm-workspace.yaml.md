---
id: TASK-177
title: Restore the comment explaining the app-builder-lib pin in pnpm-workspace.yaml
status: To Do
assignee: []
created_date: '2026-12-06T22:48:25Z'
updated_date: '2026-12-13T17:23:34Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: low
type: chore
ordinal: 175000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #34 (bundle-claude-bridge, TASK-158). When the pi-claude-bridge patch was added, pnpm rewrote pnpm-workspace.yaml and dropped the 4-line comment explaining why `app-builder-lib` stays pinned at 26.8.1 and patched (26.16.1 regresses hoisted runtime dependency packaging; NSIS per-user path fix). Without it, someone may bump the pin blind.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm-workspace.yaml again explains why app-builder-lib is pinned at 26.8.1 and patched
- [ ] #2 pnpm install --frozen-lockfile still passes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:23:34Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. app-builder-lib is no longer pinned after the electron-builder 26.18.1 upgrade.

---
<!-- COMMENTS:END -->
