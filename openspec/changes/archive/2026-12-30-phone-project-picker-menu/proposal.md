## Why

The New thread sheet on the phone lists every project as a full-height row above the message field, in the desktop's fixed order. With 8 projects the list pushes the message field down, and the project the user works in can be anywhere in it.

## What Changes

- One row replaces the list. It shows the icon and name of the chosen project and opens a native pop-up menu.
- The menu has the groups "Recent" (up to 3 projects, latest thread activity first) and "Other projects" (the desktop's order), then "New project...". With 3 projects or fewer it is one plain list without group titles.
- The main New thread button chooses the project with the latest thread activity. Today it chooses the first project. "+" on a project header still chooses that project.
- The order and the choice stay still while the sheet is open.

Not in this change: search in the picker, pins or favorites, the desktop's picker, protocol changes, the New project form, the other choices in the sheet, and the thread list.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: the order, groups and default project of the New thread part.
- `ios-app`: the project menu of the New thread sheet, with "New project..." in it.

## Impact

`crates/pi-remote-core` (the New thread part), `apps/ios/Pi/Views/NewThreadSheet.swift`, and the fake desktop and UI tests. No desktop code and no protocol version change.
