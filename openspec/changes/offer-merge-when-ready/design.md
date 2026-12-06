# Design

## Context

- The lifecycle plugin already re-checks merge readiness with `gh pr view` each time a lead turn settles in monitor (`refreshMergeReady` in `plugins/lifecycle/src/merge-ready.ts`, called from the `agent_settled` handler in `plugins/lifecycle/extensions/lifecycle.ts`) and renames the lead "[Ready] <task>".
- `ctx.ui.select` is drawn as a question card (`openspec/specs/user-questions`). Its options accept an `AbortSignal`, which the desktop app honours (`session-supervisor.ts`, the dialog's abort listener).
- TASK-70 (`offer-archive-on-done`, PR #19, not yet on `jk`) raises its archive card from `agent_settled` without awaiting it, for the reason in spike 1 below.

## Spike results (throwaway copy of this branch at /tmp/spike-merge-card, real Electron app, scripted provider, project extension, fake `gh` on `PATH` via `envOverrides`)

1. A `ctx.ui.select` started from `agent_settled` without awaiting it shows as a card, the thread is idle and the send button reads "Send message" (same result TASK-70 recorded; awaiting keeps the run going).
2. A fake `gh` placed first on `PATH` through `launchDesktop({ envOverrides: { PATH } })` is the one `execFile("gh")` runs inside the extension.
3. `pi.sendUserMessage("merge")` from the card's answer starts a new turn and the model receives "merge", but the app draws **no** user message for it, so the transcript looks as if the lead merged by itself. Rejected.
4. `pi.sendMessage({ customType: "merge-approved", content: "merge", display: true }, { triggerTurn: true })` starts a turn, the model receives it as a `user` message with that content, and the app draws it in the transcript under the label `merge-approved`.
5. Aborting the card's signal from an `agent_start` handler closes the card when the user types a message while it is open (`select` resolves `undefined`); the next settle offers a fresh card and exactly one is open.
6. Some runs hit "The app did not finish closing within 30 s"; the same happens in the existing `extension-custom-messages.spec.ts` on this machine. It is the known quit flake (TASK-78, TASK-111), not caused by the card.

## Goals / Non-Goals

**Goals:** one click merges a ready pull request through the lead's existing merge steps; the approval is visible in the thread; no stale card.

**Non-Goals:** the plugin merging by itself; remembering "Not yet" across settles; changing when readiness is checked or what counts as ready; the quit flake.

## Decisions

- **Raise from the existing `agent_settled` handler, fire and forget.** After `refreshMergeReady` stores the result, if it is ready, `ctx.hasUI` is true and no merge card is open, call `ctx.ui.select(title, ["Merge", "Not yet"], { signal })` without awaiting it. The checks for lead role, active place and monitor stage already guard the handler. `refreshMergeReady` also requests `number` from `gh pr view` and returns it with the readiness, so the title can name the pull request without a second `gh` call.
- **Approval is a displayed custom message, not `sendUserMessage`** (spike 3 and 4). Content: `The user approved merging PR #<n> from the merge card. Merge it now.`; `customType: "merge-approved"`, `display: true`, `triggerTurn: true`. The lead's prompt names the type so it knows the message is the user's go-ahead. Alternative rejected: the plugin running `gh pr merge` itself. That would duplicate the lead's merge steps (re-check, primary checkout update, `set_stage done`) in code.
- **One card per thread, closed by any new run.** An in-memory `AbortController` per extension instance marks the open card. An `agent_start` handler aborts it. Its answer handler clears it only if it is still the current one. Alternative rejected: closing only on user input (`input` with source `interactive`), which would leave a card open while a worker's report runs the lead and possibly changes readiness.
- **"Not yet" is not remembered.** The lead's turns in monitor are driven by babysitter reports and the user, so a re-offer follows something new. Remembering it would need a state field and a way to undo it.
- **Lead prompt.** Monitor section: the app shows a merge card when the pull request is ready, so do not ask in prose whether to merge; a `merge-approved` message is the user telling you to merge; typing "merge" still counts. The "merge only when the user says so" rule and the merge steps stay unchanged.
- **End-to-end test** `apps/desktop/tests/core/merge-card.spec.ts`: TASK-70's setup on PR #19 (`makeGitWorkspace`, `openspec/config.yaml`, `git worktree add`, `.pi/task/state.json` with stage `monitor`, a scripted provider extension, a project extension re-exporting the repo's `plugins/lifecycle/extensions/lifecycle.ts`) plus a fake `gh` script on `PATH` via `envOverrides`. The scripted provider appends the last context message to a log file so the test can assert what the model received.

## Risks / Trade-offs

- [A `gh` call on every monitor settle] -> Already the case today for the "[Ready]" name. Nothing new.
- [Another extension could send a `merge-approved` message] -> Only extensions loaded into the lead's own thread can, which already have full control of it. Workers talk to the lead through `send_message_to_thread`, which delivers plain text, not this custom type.
- [Merge conflict with TASK-70 in `agent_settled`] -> Both add independent guarded blocks. Whichever merges second merges `jk` and keeps both.
