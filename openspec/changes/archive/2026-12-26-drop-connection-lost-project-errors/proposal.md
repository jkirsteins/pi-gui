## Why

On the phone, a lost connection puts the red line "Not confirmed: the connection was lost." under a project in the thread list. This happens when an archive or a project command (such as rename) waits for the desktop's answer. The top banner already shows that the phone is offline or reconnecting. The red line stays after the phone is back online, because only the next action on that project removes it. Users find this confusing.

## What Changes

- A lost connection ends waiting archives and waiting project commands without an error on the project header. No red line shows under the project, while offline or after reconnecting.
- A project command taken in a Run menu or run view that is still open keeps today's behaviour: that menu or view shows "Not confirmed: the connection was lost.". Only the fallback onto the project header goes away.
- Desktop refusals (`ok` false answers) still show on the project header as today.

Not changing: the top banner, the composer's "Not sent" and "Not confirmed" errors, the New thread and New project errors, errors in an open Run menu or run view, notification answers, and how project actions and archiving work.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: the header menu requirement, the Run menu requirement and the archive offer requirement no longer put a lost-connection error on the project header.

## Impact

- `crates/pi-remote-core/src/header.rs` (`end_project_commands`, `show_answer_error`) and `crates/pi-remote-core/src/archive.rs` (`end_archives`).
- Tests in `crates/pi-remote-core/tests/`: `project_header.rs`, `runs.rs` and `archive.rs`.
- No protocol, desktop or iOS code change. The iOS view shows `project.error` as before; it is just not set on a lost connection.
