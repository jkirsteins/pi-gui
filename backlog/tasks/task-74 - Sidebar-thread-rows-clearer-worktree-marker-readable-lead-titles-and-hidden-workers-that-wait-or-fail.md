---
id: TASK-74
title: >-
  Sidebar thread rows: clearer worktree marker, readable lead titles, and hidden
  workers that wait or fail
status: To Do
assignee: []
created_date: '2026-12-06T11:47:50Z'
updated_date: '2026-12-13T17:44:57Z'
labels:
  - sidebar
  - desktop
dependencies: []
priority: medium
type: bug
ordinal: 73000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Thread rows in the sidebar show a small diagonal-arrow icon (`WorktreeIcon`, apps/desktop/src/ui/icons.tsx) when the thread runs in a git worktree instead of the folder's main checkout. It is drawn by `ThreadSessionRow` in apps/desktop/src/features/threads/sidebar.tsx inside `.session-row__trailing` as `.session-row__workspace-icon` (styles in apps/desktop/src/styles/sidebar.css, absolutely positioned at the left of the trailing area, which gets `padding-left: 18px`). It is aria-hidden and only has a "Worktree" title tooltip.

Problems reported by the user:
1. It reads as a button. A diagonal arrow usually means "open in a new window", and it is not clickable.
2. The icon is misaligned with the rest of the row (it does not sit on the same line or center as the time, pin and archive icons).
3. On hover it lands in the same visual group as the pin and archive buttons (the hover highlight/cluster appears to include it), so it looks like one of the row's actions.
4. Every lifecycle thread runs in a worktree, so nearly every row shows it, which adds noise without much information.

Options to decide between when this is picked up:
- A. Keep a marker but change the glyph to a git-branch style icon, fix its vertical alignment, and move it out of the trailing action area (for example into the status slot or right after the title) so hover actions never group with it.
- B. Drop the icon and show the worktree name (or branch) as muted subtitle text, only when it differs from the folder's main checkout.
- C. Invert the default: show nothing for worktree threads (the common case for lifecycle work) and mark only threads that run in the main checkout ("Local"), since those are the ones that touch the user's working copy.
- D. Remove the per-row marker entirely and expose the environment only in the thread header / hover tooltip of the row.

Related: change fix-sidebar-thread-hierarchy (PR #10) reserves fixed slots in each row; whichever option is chosen should fit those slots.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One option is chosen with the user and recorded in the task notes before any code changes
- [ ] #2 The worktree indication (if any remains) is vertically centered with the row's other trailing items, checked by a core test that compares their bounding box centers within 1px
- [ ] #3 Hovering a row does not visually group the worktree indication with the pin and archive buttons, checked by a core test that the indication is outside the hover action cluster's box
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-81: Sidebar: lead titles truncate too early when a row has a worker summary and a stage badge
After fix-sidebar-thread-hierarchy (PR #10), a collapsed parent row shows its title, then a worker summary (count plus a spinner when a hidden worker runs), then the stage badge (for example "Review"), then the time. At the default sidebar width (about 235px) the title shrinks to a few characters (for example "Revi..."), which makes the main thread, the one users are meant to interact with, hard to identify. See openspec/changes/fix-sidebar-thread-hierarchy/screenshots/ (archived with the change after merge).

Options to decide between:
- A. Show the stage badge in a shorter form (initial letter or icon per stage, full name in tooltip and aria-label).
- B. Move the worker summary into the disclosure slot (count replaces or sits on the chevron) so it takes no title space.
- C. Hide the time on rows that have a summary or badge, showing it on hover only.
- D. Put the badge and summary on a second line under the title for lead threads.

Acceptance criteria of TASK-81:
- [ ] #1 One option is chosen with the user before any code changes
- [ ] #2 At the default sidebar width, a collapsed lead row with a stage badge, a worker summary with a running spinner and a time shows at least 16 characters of its title, checked by a core test

### TASK-93: Sidebar: worker summary should signal hidden workers that are waiting or failed
Review note from PR #10 (fix-sidebar-thread-hierarchy). A collapsed parent's worker summary shows the child count and a spinner when a hidden worker is running. A hidden worker that is waiting on a question, failed, or has an unseen update gives no sign, so collapsing parents by default can hide a worker that needs the user. Decide which states roll up and how (for example the most urgent state wins: waiting > failed > running > unseen), and extend the summary's aria-label to match.

Acceptance criteria of TASK-93:
- [ ] #1 Which hidden-worker states roll up into the summary is decided with the user before code changes
- [ ] #2 A core test shows a collapsed parent's summary signals a hidden waiting worker and a hidden failed worker, with matching accessible names
<!-- SECTION:NOTES:END -->
