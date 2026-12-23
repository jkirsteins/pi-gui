## Why

While working in a thread, its goal is buried up in the transcript. The user wants the thread's intent, meaning what it is trying to achieve, visible at all times: in the desktop's right side panel, and on the phone. This is backlog task TASK-244.4 (parent TASK-244). It uses the same tab mechanism as the Workflow tab of TASK-244.3, and shows the understanding the user confirms when a lifecycle task leaves discuss (TASK-305.12).

## What Changes

- Desktop: the side panel (the workbench) gets an "Intent" tab. It is the first tab in every thread. It cannot be closed and is not in the "Add tab" chooser. With no saved layout, the first open of the panel selects it. A saved layout keeps its selection and gains the tab. A workflow thread with no saved layout still selects its Workflow tab; its tabs read Intent, Workflow, then the rest. The panel stays hidden until the user opens it, as today. The Workflow tab moves from first to second place.
- What the tab shows:
  - In a lifecycle task (the lead and every worker of that task): the confirmed understanding from the task state (`understanding` in `.pi-gui/bundled-plugins/lifecycle/state.json`), as markdown with its Mermaid diagram drawn. Lead and workers show the same content.
  - In a lifecycle task whose understanding is not confirmed yet: the lead's first user message, with the note "Not confirmed yet.".
  - In any other thread: the thread's first user message.
  - With no user message yet: the line "No intent yet. It shows the first message once there is one.". Never an error.
  - It updates live: when the understanding is confirmed, the open tab shows it without a reselect.
- No model is called to write an intent. The cheap-model idea in the old backlog text is dropped by the user.
- Main computes the intent in one place, `readThreadIntent`. The renderer reads it with a new IPC call `getThreadIntent`. The phone view reads it through the same function.
- Remote protocol: `state_snapshot` and `state_change` gain an optional `intent` of the subscribed thread. Like `limits`, it needs no new protocol version: a peer that does not know it ignores it. The text is cut to 16 KiB for the phone.
- Phone core (`crates/pi-remote-core`): the open thread's view gains `intent`, with the text rendered to blocks, its Mermaid diagrams drawable like transcript diagrams, and the note or empty line.
- iPhone app: the thread screen gets an "Intent" button that opens a sheet with the intent. It shows the same text as the desktop, draws the diagrams and follows live changes. The Files, Review, Terminal and Workflow tabs stay desktop-only.

Out of scope: changes to the other tabs, phone versions of other tabs, any model-written intent, editing the intent.

## Capabilities

### New Capabilities

- `thread-intent`: the desktop Intent tab, where its content comes from, its empty state, and how it stays current.

### Modified Capabilities

- `epic-workflow`: the Workflow tab is no longer the first tab; Intent comes first, and the Workflow tab is still the first selection of a workflow thread with no saved layout.
- `remote-protocol`: the optional `intent` field of `state_snapshot` and `state_change`.
- `remote-client-core`: the open thread's `intent` view.
- `ios-app`: the Intent button and sheet on the thread screen.

## Impact

- Desktop: `apps/desktop/contracts/workbench.ts`, new `apps/desktop/contracts/thread-intent.ts`, `contracts/ipc.ts`, `electron/preload.ts`, `electron/ipc/register-desktop-ipc.ts`, new `electron/workbench/thread-intent.ts`, `electron/main.ts`, `electron/remote/phone-view.ts`, `electron/remote/phone-projection.ts`, `src/features/workbench/workbench-state.ts`, `workbench.tsx`, `use-workbench.ts`, new `intent-panel.tsx` and `use-thread-intent.ts`, `src/app/App.tsx`.
- Protocol: `crates/pi-remote-protocol/src/envelope.rs`, its README, the generated TypeScript and Swift types, and every `StateSnapshot`/`StateChange` struct literal in the crates' tests and the demo.
- Core: `crates/pi-remote-core/src/mirror.rs`, `view.rs`, `app.rs`, `images.rs`, `demo.rs`, new test `tests/intent.rs`.
- iOS: `apps/ios/Pi/Views/ThreadScreen.swift`, new `IntentSheet.swift`, new UI tests `apps/ios/PiUITests/DemoTests+Intent.swift`.
- Existing tests that expect Review first or selected on a first open, or an empty chooser after closing every tab, change: `apps/desktop/tests/core/workbench-tabs.spec.ts`, `side-panel-tab-shortcuts.spec.ts`, `mentions-diff.spec.ts`, `epic-workflow.spec.ts` and `apps/desktop/tests/unit/workbench-state.spec.ts` (see design.md, Risks). The `selectSidePanel` helper does not change.
- No new dependency. No change to the lifecycle plugin.
