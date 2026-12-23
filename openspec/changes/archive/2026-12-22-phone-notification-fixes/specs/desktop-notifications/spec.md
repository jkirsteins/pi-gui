## MODIFIED Requirements

### Requirement: The paired phone gets a push exactly when the desktop notifies for a thread

`ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) SHALL pick which thread events notify, by the rules of this spec. Each pick SHALL go to the desktop notification and to the phone push, with the same target thread. The phone push SHALL carry the thread id (`<workspace id>:<session id>`) and the desktop notification's title and body. An event the rules do not pick SHALL reach neither. Script run notifications SHALL stay desktop only.

#### Scenario: The phone push follows the desktop notification decision

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets these events in order: for thread A (`w1:a`, no role) a normal `runCompleted`, an `info` notice, a `runFailed`, a `confirm` dialog and a `warning` notice; for a muted thread W a `runFailed` and a `select` dialog; for thread V, which the viewed check reports as viewed, a `runFailed`; for a workflow subtask lead L a `confirm` card of its subtask, whose target is the workflow thread F (`w1:f`); and then, with the "Needs input or approval" preference off, a `confirm` dialog for A
- **THEN** the desktop sink gets exactly four notifications, for A, A, A and F in this order
- **AND** the phone sink gets exactly four pushes, with the thread ids `w1:a`, `w1:a`, `w1:a` and `w1:f` in this order, and each push's title and body equal the title and body of the desktop notification at the same position
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "the phone push follows the desktop notification decision"`

#### Scenario: A pick reaches the running bridge process as a push input

- **WHEN** a `ThreadNotifier` gets `phonePushSink(() => owner)` as its phone sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process, and it gets a `runFailed` and then a normal `runCompleted` for thread A (`w1:a`)
- **THEN** the fake process gets exactly one message after the start message: `{"type":"input","input":{"type":"push","content":{"thread":"w1:a","title":<title>,"body":<body>}}}`, where `<title>` and `<body>` are the title and body of the desktop notification for that `runFailed`
- **WHEN** a second `ThreadNotifier` gets `phonePushSink(() => undefined)`, as while phone access is off, and gets a `runFailed` for thread A
- **THEN** it throws nothing and its desktop sink still gets the notification
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "a pick reaches the running bridge process as a push input"`
