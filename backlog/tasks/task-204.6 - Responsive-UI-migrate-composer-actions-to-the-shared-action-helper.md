---
id: TASK-204.6
title: 'Responsive UI: migrate composer actions to the shared action helper'
status: Done
assignee: []
created_date: '2026-12-07T11:15:29Z'
updated_date: '2026-12-12T10:01:56Z'
labels:
  - desktop
  - renderer
  - ux
dependencies:
  - TASK-204.2
references:
  - apps/desktop/src/features/conversation/hooks/use-session-composer.tsx
parent_task_id: TASK-281
priority: high
type: enhancement
ordinal: 207000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Depends on TASK-204.2 (shared action helper, slow-main test hook).

Move the 11 updateSnapshot call sites in apps/desktop/src/features/conversation/hooks/use-session-composer.tsx (send, stop, queue, attachments, model and similar) to the shared action helper: pending state after a short delay, de-dup, inline errors. Send must keep the draft on failure (today updateSnapshot rethrows so drafts are not cleared). Streaming, stop and queued messages must keep working.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every composer action that calls main uses the shared helper
- [ ] #2 With main slowed by the test hook, send and stop show a pending state, a double click runs once, and a failed send keeps the draft and shows the error inline
- [ ] #3 Existing composer core e2e specs still pass
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: migrate-composer-actions. Decisions: a send counts as pending until main takes the message (thread shows running or main answers), via a small generic early-end hook in the action helper; model and thinking selection in App.tsx stay with TASK-204.8; the duplicate global error banner stays with TASK-204.9.

Decision (design): a failed send shows its error both in the existing composer-error-banner and in the new inline alert. Only the 3 strict getByText lookups in composer-draft-sync.spec.ts (lines 461, 527, 536) change to getByTestId("composer-error-banner") with toContainText; nothing else changes. The PR description must list the temporary duplicate error as a known item for TASK-204.9.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #100: https://github.com/jkirsteins/pi-gui/pull/100
<!-- SECTION:FINAL_SUMMARY:END -->
