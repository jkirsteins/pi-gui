## Why

A phone notification has answer buttons only for a card that the sidebar would answer: a marked choice with two or three options, alone in its thread, with an experimental switch on. Ordinary questions and confirmations get no buttons. The user wants buttons for every simple card, and wants the feature always on.

## What Changes

- The phone notification of a choice card with one to four options has one button for each option.
- The phone notification of a choice card with more than four options has one button, "Open thread...". It opens the thread and answers nothing. A part of the options never shows, because a hidden option can change what the user picks.
- The phone notification of a confirmation has the buttons "Confirm" and "Decline". "Decline" does the same as Cancel on the card.
- Each open card of a thread gets its own buttons. The `quickAnswer` mark and the other open cards do not matter for the phone.
- **BREAKING**: The experimental switch "Answer simple questions from the sidebar and phone notifications" is removed. Quick answers are always on, in the sidebar and on the phone. An old saved value is ignored.

Not changing: which cards the sidebar answers, the macOS notification, when notifications are sent, the unlock that an answer needs, text inputs and MCP sign-in (no buttons), and the rule that a notice that is too long goes out without buttons.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-quick-answers`: the switch is removed and quick answers are always on.
- `desktop-notifications`: the phone push carries the answers of every select and confirm card.
- `desktop-remote-api`: option 1 of a confirmation declines it.
- `ios-app`: a notice with an empty options list gets the "Open thread..." button.

## Impact

- Desktop main: `thread-notifier.ts`, `app-store-composer.ts`, `app-store.ts`, `app-store-persistence.ts`, the IPC and preload files.
- Desktop window: `App.tsx`, `action-keys.ts`, `secondary-surfaces.tsx`, `settings-view.tsx`, `settings-experimental-section.tsx`, `settings-sections.tsx`, `sidebar.tsx`, the English and Chinese texts.
- iPhone: `NoticeOpener.swift`, `PushRouting.swift`, `PushNotifications.swift`.
- No change in the Rust crates, the relay or the phone core.
- The option, "Confirm" and "Decline" buttons work with the phone app that is installed now. Only "Open thread..." needs a new phone build. Until then, such a notification has no buttons, and a tap opens the thread.
