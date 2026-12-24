## Context

See proposal.md - Why. Today:

- The sidebar shows a quick answer for a thread when `quickAnswerDialog(dialogs)` (`apps/desktop/contracts/question-dialogs.ts`) gives a dialog: the thread's one pending dialog is a select marked `quickAnswer: true` with two or three options. `thread-groups.ts` sets `ThreadListEntry.quickAnswer` from it. The switch lives in the renderer's `localStorage` (`quick-answers-preference.ts`), so main cannot read it.
- A sidebar click calls `answerQuestionCard(..., { requestId, option, untilOutcome: true })`. The phone's card screen sends `command` with `answer { card, option, text? }`, which main handles in `answerCardFromPhone` (`apps/desktop/electron/conversation/app-store-composer.ts`). Both end in `sendHostUiResponse` with `{ requestId, value: option }`, so the extension gets the same value. The lifecycle plugin reacts to the value (for example `merge-approved`).
- `ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) picks notifications and calls `pushToPhone({ thread, title, body })`. For a card, the title is the thread title and the body is the card's first title line. The bridge seals `{ title, body }` (`crates/pi-remote-protocol/src/notice.rs`) and sends the relay `{type, token, thread, sealed}`. The relay accepts `sealed` up to 3000 characters.
- On the phone, `PiNotifications/NotificationService.swift` opens the notice with `NoticeOpener.content(for:pairing:)` and shows the title and body. `AppDelegate.userNotificationCenter(_:didReceive:withCompletionHandler:)` maps a tap to `Event::NotificationOpened`. `PiWindow.onAppear` sends `.start` and attaches the delegate's event buffer to the core.

## Goals / Non-Goals

**Goals:** the confirmed understanding: one rule and one switch for the sidebar and the phone; one phone action per option; an action answers the card like the sidebar, without opening the app, from the background or a cold launch; the phone must be unlocked; a follow-up notification when the answer does not land; the relay and Apple see nothing new.

**Non-Goals:**

- The macOS desktop notification, which cards are marked, when notifications are sent, the pairing flow, the relay code.
- A success notification after an answer lands. The desktop thread already moves on, and the card closes on the phone's thread screen.
- Moving the old `localStorage` value of the switch into main. The switch is experimental and off by default; a user who had it on turns it on again once.
- Quick answers on the phone's thread screen or thread list. Only the notification gets actions.
- Text with a phone answer. The action sends the option alone.

## Decisions

### 1. The switch moves into main's saved state

- `DesktopAppState` gets `readonly quickAnswers: boolean`, `false` in `createEmptyDesktopAppState`.
- `app-store-persistence.ts` saves and loads an optional boolean `quickAnswers`, exactly like `enableTransparency` (the candidate field, the key lists, the validator). No version change.
- `DesktopAppStore.setQuickAnswers(on: boolean)` mirrors `setEnableTransparency`: return early when unchanged, otherwise set the field, bump `revision`, `schedulePersistUiState()`, `emit()`. The restore path and the persisted snapshot take the field like `enableTransparency`.
- IPC: `desktopIpc.setQuickAnswers`, handled in `register-desktop-ipc.ts` by the `settings` owner after a boolean check, and `setQuickAnswers(on)` in `preload.ts`, both like `setEnableTransparency`.
- Renderer: delete `apps/desktop/src/features/threads/quick-answers-preference.ts`. `secondary-surfaces.tsx` gets `handleSetQuickAnswers(on)` with `runStateAction` (key `SETTINGS_QUICK_ANSWERS_KEY`, label "Saving quick answers...", optimistic `{ ...state, quickAnswers: on }`, run `api.setQuickAnswers(on)`), passes `quickAnswers={snapshot.quickAnswers}` and `onSetQuickAnswers` through `SettingsView` to `SettingsExperimentalSection`, which uses them for its switch. The sidebar gets a `quickAnswers` prop from its parent's snapshot and puts it into `ThreadListContext` as `quickAnswersOn`; the row reads `tree?.quickAnswersOn` instead of `useQuickAnswers()`.
- Texts: `settings.experimental.quickAnswers.title` "Quick answers", `.label` "Answer simple questions from the sidebar and phone notifications", `.description` "Simple questions with two or three choices, like Merge it?, show under their thread in the sidebar and as actions on the phone notification. Answer them there without opening the thread." Update `zh-CN.ts` to match: title "快速回答", label "在侧边栏和手机通知中回答简单问题", description "简单的二选一或三选一问题，例如“要合并吗？”，会显示在侧边栏对应线程下方，并作为手机通知上的操作。无需打开线程即可在此回答。"
- Tests that set the old `localStorage` key (`remaining-responsive-actions.spec.ts`) turn the switch on through `setQuickAnswers` instead.

### 2. One rule for the sidebar row and the phone push

`thread-notifier.ts`:

```ts
/** The card a phone notification can answer: its owner thread, its request id and its options. */
export interface PhoneQuickAnswer {
  readonly thread: string;
  readonly card: string;
  readonly options: readonly string[];
}
export interface PhonePush {
  readonly thread: string;
  readonly title: string;
  readonly body: string;
  readonly quick?: PhoneQuickAnswer;
}
```

`ThreadNotification` gets `readonly quick?: PhoneQuickAnswer`. In `decide`, the `hostUiRequest` branch adds `quick: phoneQuickAnswer(state, event.sessionRef, event.request.requestId)` when that is defined. `start()` passes `quick` to `pushToPhone` only when set, and `showOnDesktop` ignores it.

```ts
function phoneQuickAnswer(state: DesktopAppState, owner: SessionRef, requestId: string): PhoneQuickAnswer | undefined {
  if (!state.quickAnswers) return undefined;
  const dialog = quickAnswerDialog(state.sessionExtensionUiBySession[sessionKey(owner)]?.pendingDialogs);
  return dialog?.requestId === requestId
    ? { thread: sessionKey(owner), card: dialog.requestId, options: [...dialog.options] }
    : undefined;
}
```

The owner is `event.sessionRef`, not the notification target: a workflow subtask lead's card is notified for the workflow thread, but answers go to the lead. The store applies a `hostUiRequest` to `sessionExtensionUiBySession` before it calls the session event listeners (`app-store.ts`, `applyHostUiRequest` runs before `emitSessionEvent`), so the new dialog is in the state the notifier gets. The notifier still names no lifecycle role or stage, so the existing source check stays green.

`remote-bridge-owner.ts`: `pushToPhone(push)` posts `{ type: "input", input: { type: "push", content: { thread, title, body, ...(push.quick ? { quick: push.quick } : {}) } } }`. Without `quick` the message is byte for byte the old one.

### 3. The sealed notice and the bridge

`crates/pi-remote-protocol/src/notice.rs`:

```rust
/// The card a notification can answer: the thread that owns it, its request id and its options.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct NoticeQuickAnswer { pub thread: String, pub card: String, pub options: Vec<String> }

