## Why

To start a brand new project today, the user leaves pi-gui, makes a folder, runs `git init` and adds the folder by hand. The user wants to do this from the desktop app in one step. This is TASK-347.2, the desktop half of the New project epic TASK-347. The phone slice TASK-347.4 builds on it later. The UX is agreed in backlog doc-3 (TASK-347.1).

## What Changes

- Three entry points open a New project form in the main pane:
  - A quiet "New project" row right under the sidebar's New thread button: folder-plus icon, no fill, no border, smaller text than New thread. It works even when no project exists.
  - "New project..." right under "Add folder..." in the New thread view's project picker.
  - "New project" in the command palette.
- The form has three fields:
  - Location: prefilled with the default base folder. "Change..." opens the macOS folder picker.
  - Name, with a live line "Creates `<full path>`".
  - "What do you want to build?": free text.
- The default base folder is the base folder of the last created project. Before the first one, it is the parent folder that holds the most current projects, else `~/Projects`.
- When the target folder exists and is not empty, the form shows an inline error and Create is disabled. Nothing on disk changes. An existing empty folder is fine.
- Create makes the folder, runs `git init`, adds the folder as a project and starts a normal local thread there (not a worktree) with the description as its first message. The desktop opens the thread. The project shows in the sidebar and in the project list a paired phone reads, like any project.
- Creation lives in one main-process function that the phone slice can call later.

Not in this change: the bootstrap agent's interview, guardrails or any wrapper prompt (TASK-347.3); anything on the phone, including a remote API command (TASK-347.4).

## Capabilities

### New Capabilities

- `desktop-new-project`: the New project entry points, form, remembered base folder, refusal of a non-empty target, and creation of the repo, project and first thread.

### Modified Capabilities

None.

## Impact

- Renderer: sidebar, New thread project picker, command palette actions, a new New project view and a new `AppView` value `"new-project"`.
- Preload and IPC: four narrow calls (defaults, target check, folder picker, create).
- Main: a new `electron/workspace/new-project.ts` and one new persisted ui-state field `newProjectBaseFolder`.
- Tests: `apps/desktop/tests/core/new-project.spec.ts`, `apps/desktop/tests/unit/new-project-defaults.spec.ts`, and a `test:core:new-project` script in `apps/desktop/package.json`.
