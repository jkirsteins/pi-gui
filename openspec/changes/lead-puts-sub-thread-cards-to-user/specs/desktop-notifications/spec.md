## MODIFIED Requirements

### Requirement: The paired phone gets a push exactly when the desktop notifies for a thread

`ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) SHALL pick which thread events notify, by the rules of this spec. Each pick SHALL go to the desktop notification and to the phone push, with the same target thread. The phone push SHALL carry the thread id (`<workspace id>:<session id>`) and the desktop notification's title and body. An event the rules do not pick SHALL reach neither. Script run notifications SHALL stay desktop only.

#### Scenario: The phone push follows the desktop notification decision

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets these events in order: for thread A (`w1:a`, no role) a normal `runCompleted`, an `info` notice, a `runFailed`, a `confirm` dialog and a `warning` notice; for a muted thread W a `runFailed` and a `select` dialog; for thread V, which the viewed check reports as viewed, a `runFailed`; for a workflow subtask lead L a `confirm` card of its subtask, which goes to the agent of the workflow thread F (`w1:f`) and notifies nobody, and a text prompt, whose target is F; and then, with the "Needs input or approval" preference off, a `confirm` dialog for A
- **THEN** the desktop sink gets exactly four notifications, for A, A, A and F in this order
- **AND** the phone sink gets exactly four pushes, with the thread ids `w1:a`, `w1:a`, `w1:a` and `w1:f` in this order, and each push's title and body equal the title and body of the desktop notification at the same position
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "the phone push follows the desktop notification decision"`

#### Scenario: A pick reaches the running bridge process as a push input

- **WHEN** a `ThreadNotifier` gets `phonePushSink(() => owner)` as its phone sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process, and it gets a `runFailed` and then a normal `runCompleted` for thread A (`w1:a`)
- **THEN** the fake process gets exactly one message after the start message: `{"type":"input","input":{"type":"push","content":{"thread":"w1:a","title":<title>,"body":<body>}}}`, where `<title>` and `<body>` are the title and body of the desktop notification for that `runFailed`
- **WHEN** a second `ThreadNotifier` gets `phonePushSink(() => undefined)`, as while phone access is off, and gets a `runFailed` for thread A
- **THEN** it throws nothing and its desktop sink still gets the notification
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "a pick reaches the running bridge process as a push input"`

### Requirement: The phone push carries the quick answer of a card the sidebar would answer

For a card it notifies, `ThreadNotifier` SHALL add `quick` to the phone push when the `quickAnswers` switch is on and `quickAnswerDialog`, the sidebar's rule, gives that card for the owner thread's pending dialogs. `quick` SHALL hold the owner thread id, the request id and the options in order. Otherwise the push SHALL have no `quick`. The rest of the push and the desktop notification SHALL not change.

#### Scenario: The phone push carries the quick answer exactly when the sidebar rule gives the card

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets, in order, these `hostUiRequest` events, each with an app state in which no thread is viewed:
  1. for thread A (`w1:a`), a select r1 "PR #21 is ready. Merge it?" with options "Merge and archive", "Merge, keep open" and "Not yet", marked `quickAnswer: true`, where A's pending dialogs are exactly that select and `quickAnswers` is true
  2. the same event and state, but `quickAnswers` is false
  3. for A, an unmarked select r2 with two options, A's only pending dialog, with `quickAnswers` true
  4. for A, a marked select r3 with four options, A's only pending dialog, with `quickAnswers` true
  5. for A, a marked select r5 with two options, where A's pending dialogs are a confirm r4 and r5, with `quickAnswers` true
  6. for the workflow subtask lead L (`w1:l`), a marked select r6 with options "Merge and archive", "Merge, keep open" and "Not yet", L's only pending dialog, which goes to the agent of the workflow thread F (`w1:f`) and has no notification target, with `quickAnswers` true
- **THEN** the desktop sink gets five notifications and the phone sink gets five pushes, none for event 6, and each push's title and body equal those of the desktop notification at the same position
- **AND** push 1 has thread `w1:a` and `quick` equal to `{"thread":"w1:a","card":"r1","options":["Merge and archive","Merge, keep open","Not yet"]}`; pushes 2 to 5 have no `quick` key
- **WHEN** a `ThreadNotifier` gets `phonePushSink(() => owner)` as its phone sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process, and it gets event 1 with its state
- **THEN** the fake process gets exactly one message after the start message: `{"type":"input","input":{"type":"push","content":{"thread":"w1:a","title":<title>,"body":"PR #21 is ready. Merge it?","quick":{"thread":"w1:a","card":"r1","options":["Merge and archive","Merge, keep open","Not yet"]}}}}`, where `<title>` is the title of the desktop notification for that event
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "the phone push carries the quick answer exactly when the sidebar rule gives the card"`
