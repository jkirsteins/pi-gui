# new-thread-notice-slot Specification

## Purpose

TBD - created by archiving change reserve-new-thread-notice-slot. Update Purpose after archive.

## Requirements

### Requirement: The New thread composer stays still while notices come and go

The New thread screen SHALL keep a slot above the prompt box that always has the height of one status line, empty or not. "Starting pi..." and the model notice SHALL render inside the slot. The Start thread button SHALL keep the same position while they appear and go away. A model notice longer than one line SHALL keep to one line in the slot, and its full description SHALL be its tooltip.

#### Scenario: The button stays put from screen open until pi is ready

- **WHEN** the app launches with the test start gate holding pi, the New thread screen shows "Starting pi...", and the test samples the Start thread button's box on every animation frame while it removes the gate
- **THEN** every sample is the same box, from "Starting pi..." until "Starting pi..." is gone and the model `scripted-test:scripted` shows
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-notice-slot.spec.ts -g "the Start thread button stays put from screen open until pi is ready"`

#### Scenario: The button stays put when a model notice appears and goes away

- **WHEN** the app launches with no default model and the start gate holding pi, and the test samples the Start thread button's box on every animation frame while it removes the gate, waits for the notice "No default model set", and picks the model GPT-4o
- **THEN** the notice has gone, and every sample is the same box
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-notice-slot.spec.ts -g "the Start thread button stays put when a model notice appears and goes away"`

#### Scenario: A click pressed while pi starts starts the thread

- **WHEN** the start gate holds pi, the prompt holds "Say hi", the mouse presses on the center of Start thread while "Starting pi..." shows, the gate is removed, and the mouse releases at the same point after pi is ready
- **THEN** the thread opens with the user message "Say hi" and gets the scripted reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-notice-slot.spec.ts -g "a click pressed while pi starts and released once pi is ready starts the thread"`

#### Scenario: A long model notice keeps to one line

- **WHEN** the saved default model is `openai:gpt-missing`, which is not available, and the New thread screen shows its notice
- **THEN** the notice description is one line tall, and its `title` equals its full text
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-notice-slot.spec.ts -g "a model notice longer than one line keeps to one line and keeps its full text"`
