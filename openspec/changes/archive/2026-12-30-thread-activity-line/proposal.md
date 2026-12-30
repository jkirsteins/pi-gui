## Why

A thread can run for hours while its sidebar row only shows the running spinner. The user cannot tell what the thread is doing without opening it. This is worse when several threads run at once.

Backlog task: TASK-435.3 (subtask of epic TASK-435, "Long-running tasks show trustworthy progress, not only Running").

## What Changes

- Every running thread gets a one-line activity text in its sidebar row. This applies to all threads, not only lifecycle tasks.
- The main process derives the text from the thread's own recent output, with no model call: the label of a tool call that is still running, else the last line of the newest assistant text. It refreshes the text every 15 seconds while the thread runs.
- When a run ends, and every 3 minutes during a long run, the main process asks the small model for a short summary of the recent output. The summary replaces the line. During a run, the summary stays for 60 seconds, then the 15-second refresh takes over again. After a run ends, the end summary stays on the row until the next run produces output.
- The small model is the fallback chain the app already uses for thread titles and prompt refinement (`completeWithFallbackModel` in `packages/pi-sdk-driver/src/small-model-session.ts`).
- The summary model gets only the thread's title, its assistant text and the names of its tool calls. It never gets user messages, tool input or tool labels (labels can hold command text). Before the request, the main process replaces secret-looking tokens in the assistant text with "[redacted]". The rule replaces: the value after `Bearer` or `Basic`; the value after `=` or `:` when the name contains key, token, secret, password, passwd, pwd, auth or credential, also when the name is in quotes, as in JSON (`"password": "..."`); tokens with a known secret prefix (such as `sk-`, `ghp_`, `github_pat_`, `xoxb-`, `AKIA`, `AIza`); and runs of 32 or more letters, digits, `+`, `_`, `=` or `-` that hold both a letter and a digit.
- If the summary call fails, or no small model has a sign-in, the model-free text stays. Nothing about the run changes.
- The line is a new element in the row, below the title and below the epic roll-up subtitle. It is styled in italics, as "what the agent says it is doing". It does not replace the roll-up subtitle or any other row element.

Not changing: the conversation header and transcript, the existing sidebar subtitles, the status marks, and run behaviour. No signal stops or changes a run. The line is not saved and starts empty after an app restart.

## Capabilities

### New Capabilities

- `thread-activity-line`: a running thread's sidebar row shows a one-line activity text, first from the thread's own output, then from a small-model summary.

### Modified Capabilities

None.

## Impact

- `apps/desktop/contracts/desktop-state.ts`: new optional `SessionRecord.activity`.
- New `apps/desktop/electron/conversation/thread-activity.ts` (pure text helpers) and `apps/desktop/electron/conversation/thread-activity-owner.ts` (timers, summary requests).
- `apps/desktop/electron/application/app-store.ts`: wires the owner to session events and projects the activity onto session records at publish.
- New `packages/pi-sdk-driver/src/thread-activity-summarizer.ts`, exported from the driver's `index.ts`.
- `apps/desktop/electron/main.ts`: test hooks to stub the summary and to run one refresh tick.
- `apps/desktop/src/features/threads/sidebar.tsx` and `apps/desktop/src/styles/sidebar.css`: the new row line.
- Tests: new `apps/desktop/tests/unit/thread-activity.spec.ts` and `apps/desktop/tests/core/thread-activity-line.spec.ts`; new `test:core:thread-activity-line` script in `apps/desktop/package.json`.
