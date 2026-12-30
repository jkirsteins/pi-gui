# desktop-test-model Specification

## Purpose

The model that the shared desktop test setup gives a test's threads, and the redundant send tests that stay removed.

## Requirements

### Requirement: The default desktop test setup has a usable model

A desktop test that starts the app with the shared default test setup SHALL get threads on the model OpenAI GPT-5 that can send, also when pi's own model list has no GPT-5. The model variables `PI_MODEL` and `PI_PROVIDER` of the shell that starts the test SHALL NOT change that model. A test that brings its own model list SHALL use that list instead of the shared one, and SHALL define GPT-5 in it when it needs GPT-5.

#### Scenario: A thread on the default setup can send

- **WHEN** a test starts the app with the default setup, creates a thread, types `/name` and clicks Send
- **THEN** the Send button is enabled and main gets the message
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts -g "a slow send that fails keeps its text and its error"`

#### Scenario: The default model stays GPT-5 when the shell names another model

- **WHEN** the shell sets `PI_MODEL` and `PI_PROVIDER` to a model that does not exist, and a test starts the app with the default setup and creates a thread
- **THEN** the composer's model menu shows "OpenAI - GPT-5 - API key" as the default, and the user can switch the thread to GPT-4o
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_MODEL=no-such-model PI_PROVIDER=no-such-provider PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/model-change-keeps-draft.spec.ts -g "changing model or thinking from the composer footer keeps the typed prompt and attachments"`

#### Scenario: A test with its own model list defines the GPT-5 it needs

- **WHEN** a test starts the app with its own model list, which defines GPT-5 next to the test's own model, and switches a child thread to GPT-5
- **THEN** the composer shows "OpenAI - GPT-5 - API key", and the child thread's mark in the sidebar changes to OpenAI's
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-model-mark.spec.ts -g "a child thread's mark follows a model change"`

### Requirement: Redundant send tests stay removed

The desktop tests SHALL NOT hold the five send tests whose rules other tests check, and no spec or document outside `openspec/changes` SHALL name them. They are the pending-send tests for a typed `/tree` command and for the slash menu, the rejected-send test that repeats "an older failed send and a newer rejected send", the retyped-text test, and the running-prompt variant whose prompt starts with a file path.

#### Scenario: The five redundant send tests are gone and nothing points at them

- **WHEN** the repository's tracked files outside `openspec/changes` are searched for the names of the four removed tests and for the prompt of the removed variant
- **THEN** the search finds nothing
- **Verified by:** `git grep -nE "[a] pending send does not run a (local /tree command|command from the slash menu)|[a] rejected send keeps its text and shows the error under the composer|[a] newer rejected send does not replace text the user retyped|[/]tmp/notes[.]md summarise this file" -- ":(exclude)openspec/changes"; test $? -eq 1`
