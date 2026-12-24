## Why

On the phone, an epic workflow thread looks like any other thread in the list. The user must open it to see how far it has got. The desktop sidebar already marks a workflow row with a "Workflow" tag and shows a progress line under it, for example "2 of 7 merged - 1 needs you - 1 failed - 1 running".

## What Changes

- `ThreadSummary` gets an optional `workflow_progress` text. The desktop sets it only on a workflow thread. It is the same text the desktop sidebar shows.
- The desktop projection fills it from the sidebar model, so both show the same words. A later change in the workflow sends the new text in a normal state change.
- The core `ThreadRow` gets `workflow_progress`. A row with it is a workflow row.
- The iOS thread row draws a "Workflow" tag next to the title, styled like the stage badge, and the progress text on a line under the title.
- The demo gives its two workflow threads a progress text.
- Other threads look as they do today.

Not changing: the desktop sidebar, the workflow pills inside an open thread, stage badges, and the read-only rules for subtask leads.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: a thread summary may carry a workflow's progress text.
- `desktop-remote-api`: the projection sends the sidebar's progress text for a workflow thread.
- `remote-client-core`: a thread row carries the progress text of a workflow thread and follows changes.
- `ios-app`: a workflow row shows the "Workflow" tag and the progress line.

## Impact

- `crates/pi-remote-protocol/src/envelope.rs` and the generated TypeScript and Swift types.
- `apps/desktop/electron/remote/phone-projection.ts`.
- `crates/pi-remote-core/src/view.rs`, `mirror.rs` and `demo.rs`. The iOS script regenerates the Swift core types from them at build time; those files are not committed.
- `apps/ios/Pi/Views/ThreadRowView.swift` and a new UI test in `apps/ios/PiUITests/DemoTests+Pills.swift`.
- No protocol version change: the field is optional and older peers ignore it.
