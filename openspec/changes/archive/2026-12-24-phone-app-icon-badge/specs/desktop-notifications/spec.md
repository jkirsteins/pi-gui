## ADDED Requirements

### Requirement: The phone badge and dismissals follow the threads the phone marks "Needs you"

`waitingThreadCount(state)` (`apps/desktop/electron/remote/phone-badge.ts`) SHALL count the phone list rows that show "Needs you". `watchPhoneBadge` SHALL pass `{count, done}` at start and after each change where the count changed or a thread stopped waiting; `done` holds the sorted ids of threads, workers included, that left the waiting set. `RemoteBridgeOwner.setBadge` SHALL post the bridge input `badge`, and the latest count after each new bridge's start message.

#### Scenario: The waiting count and the stopped threads reach the bridge on every change and after a bridge restart

- **WHEN** `watchPhoneBadge` starts on a fake host with `phoneBadgeSink(() => owner)` as its sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process and the state has threads A (`ws:a`) and B (`ws:b`) in one project and no open dialog
- **AND** then, in order: A gets an open `confirm` dialog; B gets an open `select` dialog; B's title changes; A's dialog closes; a task lead L (`ws:l`) gets a worker K (`ws:k`) with an open `confirm` dialog; K's dialog closes; B's dialog closes
- **THEN** the fake process gets, after its start message, exactly these `badge` inputs in order, written as count and done: 0 `[]`; 1 `[]`; 2 `[]`; 1 `["ws:a"]`; 2 `[]`; 1 `["ws:k","ws:l"]`; 0 `["ws:b"]`, each as `{"type":"input","input":{"type":"badge","content":{"count":N,"done":[...]}}}`, and nothing for the title change
- **WHEN** phone access is turned off and on again, so the owner starts a new fake bridge process
- **THEN** the new process gets its start message and then the `badge` input with count 0 and done `[]`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-badge.spec.ts -g "the waiting count and the stopped threads reach the bridge on every change and after a bridge restart"`
