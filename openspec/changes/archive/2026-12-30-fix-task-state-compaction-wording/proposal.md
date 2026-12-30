## Why

One scenario in the `task-state` spec states the wrong behaviour. It runs a lead at stage discuss, then at stage design, and then compacts the conversation. It says the message sent again equals "the first one", which reads as the old discuss message. The app correctly sends the latest one (design), and the existing test expects that.

## What Changes

- Reword that one step: the message sent again equals the latest Task state message sent before the compaction.

Not changing: the app, the tests, every other scenario, and the archived change `2026-12-16-stable-system-prompt-task-state`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-state`: one step of the scenario "Unchanged Task state sends nothing, and a conversation without it gets it again" is reworded.

## Impact

Only `openspec/specs/task-state/spec.md`, when this change is archived. No code, test or dependency changes.
