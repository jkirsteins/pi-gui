## Context

`ThreadScreen` draws `ReadOnlyBox` in place of `ComposerBar` when the thread has `readOnly`. `ReadOnlyBox` (`apps/ios/Pi/Views/TaskPillRow.swift`) gets only the notice, the card and a `stale` flag, so it cannot draw the model or effort.

`composer_view` in `crates/pi-remote-core/src/app.rs` fills `composer.model` and `composer.thinking_level` for every thread, read-only or not. `can_pick` is false for a read-only thread. So only the three Swift views change.

## Decisions

### 1. One shared chip view

Move the private function `chip(_:)` of `ComposerBar` into a view in the same file, with the same modifiers:

```swift
struct ComposerChip: View {
    let label: String
    var body: some View { ... }
}
```

`ComposerBar` uses `ComposerChip(label:)` in its four places. Normal threads look the same as before.

`ReadOnlyBox` does not reuse `modelControl` and `thinkingControl`. They show a disabled menu when the desktop offers models, and a placeholder when a value is missing. The read-only box must do neither.

### 2. The chips in the read-only box

- `ReadOnlyBox` takes `composer: ComposerView` in place of `stale: Bool`. The "Send" button of a card reads `composer.stale`. `ThreadScreen` passes `composer: composer`.
- Between the notice and the button, draw an `HStack(spacing: Theme.Space.sm)` with one `ComposerChip` for `composer.model` and one for `composer.thinkingLevel`. Draw each chip only when its value exists. Draw the row only when at least one value exists, so that no empty gap shows.
- The identifiers are `composer-model` and `composer-thinking`, as in the message box. The two boxes never show together.

### 3. Long names and large text

The row holds only two chips, so it needs no special layout. A chip stays on one line and shortens its text in the middle. At the largest text size on a 402 point wide screen, `anthropic:claude-opus-5-6` shows as `anthr...us-5-6`, next to the full `high`. Both chips stay on the screen.

### 4. The test desktop

`crates/pi-remote-node/examples/fake_desktop.rs` gets, in its thread list:

- `idle-1` as a lead with the model `anthropic:claude-opus-5-6`, the effort `high`, and the pills `idle-1` "Lead", `worker` "Implementer" and `plain-worker` "Reviewer".
- `worker` with `task_lead` `idle-1` and the same model and effort.
- `plain-worker` with `task_lead` `idle-1` and no model and effort.
- An answer to `ThreadModelOptionsRequest` with one model and the efforts `low` and `high`. Without it, the check could not catch a chip that is a menu.

## Spikes

All ran on 2026-12-31 in a scratch clone.

| Question | Result |
| --- | --- |
| Does the core give model and effort for each read-only kind? | Yes. A Rust test opened a worker, a workflow subtask and a thread of an archived workflow. Each had both values, and `can_pick` was false. A worker without values had neither. |
| Does the desktop send them for each kind? | Yes. The unit test of the phone projection, with added values, got both for a worker, a helper and a workflow subtask lead. |
| Does the check catch the missing chips? | Yes. `testAReadOnlyThreadShowsItsModelAndEffort` failed on today's code and passed with the change. It also failed with a menu in place of the chip, and with placeholders. |
| Do the other tests on the same test desktop still pass? | Yes. All 8 existing tests of `FakeDesktopTests` passed with the new threads. |
| Do the chips fit at the largest text size? | Yes. With the box forced to `accessibility5`, the model chip spans 16 to 283 points and the effort chip 290 to 387, on a 402 point wide screen. |
| Does the desktop still know the values after a restart? | Not at once. See Risks. |

## Review bar

The check proves on a real simulator that both chips show with the right text, that they are not buttons, and that a missing value shows no chip.

It leaves out these points, which are accepted risks:

- Colours, spacing and position of the chips. The shared view keeps the look the same.
- Other kinds of read-only thread than a worker. All kinds use the same box and the same core code, and the spike covered the core and the desktop.
- Shortening of long names, and large text sizes. The spike covered one long name at the largest size. No check keeps it.

## Risks / Trade-offs

- **After the Mac app restarts, the phone does not get a thread's model and effort until the thread is opened on the Mac.** The desktop reads them only when it opens the session (`ensureSessionReady` in `apps/desktop/electron/application/app-store.ts`). Opening the thread on the phone reads only the transcript. A spike with a real app and a test phone showed it: both values before the restart, none after it, and both again after the thread was opened on the Mac. A read-only thread then shows no chips. The gap is older than this change and also affects normal threads. A fix needs a desktop change, which is out of scope.
- The first run of the check in a new worktree builds the core and the app. It took 21 minutes in the spike. Later runs took 1 to 2 minutes.
