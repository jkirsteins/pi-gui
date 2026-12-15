## Why

The iOS companion app (epic TASK-360) must follow and drive pi-gui threads while the desktop stays the only source of truth. The desktop bridge (TASK-360.4) already carries encrypted messages between main and the paired phone, but main answers every `subscribe` with an empty snapshot. This change gives the phone a real, compact and live view of the desktop and a narrow set of commands. The phone becomes one more view of main's state, like a desktop window, and its commands pass the same checks as the window's requests. This is backlog task TASK-360.5. Cards (TASK-360.9) and new threads (TASK-360.11) build on it.

## What Changes

- A phone view in main. It answers each `subscribe` with a full `state_snapshot` and then sends numbered `state_change` messages, at most one push per 50 ms, by the same rules as windows. It replaces the bridge owner's empty placeholder snapshot.
- A projection from main's app state to the protocol's types: projects with their threads, each with title, status, lifecycle stage, backlog task and a needs-you mark. Needs-you means the same as the sidebar's waiting dot. Archived threads and everything the MVP does not show are left out.
- The phone opens a thread with `subscribe { thread }`. It gets the newest transcript page in the snapshot, older pages through `page_request`, and live changes of that thread, including streaming text. The phone's open thread is its own target: it never changes what a window shows or selects.
- Commands from the phone: send, steer, queue and stop. Each is checked like the matching window request. An invalid command, or one for an unknown or archived thread, gets `command_result` with `ok: false` and changes nothing. A phone message never touches the desktop composer's draft, attachments or queued-message edit.
- Every message the desktop sends fits the protocol's 65519-byte plaintext limit. The desktop picks the page size, trims long entries and limits the thread list.
- A user message sent from the phone shows "Sent from phone" in the desktop transcript. The mark is kept in the thread's pi session file as a pi-gui custom entry, so it survives a restart.
- The window push scheduler's timing and numbering become a generic push scheduler that the window scheduler and the phone view both use.
- Three renderer files move to `apps/desktop/contracts/` so main can use the sidebar's own rules: `stage-title.ts` and `thread-groups.ts` from `src/features/threads/`, and `workflow-progress.ts` from `src/features/workflows/`, which `thread-groups.ts` imports. Only their import paths change.
- The Rust test phone gets an interactive mode for end-to-end tests.

## Capabilities

### New Capabilities

- `desktop-remote-api`: what main sends to the paired phone (snapshot, numbered changes, transcript pages), which commands it accepts and how it checks them, the size limit, and the "Sent from phone" mark.

### Modified Capabilities

- `desktop-remote-bridge`: main no longer answers `subscribe` with a fixed empty snapshot. It answers through the remote API.

## Impact

- New: `apps/desktop/electron/remote/phone-projection.ts`, `phone-view.ts`, `phone-commands.ts`, `apps/desktop/electron/windows/push-scheduler.ts`, unit tests under `apps/desktop/tests/unit/`, `apps/desktop/tests/core/remote-api.spec.ts`, `packages/pi-sdk-driver/test/sent-from-phone.test.mts`, `scripts/remote-protocol-types.test.mjs`.
- Moved, import paths only: `apps/desktop/src/features/threads/stage-title.ts` and `thread-groups.ts` and `apps/desktop/src/features/workflows/workflow-progress.ts` to `apps/desktop/contracts/`, with every file and unit test that imports them.
- Changed: `remote-bridge-owner.ts`, `state-push-scheduler.ts`, `main.ts`, `app-store.ts` (a transcript getter for one thread), `app-store-composer.ts` (a phone send path), `request-validation.ts` (the phone command validator), `packages/session-driver` (an optional `sentFrom` field on messages and queued messages), `packages/pi-sdk-driver` (writes and reads the mark), the timeline user row, the sidebar files that used the moved helpers, `crates/pi-remote-node/examples/test_phone.rs`, `apps/desktop/tests/helpers/remote-bridge.ts`, `docs/remote-architecture.md`, the root `package.json` guard list.
- No change to `crates/pi-remote-protocol`, `crates/pi-remote-core`, the relay or the bridge's Rust state machine. The wire types stay as TASK-360.7 defined them.
- Out of scope: answering cards, starting threads, pairing UI, push notifications, size hardening beyond the plaintext limit, CI.
