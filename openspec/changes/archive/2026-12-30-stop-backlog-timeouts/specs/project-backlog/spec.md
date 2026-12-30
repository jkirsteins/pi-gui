# project-backlog Specification

## Purpose

Keeps the backlog of this repository fast: it reads and saves tasks in the main checkout only, without checks.

## ADDED Requirements

### Requirement: The project's backlog uses only the checked-out branch and runs no checks

With this repository's backlog settings, the bundled Backlog.md server SHALL read tasks only from the checkout it serves, and SHALL NOT read other branches. It SHALL commit each task write to the checked-out branch without running the pre-commit hook.

#### Scenario: Reads and writes ignore other branches and skip the hook

- **GIVEN** a temporary git repository with this repository's `backlog/config.yml`, TASK-1 on the checked-out branch `jk`, TASK-2 only on another branch, and a pre-commit hook that leaves a marker file
- **WHEN** a client of the bundled Backlog.md version's MCP server views TASK-2, edits TASK-1 and creates a task
- **THEN** TASK-2 is not found, the new task gets the ID TASK-2, `jk` has one new commit for the edit and one for the new task, no change is left uncommitted, and the marker file does not exist
