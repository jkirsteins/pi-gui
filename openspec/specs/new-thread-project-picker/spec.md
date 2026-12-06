# new-thread-project-picker Specification

## Purpose

Lets the user choose which project a new thread starts in from the New thread screen, and add a folder as a new project from there, without going to the sidebar or the application menu.

## Requirements

### Requirement: The project picker lists the projects

The New thread screen SHALL show a project picker button labelled with the selected project's name. Activating it SHALL open a menu that lists every project (not worktrees) by name, with the selected project marked as checked. Choosing a project SHALL select it, close the menu, and make a thread started from the screen start in that project.

#### Scenario: The menu lists every project and marks the selected one

- **WHEN** two projects exist, the New thread screen is open with the first selected, and the user clicks the project picker button
- **THEN** a menu opens listing both projects by name
- **AND** only the selected project is marked as checked
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "lists every project and marks the selected one"`

#### Scenario: Choosing a project starts the new thread in it

- **WHEN** two projects exist, the user opens the picker, chooses the second project, and starts a thread
- **THEN** the menu closes and the picker button shows the second project's name
- **AND** the new thread is created in the second project
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "choosing a project starts the new thread in it"`

#### Scenario: Starting a thread from a folder row preselects that folder

- **WHEN** the user clicks the "New thread in <folder>" button on a folder row in the sidebar
- **THEN** the New thread screen opens with that folder's name on the project picker button
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner apps/desktop/tests/core/sidebar-layout.spec.ts --grep "folder rows start a new thread in that folder"`

### Requirement: Add folder from the project picker

The project picker menu SHALL end with a divider followed by an "Add folder..." entry. Choosing it SHALL open the folder dialog. When a folder is chosen it SHALL be added as a project, or the existing project with that path SHALL be reused, and that project SHALL be selected in the picker. When the dialog is cancelled, the selected project and the list of projects SHALL stay unchanged.

#### Scenario: Adding a new folder selects it

- **WHEN** one project exists, the user opens the picker, chooses "Add folder...", and picks a folder that is not a project
- **THEN** the folder becomes a project and appears in the sidebar
- **AND** the picker button shows the new project's name and the New thread screen stays open
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "add folder adds the chosen folder as a project and selects it"`

#### Scenario: Cancelling the folder dialog changes nothing

- **WHEN** the user chooses "Add folder..." and cancels the folder dialog
- **THEN** the number of projects is unchanged
- **AND** the picker button still shows the previously selected project
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "cancelling the folder dialog leaves the selection and projects unchanged"`

#### Scenario: Adding a folder that is already a project selects it without a duplicate

- **WHEN** two projects exist with the first selected, and the user chooses "Add folder..." and picks the second project's folder
- **THEN** the number of projects stays two
- **AND** the picker button shows the second project's name
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "adding a folder that is already a project selects it without a duplicate"`

### Requirement: The project picker works from the keyboard

The project picker SHALL be operable without a mouse: the arrow keys move focus through all entries with wrap-around, Enter activates the focused entry, and Escape closes the menu without changing the selection. Moving focus to an entry SHALL NOT activate it, so the folder dialog opens only when "Add folder..." is activated.

#### Scenario: Arrow keys move through entries without opening the folder dialog

- **WHEN** two projects exist and the user focuses the picker button, presses ArrowDown to open the menu, and presses ArrowDown repeatedly until focus has passed "Add folder..." and wrapped to the first project
- **THEN** focus visits each project and "Add folder..." in order and wraps to the first entry
- **AND** the folder dialog was never opened and the selected project is unchanged
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "arrow keys move through entries without opening the folder dialog"`

#### Scenario: Escape closes the menu without changing the selection

- **WHEN** the menu is open from the keyboard and focus is on a project other than the selected one, and the user presses Escape
- **THEN** the menu closes and focus is back on the picker button
- **AND** the picker button still shows the previously selected project
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "Escape closes the menu without changing the selection"`

#### Scenario: Enter on Add folder opens the folder dialog and adds the folder

- **WHEN** the user opens the menu from the keyboard, moves focus to "Add folder..." with the arrow keys, presses Enter, and picks a folder that is not a project
- **THEN** the folder dialog was opened exactly once
- **AND** the folder becomes a project and the picker button shows its name
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "Enter on add folder opens the folder dialog and adds the folder"`

### Requirement: Add folder when there are no projects

When the New thread screen is open and there are no projects, it SHALL show an "Add folder..." button. Choosing a folder from it SHALL add the folder as a project and show the New thread composer with that project selected in the picker.

#### Scenario: The no-projects screen adds a folder and shows the composer

- **WHEN** no projects exist, the New thread screen is open, and the user clicks "Add folder..." and picks a folder
- **THEN** the folder becomes the only project
- **AND** the New thread composer is shown with the picker button showing that project's name
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-thread-project-picker --grep "the no-projects screen adds a folder and shows the composer"`
