# Proposal

## Why

pi-gui is meant to be an opinionated development environment, and the task lifecycle (roles, stages, gates, the edit guard, the backlog) is a core part of that. Today it only works when each user installs `plugins/lifecycle` as a pi package by hand. The Settings page then shows it as two identical "lifecycle" rows, one for each extension file in the package, each with its own switch. The OpenSpec skills its prompts depend on are only present in repositories that ran `openspec init`.

## What Changes

- pi-gui ships the lifecycle plugin with the app and loads it into every session as a pi-gui built-in, the same way it loads "Thread orchestration" and "Scheduled tasks".
- Settings shows the lifecycle as one row, "Task lifecycle", under "pi-gui tools". Its one switch turns the whole plugin on or off: its tools, its prompts, its usage warning and its bundled skills.
- The app ships a snapshot of the seven OpenSpec skills (`openspec`, `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`, `openspec-propose`, `openspec-sync-specs`, `openspec-update-change`). While the lifecycle is on, every session gets them, in any repository.
- A workspace's own skill with the same name as a bundled skill takes precedence. Settings then shows only the workspace copy.
- pi-gui built-ins can now contribute skills as well as tools. Settings lists bundled skills under their own "pi-gui skills" group. Their switches follow the built-in that ships them and cannot be toggled one by one.
- The lifecycle plugin takes the folder that holds its prompts, roles table and skills from whoever loads it, so it works both inside the app bundle and as a standalone pi package.

## Capabilities

### New Capabilities

- `bundled-lifecycle`: The app ships the task lifecycle and the OpenSpec skills as one built-in that the user switches on or off as a whole, and Settings shows each of them once.

### Modified Capabilities

(none)

## Impact

- `plugins/lifecycle`: the extension entry points take their asset folder from the caller, and a new `skills/` folder holds the OpenSpec skill snapshot.
- `packages/pi-sdk-driver`: built-in extensions can declare skill folders. Sessions get those skills only while the built-in is on, and the runtime snapshot lists them for Settings.
- `apps/desktop`: the main process registers the lifecycle built-in. `electron-builder.yml` copies the lifecycle's prompts, roles table and skills into the app resources. The Skills settings tab gains a "pi-gui skills" group.
- Users who installed `plugins/lifecycle` through `packages` in `~/.pi/agent/settings.json` remove that entry. Otherwise the plugin loads twice.
