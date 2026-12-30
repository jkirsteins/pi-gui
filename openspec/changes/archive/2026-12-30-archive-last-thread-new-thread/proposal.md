# Proposal

## Why

A user archives the thread that the window shows. When it is the last open thread of its project, the window keeps showing the archived thread, with a message box that looks ready to use. The thread is already gone from the list.

This happens for an archive from the phone and from the desktop. The shared rule that picks the next thread finds none. It then answers "the threads view, with no thread selected". The window fills that gap with the first thread of the project, which is the archived one.

The test of the phone archive fails because of this. It also no longer checks what it was written for: its started thread now archives itself before the phone archives the parent.

## What Changes

- When the thread on screen is archived and its project has no other open thread, the window goes to the New thread screen of that project. For a thread in a worktree, that is the main project.
- This holds for an archive from the phone, from the desktop and by "Done and archive".
- The phone archive test keeps its started thread open until the phone archives the parent.

When the project has another open thread, the window still goes to that thread.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-archive`: where the window goes when the last open thread of a project is archived.
- `desktop-remote-api`: the phone archive scenario says that the started thread is still open, and covers the last open thread.

## Impact

- `crates/pi-client-core/src/thread_actions.rs`: one rule.
- Tests: `archive-family.spec.ts`, `thread-actions-parity.spec.ts`, `archive.spec.ts` and `remote-api.spec.ts` in `apps/desktop/tests`.
- The phone app does not change.
