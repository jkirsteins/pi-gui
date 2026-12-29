## Why

Task leads never decide on their own today. Every decision is a card that waits for the user. Users who run task leads and epic workflows want leads to make chosen decisions by themselves, under one switch per decision type. Every decision a lead makes must stand out in the transcript and say what was decided, why, the cost and the impact. Desktop and phone must have parity. This change also covers TASK-438: in an epic, a decision the workflow lead made itself must look different from an answer it passed on from the user, and the subtask lead's thread must say who decided.

No backlog task is linked; the user chose to continue without one.

## What Changes

- Eleven decision types, each with the setting "Ask me" or "Lead decides":
  - Questions (the lead's own `ask_user` questions)
  - Backlog and out-of-scope findings (the "File a backlog task?" card, and out-of-scope `ask_user` cards)
  - Understanding (the "Does this capture what you want?" card)
  - Design and plan approval
  - Contract changes (`amend_contract`)
  - Worker model switch (`switch_worker_model`)
  - Task kind switch (`switch_task_kind`)
  - Skip local tests (`waive_checks`)
  - Merge (the merge card)
  - Done (the Done card)
  - Subtask questions (epics only: the `ask_user` questions of subtask leads)
- Settings get a "Lead decisions" page. It holds the defaults of the selected project. A thread follows the project default per type until the user pins that type in the thread. The thread's Decisions control shows each type, marks the pinned ones, and resets a type to the project default. A later change in Settings reaches every type a thread has not pinned.
- Every type starts at "Ask me", except Subtask questions, which starts at "Lead decides" because the workflow lead answers subtask questions today. The user confirmed this default. With these defaults every lead behaves as today, with the same cards.
- Only one lead decides. Outside an epic, the task lead decides by its thread's settings. In an epic, only the workflow thread decides, by its own settings. A subtask lead never decides: each of its cards goes to the workflow lead when the workflow thread's type is "Lead decides", and to the user in the workflow thread when it is "Ask me". Workers and helpers never decide.
- On "Lead decides" the lead passes its decision to the tool that would show the card (`lead_decisions`: the choice, why, the cost and the impact). The tool then shows no card and posts a decision entry. For Merge, the plugin merges a safe pull request without the merge card and posts the entry itself.
- A decision entry is a visually distinct transcript entry marked "Decided by the lead" or "Decided by the workflow lead", with What, Why, Cost and Impact. In an epic, the subtask lead's thread gets a note that says whether the user or the workflow lead decided.
- Phone parity, at remote protocol version 13: decision entries, a thread's Decisions sheet, and a project's Lead decisions sheet.

## Capabilities

### New Capabilities

- `lead-decisions`: decision types and settings, who decides, the lead's decision path in the lifecycle tools, and decision entries on the desktop.

### Modified Capabilities

- `epic-workflow`: a subtask lead's card goes to the workflow lead or to the user by the workflow thread's settings, and answers say who decided.
- `remote-protocol`: version 13 with decision entries, decision settings and their commands.
- `desktop-remote-api`: decision entries and decision settings for the phone, through the desktop's paths.
- `ios-app`: the decision entry, the thread's Decisions sheet and the project's Lead decisions sheet.

## Impact

- `plugins/lifecycle`: `extensions/lifecycle.ts`, a new `src/decisions.ts`, `prompts/lead.md`, `prompts/out-of-scope.md`, `prompts/workflow-lead.md`, tests.
- `packages/session-driver`, `packages/pi-sdk-driver`: a `decisionType` field on confirm and select requests, a `decision` field on custom transcript items, `details` on thread notes.
- `apps/desktop/electron`: decision settings in ui-state and the app store, the `pi-gui:decision-policy` bus event in the orchestration runtime, the workflow owner's relay and answer paths, the workflow agent prompt, the phone projection and commands.
- `apps/desktop/src`: the Lead decisions settings page, the thread Decisions control, the decision entry in the timeline.
- `crates/pi-remote-protocol`, `crates/pi-remote-core`, `apps/ios`: version 13 messages, the core's decision views and the iOS views.
