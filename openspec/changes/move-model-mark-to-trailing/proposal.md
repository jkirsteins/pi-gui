## Why

A child thread row in the sidebar shows a small model mark (Claude, OpenAI or a generic glyph) right after its title. When the row has a second line (a backlog task ID such as `TASK-147`, or a context label), the title line sits above the row's middle. The right-hand icons (worktree arrow, time, and the pin and archive buttons on hover) are centered on the whole row. So the mark looks out of line with them. The user wants the mark to line up with the right-hand icons.

## What Changes

- The mark moves out of the title line to the right side of the row. It sits just left of the worktree arrow, or just left of the time when the row has no worktree arrow.
- The mark is vertically centered with the worktree arrow and the time, on one-line and two-line rows.
- The mark stays visible on hover and on keyboard focus. It never overlaps the worktree arrow, the time, or the pin and archive buttons. The title still truncates with an ellipsis before the mark.
- **BREAKING** (spec): the requirement "Mark is vertically centered on the title" is replaced by "Mark sits beside the trailing icons".

Unchanged: which mark shows for which provider, its size, its colors, its accessible label, and that rows without a mark show nothing.

Out of scope: marks on pinned rows (a pinned child row is not nested under its parent and shows no mark today; that stays), any other sidebar layout change, the behaviour of the time, the worktree arrow and the action buttons, the stage badge, and the backlog task ID line.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-model-mark`: the mark's position on the row changes from "after the title, centered on the title" to "beside the trailing icons, centered with them".

## Impact

- `apps/desktop/src/features/threads/sidebar.tsx`: the mark element moves from `.session-row__title-line` to the end of `.session-row__select`.
- `apps/desktop/src/styles/sidebar.css`: `.session-row__model-mark` styles for its new place.
- `apps/desktop/tests/core/sidebar-model-mark.spec.ts`: the title-centering test is replaced by geometry tests for the new place.
