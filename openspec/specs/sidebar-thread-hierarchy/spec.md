# sidebar-thread-hierarchy Specification

## Purpose

Defines how the sidebar thread list shows its levels: section headers, top-level threads, nested child threads and "Show more" each sit in a fixed column, so a row's level can be read from where it starts. Also defines where a lead thread's stage badge sits in its row.

In these requirements, a row's "title start" is the left edge of its title text, a header's "label start" is the left edge of its label text, and a header's "icon start" is the left edge of the chevron or icon drawn in front of its label. Positions are compared in CSS pixels in the window.

## Requirements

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

### Requirement: Worker threads read as secondary

The sidebar SHALL draw the title of a nested child thread (a worker thread) in a fainter color than top-level thread titles, while keeping it legible, in every theme preset in both light and dark mode. The selected child row SHALL draw its title at the same strength as a top-level title.

#### Scenario: Worker titles are fainter but legible

- **WHEN** the sidebar shows an expanded parent with one child, neither selected nor hovered, for each theme preset in the Light and the Dark appearance
- **THEN** the child title's contrast against the opaque background behind it is at least 4.5:1
- **AND** the parent title's contrast divided by the child title's contrast is at least 1.4
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "worker titles are fainter but legible"`

#### Scenario: A selected worker is drawn at full strength

- **WHEN** the user selects a child thread in the sidebar and moves the pointer away
- **THEN** the child title's computed color equals the computed color of an unselected top-level title in the same folder
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "selected worker title is full strength"`

### Requirement: Parents start collapsed

The sidebar SHALL show every thread that has children collapsed when the app starts, so its children are not listed. A parent the user expands SHALL stay expanded while the app runs. Selecting, renaming or opening a child from another surface SHALL still expand its ancestors.

#### Scenario: Parents are collapsed at launch

- **WHEN** the app starts with a parent that has two children and the selected thread is neither of them
- **THEN** the parent row shows an expand control with `aria-expanded="false"`
- **AND** no row for either child is present in the sidebar
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "parents are collapsed at launch"`

#### Scenario: An expanded parent stays expanded

- **WHEN** the user expands a collapsed parent, then selects another top-level thread, then a state update arrives (for example the other thread is pinned and unpinned)
- **THEN** the parent's children are still listed
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "expanded parent stays expanded"`

#### Scenario: Selecting a hidden child reveals it

- **WHEN** the parent is collapsed and the user selects one of its children through the thread switcher (Cmd-K)
- **THEN** the parent expands and the child's row is visible and marked selected
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "selecting a hidden child reveals it"`

#### Scenario: Hidden workers get no Cmd-number shortcut

- **WHEN** the first listed thread is a collapsed parent with one child, the next top-level thread below it is "Next thread", and the user presses Cmd-2 (Ctrl-2 off macOS)
- **THEN** "Next thread" is selected, not the hidden child
- **AND** after the user expands the parent and presses Cmd-2 again, the child is selected
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "hidden workers get no shortcut slot"`

### Requirement: A collapsed parent summarizes its hidden workers

While a parent is collapsed, its row SHALL show how many direct children it hides and SHALL show a running indicator in that summary when any hidden descendant is running. The summary SHALL not be shown while the parent is expanded.

#### Scenario: Collapsed parent shows the worker count

- **WHEN** a parent with three children is collapsed
- **THEN** its row shows a worker summary whose text is "3" and whose accessible name is "3 worker threads"
- **AND** after the user expands the parent, the row shows no worker summary
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "collapsed parent shows the worker count"`

#### Scenario: Collapsed parent shows a hidden running worker

- **WHEN** a parent that is not running is collapsed and one of its children starts a run
- **THEN** the parent row's worker summary contains a running indicator and its accessible name is "3 worker threads, 1 running"
- **AND** the parent's own status slot shows no running indicator
- **AND** when the child's run completes, the summary's running indicator disappears
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "collapsed parent shows a hidden running worker"`
