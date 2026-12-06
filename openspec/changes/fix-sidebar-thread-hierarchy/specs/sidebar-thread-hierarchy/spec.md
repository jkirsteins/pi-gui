# Spec Delta

## Purpose

Defines how the sidebar thread list shows its levels: section headers, top-level threads, nested child threads and "Show more" each sit in a fixed column, so a row's level can be read from where it starts. Also defines where a lead thread's stage badge sits in its row.

In these requirements, a row's "title start" is the left edge of its title text, a header's "label start" is the left edge of its label text, and a header's "icon start" is the left edge of the chevron or icon drawn in front of its label. Positions are compared in CSS pixels in the window.

## ADDED Requirements

### Requirement: Section headers share one column

The sidebar SHALL draw every section header (a folder row, the Pinned header, the Archived toggle and each time section such as "Today") with its icon start in one shared column and its label start in one shared column, within 1px. A header with no icon only has to match the label column.

#### Scenario: Folder, Pinned and Archived headers line up in workspace grouping

- **WHEN** the sidebar uses workspace grouping and shows a folder with threads, a Pinned section with one pinned thread, and an open Archived section with one archived thread
- **THEN** the folder row, the Pinned header and the Archived toggle have the same icon start within 1px
- **AND** they have the same label start within 1px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "section headers line up in workspace grouping"`

#### Scenario: Time section headers line up with Pinned and Archived

- **WHEN** the sidebar uses time grouping and shows a "Today" section, a Pinned section with one pinned thread, and an open Archived section with one archived thread
- **THEN** the "Today" label, the Pinned label and the Archived label have the same label start within 1px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "section headers line up in time grouping"`

### Requirement: Top-level thread titles share one column under the headers

The sidebar SHALL start the title of every top-level thread row in one shared column, within 1px, whether or not the row has children, a stage badge, or a status indicator, and whether it is a folder, time-section, pinned or archived row. That column SHALL be at least 12px right of the section header label column.

#### Scenario: Top-level titles line up in workspace grouping

- **WHEN** the sidebar uses workspace grouping and a folder holds a plain thread, a "[Build]" thread with a child, a "[Review]" thread with a child, and a "[Done]" thread, and the Pinned section holds one pinned thread and the open Archived section holds one archived thread
- **THEN** the title starts of all six top-level rows are equal within 1px
- **AND** that title start is at least 12px right of the folder row's label start
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "top-level titles line up in workspace grouping"`

#### Scenario: Top-level titles line up in time grouping

- **WHEN** the sidebar uses time grouping and the "Today" section holds a plain thread, a "[Build]" thread with a child and a "[Review]" thread with a child, and the open Archived section holds one archived thread
- **THEN** the title starts of those four top-level rows are equal within 1px
- **AND** that title start is at least 12px right of the "Today" label start
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "top-level titles line up in time grouping"`

### Requirement: Each nesting level indents by one fixed step

The sidebar SHALL start a nested child thread's title one fixed step right of its parent's title start. The step SHALL be between 12px and 24px and the same at every depth, within 1px.

#### Scenario: Children and grandchildren indent by the same step

- **WHEN** the sidebar uses workspace grouping and shows an expanded "[Build]" parent with a child that has its own expanded child, and an expanded plain parent with one child
- **THEN** the child's title start minus the "[Build]" parent's title start is between 12px and 24px
- **AND** the grandchild's title start minus the child's title start equals that step within 1px
- **AND** the plain parent's child has the same title start as the "[Build]" parent's child within 1px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "each nesting level indents by the same step"`

### Requirement: Show more lines up with the top-level titles it expands

The sidebar SHALL start the text of a "Show more" button in the same column as the top-level thread titles of the list it expands, within 1px, also when the last visible thread above it is an expanded parent.

#### Scenario: Show more after an expanded parent

- **WHEN** the sidebar uses workspace grouping, a folder holds more threads than its preview shows, and the last visible thread before "Show more" is an expanded parent with a child
- **THEN** the "Show more" text start equals the folder's top-level title start within 1px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "show more lines up with top-level titles"`

### Requirement: The stage badge sits after the title, next to the time

The sidebar SHALL draw a lead thread's stage badge, including the Done check, right of its title and left of the row's time, and SHALL keep the whole badge visible when the title is too long to fit by truncating the title instead.

#### Scenario: Badge after the title and before the time

- **WHEN** the sidebar shows a "[Build] Short title" thread and a "[Done] Finished task" thread, neither hovered
- **THEN** in each row the badge's left edge is at or right of the title's right edge
- **AND** the badge's right edge is at or left of the time's left edge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "stage badge sits between title and time"`

#### Scenario: A long title truncates before the badge

- **WHEN** the sidebar shows a "[Review]" thread whose title is far wider than the sidebar
- **THEN** the title is truncated with an ellipsis
- **AND** the badge's left edge is at or right of the title's right edge
- **AND** the badge lies fully inside the row's box
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "long title truncates before the stage badge"`
