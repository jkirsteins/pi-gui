# Spec Delta

## MODIFIED Requirements

### Requirement: Section headers share one column

The sidebar SHALL draw every section header (a folder row, the Pinned header, the Archived toggle and each time section such as "Today") with its icon start in one shared column and its label start in one shared column, within 1px. A header with no icon only has to match the label column. On a folder row that shows a project icon before its name, the label start is the left edge of that project icon.

#### Scenario: Folder, Pinned and Archived headers line up in workspace grouping

- **WHEN** the sidebar uses workspace grouping and shows a folder with threads, a Pinned section with one pinned thread, and an open Archived section with one archived thread
- **THEN** the folder row, the Pinned header and the Archived toggle have the same icon start within 1px
- **AND** they have the same label start within 1px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "section headers line up in workspace grouping"`

#### Scenario: Time section headers line up with Pinned and Archived

- **WHEN** the sidebar uses time grouping and shows a "Today" section, a Pinned section with one pinned thread, and an open Archived section with one archived thread
- **THEN** the "Today" label, the Pinned label and the Archived label have the same label start within 1px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "section headers line up in time grouping"`

#### Scenario: A folder with a project icon lines up with one without

- **WHEN** the sidebar uses workspace grouping and shows one folder with a project icon and one folder without, each with threads, and a Pinned section with one pinned thread
- **THEN** the left edge of the first folder's project icon, the left edge of the second folder's name and the Pinned label start are equal within 1px
- **AND** both folder rows have the same icon start within 1px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy --grep "a folder with a project icon lines up with one without"`
