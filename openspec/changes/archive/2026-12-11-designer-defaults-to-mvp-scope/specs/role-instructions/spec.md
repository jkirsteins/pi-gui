## ADDED Requirements

### Requirement: The designer cuts scope to the MVP and reports every cut

The designer's instructions SHALL limit scope to the user's explicit words and the backlog task's acceptance criteria. They SHALL tell the designer to leave out everything else without asking and to list every cut in its report. Above the size threshold, they SHALL ask for a `## Size` section in `design.md` with vertical epic slices.

#### Scenario: Scope, cuts and size in the designer's instructions

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** one line says binding scope is the user's explicit words in the brief plus the backlog task's acceptance criteria, and that a backlog task's description is context, not requirements
- **AND** the same line says to leave out, without asking, polish, extension points or hooks for later, redundant ways to do the same thing, cases nobody asked for, guards nobody asked for and the designer's own ideas, and to keep and flag a binding item that looks non-MVP
- **AND** one line says that above `SIZE_NOTE_THRESHOLD` scenarios (the constant in `plugins/lifecycle/src/gates.ts`) `design.md` gets a `## Size` section that justifies one change or proposes epic slices as backlog subtasks, that each slice ships something usable on its own and is not one layer, and that the user decides
- **AND** the report line says to list everything left out, one line each with the reason
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer cuts scope to the MVP, reports every cut and writes a size note above the size threshold"`

### Requirement: The lead shows the cuts and the size note before approval

The lead's Design instructions SHALL tell it to show the user the designer's left-out list and any size note together with the scenarios before it calls `set_stage` with `stage: "build"`. They SHALL say that nothing comes back into scope, and no backlog task is filed for a cut, unless the user says so, and that for an epic the user picks, the lead files a backlog parent task with the slices as subtasks and asks the user how to go on.

#### Scenario: Left-out list, size note and user-confirmed expansion in the lead's instructions

- **WHEN** the Design section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** the line before `set_stage` with `stage: "build"` says to show the left-out list and any size note with the scenarios
- **AND** one line says the lead may suggest backlog tasks for cuts, and nothing comes back into scope and no backlog task is filed unless the user says so
- **AND** one line says that if the user picks an epic, the lead files a backlog parent task with the slices as subtasks, then asks the user how to go on and keeps this task open until they say
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead shows the cuts and size note before approval and adds scope only on the user's word"`

### Requirement: A new backlog task holds only the MVP

The backlog instructions SHALL say that a new backlog task's acceptance criteria hold only the MVP of what the user asked, and that extras are offered to the user as separate tasks and filed only when the user says so.

#### Scenario: MVP rule in the backlog instructions

- **WHEN** `plugins/lifecycle/prompts/backlog.md` is read
- **THEN** one line says a new task's acceptance criteria hold only the MVP of what the user asked, and extras are mentioned to the user as possible separate tasks and filed only if the user says so
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a new backlog task holds only the MVP and extras are filed only on the user's word"`