pub struct Notice {
    pub title: String,
    pub body: String,
    /// The card the notification can answer, if any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quick: Option<NoticeQuickAnswer>,
}

/// The longest sealed value the relay forwards.
pub const SEALED_NOTICE_MAX_CHARS: usize = 3000;
```

`seal_notice` builds the cut notice with `quick`, serializes it, and computes the sealed length, the unpadded base64 length of nonce, plaintext and tag: `((12 + plain.len() + 16) * 4).div_ceil(3)`. When that is above `SEALED_NOTICE_MAX_CHARS`, it serializes again with `quick: None`. Only then it encrypts, once, so a nonce is never used for two plaintexts. Options and ids are not cut: a cut label would be wrong, and the action answers by index.

Every existing `Notice { title, body }` in the code and tests gets `quick: None`.

`crates/pi-remote-node/src/io.rs` gets:

```rust
/// The card a push can answer.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct PushQuickAnswer { pub thread: String, pub card: String, pub options: Vec<String> }
```

and `BridgeInput::Push` gets `#[serde(default, skip_serializing_if = "Option::is_none")] quick: Option<PushQuickAnswer>` with a doc comment. `bridge.rs` maps it field by field to `NoticeQuickAnswer` and passes it to `seal_notice`. The relay text keeps its four keys. Regenerate `crates/pi-remote-node/generated/pi-remote-node.ts`; `tests/generated.rs` checks it.

