# desktop-new-project Specification

## Purpose

TBD - created by archiving change desktop-new-project. Update Purpose after archive.

## Requirements

### Requirement: New project entry points open the New project form

The desktop SHALL offer New project in three places, and each SHALL open the New project form in the main pane: a quiet sidebar row right under New thread (folder-plus icon, no fill, no border, smaller text, enabled with no project), a "New project..." item right under "Add folder..." in the project picker, and a "New project" command palette action.

#### Scenario: The sidebar row is quieter than New thread and opens the form

- **WHEN** a project exists and the user looks at the top of the sidebar
- **THEN** a "New project" row sits right after the New thread button
- **AND** the row has a transparent background, no border, and a smaller font size than the New thread button
- **AND** clicking the row shows the New project form in the main pane
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "the sidebar row is quieter than new thread and opens the form"`

#### Scenario: With no project the sidebar row still opens the form

- **WHEN** the app starts with no project
- **THEN** the sidebar's "New project" row is enabled
- **AND** clicking it shows the New project form with Location set to `<home>/Projects`
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "with no project the sidebar row still opens the form"`

#### Scenario: The project picker and the command palette open the form

- **WHEN** the user opens the New thread view's project picker
- **THEN** "New project..." is the menu item right after "Add folder..."
- **AND** choosing it shows the New project form
- **WHEN** the user opens the command palette and runs "New project"
- **THEN** the New project form shows
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "the project picker and the command palette open the form"`

### Requirement: The form asks for location, name and description

The form SHALL show a Location field prefilled with the default base folder, a "Change..." button that opens the folder picker, a Name field with a live line "Creates `<base folder>/<name>`", and a "What do you want to build?" text area. Create SHALL be disabled while the name is empty.

#### Scenario: The form shows its fields and the live target path

- **WHEN** one project exists at `<root>/existing` and the user opens the New project form
- **THEN** Location shows `<root>`
- **AND** Create is disabled
- **WHEN** the user types `my-app` into Name
- **THEN** the line shows `Creates <root>/my-app`
- **AND** a "What do you want to build?" text area is shown
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "the form shows its fields and the live target path"`

### Requirement: The default base folder is remembered

The default base folder SHALL be the base folder of the last project created with the form, also after a restart. Before that, it SHALL be the parent folder that holds the most projects (worktrees do not count; on a tie, the first in the project list), and with no project it SHALL be `~/Projects`.

#### Scenario: The first-time default base folder

- **WHEN** the default is computed from the project list and the home folder, with no remembered base folder
- **THEN** it is the parent folder that holds the most projects
- **AND** on a tie it is the parent of the first project in the list
- **AND** with no projects it is `<home>/Projects`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/new-project-defaults.spec.ts -g "the first-time default base folder"`

#### Scenario: The last used base folder is remembered after a restart

- **WHEN** the user clicks "Change...", picks folder B in the folder picker, and creates a project there
- **AND** the app restarts with the same user data
- **AND** the user opens the New project form
- **THEN** Location shows B
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "the last used base folder is remembered after a restart"`

### Requirement: A non-empty target folder is refused

When the target folder exists and is not empty, the form SHALL show the inline error "`<full path>` already exists and is not empty." and disable Create, and nothing on disk SHALL change. When the target folder exists and is empty, the form SHALL show no error and Create SHALL be enabled.

#### Scenario: A non-empty folder is refused and an empty one is accepted

- **WHEN** `<base>/taken` holds a file and the user types `taken` into Name
- **THEN** the form shows "`<base>/taken` already exists and is not empty."
- **AND** Create is disabled
- **AND** the folder still holds only that file, with the same content, and no project was added
- **WHEN** the file is removed and the user types the name again
- **THEN** the error is gone and Create is enabled
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "a non-empty folder is refused and an empty one is accepted"`

### Requirement: Create makes the repo, adds the project and starts a local thread

Create SHALL create the target folder (and missing parent folders), run `git init` in it, add it as a project, start a local thread in it (not a worktree) with the description as the first message, and open that thread. The new project SHALL show in the sidebar at once and SHALL be in the project list a paired phone reads.

#### Scenario: Create starts a local thread in a new git repo

- **WHEN** the user fills in Name and "What do you want to build?" and clicks Create
- **THEN** the target folder exists and holds a `.git` folder, and the repo has no commits
- **AND** the project shows in the sidebar
- **AND** the main pane shows the new thread, whose project path is the target folder
- **AND** the model receives the description as the thread's first user message
- **AND** no worktree was created
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "create starts a local thread in a new git repo"`

#### Scenario: A paired phone sees the new project

- **WHEN** a phone is paired and subscribed, and the user creates a project with the form
- **THEN** the project list the phone receives holds a project named after the new folder
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "a paired phone sees the new project"`
