## Context

`crates/pi-remote-core` keeps one error per project in `header.errors` (`src/header.rs`). The phone shows it as the red line under the project header (`project.error`, `apps/ios/Pi/Views/ThreadRowView.swift`, accessibility id `project-error-<id>`).

On a session end, `session_end` (`src/connection.rs`) calls `end_project_commands` (`src/header.rs`) and `end_archives` (`src/archive.rs`). Both write "Not confirmed: the connection was lost." into `header.errors`. Only the next action on that project removes it. So the line stays after the phone is back online.

`end_project_commands` uses `show_answer_error`. That function puts the error in the open Run menu (origin RunMenu, same project) or the open run view (origin RunView, same run). When neither is open, it falls back to the project header. A Run menu stays open over a lost connection (only `CloseRunMenu` and `open_run` close it), so the menu path still matters.

## Goals / Non-Goals

**Goals:**
- A lost connection puts no error on any project header.
- Refusals from the desktop still show on the header, as today.

**Non-Goals:**
- The top banner, the composer errors, `fail_start`, New project errors and notification answers.
- Errors in an open Run menu or run view.

## Decisions

1. **Split the run surface part out of `show_answer_error`.** Add `fn show_in_run_surface(&mut self, pending: &PendingProjectCommand, error: String) -> bool`. It holds today's RunMenu and RunView branches and returns true when it set the error there. `show_answer_error` calls it and inserts into `header.errors` only when it returns false. `end_project_commands` calls only `show_in_run_surface` with `NOT_CONFIRMED`. So a lost command still shows in an open Run menu or run view, and never on the header. Alternative: a flag argument on `show_answer_error`. Rejected: a bool parameter is harder to read than a function that names the case.
2. **`end_archives` only clears the pending archives.** An archive has no run surface, so nothing shows. The row's `can_archive` comes back from `is_archiving`, which reads the cleared list. The fresh snapshot after reconnect shows whether the archive happened.
3. **Old errors are not touched on a session end.** A refusal shown before the loss stays until the next action on that project, as today. Nobody asked to change that. In the Run menu scenario, P1's header keeps the refusal from the earlier round after the loss, because a command sent from the Run menu does not clear the header error.

## Spec ordering

The archive requirement "Archive is offered only when the desktop can take it" is in the change `phone-archive-thread`. Its code is merged, but the change is not archived yet, so the main spec does not have the requirement. This change modifies it. `openspec validate` reports that archive would refuse the delta until then. Archive `phone-archive-thread` before this change.

## Spikes

- `openspec validate drop-connection-lost-project-errors --strict`: passes, with the info above about the archive requirement.
- Read `src/app.rs` and `src/runs.rs`: `run_menu` is set to `None` only by `CloseRunMenu` and `open_run`, so the Run menu survives a lost connection. The split in decision 1 is therefore needed and is not awkward.
- Throwaway worktree in `/tmp`: applied decisions 1 and 2 and the test edits of `tasks.md`. With the fix, `cargo test -p pi-remote-core --test runs --test archive --test project_header` passes: 8 tests. With only the test edits and no fix, the three changed tests fail. The reconnect step (`advance(500)`, `connect_and_handshake`, deliver the snapshot) works in both tests that use it.
- Searched tests and iOS UI tests for "Not confirmed: the connection was lost.". Header uses: `tests/project_header.rs` (`header_actions_send_one_command_per_project_and_show_the_answer`), `tests/runs.rs` (`the_run_menu_lists_scripts_starts_one_and_opens_its_run`, lost branch) and `tests/archive.rs` (`archive_is_offered_only_on_a_fresh_online_version_9_desktop_or_the_demo`). All other uses are the composer, New thread or New project, which do not change. No iOS UI test checks a project error after a lost connection.

## Review bar

The checks prove the core state: after a lost connection, `ProjectView.error` gets no "Not confirmed: the connection was lost." for pending header commands, Run menu commands whose menu was closed, and pending archives, both offline and after a reconnect with a fresh snapshot. For header commands and archives it stays `None`. For the Run menu case it keeps the earlier refusal. They also prove that a desktop refusal still sets `ProjectView.error`. They do not check the iOS rendering of the red line; the Swift view only shows `project.error`, which is unchanged. They do not add a check for a lost command landing in an open Run menu or run view; that path is unchanged and is an accepted risk.

## Risks / Trade-offs

- [The user may not see that a command was not confirmed] -> The banner shows the loss, and the fresh list after reconnect shows the real state.