Sizes (spike 6): the merge card notice seals to 418 characters; with an 80-character title and a 240-character heading, 767; with 3-byte characters, 1620. The worst case without `quick` stays 2627, as before. So the relay limit (3000) and the APNs body bound (under 4096 bytes) of the earlier change still hold, and the relay does not change.

### 4. The extension adds the actions

`NoticeOpener.swift` (compiled into `PiNotifications`, `PiUITests` and now also `Pi`, for the debug seam of decision 7):

```swift
/// The prepared content and, for a quick answer, the category it needs.
static func prepare(_ content: UNNotificationContent, pairing: Data?) -> (content: UNNotificationContent, category: UNNotificationCategory?)
/// The category of a quick answer with these options.
static func category(for options: [String]) -> UNNotificationCategory
/// Adds `category` to the app's categories, then calls `done` once iOS has them.
static func register(_ category: UNNotificationCategory, then done: @escaping @Sendable () -> Void)
```

- `prepare` replaces `content(for:pairing:)`. It opens the notice as before. The decoded notice gets an optional `quick` (`thread`, `card`, `options`). When `quick` is set and has at least one option, the copy also gets `categoryIdentifier = category.identifier` and `userInfo["quick"] = ["thread": ..., "card": ..., "options": [...]]` next to `thread` and `sealed`. A notice without `quick`, or one that does not open, returns no category. The two existing NoticeOpener tests read `.content`.
- `category(for:)`: id `pi.quick.` + the first 16 lowercase hex digits of `SHA256(options.joined(separator: "\n"))`; one `UNNotificationAction(identifier: "pi.option.\(index)", title: option, options: [.authenticationRequired])` per option; `intentIdentifiers: []`.
- `register`: `getNotificationCategories`, then `setNotificationCategories(existing minus the same id, plus category)`, then `getNotificationCategories` again, then `done()`. The second read is a round trip to the notification daemon, so the set has landed before the content goes back. Spike 4 shows a category set this way in-process is used by the next notification.
- `NotificationService.didReceive`: `prepare`; without a category call `contentHandler` at once; with one, `register(category) { contentHandler(content) }`.

### 5. The phone core sends the answer and reports the outcome

`crates/pi-remote-core/src/effects.rs`:

```rust
/// The user chose an option on a notification.
NotificationAnswer { id: String, thread: String, card: String, option: u32 },
/// A notification answer's time ran out.
#[serde(skip)] #[facet(skip)] AnswerDue(String),

/// Whether a notification answer landed.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct NotificationOutcome { pub id: String, pub error: Option<String> }
impl Operation for NotificationOutcome { type Output = (); }
```

`Effect` gets `NotificationOutcome(NotificationOutcome)`. Regenerate the Swift types (the `typegen` test checks them).

`Model` gets `notification_answers: Vec<NotificationAnswer>` (`id`, `thread`, `card`, `option`, `command: Option<String>`) and `answer_conn: Option<u32>`. A new module `crates/pi-remote-core/src/notification_answers.rs` holds the logic:

- On `NotificationAnswer`: push it, start `TimerOperation { ms: 20_000 }` that sends `AnswerDue(id)`. Then:
  - state `Starting`: wait (the `Loaded` arm connects).
  - no credentials (unpaired, revoked, demo): outcome "This phone is not paired.".
  - `answer_conn == Some(self.conn)` and a session is open: send it now.
  - `answer_conn == Some(self.conn)` and no session yet: wait.
  - otherwise: `close_socket()` when `live`, then `connect()`.
