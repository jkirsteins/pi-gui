## 1. Tests first

- [x] 1.1 Add the `test:core:child-completion-notice` script to `apps/desktop/package.json`, following the existing `test:core:*` scripts, and verify `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --list` lists the tests
- [x] 1.2 Write `apps/desktop/tests/core/child-completion-notice.spec.ts` with one test per core scenario in `specs/child-completion-notice/spec.md`, named exactly as each scenario's `--grep` string, and extend the scripted model server helper where needed (delayed reply, HTTP error reply, a text reply ending with `finish_reason: "length"`); verify each test fails on the current code for the expected reason (no notice, or a missing status)
- [x] 1.3 Write `apps/desktop/tests/unit/child-completion-notice.spec.ts` with the "a long final reply is cut" test and verify it fails because the notice builder does not exist yet

## 2. Notice marker and persistence

- [x] 2.1 Add the optional "notice due" field to `OrchestrationChildThread`, persist it, and accept records with and without it in `app-store-persistence.ts`; verify the existing persistence unit tests (`apps/desktop/tests/unit/persisted-data.spec.ts`) still pass
- [x] 2.2 Set the marker when `create_child_thread` delivers a brief and when a parent's `send_message_to_thread` reaches its own direct child; clear it when a child's `send_message_to_thread` to its own parent succeeds; verify with "a worker that reports gets no extra notice" once group 3 lands

## 3. Detecting the end of a run and delivering the notice

- [x] 3.1 Build the notice text in a pure function (title, child thread id, status, final reply cut at 4000 characters with a `read_thread` line); verify `apps/desktop/tests/unit/child-completion-notice.spec.ts` passes
- [x] 3.2 Watch child session events: mark a run as seen while the child runs or has queued messages, and when it is idle or failed with an empty queue, clear the marker, persist, and deliver the notice with `deliverBackgroundInstruction`; drop it if delivery throws; verify the core tests for the idle parent, follow-up run, user-started run, scheduled run, failed, stopped, incomplete, busy parent, draft and archived parent scenarios pass
- [x] 3.3 After orchestration children are hydrated at startup, handle each child with a marker that is not running once, reporting `interrupted` unless a newer completed or failed reply exists; verify "a notice is not sent again after a restart" and "a worker run cut off by quitting is reported after restart" pass

## 4. Integration

- [x] 4.1 Run every scenario's "Verified by" command from `specs/child-completion-notice/spec.md`, then `pnpm check`, and verify all exit 0

## Workflow follow-up

- Archive the change as the last commit of the pull request once review has no open blocking findings.
