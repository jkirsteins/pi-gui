# thread-activity-line Specification

## Purpose

TBD - created by archiving change thread-activity-line. Update Purpose after archive.

## Requirements

### Requirement: A running thread has a model-free activity line

While a thread runs, the main process SHALL keep a one-line activity text for it, taken from the thread's own recent output with no model call: the newest running tool call's label, else the last line of the newest assistant message, else the newest finished tool call's label. The text SHALL be one line of at most 80 characters. The main process SHALL refresh it every 15 seconds while the thread runs.

#### Scenario: The text comes from the newest output

<!-- prettier-ignore-start -->
- **WHEN** the text helper gets these transcripts: (a) an assistant message "Plan:\n\n  Run the   tests  " followed by a running tool call labelled "Ran pnpm test"; (b) the same assistant message followed by the same tool call, finished; (c) only a user message; (d) an assistant message of 120 letters "a"
<!-- prettier-ignore-end -->

- **THEN** the texts are, in order: "Ran pnpm test"; "Run the tests"; no text; 77 letters "a" followed by "..."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "activity text comes from the newest output"`

#### Scenario: The line refreshes every 15 seconds with no model call

- **WHEN** the activity owner runs with a fake clock, one running thread whose transcript ends with the assistant text "Reading the specs", and a summary stub, and then the transcript gains a running tool call labelled "Ran pnpm lint"
- **THEN** after the first 15-second tick the thread's activity is "Reading the specs" with source "output"; 14 seconds after the transcript change it is still "Reading the specs"; after the next tick it is "Ran pnpm lint" with source "output"; each changed activity calls the owner's change callback once; and the summary stub is never called during the first 2 minutes and 59 seconds of the run
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "line refreshes every 15 seconds with no model call"`

### Requirement: A small-model summary replaces the line

The main process SHALL ask the small model (`completeWithFallbackModel`) for a one-line summary of the thread's recent output when a run ends, and every 3 minutes of run time. A summary that arrives during a run SHALL replace the line for 60 seconds, then the 15-second refresh SHALL take over again. A summary that arrives after the run SHALL stay until a later run produces model-free text. Only the newest request's answer SHALL apply.

#### Scenario: The end-of-run summary stays after the run

<!-- prettier-ignore-start -->
- **WHEN** a running thread with the model-free text "Ran pnpm test" from a running "bash" tool call ends its run, the summary stub answers "  Fixed the\nflaky sidebar test.  ", 10 minutes pass with no run, a new run starts, its first tick runs, and then the new run adds the assistant text "Looking at the next bug" and the next tick runs
<!-- prettier-ignore-end -->

- **THEN** right after the run ends the summary stub is called once with an excerpt that contains "Tool: bash" and does not contain "Ran pnpm test"; once the answer arrives the activity is "Fixed the flaky sidebar test." with source "summary"; it is still that after the 10 minutes and after the new run's first tick; and after the tick that follows the new text it is "Looking at the next bug" with source "output"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "end-of-run summary stays after the run"`

#### Scenario: A long run gets a summary every 3 minutes

- **WHEN** a thread runs for 7 minutes with the model-free text "Ran pnpm test", and the summary stub answers "Running the full test suite" each time
- **THEN** the stub is called at 3 minutes and at 6 minutes of run time and at no other time; the answer to the first call arrives at exactly 3 minutes; at 3 minutes and 45 seconds the activity is "Running the full test suite" with source "summary"; at 4 minutes it is "Ran pnpm test" with source "output"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "long run gets a summary every 3 minutes"`

### Requirement: The summarizer uses only the small fallback models

`summarizeThreadActivity` in the driver package SHALL send one request with the thread's title and recent output to the first small fallback model that has a sign-in. It SHALL never use the thread's own model. It SHALL return the model's text, or null when no small model has a sign-in or the request fails.

#### Scenario: The summary goes to a fallback model with the recent output

- **WHEN** a local model server stands in for every provider, the thread's own provider "local-selected" and the fallback provider "openai" have sign-ins, and `summarizeThreadActivity` is called with the title "Fix sidebar" and the excerpt "Tool: Ran pnpm test"; then it is called again with no provider signed in; then again with "openai" signed in and the server answering HTTP 500
- **THEN** the first call sends exactly one request, to model "gpt-5.4-mini", with no request to "local-model"; that request's user text contains "Fix sidebar" and "Tool: Ran pnpm test" and is at most 4500 characters long; the call returns the server's answer text; the second call sends no request and returns null; the third call returns null
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the summary goes to a fallback model with the recent output" packages/pi-sdk-driver/test/thread-activity-summarizer.test.mts`

