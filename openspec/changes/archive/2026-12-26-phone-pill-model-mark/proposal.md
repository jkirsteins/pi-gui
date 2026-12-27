## Why

The desktop pill row shows a small model mark after each worker's label. The mark is the Claude logo, the OpenAI logo or a generic model glyph. The phone's pill row shows no mark, so a phone user cannot see which model each worker runs.

## What Changes

- The protocol's pill (`TaskThread`) gets an optional `provider` field. An older desktop leaves it out, and the phone then shows no mark.
- The desktop projection fills `provider` on each pill of a lead's `task_threads` with its thread's provider. It uses the same source as the desktop pill row: `session.config?.provider ?? session.modelProvider`.
- The phone core gives each pill an optional `model_mark` (claude, openai or generic). It maps the provider with the desktop's map. The Lead pill, the Workflow pill and workflow subtask-lead pills get no mark.
- The iOS pill row draws the mark after the label: the Claude logo in Claude orange, the OpenAI logo and the generic glyph in the pill's text colour. VoiceOver reads it as "Claude model", "OpenAI model" or "Model".
- The demo gives some pills a provider so the UI test can see each mark.

Not changing: status marks, labels, selection, scrolling and tap behaviour of the pills; the phone's thread list rows; the desktop's own pill row.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: the pill carries an optional `provider`.
- `desktop-remote-api`: the projection fills the pill's `provider`.
- `remote-client-core`: a pill view carries a model mark.
- `ios-app`: the pill row draws the model mark.

## Impact

- `crates/pi-remote-protocol/src/envelope.rs` and its generated TypeScript and Swift files.
- `apps/desktop/electron/remote/phone-projection.ts`.
- `crates/pi-remote-core/src/view.rs`, `mirror.rs`, `demo.rs`.
- `apps/ios/Pi/Views/TaskPillRow.swift`, `apps/ios/Pi/Assets.xcassets`.
