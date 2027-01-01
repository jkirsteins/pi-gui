# child-thread-identity Specification

## Purpose

Lets extensions running in a thread know whether pi-gui started that thread for a parent thread, so the task lifecycle can tell a task's lead (a thread with no parent) from its workers.

## Requirements

### Requirement: Extensions are told a thread's parent

While the `pi-gui-lifecycle` built-in is enabled, pi-gui SHALL pass the extension flag `pi-gui-parent-session`, set to the parent's session id, to every session it lists as a child thread, when it is created and whenever it is opened again. Other sessions, and all sessions while the built-in is disabled, SHALL NOT get it. Other extension flags SHALL be unchanged.

#### Scenario: A child is created or opened again

- **WHEN** a child thread is created, or is opened again, also after an app restart
- **THEN** its extensions read the parent's session id in `pi-gui-parent-session`, and its saved flags are unchanged

#### Scenario: A thread that is not a child

- **WHEN** a thread that is not listed as a child is opened
- **THEN** its extensions read no `pi-gui-parent-session`

#### Scenario: The built-in is disabled

- **WHEN** a child thread is opened while `pi-gui-lifecycle` is disabled
- **THEN** it gets no `pi-gui-parent-session`
