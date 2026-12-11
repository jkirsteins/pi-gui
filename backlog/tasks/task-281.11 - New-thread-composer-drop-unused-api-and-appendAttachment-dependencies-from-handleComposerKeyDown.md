---
id: TASK-281.11
title: >-
  New-thread composer: drop unused api and appendAttachment dependencies from
  handleComposerKeyDown
status: To Do
assignee: []
created_date: '2026-12-11T16:07:33Z'
labels:
  - desktop
  - renderer
dependencies: []
references:
  - apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 358000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #90 (TASK-204.1, change remove-renderer-sync-clipboard-read). After the renderer clipboard image shortcut was removed, `handleComposerKeyDown` in apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx (around line 436) still lists `api` and `appendAttachment` in its useCallback dependencies, though it no longer uses them. Both are still used elsewhere in the hook. Remove them from this callback's dependency list so it does not re-create on unrelated changes.
<!-- SECTION:DESCRIPTION:END -->