- `connect()` sets `answer_conn = Some(self.conn)` (the new conn) whenever an answer waits. A socket made after the answer arrived is fresh.
- `on_reply` success: when `answer_conn == Some(self.conn)`, send every waiting answer that has no `command`.
- Sending: `id = format!("c{}", command_counter + 1)`, bump the counter, store it in `command`, and `transmit(Message::Command { id, thread, action: ThreadAction::Answer { card, option: Some(option), text: None } })`. It does not use `commands` or `send_command`, which need an open thread.
- `command_result`: before the existing branches, if a notification answer has this command id, remove it and give the outcome: `ok` -> no error; otherwise the desktop's error, or "The desktop refused the answer.".
- `session_end`: every answer with a `command` gets "The connection closed before the desktop confirmed the answer." and is removed. Answers without a command stay for the next fresh session.
- `on_desktop_offline`: after `session_end`, every waiting answer gets "The desktop is offline.".
- `refused` with stored credentials (revoked) and `Loaded` without credentials: every waiting answer gets "This phone is not paired.".
- `AnswerDue(id)`: if the answer is still listed, remove it with "The desktop did not answer in time.".
- An outcome is `Command::notify_shell(NotificationOutcome { id, error }).into()`, sent once, when the answer leaves the list.

20 seconds stays under the time iOS gives a background notification action (about 30 seconds), so the app reports before iOS ends it.

### 6. The app answers from the background

