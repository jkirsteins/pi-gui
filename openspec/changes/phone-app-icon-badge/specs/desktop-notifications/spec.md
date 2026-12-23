## MODIFIED Requirements

### Requirement: The paired phone gets a push exactly when the desktop notifies for a thread

`ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) SHALL pick which thread events notify, by the rules of this spec. Each pick SHALL go to the desktop notification and to the phone push, with the same target thread. The phone push SHALL carry the thread id, the notification's title and body, and `badge`: the `waitingThreadCount` of the event's state. Other events SHALL reach neither. Script run notifications SHALL stay desktop only.

#### Scenario: The phone push follows the desktop notification decision

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets these events in order: for thread A (`w1:a`, no role) a normal `runCompleted`, an `info` notice, a `runFailed`, a `confirm` dialog and a `warning` notice; for a muted thread W a `runFailed` and a `select` dialog; for thread V, which the viewed check reports as viewed, a `runFailed`; for a workflow subtask lead L a `confirm` card of its subtask, whose target is the workflow thread F (`w1:f`); and then, with the "Needs input or approval" preference off, a `confirm` dialog for A
- **THEN** the desktop sink gets exactly four notifications, for A, A, A and F in this order
- **AND** the phone sink gets exactly four pushes, with the thread ids `w1:a`, `w1:a`, `w1:a` and `w1:f` in this order, and each push's title and body equal the title and body of the desktop notification at the same position
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "the phone push follows the desktop notification decision"`

#### Scenario: A pick reaches the running bridge process as a push input

- **WHEN** a `ThreadNotifier` gets `phonePushSink(() => owner)` as its phone sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process, and it gets a `runFailed` and then a normal `runCompleted` for thread A (`w1:a`), with a state in which one other thread has an open `confirm` dialog
- **THEN** the fake process gets exactly one message after the start message: `{"type":"input","input":{"type":"push","content":{"thread":"w1:a","title":<title>,"body":<body>,"badge":1}}}`, where `<title>` and `<body>` are the title and body of the desktop notification for that `runFailed`
- **WHEN** a second `ThreadNotifier` gets `phonePushSink(() => undefined)`, as while phone access is off, and gets a `runFailed` for thread A
- **THEN** it throws nothing and its desktop sink still gets the notification
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "a pick reaches the running bridge process as a push input"`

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
