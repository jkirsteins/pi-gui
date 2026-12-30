## ADDED Requirements

### Requirement: The New thread sheet lists recent projects first

`OpenNewThread` SHALL fix the project order until the next one: up to 3 recent projects, by their latest thread in the desktop's order, then the others in the desktop's order. Archiving threads SHALL NOT count, and a project without threads SHALL NOT be recent. The view SHALL say how many are recent, 0 with 3 projects or fewer. Each new project SHALL go last. From `OpenNewThread` on, the core SHALL ask for missing project icons.

#### Scenario: Recent projects come first and stay still while the sheet is open

- **WHEN** the desktop lists the projects P1 to P6, only P6 with an icon, and threads in the order P5, P5, P3, P1, P4, and the user sends `OpenNewThread` with no project
- **THEN** the New thread part lists P5, P3, P1, P2, P4, P6 with 3 recent, its project is P5, and the core asks for the icon of P6
- **WHEN** a change adds the project P0 in first place, removes the thread of P1, and puts a new thread of P2 first and the thread of P4 second
- **THEN** the part still lists P5, P3, P1, P2, P4, P6, then P0, with 3 recent and the project P5
- **WHEN** the icon of P6 is loaded, and a change adds the project P7 with an icon before P0
- **THEN** the part lists P7 last, after P0, and the core asks for the icon of P7
- **WHEN** a change leaves only the projects P1, P2 and P5
- **THEN** the part lists P5, P1, P2 with 0 recent and the project P5
- **WHEN** a change lists P0 and P1 to P6 again
- **AND** the user sends `OpenNewThread` with no project
- **THEN** the part lists P2, P4, P5, P0, P1, P3, P6 with 3 recent, and its project is P2
- **WHEN** the user sends `OpenNewThread` with P6
- **THEN** the order is the same and the project is P6
- **WHEN** the user sends `OpenNewThread` with the project "nope", which is not listed
- **THEN** the order is the same and the project is P2
- **WHEN** the user archives the only thread of P2, and sends `OpenNewThread` with no project before the desktop answers
- **THEN** the part lists P4, P5, P3, P0, P1, P2, P6 with 3 recent, and its project is P4
- **WHEN** the desktop lists only P1, P2 and P3 with one thread in P3, and the user sends `OpenNewThread` with no project
- **THEN** the part lists P3, P1, P2 with 0 recent, and its project is P3
- **WHEN** the desktop lists P1 to P4 and no thread, and the user sends `OpenNewThread` with no project
- **THEN** the part lists P1, P2, P3, P4 with 0 recent, and its project is P1

## MODIFIED Requirements

### Requirement: "+" opens the New thread sheet with its project chosen

The New thread part SHALL have the project the sheet opens with. `OpenNewThread` with a project the New thread part lists SHALL choose that project. `OpenNewThread` with no project or with a project it does not list SHALL choose the project with the latest thread activity, or the first listed project when no project has a thread. With no `OpenNewThread` yet, the project SHALL be the first listed project.

#### Scenario: "+" chooses its project for the New thread sheet

- **WHEN** the core is paired on a session of version 5 and the desktop sends a snapshot with the projects P1, P2 and P3 and one thread in each, the thread of P1 first
- **THEN** the New thread part's project is P1
- **WHEN** the user sends `OpenNewThread` with P2
- **THEN** the New thread part's project is P2
- **WHEN** the user sends `OpenNewThread` with no project, and then with the project "nope"
- **THEN** the New thread part's project is P1 after each
