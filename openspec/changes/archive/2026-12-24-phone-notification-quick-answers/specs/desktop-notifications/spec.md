## ADDED Requirements

### Requirement: The phone push carries the quick answer of a card the sidebar would answer

For a card it notifies, `ThreadNotifier` SHALL add `quick` to the phone push when the `quickAnswers` switch is on and `quickAnswerDialog`, the sidebar's rule, gives that card for the owner thread's pending dialogs. `quick` SHALL hold the owner thread id, the request id and the options in order. Otherwise the push SHALL have no `quick`. The rest of the push and the desktop notification SHALL not change.

#### Scenario: The phone push carries the quick answer exactly when the sidebar rule gives the card

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets, in order, these `hostUiRequest` events, each with an app state in which no thread is viewed:
  1. for thread A (`w1:a`), a select r1 "PR #21 is ready. Merge it?" with options "Merge and archive", "Merge, keep open" and "Not yet", marked `quickAnswer: true`, where A's pending dialogs are exactly that select and `quickAnswers` is true
  2. the same event and state, but `quickAnswers` is false
  3. for A, an unmarked select r2 with two options, A's only pending dialog, with `quickAnswers` true
  4. for A, a marked select r3 with four options, A's only pending dialog, with `quickAnswers` true
  5. for A, a marked select r5 with two options, where A's pending dialogs are a confirm r4 and r5, with `quickAnswers` true
  6. for the workflow subtask lead L (`w1:l`), a marked select r6 with options "Merge and archive", "Merge, keep open" and "Not yet", L's only pending dialog, whose notification target is the workflow thread F (`w1:f`), with `quickAnswers` true
- **THEN** the desktop sink gets six notifications and the phone sink gets six pushes, and each push's title and body equal those of the desktop notification at the same position
- **AND** push 1 has thread `w1:a` and `quick` equal to `{"thread":"w1:a","card":"r1","options":["Merge and archive","Merge, keep open","Not yet"]}`; push 6 has thread `w1:f` and `quick` equal to `{"thread":"w1:l","card":"r6","options":["Merge and archive","Merge, keep open","Not yet"]}`; pushes 2 to 5 have no `quick` key
- **WHEN** a `ThreadNotifier` gets `phonePushSink(() => owner)` as its phone sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process, and it gets event 1 with its state
- **THEN** the fake process gets exactly one message after the start message: `{"type":"input","input":{"type":"push","content":{"thread":"w1:a","title":<title>,"body":"PR #21 is ready. Merge it?","quick":{"thread":"w1:a","card":"r1","options":["Merge and archive","Merge, keep open","Not yet"]}}}}`, where `<title>` is the title of the desktop notification for that event
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "the phone push carries the quick answer exactly when the sidebar rule gives the card"`
