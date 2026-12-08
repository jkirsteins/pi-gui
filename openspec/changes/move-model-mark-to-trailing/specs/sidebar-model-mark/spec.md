## ADDED Requirements

### Requirement: Mark sits beside the trailing icons

The system SHALL draw the mark on the right side of its row, after the title and before the row's trailing icons. The mark SHALL sit just left of the worktree arrow when the row has one, and just left of the time otherwise. The mark's vertical center SHALL match the vertical center of the worktree arrow and of the time, on one-line rows and on rows with a second line. The mark's center and the icons' centers are the middles of their element boxes.

#### Scenario: Mark is centered with the trailing icons

- **WHEN** the app shows the six child threads of "Marks at launch" (one-line rows without a worktree), plus a child titled `TASK-147: Task worker` in the parent's folder and a child titled `TASK-148: Worktree worker` in a git worktree of that folder, both showing their task ID on a second line
- **THEN** on every child row the mark's vertical center is within 1px of the time's vertical center, and on the worktree child also within 1px of the worktree arrow's vertical center; the gap from the mark's right edge to the worktree arrow's left edge (on the worktree child) or to the time's left edge (on the other children) is between 0px and 8px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "the mark is centered with the trailing icons"`

### Requirement: Mark stays visible without overlapping

The mark SHALL stay visible when the row is hovered, when the row has keyboard focus, and when the row is pinned. In each of these states the mark SHALL NOT overlap the worktree arrow, the time, or a visible pin or archive button. A title too long for the row SHALL end with an ellipsis before the mark.

#### Scenario: Mark on hover, focus and pinned rows

- **WHEN** the app shows a child thread in a git worktree whose title is too long for the sidebar, and its row is first hovered, then given keyboard focus on its select button with the pointer moved away, and then pinned with its Pin button and the pointer moved away
- **THEN** in each state the mark has a non-zero box, computed `visibility: visible` and computed `opacity: 1`; its right edge is at or left of the left edges of the worktree arrow and of every pin or archive button with computed `visibility: visible`; and the title's text is cut (`scrollWidth > clientWidth`, `text-overflow: ellipsis`) with the title's right edge at or left of the mark's left edge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "the mark stays visible on hover, focus and pinned rows"`

## REMOVED Requirements

### Requirement: Mark is vertically centered on the title

**Reason**: The mark moves out of the title line to sit beside the trailing icons, so it is centered with them and no longer with the title text.

**Migration**: Replaced by "Mark sits beside the trailing icons". The test "the mark is vertically centered on the title" is replaced by "the mark is centered with the trailing icons".
