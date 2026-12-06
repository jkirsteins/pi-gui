## ADDED Requirements

### Requirement: The disclosure chevron is spaced from the status mark

On a row that has children, the sidebar SHALL leave a horizontal gap of at least 6px between the right edge of the expand/collapse chevron icon and the left edge of the row's status slot, so the chevron and the status mark read as two separate things. The title columns and indent step defined by the other requirements in this capability SHALL still hold.

#### Scenario: Chevron and status slot are visibly apart

- **WHEN** the sidebar shows a collapsed parent with one child, and the same parent expanded
- **THEN** in both states the left edge of the parent row's `.session-row__leading` minus the right edge of the chevron's `svg` inside `.session-row__tree-toggle` is at least 6px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "chevron is spaced from the status slot"`

### Requirement: Row hover actions are centred and clear of the worktree icon

Each row hover action (pin, archive, restore) SHALL have a square hit area with its icon centred in it, so its hover background sits evenly around the icon. On a worktree thread row, the visible hover actions SHALL NOT overlap the worktree icon, and SHALL stay inside the row.

#### Scenario: Hover actions are square with a centred icon

- **WHEN** the user hovers a thread row so its pin and archive actions are visible
- **THEN** each visible `.session-row__action` button's width and height are equal within 1px
- **AND** the centre of the button's `svg` is within 1px of the button's centre, horizontally and vertically
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "hover actions are square with a centred icon"`

#### Scenario: Hover actions do not cover the worktree icon

- **WHEN** the sidebar shows a thread in a worktree, first hovered, then pinned and not hovered
- **THEN** in both states the left edge of the leftmost visible `.session-row__action` button is at least 2px right of the right edge of `.session-row__workspace-icon`
- **AND** the right edge of the rightmost visible action is at or left of the row's right edge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:worktrees --grep "row actions clear the worktree icon"`

## REMOVED Requirements

### Requirement: A collapsed parent summarizes its hidden workers

**Reason**: It repeated the row's status mark with a second spinner in a second colour. The row's single status mark now rolls up running state from nested threads, the stage badge shows the stage, and the chevron shows the row has workers. The count alone was not worth a third element in the row.

**Migration**: Look at the row's status mark for activity and expand the row to see its workers. Tests "collapsed parent shows the worker count" and "collapsed parent shows a hidden running worker" are deleted; the check that a collapsed busy parent shows one mark and no worker summary lives in `sidebar-child-activity`.
