## Why

pi-gui tasks stop on cards: questions, approvals, merge cards and the like. The desktop already sends every open card and its question records to a paired phone and takes the phone's answers (TASK-360.9, change `phone-cards`, merged). The phone does not use any of it yet: the core skips question entries, refuses card answers, and the demo answers "Not supported in the demo.". So the user still has to walk to the desk to answer a card.

This is TASK-360.26, the phone half of TASK-360.9, part of the iOS companion epic TASK-360. Answering cards from the phone is the last piece before the TestFlight build and dogfooding (TASK-360.10).

The phone follows the desktop's inline question model of TASK-417. A question's content is in the transcript. The card above the composer holds only the answer controls.

## What Changes

- **Core mirrors cards and records.** The Rust phone core keeps the open card of the open thread and shows each question record in the thread's items where it was asked: heading, subtask label, outcome (none while it waits) and its sections.
- **Section text page by page.** The core loads the first section of every waiting record by itself, and any other section when the user taps it. It asks the desktop for the text in pages and joins them. A section larger than 64 KB works. The joined text is drawn as markdown.
- **Answers.** On the card the user ticks one option, types text, or both, and taps Send. Or the user taps Dismiss (a choice) or Cancel (a confirmation). The core sends exactly that answer to the thread that owns the card.
- **Lost race.** When the desktop or an earlier answer got there first, the desktop refuses the phone's answer with a message such as "Answered on the desktop: None". The app shows it and changes nothing.
- **Needs-you mark.** The thread list's mark follows the card, as the desktop reports it.
- **Demo.** The demo thread "Approve the dark mode design" gets an approval card with two sections, so the app can be tried and reviewed without a desktop.
- **iOS app.** A question view in the transcript (open while it waits, folded to its outcome after, a tap unfolds it) and a card bar above the composer with only the answer controls.
- **Test hook.** In app test mode only, the desktop can hold the phone's commands and release them, so an end-to-end test can make the phone lose a race.

Not changing: the desktop's behaviour and the wire protocol (TASK-360.9). Left out: text and editor prompts, outline folding and word-level change rows, attachments, and a "Sent from phone" mark.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: the core mirrors cards and question records, loads section text in pages, answers and dismisses cards, and the demo has an approval card.
- `ios-app`: the app draws question records and the card, answers cards in the demo, and answers a real desktop's card through a local relay, including a lost race.

## Impact

- `crates/pi-remote-core`: `mirror.rs`, `items.rs`, `app.rs`, `connection.rs`, `view.rs`, `effects.rs`, `demo.rs`; new test file `tests/cards.rs`; `tests/demo.rs`.
- `apps/ios`: new `Pi/Views/QuestionView.swift` and `Pi/Views/CardBar.swift`; `ThreadScreen.swift`; `PiUITests/DemoTests.swift` and `PiUITests/DesktopE2ETests.swift`.
- `apps/desktop`: test hooks in `electron/main.ts` (app test mode only), helpers in `tests/helpers/remote-bridge.ts`, a new test in `tests/production/ios-app.spec.ts`.
- No protocol change. No change to desktop behaviour outside app test mode.
