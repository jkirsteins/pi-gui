---
id: TASK-305.13
title: >-
  Approval card change view: rendered text with word-level changes instead of a
  raw markdown line diff
status: Done
assignee: []
created_date: '2026-12-12T11:36:28Z'
updated_date: '2026-12-14T22:50:03Z'
labels:
  - lifecycle
  - approval-card
  - desktop
  - ux
dependencies: []
references:
  - plugins/lifecycle/src/design-changes.ts
  - apps/desktop/src/features/extensions/tab-outline.tsx
  - >-
    backlog/tasks/task-297 -
    Re-approval-card-shows-why-the-approved-spec-changes-and-what-changed.md
  - >-
    backlog/tasks/task-305.5 -
    Amendment-card-message-shows-the-text-of-added-scenarios.md
parent_task_id: TASK-305
priority: high
type: enhancement
ordinal: 391000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: when an approved contract changes, the user must judge the change on the re-approval or amendment card's Changes tab. Today it is hard to parse, so approving takes longer and mistakes slip through, against the parent epic's goal of cheaper approvals.

Seen on 2026-12-12 on the TASK-204.7 card "Approve design: Settings actions use the action helper (changed since approval)", scenario "Settings screens call main only through the action helper" (screenshot shared in the thread that filed this, not stored):
- The change is a line diff of the spec's markdown source in a monospace code block, so raw markdown shows: `**WHEN**`, `**AND**` and backticks around every identifier.
- Diff markers collide with the list dashes: two added steps read "+- **AND** no call in these files has a computed callee...". Unchanged lines start with " - ".
- A whole line is marked even when only a few words changed, so the user has to compare long lines by eye. The added lines are hard to tell apart from unchanged ones at a glance.
- Long lines of identifiers wrap mid-word in monospace.

Where it comes from today: plugins/lifecycle/src/design-changes.ts builds the diff (`diffBlock`, a line LCS emitted as a fenced `diff` block inside `changesMarkdown` / `specChanges`), and the desktop card renders it in its Changes tab (apps/desktop/src/features/extensions/tab-outline.tsx).

State of the art to draw on: rich diffs of prose, as in GitHub's rich diff for markdown and document suggestion modes. Rendered text, with removed words struck through and added words highlighted inline, and unchanged context plain or dimmed. Color is never the only cue, for accessibility. A source view stays one click away.

The lifecycle plugin runs in many repositories (parent epic rule): keep the plugin's output usable in a client that renders plain markdown, and let pi-gui render it richly.

Related: TASK-297 (re-approval card that shows why and what changed, Done), TASK-305.1 (amendment delta card), TASK-305.5 (amendment card message shows added scenario text, for the workflow board).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The Changes tab shows changed requirements and scenarios as rendered text: keywords in bold and identifiers as inline code, with no raw markdown markers such as ** or backticks visible
- [ ] #2 Within a changed line, only the changed words are marked: removed words struck through and added words highlighted, so color is not the only cue
- [ ] #3 Each scenario step (WHEN, THEN, AND, Verified by) is its own row; whole added or removed steps are marked as a row, and unchanged steps are shown plainly as context
- [ ] #4 No diff prefix characters (+, -, or +-) appear in the rendered view
- [ ] #5 The user can switch the tab to the raw source diff and back
- [ ] #6 Long identifiers and commands wrap without breaking words in the middle or overflowing the card
- [ ] #7 In a client without rich rendering, the plugin's change text still reads correctly as plain markdown
- [ ] #8 An end-to-end test on the Electron app checks a card with a changed step and an added step: no raw markers are visible, the changed words are marked as removed and added, and the source toggle shows the raw diff
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-320: Re-approval card does not list changes to spec text outside requirements
Follow-up from TASK-297 (change `rework-approval-delta`). The re-approval card's "Changes" tab compares the approved copy of the specs with the current specs per requirement and scenario only. An edit to text outside requirements, such as a capability's Purpose paragraph or other group text, is not listed. If only such text changed, the card says "No requirement or scenario changed since you approved it." That is true, but the spec did change, so the user may approve without seeing the edit. This was accepted as out of scope in TASK-297. Found by the designer of "Faster review fix rounds" (TASK-305.1). The comparison lives in plugins/lifecycle/src/design-changes.ts.

Acceptance criteria of TASK-320:
- [ ] #1 An edit to a capability's text outside requirements is listed on the re-approval card
- [ ] #2 The card no longer says nothing changed when only such text changed

### TASK-321: Two-pane Changes tab opens on the first change instead of the reason
Review NOTE from TASK-297 (PR #74, change `rework-approval-delta`). The re-approval card's "Changes" tab has a first outline group "Why it changes" with the lead's reason. In the Two panes layout, the card initially selects the first requirement item (apps/desktop/src/features/extensions/tab-outline.tsx:142), which is the first changed requirement, so the reason is hidden until the user clicks it. The folded layout shows it at the top. Consider selecting or always showing the reason first in Two panes. The approved scenario did not specify the initial selection.

Acceptance criteria of TASK-321:
- [ ] #1 In the Two panes layout the re-approval reason is visible without a click when the Changes tab opens

OpenSpec change: rich-approval-change-view (pi-gui task 'Rich change view on approval cards'). Scope decided by the user on 2026-12-14: covers Spec re-approval/amendment cards AND the Plan-task amendment card plan diff. Includes the merged TASK-320 and TASK-321 criteria.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #139: https://github.com/jkirsteins/pi-gui/pull/139
<!-- SECTION:FINAL_SUMMARY:END -->
