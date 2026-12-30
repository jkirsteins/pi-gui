## ADDED Requirements

### Requirement: A tap on a push that names no thread opens the thread list

When the user taps a push whose thread value matches no thread, the core SHALL show the thread list, on a cold launch and while a thread is open.

#### Scenario: A tap on a limit push opens the thread list

- **WHEN** a paired core gets `NotificationOpened` for `limits` before it starts, then connects and gets a snapshot with two threads; then opens thread `w1:s1`; then gets `NotificationOpened` for `limits` again
- **THEN** after the snapshot, and again after the second tap, the screen is the thread list and the view has no open thread
