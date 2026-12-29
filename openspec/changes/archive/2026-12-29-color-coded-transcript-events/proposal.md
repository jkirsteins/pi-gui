## Why

A thread's transcript shows "something happened" events in many different ways: a grey one-line row, a tinted open box, a grey label with full text, or a plain tool row. The user cannot see at a glance what an event is, and long events push the conversation away. An answer to a subtask even shows twice.

Backlog task: TASK-530.

## What Changes

- One shared, collapsible, color-coded box draws every event. Collapsed, it shows an icon, a label and a one-line preview. A click shows the rest.
- There are four kinds, each with its own color, icon and label:

  | Kind | Color | Icon | Events |
  | --- | --- | --- | --- |
  | Thread | green (`--success`) | chat | messages from other threads; `send_message_to_thread`, `create_child_thread`, `start_thread` |
  | Decision | accent, as today | check | lead decisions, workflow answers; `answer_subtask_question`, `amend_contract`, `update_epic_plan` |
  | Question | amber (`--warning`) | pencil | question records |
  | System | grey (`--muted`) | bell | lifecycle, merge, stop, pause and interruption notes; `set_stage` |

- The seven outgoing tool calls show as this box, not as a tool row.
- A call that did not do its work says "Not done" and shows the reason without a click. Four tools do not report this today, so they start to mark it in their result.
- An answer to a subtask shows once.
- An open question keeps its full content visible.

Not changed: what events say to the model, how questions are answered, every other tool row, messages of other extensions, and the phone app. There is no "expand all" and no color setting.

## Capabilities

### New Capabilities

- `transcript-event-boxes`: the shared box, its four kinds, which events use it, and how a call that failed shows.

### Modified Capabilities

- `thread-message-rows`: the collapsed row becomes the thread box.
- `lead-decisions`: a decision entry starts collapsed.
- `user-questions`: a question record is drawn as the question box.
- `epic-workflow`: a workflow answer is a collapsed box, and the tool call behind an answer is not shown a second time.

## Impact

- Desktop renderer: `apps/desktop/src/features/conversation/`, `apps/desktop/src/styles/timeline.css`, `apps/desktop/contracts/theme.ts`.
- Transcript contract and driver: one optional field on custom messages (`packages/session-driver`, `packages/pi-sdk-driver`).
- Tool results: `apps/desktop/electron/workflows/workflow-runtime.ts` and `plugins/lifecycle/extensions/lifecycle.ts` add `details.error`. The text the model reads stays the same.
- Existing desktop tests that read a decision or a note without a click must expand it first.
