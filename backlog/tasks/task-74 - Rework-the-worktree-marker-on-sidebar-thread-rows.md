---
id: TASK-74
title: Rework the worktree marker on sidebar thread rows
status: To Do
assignee: []
created_date: '2026-12-06T11:47:50Z'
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
