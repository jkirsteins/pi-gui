---
id: TASK-75
title: Remove dead confirm and select branches from ExtensionDialog
status: To Do
assignee: []
created_date: '2026-12-06T12:14:03Z'
labels: []
dependencies: []
references:
  - apps/desktop/src/features/extensions/extension-session-ui.tsx
  - https://github.com/jkirsteins/pi-gui/pull/9
priority: low
type: chore
ordinal: 74000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #9 (long-dialogs-keep-actions-visible). ModalPrompt only passes input and editor prompts to ExtensionDialog (apps/desktop/src/features/extensions/extension-session-ui.tsx, around lines 232-252), because confirm and select are drawn as question cards. The confirm and select branches of ExtensionDialog, including the first-option focus, can therefore never run. This was true before PR #9, which only reindented them.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 ExtensionDialog no longer has code paths for confirm or select prompts
- [ ] #2 question-cards.spec.ts, extensions-dialogs.spec.ts and long-dialogs.spec.ts still pass
<!-- AC:END -->
