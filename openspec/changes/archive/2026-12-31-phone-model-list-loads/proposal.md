# Proposal

## Why

The user works from the phone and cannot choose Fable or Opus 5.6 for a thread. The desktop loads a project's model list only after that project is opened on the desktop. When the phone asks before that, the desktop answers with no models. The phone keeps that empty answer while the thread stays open, so it shows no model picker. The New thread sheet has the same fault.

## What Changes

- The desktop loads the project's models before it answers a thread's model options request.
- The desktop does the same for a New thread options request.
- A model picked from that list is accepted, because the desktop now has the list that it checks the pick against.

The phone app and the protocol do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: the desktop loads a project's models before it sends them to the phone.

## Impact

- `apps/desktop/electron/remote/phone-view.ts`: the two request handlers.
- `apps/desktop/electron/main.ts`: one new line in the phone view's host.
- Tests: `apps/desktop/tests/core/remote-api.spec.ts`, `apps/desktop/tests/unit/phone-thread-model.spec.ts` and `apps/desktop/tests/unit/phone-fake-host.ts`.
