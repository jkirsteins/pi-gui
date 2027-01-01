## Context

See proposal.md, Why. Today `phoneQuickAnswer` in `apps/desktop/electron/platform/thread-notifier.ts` uses the switch and the sidebar's rule `quickAnswerDialog`. The bridge seals its result as `quick { thread, card, options }`. The phone's extension makes one action for each option, and an action sends `answer` with the option index to `answerCardFromPhone`.

## Goals / Non-Goals

**Goals:** the confirmed understanding, with the smallest change.

**Non-Goals:** typed replies, buttons for text inputs or MCP sign-in, a change to which cards the sidebar answers, a new setting, a change to the card inside the phone app.

## Decisions

### 1. The notifier has its own rule for the phone

`phoneQuickAnswer` finds the dialog with the event's request id in the owner's `pendingDialogs`. It no longer calls `quickAnswerDialog` and no longer reads `state.quickAnswers`.

| Dialog | `options` |
| --- | --- |
| select, 1 to 4 options | all options, in order |
| select, more than 4 options | `[]` |
| confirm | `["Confirm", "Decline"]` |
| select with no options, input, any other, not found | no `quick` |

The owner stays `event.sessionRef`. `quickAnswerDialog` stays as it is, for the sidebar only.

### 2. "Open thread..." is an empty options list

The notice keeps its format. `options: []` means "this card has too many options for buttons". Alternatives:

- An ordinary option with the text "Open thread...": rejected. The installed phone app would show it as option 0 and answer the card with the first option.
- A new field, such as `open: true` in place of `options`: rejected. The installed phone app needs `options`. Without it, the notice does not decode and the user sees only the generic text (spike 1).

The bridge and the Rust types already pass an empty list on.

### 3. The phone app

- `NoticeOpener.prepare`: remove the check `!quick.options.isEmpty`.
- `NoticeOpener.category(for:)`: for an empty list, the actions are one `UNNotificationAction` with the identifier `pi.open`, the title "Open thread..." and the option `.foreground`. The category id is made as today.
- `PushRouting`: add `static func isTap(actionIdentifier: String) -> Bool`. It is true for `UNNotificationDefaultActionIdentifier` and `pi.open`.
- `AppDelegate.didReceive`: use `isTap` in place of the comparison with `UNNotificationDefaultActionIdentifier`. So the button uses the same code as a tap. It opens the notification's `thread`, which is the thread that shows the card, also when another thread owns the card.

### 4. Decline

In `answerCardFromPhone`, an answer with option 1 and no text on a confirm takes the same branch as `dismiss`: `closeCardAs` with `{ requestId, confirmed: false }`. Option 1 with a text stays "Unknown option.", because Cancel takes no text. The card inside the phone app keeps its "Confirm" and its own close button.

### 5. The switch goes away

Remove `quickAnswers` and `setQuickAnswers` from the state, the store, the saved state, the IPC, the preload API, the settings page, `SETTINGS_QUICK_ANSWERS_KEY`, the search words "quick" and "answers", the texts and the sidebar. The sidebar row shows a quick answer whenever the row has one.

One place keeps the name. `validateUiState` refuses a file with a field it does not know, and the app then neither loads nor saves its state. So `"quickAnswers"` stays in the list of known fields, with a one-line comment that older files still have it. It leaves the list of boolean checks, the decoded result and the type, so the next save drops it. No version change.

## Spikes

1. **The installed phone app ignores an empty list.** In the scratch folder, a small Mac program compiled today's `NoticeOpener.swift` and gave it sealed notices. The same program ran with the change of decision 3.

   | `quick` | Today's file | Changed file |
   | --- | --- | --- |
   | options "Confirm", "Decline" | both buttons | both buttons |
   | `options: []` | title and body, no category, no buttons | "Open thread...", foreground |
   | `open: true`, no `options` | does not decode, generic text | the same |
   | options "Open thread..." | `pi.option.0`, which answers the card | the same |

2. **An unknown saved field stops loading.** Not run again. `persisted-data.spec.ts` already proves it with `{ version: 15, futureData: "retain" }`: the read and the write both fail. This is the reason for the known field in decision 5.
3. **The thread that a tap opens.** Read, not run. The push's `thread` comes from `notificationTarget`, which gives the thread that shows the card. A card of a workflow subtask lead that goes to the workflow's agent sends no notification, as today.

## Risks / Trade-offs

- [A user can confirm an approval from the notification without reading it] -> Accepted by the user. The phone must be unlocked, and a tap still opens the card.
- [iOS cuts a long option text on a button] -> Accepted. The user can open the thread.
- [Long options make the notice too long, so it has no buttons and no "Open thread..."] -> As today. A tap opens the thread.
- [A desktop version older than this change reads a state that the new one saved] -> Safe. The field was optional.

## Review bar

The scenario checks prove:

- Which `quick` each kind of card gives, with several cards open at once, and that the bridge process gets it.
- That "Decline" makes the same driver call as Cancel, and that wrong options change nothing.
- The actions that the phone makes for a notice with options and with an empty list, and that `pi.open` counts as a tap and never as an answer.
- That on a fresh profile the merge card has its quick answer in the sidebar, an ordinary card has none, and Settings has no switch. That an old saved value does not stop loading.

Left out, as accepted risk:

- The look of the buttons on a real iPhone, also four buttons and long texts.
- A real press on "Open thread..." on a device or simulator. `simctl push` never runs the extension. The press uses the same code as a tap, which has its own end-to-end test.
- That the installed phone app ignores an empty list. Spike 1 proves it once, and no check repeats it.

The scenarios say what the user sees. The tests check more, and keep it: the exact wire values, ids, category encoding, driver calls, accessibility marks and each kind of invalid answer.

## Size

The change has 20 scenarios. The number is high because each scenario states one behaviour, not because there is more work: the 20 scenarios share five test commands, or six with the unit test of the replaced card. Ten sidebar scenarios share one test run. Twelve scenarios describe behaviour that exists today and stays. Eight are for this change: three for the removed switch, three for the phone push, one for Decline and one for "Open thread...". It stays one change, because to remove the switch separately would leave the phone with a switch that the user asked to remove.