- `CoreShell` gets `@MainActor static let shared = CoreShell()`. `PiApp.init` uses it instead of making its own (the `#if DEBUG` legacy pairing code still runs first). `AppDelegate.application(_:didFinishLaunchingWithOptions:)` sets the delegate, attaches its buffer to `CoreShell.shared` and sends `.start`. `PiWindow.onAppear` no longer sends `.start` or attaches. The core starts on every launch, also a background launch with no window. `Event::Start` is ignored outside `Starting`, so nothing else changes.
- `CoreShell` gets `func answerFromNotification(id: String, thread: String, card: String, option: UInt32, done: @escaping @MainActor (String?) -> Void)`. It stores `done` under `id` and sends `.notificationAnswer(...)`. `perform` handles `.notificationOutcome(let outcome)`: it removes and calls the waiter for `outcome.id` with `outcome.error`.
- `PushRouting` gets a pure helper: `static func quickAnswer(actionIdentifier: String, userInfo: [AnyHashable: Any]) -> (thread: String, card: String, option: UInt32, label: String)?`. It returns a value only for `pi.option.<n>` when `userInfo["quick"]` has string `thread` and `card` and an `options` array with an index `n`.
- `AppDelegate.didReceive` keeps the tap path for `UNNotificationDefaultActionIdentifier`. For a quick answer it copies the strings it needs (request id, quick fields, label, the notification's title and `thread`), and on the main actor: begins a background task, calls `CoreShell.shared.answerFromNotification`, and in `done`: when the error is set, adds a request with id `pi.followup.<request id>`, no trigger, and a content with the notification's title, the body `Could not answer "<label>": <error>`, sound default and `userInfo = ["thread": <the notification's thread>]`; then calls `completionHandler()` and ends the background task. The expiration handler of the background task does the same once, without a follow-up. `completionHandler` is called on the main actor only (see the crash of the earlier change). Any other action identifier calls `completionHandler()` at once.
- A tap on the follow-up opens its thread through the existing tap path.

### 7. Test tooling

- Debug seam: in `AppDelegate.didFinishLaunching`, under `#if DEBUG`, when `PI_TEST_QUICK_OPTIONS` holds a JSON array of strings, call `NoticeOpener.register(NoticeOpener.category(for: options)) {}`. `xcrun simctl push` never runs the extension (spike 5 of the earlier change), so this is how the end-to-end test gets the category the extension would register.
- `DesktopE2ETests.testNotificationActionAnswersItsCard`: launch with `PI_E2E_PAYLOAD` and `PI_TEST_QUICK_OPTIONS`, without `PI_TEST_SEAMS`; pair like `testNotificationTapOpensItsThread`; tap Springboard's `Allow`; `app.terminate()`. Then find the notification: wait up to 60 seconds for a Springboard element with identifier `NotificationShortLookView` whose label contains "Merge it?"; if none shows, drag from the top left of the screen down to open Notification Center and wait up to 90 seconds more. Swipe it left, tap `View`, tap the button "Merge, keep open". Wait 15 seconds and check `app.state != .runningForeground`. Then press Home, find a notification again the same way (Notification Center keeps older ones; any of them is for the same card), choose "Not yet", find an element whose label contains `Could not answer "Not yet"`, tap it, and check `app.navigationBars["Alpha"]` within 90 seconds. Spike 2 found that Notification Center does not show the actions on a long press, but swipe left and `View` does.
- `ios-app.spec.ts`: `a notification action answers its card from a cold launch and a failed one posts a follow-up`. Like the tap test (build, `ios.mjs simulator --runtime 26.3`, local relay, rig, "Alpha", phone access, pairing). A project extension `quick-choice.ts` registers a tool `ask_quick` that awaits `ctx.ui.select("PR #21 is ready. Merge it?", ["Merge and archive", "Merge, keep open", "Not yet"], { signal, quickAnswer: true })` and appends the choice to `answers.jsonl`, like `askChoiceExtension`. The scripted reply calls the tool on the message "start". The test sends "start" from the window, reads the card's request id from `getDesktopState` (`sessionExtensionUiBySession`), computes the category id with `node:crypto`, writes the `.apns` file of the scenario, starts the XCUITest with `--runtime 26.3`, allows the phone, pushes every 5 seconds, polls `answers.jsonl` until it is `["Merge, keep open"]` (60 seconds after the first action), waits for the XCUITest to exit with code 0 within 900 seconds, and checks the file is still `["Merge, keep open"]`.
- New fixture `apps/ios/PiUITests/Fixtures/sealed-quick-notice.json`, made like `sealed-notice.json` by the Rust test `a_sealed_quick_notice_matches_the_phone_fixture` in `crates/pi-remote-core/tests/push.rs` (on a mismatch it prints the JSON to write). `NoticeOpenerTests.testQuickNoticeGetsOneActionPerOption` reads it.
- New Rust test file `crates/pi-remote-core/tests/notification_answers.rs`. The fake `Shell` in `tests/common/mod.rs` records `NotificationOutcome` effects in its log.

## Spikes

All spikes ran outside the worktree, in `/tmp/pqa`, on 2026-12-23 with Xcode 27.0 and an iOS 26.3 simulator, while the machine ran at a load average of 200 to 1000 from other sessions' simulators.

1. **A background action reaches the running app in the background.** A throwaway SwiftUI app with `@UIApplicationDelegateAdaptor` registered a category with three actions without `.foreground` and posted a local notification with it. The UI test chose "Merge, keep open". The app logged `didReceive action=opt.1 state=2 window=true`: the delegate got the action with the app in the background state (2), and the app did not come to the front.
2. **How a test chooses an action.** On this machine, banners often did not show within 45 seconds, but the notification was in Notification Center. There, a long press (1.5 and 2.5 seconds) never showed the actions. Swipe left showed "Options", "View" and "Clear"; `View` showed the action buttons, and tapping one delivered it (spike 1).
3. **Not proven: the network round trip from the background handler and the cold launch.** The first round-trip attempt crashed on two spike bugs (a stale test port, and `Int(UIApplication.shared.backgroundTimeRemaining)`, which is `Double.greatestFiniteMagnitude` under XCUITest, so XCUITest cannot show the real time budget). The reruns, and a cold launch from a terminated app, failed on the machine load: notifications came about 10 seconds late (SpringBoard waited for `suggestd` summarization, "SummarizationManager task timed out" after about 16 seconds), queries timed out, and one run ended with `kAXErrorServerNotFound`. A probe of a background launch by a silent push also could not finish. The design does not rely on the window for a background launch (decision 6), and the end-to-end scenario proves both paths in build. See Open Questions.
4. **A category set in-process is used at once.** The spike app called `getNotificationCategories`, `setNotificationCategories`, `getNotificationCategories`, then added the notification. SpringBoard posted it with `category: qa.local`, and the three action buttons showed (spike 2).
5. **The extension and `simctl push`.** Not run again. The earlier change found that `simctl push` never runs a Notification Service Extension (its spike 5, Xcode 27.0), so the end-to-end test uses the debug seam of decision 7.
6. **Sizes.** A Node script with the same cut rules and base64 math: merge card notice 418 characters; 80-character title and 240-character heading 767; 3-byte characters 1620; worst case without `quick` (control characters, 6 bytes each) 2627; worst case with `quick` (three options of 64 control characters, a 200-character thread) 4548. So the fallback of decision 3 is needed only for extreme input.
7. **The answer path in main.** Read, not run: `handlePhoneCommand` -> `answerCardFromPhone` -> `answerCardAs` -> `respondToCard` -> `sendHostUiResponse({ requestId, value })`, the same response the sidebar's `answerQuickQuestion` sends. A replaced or answered card fails with `lostMessage` ("This card is already closed." or "Answered on the phone: <option>").

## Risks / Trade-offs

- [The cold and warm background answer are not proven by a spike (spike 3)] -> The end-to-end scenario proves them on the simulator in build. If it shows that iOS does not give the app enough time, the user decides on the fallback (see Open Questions).
- [The real extension registering the category before display cannot be checked on the simulator] -> `register` waits for a round trip before the content goes back. The user checks the actions on the TestFlight build. If a first notification shows no actions, the next one does, because the category stays registered.
- [App Attest in a background launch on a device] -> The relay proof uses `DCAppAttestService`, which needs no UI. The simulator uses the development proof, so only TestFlight shows it. If it fails, the answer times out and the follow-up says "The desktop did not answer in time.", which is safe.
- [Reconnecting for every answer drops a working session in the foreground] -> Actions are rare in the foreground. The reconnect takes about a second and the thread screen resyncs.
- [The old `localStorage` value is lost] -> Accepted (Non-Goals).
- [Categories accumulate] -> One per distinct option list; today there is one (the merge card). Accepted.

## Review bar

The scenario checks prove:

- Desktop: the switch has its new name, lives in main's state, and gates the sidebar (existing end-to-end test). The notifier adds `quick` exactly when the sidebar rule gives the notified card and the switch is on, with the owner thread for a workflow subtask, and the bridge process gets it as push input.
- Bridge: the relay text has only `type`, `token`, `thread` and `sealed`, no readable part of the card; `sealed` opens to the title, body and `quick`; a too long `quick` is left out within 3000 characters.
- Format: Rust seals and Swift opens the same quick notice (shared fixture); the category id, the action ids, titles, order and `authenticationRequired`; no category without `quick`.
- Core: an answer goes only over a fresh session, on a cold start and while online, with no text; each failure reason gives its outcome once.
- App, end to end on an iOS 26.3 simulator with a real desktop over a local relay: an action chosen while the app is not running answers the desktop card once and the app stays out of the foreground; an action on the answered card posts the follow-up; a tap on it opens the thread.

Not proven by a check (accepted risk):

- That the real extension runs for an APNs push, registers the category in time and shows the actions on the first notification on a device. The end-to-end test registers the category through a debug seam.
- App Attest, `authenticationRequired` with a passcode, and the background time budget on a real device.
- The follow-up for "offline", "not in time", "connection closed" and "not paired" in the real app: only the core logic is checked; the app's follow-up code is the same for every error.
- What the lifecycle plugin does with the option (for example `merge-approved`): the phone sends the same select value as the sidebar, and the sidebar specs check the plugin's reaction.
- Rendering of the renamed switch beyond its accessible name.

## Open Questions

- Spike 3 could not prove on this machine that the app answers from a cold background launch within the time iOS gives it. The end-to-end scenario proves it in build. If it fails there for a timing reason the app cannot fix, the fallback is to make the actions open the app (`.foreground`) and answer from the foreground. That changes the confirmed "without opening the app", so only the user can choose it, and only if the check fails.