### Requirement: The summary request leaves out user text, tool input and secrets

The excerpt sent for a summary SHALL hold only the thread's assistant text and the names of its tool calls. It SHALL hold no user message and no tool input or tool label. Before the request, secret-looking tokens in the assistant text SHALL be replaced with "[redacted]".

#### Scenario: The excerpt holds no user text, tool input or secret

- **WHEN** the excerpt helper gets a transcript with: a user message "my password is hunter2"; a "bash" tool call labelled "Ran curl -H 'X-Api: zz9plural'" with the input `{ command: "curl -H 'X-Api: zz9plural' https://inputonly.example" }`; and the assistant message "Using sk-live1234567890abcdefXYZ and API_TOKEN=s3cr3tvalue with ghp_abcdefghijklmnopqrstuvwxyz0123456789 and Bearer eyJhbGciOi.payload.sig and hash 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08, config {"password": "fake-demo-123"}, then Read src/app.ts"
- **THEN** the excerpt contains "Tool: bash", "Assistant: Using [redacted]", "API_TOKEN=[redacted]", "Bearer [redacted]", `"password": [redacted]` and "then Read src/app.ts"; and it contains none of "hunter2", "curl", "zz9plural", "inputonly", "command", "fake-demo-123", "sk-live", "s3cr3tvalue", "ghp_", "eyJhbGciOi" and "9f86d08"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "excerpt holds no user text, tool input or secret"`

### Requirement: A failed summary keeps the model-free line

When the summary request answers with no text, answers with only whitespace, or rejects, the main process SHALL keep the model-free text and log a warning. The failure SHALL NOT reach the run: the owner has no access to the session and does not throw.

#### Scenario: Null, empty and rejected summaries keep the line

<!-- prettier-ignore-start -->
- **WHEN** three threads with the model-free text "Ran pnpm test" end their runs, and the summary stub answers null for the first, "   " for the second, and rejects with an error for the third
<!-- prettier-ignore-end -->

- **THEN** after the answers settle each thread's activity is still "Ran pnpm test" with source "output", no call to the owner throws, and no unhandled rejection is reported
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "null, empty and rejected summaries keep the line"`

### Requirement: The sidebar row shows the activity line apart from the subtitle

A thread row whose session has an activity SHALL show it in its own element `.session-row__activity`, with `data-activity-source` set to "output" or "summary" and the full text as its tooltip. The element SHALL sit below the title and below the epic roll-up subtitle (`.session-row__workflow-progress`) and SHALL NOT replace it. The activity text SHALL be in italics; the roll-up subtitle SHALL stay upright. The conversation header and transcript SHALL NOT show the activity.

#### Scenario: The real sidebar shows the line next to the roll-up subtitle

- **WHEN** the desktop app shows a running epic workflow thread with a roll-up subtitle, another thread is selected, a test event adds the assistant text "Checking the merge queue" to it, the refresh tick runs, then the stubbed summary answers "Waiting for 2 subtasks" and the run ends
- **THEN** the row has one `.session-row__workflow-progress` with the same text as before and one `.session-row__activity` with "Checking the merge queue" and `data-activity-source="output"`; then the activity shows "Waiting for 2 subtasks" with `data-activity-source="summary"`; the activity's computed `font-style` is "italic" and the subtitle's is "normal"; the activity element sits lower in the row than the subtitle; and after the workflow thread is selected, the conversation header (`data-testid="topbar"`) contains neither text
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:thread-activity-line --grep "sidebar shows the activity line next to the roll-up subtitle"`
