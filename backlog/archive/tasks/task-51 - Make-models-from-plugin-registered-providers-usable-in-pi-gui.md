---
id: TASK-51
title: Make models from plugin-registered providers usable in pi-gui
status: Done
assignee: []
created_date: '2026-12-05T19:20:39Z'
updated_date: '2026-12-05T19:20:40Z'
labels:
  - fork
milestone: m-0
dependencies: []
priority: high
ordinal: 51000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
pi-claude-bridge registers its provider only the first time it loads in a process. In pi-gui that meant a new thread could not start on a bridge model ('Unknown model'), and the provider vanished from a workspace's model list on refresh and never appeared for worktree workspaces, so the composer showed 'Selected model unavailable'.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. Two fixes in packages/pi-sdk-driver: session-supervisor.ts applies the initial model after the session's extensions are bound; runtime-supervisor.ts keeps what an extension registered before when it is loaded but queues nothing. Driver test added (207 pass). Verified in the app: bridge models listed for a worktree and after refresh, no banner.
<!-- SECTION:FINAL_SUMMARY:END -->
