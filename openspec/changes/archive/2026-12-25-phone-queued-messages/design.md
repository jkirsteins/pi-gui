## Context

The phone's Queue sends `Message::Command { action: ThreadAction::Queue { text, attachments } }`. The desktop's `handlePhoneCommand` (`apps/desktop/electron/remote/phone-commands.ts`) calls `host.submit(ref, text, "followUp", attachments)`. Main wires that to `store.submitPhoneMessage`, which runs `submitComposer` with `sentFrom: "phone"` (`apps/desktop/electron/conversation/app-store-composer.ts`). For a running thread, `queueForRunningTurn` appends a `QueuedComposerMessage` and hands the whole queue to `driver.replaceQueuedMessages`. The store keeps the queue in `sessionState.queuedComposerMessagesBySession` and reads it with `store.getQueuedComposerMessages(ref)`. `sentFrom` makes `keepsComposer` true, so a phone message never touches the desktop composer or its edit state (spike S1).

The phone view (`apps/desktop/electron/remote/phone-view.ts`, `refresh`) builds a `PhoneProjection` on every store emit. For the open thread it adds `cards` (via `projectCards`), the transcript and the intent. `diffProjection` turns two projections into a `state_change`; `snapshotMessages` builds the snapshot (`phone-projection.ts`). `DesktopAppState.queuedComposerMessages` holds only the desktop's selected thread, so the projection cannot use it: the phone's open thread can differ.

The desktop queue UI is `apps/desktop/src/features/conversation/queued-composer-messages.tsx`. It shows Steer only when `mode !== "steer"` and the text is not a shell command (`parseShellCommand`). It hides Edit for annotated prompts (`parseAnnotatedPrompt`) and shows `queuedPreview(message)` as the text. The actions are `steerQueuedComposerMessage`, `removeQueuedComposerMessage`, `editQueuedComposerMessage` and `cancelQueuedComposerEdit` in `app-store-composer.ts`. The desktop's edit state (`QueuedComposerEditState`, one per session) swaps the desktop composer's draft and attachments for the message's, and Cancel restores them. When the edited message leaves the queue, `updateQueuedComposerMessages` drops the edit state and leaves the draft as it is.

On the phone, the composer text is SwiftUI `@State` in `ComposerBar.swift`. The core has no draft. Events carry the text (`Event::Queue { text }`). The core sends thread commands with `send_command`; a pending command sets `composer.pending`, and a refusal sets `composer.error` (`crates/pi-remote-core/src/app.rs`). `Mirror` (`src/mirror.rs`) holds the open thread's `cards` from the snapshot and from changes once `open_snapshot_seen` is set, and clears them in `open_thread`.

`annotation-prompt.ts` lives in the renderer (`apps/desktop/src/features/conversation/annotations/`). Main must not import renderer code (`scripts/check-host-boundary`), and the file imports nothing.

## Goals / Non-Goals

Goals (user decisions from discuss):

- The phone's open thread shows its queued messages above the composer, always in step with the desktop's queue. Messages queued from either side show. They leave the list when they are sent, deleted or edited away.
- Each item offers the desktop's actions: Steer, Edit and Delete, with the desktop's rules for when Steer and Edit show.
- Edit loads the message into the phone composer. The user changes it and queues it again, or cancels.

Non-Goals:

- Any change to how the desktop queues or delivers messages, or to the desktop's queue UI.
- Editing a queued item's attachments on the phone. The phone edits the text; the attachments stay.
- Thumbnails of queued attachments on the phone. The item shows a count.
- More than 8 queued items on the phone (decision 2).

## Decisions

### 1. Protocol version 12

An older desktop drops the session on a frame it cannot decode (spike S3), so the phone sends the new actions only to a desktop of version 12 or higher. An older phone reads a snapshot or change with the new `queue` field without error (spike S2), so the desktop sends `queue` to every phone.

Version 12, not 11: pull request #245 (Phone New project) set `NEW_PROJECT_SINCE_VERSION` 11 and max 11 (spike S4). It merged into `jk` during build, so `jk` has max 11, and this change's modified versions requirement and scenario name `NEW_PROJECT_SINCE_VERSION` 11 too.

`crates/pi-remote-protocol/src/lib.rs`:

- `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 12 }`.
- `pub const QUEUE_SINCE_VERSION: u16 = 12;` with the doc comment "The first protocol version that has the queue actions." Export it like the others.

`crates/pi-remote-protocol/src/envelope.rs`:

```rust
/// One message in the open thread's queue. Needs protocol version 12 to act on it.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct QueuedMessage {
    /// The desktop's id of the queued message.
    pub id: String,
    /// The text the queue shows.
    pub text: String,
    /// How many attachments the message has.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub attachments: u32,
    /// Whether the message can steer the running turn now.
    #[serde(default, skip_serializing_if = "is_false")]
    pub can_steer: bool,
    /// Whether the phone can edit the message's text.
    #[serde(default, skip_serializing_if = "is_false")]
    pub can_edit: bool,
}
```

Add `fn is_zero(value: &u32) -> bool` next to `is_false`, with the same clippy allow.

`StateSnapshot` gets, after `cards`:

```rust
/// The queued messages of the subscribed thread, in queue order.
#[serde(default, skip_serializing_if = "Vec::is_empty")]
pub queue: Vec<QueuedMessage>,
```

`StateChange` gets, after `cards`:

```rust
/// The new queue of the subscribed thread, when it changed; empty once it is empty.
#[serde(default, skip_serializing_if = "Option::is_none")]
pub queue: Option<Vec<QueuedMessage>>,
```

`ThreadAction` gets three variants after `SetThinkingLevel`:

```rust
/// Steer the running turn with a queued message now. Needs protocol version 12.
SteerQueued {
    /// The queued message id.
    message: String,
},
/// Replace the text of a queued message. Needs protocol version 12.
EditQueued {
    /// The queued message id.
    message: String,
    /// The new text.
    text: String,
},
/// Delete a queued message. Needs protocol version 12.
RemoveQueued {
    /// The queued message id.
    message: String,
},
```

JSON: `{"type":"steer_queued","content":{"message":"q1"}}`, `{"type":"edit_queued","content":{"message":"q1","text":"new"}}`, `{"type":"remove_queued","content":{"message":"q1"}}`.

Regenerate the TypeScript and Swift files with the crate's generator. In `README.md`, add "Version 12 adds the open thread's queue and the queue actions." after the version 10 sentence, and keep the range sentence in step with `SUPPORTED_VERSIONS`. Move every test whose numbers follow the supported range up by two (the way the archive change moved them by one): `ending_answers_stop_retrying` in `crates/pi-remote-core/tests/pairing.rs` and the range texts in `crates/pi-remote-core/tests/screen.rs`.

### 2. Desktop: projecting the queue

Move `apps/desktop/src/features/conversation/annotations/annotation-prompt.ts` to `apps/desktop/contracts/annotation-prompt.ts` with `git mv`. Update its 8 importers. Move `queuedPreview` from `queued-composer-messages.tsx` into the moved file as an export, unchanged, and import it in the component.

`apps/desktop/electron/remote/phone-projection.ts`:

```ts
export const QUEUE_TEXT_MAX_BYTES = 2048;
export const QUEUE_MAX_ITEMS = 8;

/** What the phone may do with a queued message, by the desktop composer's rules. */
export function phoneQueueFlags(message: QueuedComposerMessage): {
  readonly canSteer: boolean;
  readonly canEdit: boolean;
} {
  const text = message.text;
  return {
    canSteer: message.mode !== "steer" && !parseShellCommand(text),
    canEdit:
      message.mode === "followUp" &&
      !parseAnnotatedPrompt(text) &&
      !/^[/!]/.test(text.trimStart()) &&
      Buffer.byteLength(text, "utf8") <= QUEUE_TEXT_MAX_BYTES,
  };
}

/** The first QUEUE_MAX_ITEMS queued messages as the phone shows them. */
export function projectQueue(messages: readonly QueuedComposerMessage[]): QueuedMessage[]
```

`projectQueue` maps each of the first `QUEUE_MAX_ITEMS` messages to `{ id, text: trimText(queuedPreview(message), QUEUE_TEXT_MAX_BYTES), attachments: message.attachments.length, can_steer, can_edit }`. It leaves out `attachments` when 0 and each flag when false, as the generated type allows. `parseShellCommand` comes from `@pi-gui/session-driver`, as in the renderer.

Why the flags: Steer follows the desktop's button. Edit follows the desktop's button and adds three phone rules. A steer-mode item is about to reach the model and already shows in the transcript, so changing its text would leave the shown text wrong. The phone cannot send a text that starts with `/` or `!` (existing check), so it cannot put such a text back. A text cut for the phone cannot be edited back without losing its end.

Why the caps: the snapshot must fit `MAX_PLAINTEXT_BYTES` (65519). The list takes up to `LIST_BUDGET_BYTES` (32768). Eight items of at most 2048 bytes of text stay under 17 KB, and `fitPage` fits the transcript into what is left.

`PhoneProjection` gets `readonly queue: readonly QueuedMessage[];`. `snapshotMessages` puts `queue` into `baseWithout` when it is not empty, next to `cards`. `diffProjection` (`phone-view.ts`) sets `change.queue = [...next.queue]` when `!sameJson(previous.queue, next.queue)`, next to `cards`. `PhoneChange` gets the field through the generated `StateChange` type.

`PhoneViewHost` gets `queuedMessages(sessionRef: SessionRef): readonly QueuedComposerMessage[];`. In `refresh`, every `this.push` gets `queue`: `projectQueue(this.host.queuedMessages(open))` on the paths with a found session, and `[]` on the others (no open thread, a thread start). Read the queue synchronously with `cards`, before the transcript promise. Main wires it to `store.getQueuedComposerMessages(sessionRef)`. Add it to the fake host in `apps/desktop/tests/unit/phone-fake-host.ts`, with a settable list per session.

The store already emits after `updateQueuedComposerMessages` and after each queue action, and every emit runs `refresh`, so a queue change reaches the phone with no new hook.

### 3. Desktop: the phone's queue commands

`apps/desktop/electron/ipc/request-validation.ts`, `expectPhoneCommand`: add the three actions to `PhoneCommandInput` and to the switch. `message` must be a non-empty string; `text` must be a string.

`apps/desktop/electron/remote/phone-commands.ts`, `PhoneCommandHost` gets:

```ts
queuedMessages(sessionRef: SessionRef): readonly QueuedComposerMessage[];
steerQueued(sessionRef: SessionRef, messageId: string): Promise<unknown>;
removeQueued(sessionRef: SessionRef, messageId: string): Promise<unknown>;
/** Replaces a queued message's text in place; the desktop composer stays as it is. */
editQueued(sessionRef: SessionRef, messageId: string, text: string): Promise<unknown>;
```

In `handlePhoneCommand`, after the read-only check and before the `set_model` branch:

```ts
if (
  action.type === "steer_queued" ||
  action.type === "edit_queued" ||
  action.type === "remove_queued"
) {
  const queued = host
    .queuedMessages(found.ref)
    .find((message) => message.id === action.content.message);
  if (!queued) return commandResult(id, "The queued message is gone.");
  let change: () => Promise<unknown>;
  if (action.type === "steer_queued") {
    if (!phoneQueueFlags(queued).canSteer) return commandResult(id, "This message cannot steer.");
    change = () => host.steerQueued(found.ref, queued.id);
  } else if (action.type === "remove_queued") {
    change = () => host.removeQueued(found.ref, queued.id);
  } else {
    const text = action.content.text;
    if (!phoneQueueFlags(queued).canEdit)
      return commandResult(id, "This message cannot be edited on the phone.");
    if (text.trim() === "") return commandResult(id, "The message is empty");
    if (/^[/!]/.test(text.trimStart()))
      return commandResult(id, "Commands cannot be sent from the phone");
    change = () => host.editQueued(found.ref, queued.id, text);
  }
  return change().then(
    () => commandResult(id),
    (error: unknown) =>
      commandResult(id, error instanceof Error ? error.message : "The change failed."),
  );
}
```

The answer waits for the change, so the phone's spinner stays until the desktop's queue holds the result.

`apps/desktop/electron/conversation/app-store-composer.ts`: new function and owner method `replaceQueuedMessageText(sessionRef, messageId, text)`:

```ts
async function replaceQueuedMessageText(
  store: ComposerStore,
  sessionRef: SessionRef,
  messageId: string,
  text: string,
): Promise<DesktopAppState> {
  await store.initialize();
  if (!store.sessionFromState(sessionRef)) return store.emit();
  await serializeQueueWrite(store, sessionRef, () => {
    const current = store.getQueuedComposerMessages(sessionRef);
    const existing = current.find((message) => message.id === messageId);
    if (!existing) throw new Error("The queued message is gone.");
    const next = replaceQueuedComposerMessage(current, messageId, {
      ...existing,
      text: text.trim(),
      updatedAt: new Date().toISOString(),
    });
    return store.driver.replaceQueuedMessages(sessionRef, toSessionQueuedMessages(next));
  });
  return store.refreshState({ clearLastError: true, markSelectedSessionViewed: false });
}
```

It runs inside `serializeQueueWrite`, so it cannot race the desktop's own queue writes, and it checks the message again there. It never reads or writes the composer draft, the composer attachments or `QueuedComposerEditState`. Add the method to the owner interface, and `replaceQueuedMessageTextFromPhone` on the store (`app-store.ts`) next to `steerQueuedComposerMessage`.

`apps/desktop/electron/main.ts`, in the phone view host's `commands`:

```ts
queuedMessages: (sessionRef) => store.getQueuedComposerMessages(sessionRef),
steerQueued: (sessionRef, messageId) => store.steerQueuedComposerMessage(sessionRef, messageId),
removeQueued: (sessionRef, messageId) => store.removeQueuedComposerMessage(sessionRef, messageId),
editQueued: (sessionRef, messageId, text) =>
  store.replaceQueuedMessageTextFromPhone(sessionRef, messageId, text),
```

Steer and Delete are the desktop buttons' own store actions, so they behave the same. Delete of a message the desktop is editing restores the desktop's draft, as the desktop's own Delete does.

### 4. Who owns the phone's edit: the phone

The phone's edit is local to the phone. It is not the desktop's `editingQueuedMessageId`.

Why: the desktop's edit state is tied to the desktop composer. Starting it replaces the desktop's draft and attachments, and Cancel puts them back. A shared edit would overwrite what someone typed at the desktop, and Cancel on one device would change the other's composer. The phone's edit changes nothing on the desktop until the user queues the new text. Then `edit_queued` replaces the text in place, and the desktop's queue shows it at once.

Cost: when the desktop and the phone edit the same message at once, the last one to queue wins. The desktop has the same rule between its own edit and a queue change.

### 5. Core: the queue and the edit

`crates/pi-remote-core/src/mirror.rs`: `Mirror` gets `pub queue: Vec<QueuedMessage>`. `open_thread` clears it. `apply_snapshot` sets it from `snapshot.queue`. `apply_change` sets it from `change.queue` only when `open_snapshot_seen`, like `cards`.

New module `crates/pi-remote-core/src/queue.rs`:

```rust
/// The phone's own edit of a queued message.
pub(crate) struct QueuedEdit {
    pub thread: String,
    pub message: String,
    /// The draft the composer had when the edit started.
    pub restore: String,
}
```

`Model` gets `queued_edit: Option<QueuedEdit>` and `composer_fill: Option<ComposerFillView>`, plus a `fill_counter: u32`.

`Model::can_change_queue(&self) -> bool`: true when the open thread's summary has no `task_lead`, `workflow_thread` or `workflow_archived`, no command of the open thread is pending (`commands.iter().any(|c| Some(&c.open) == self.mirror.open.as_ref())` is false), and either `self.state == ConnectionView::Demo` or `self.state == ConnectionView::Online && !self.stale() && self.session_version() >= Some(QUEUE_SINCE_VERSION)`.

Events in `effects.rs`, next to `Queue`:

```rust
/// The user tapped Steer on a queued message.
SteerQueued { message: String },
/// The user tapped Delete on a queued message.
RemoveQueued { message: String },
/// The user tapped Edit on a queued message; `draft` is the composer's text now.
EditQueued { message: String, draft: String },
/// The user cancelled the edit of a queued message.
CancelQueuedEdit,
```

Each field gets a doc comment.

- `SteerQueued`: when `can_change_queue()` and the item is in `mirror.queue` with `can_steer`, `send_command(open, None, ThreadAction::SteerQueued { message })`. Else nothing.
- `RemoveQueued`: when `can_change_queue()` and the item is in `mirror.queue`, send `RemoveQueued`. Else nothing.
- `EditQueued`: when `can_change_queue()` and the item is in `mirror.queue` with `can_edit`: set `queued_edit = Some(QueuedEdit { thread: open, message, restore: draft })` and fill the composer with the item's text (`fill(text)`: raise `fill_counter`, set `composer_fill = Some(ComposerFillView { id: fill_counter, text })`). Sends nothing.
- `CancelQueuedEdit`: when an edit is open, take it and `fill(restore)`. Sends nothing.
- `Queue { text }` while `queued_edit` is set for the open thread: when `can_change_queue()` and the text is not blank, `send_command(open, None, ThreadAction::EditQueued { message, text })` and clear `queued_edit`. It does not fill the composer; the shell already cleared its field. Attachments in the composer are not sent and stay.
- After each snapshot and change (in `handle_message`, after the mirror applies it), and in `open_thread`: end the edit with no fill when its thread is not the open thread, or its message is no longer in `mirror.queue` with `can_edit`. The composer keeps its text, as on the desktop.

`ThreadView` gets:

```rust
/// The open thread's queued messages, in queue order.
pub queue: Vec<QueuedItemView>,
```

```rust
/// A queued message under the composer.
pub struct QueuedItemView {
    pub id: String,
    pub text: String,
    pub attachments: u32,
    pub can_steer: bool,
    pub can_edit: bool,
    pub can_delete: bool,
    /// Whether this message is being edited on the phone.
    pub editing: bool,
}
```

`can_steer` is the item's flag and `can_change_queue()`. `can_edit` is the item's flag and `can_change_queue()` and no edit open. `can_delete` is `can_change_queue()`.

`ComposerView` gets:

```rust
/// Whether the composer edits a queued message.
pub editing: bool,
/// Text the shell puts into the composer field when `id` changes.
pub fill: Option<ComposerFillView>,
```

```rust
pub struct ComposerFillView {
    /// Raised for each fill.
    pub id: u32,
    /// The text.
    pub text: String,
}
```

While editing, `can_send` and `can_steer` are false, and `can_queue` is `can_change_queue()`. Otherwise the flags stay as today.

### 6. Demo

`crates/pi-remote-core/src/demo.rs`:

- The demo's per-thread `queued: Vec<String>` becomes `queued: Vec<DemoQueued>` with `id: String`, `text: String` and `can_edit: bool`. A new `next_queued: u32` on `DemoHost` makes ids `dq<n>`. `ThreadAction::Queue` pushes `can_edit: true`. Delivery at the end of a stream uses `text`.
- New thread `demo-19`, project `demo-website`, title "Refactor the router", status Running, after `demo-18`. Its history is `history(4)` plus a streaming reply whose words are `words()` repeated 20 times, so its run lasts minutes. Its queue starts with `{ id: "dq-a", text: "Then update the changelog", can_edit: true }` and `{ id: "dq-b", text: "Fix this line - 1 annotation", can_edit: false }`, so the phone shows items it did not queue.
- The snapshot and every change for the open thread carry `queue`: each item maps to `QueuedMessage { id, text, attachments: 0, can_steer: true, can_edit }`. A change sets `queue` when the open thread's queue changed.
- `SteerQueued`: remove the item and push a user entry with its text, as `Steer` does. `RemoveQueued`: remove the item. `EditQueued`: replace the item's text. An unknown id answers "The queued message is gone.". Each answers `command_result` ok, then a change.

### 7. iOS

New `apps/ios/Pi/Views/QueuedMessages.swift`: `struct QueuedMessages: View` with `core`, `items: [QueuedItemView]`, `editing: Bool` and `draft: Binding<String>`. It draws, above the composer:

- When `editing`: a row "Editing queued message" (`accessibilityIdentifier("queued-editing")`) with a "Cancel" button (`"queued-edit-cancel"`) that sends `.cancelQueuedEdit`.
- One row per item (`"queued-\(item.id)"`): the text (`"queued-\(item.id)-text"`, two lines at most), "N attachments" when `attachments > 0`, and buttons Steer (`"queued-\(item.id)-steer"`, only when `canSteer`), Edit (`"queued-\(item.id)-edit"`, only when `canEdit`, sends `.editQueued(message: item.id, draft: draft.wrappedValue)`) and Delete (`"queued-\(item.id)-delete"`, only when `canDelete`). Buttons use `.minTouchTarget()`.

`ThreadScreen.swift` puts `QueuedMessages` right above `ComposerBar` when `thread.queue` is not empty or the composer is editing, and only when the thread is not read-only. The composer text moves from `ComposerBar`'s `@State` to `ThreadScreen`'s `@State` and is passed to `ComposerBar` as a `Binding<String>`, so both views read the same draft.

`ComposerBar.swift`:

- `.onChange(of: composer.fill?.id) { _, _ in if let fill = composer.fill { text = fill.text } }`.
- `primaryAction`: first `if composer.editing { return .queue(enabled: composer.canQueue && hasInput) }`. New case `queue(enabled: Bool)` draws the primary button with title "Queue" and id `"queue"`, and sends `submit(.queue(text: text))`. The separate Queue button shows only for `.steer(queue: true)`, as today.

New UI test file `apps/ios/PiUITests/DemoTests+Queue.swift` with `testQueuedMessagesShowAndActLikeTheDesktop` (see tasks).

## Spikes

- S1, the phone's Queue reaches the desktop queue: read `handlePhoneCommand` (`queue` -> `deliverAs` "followUp"), `submitComposer` (`keepsComposer` is true for `sentFrom`, so `editingState` is undefined and the draft is untouched) and `queueForRunningTurn` (appends and calls `driver.replaceQueuedMessages`). Ran `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts`: 9 passed, among them "a phone message with attachments takes the window's path", which asserts that a phone `queue` to a running thread reaches `replaceQueuedMessages` with `"sentFrom":"phone"`.
- S2, older phones: scratch crate `/tmp/spike-phone-queue` on the current `pi-remote-protocol`. `serde_json::from_str::<Message>` of a `state_snapshot` and a `state_change` with an extra `queue` field both returned `Ok`. The envelope has no `deny_unknown_fields`. So the desktop needs no version check to send `queue`.
- S3, older desktops: the same crate. A `command` with `{"type":"remove_queued",...}` returned an error. The bridge drops the session on any decode error (archive change, spike S2). So the phone must gate the actions on version 12.
- S4, version numbers in flight: `origin/jk` has max 10 (`BACKLOG_SINCE_VERSION` 10). Every `origin/pi/*` branch was checked; only `origin/pi/task-347-4-phone-n-34788b` (open draft pull request #245) goes higher, with `NEW_PROJECT_SINCE_VERSION` 11 and max 11. So this change takes 12. Rechecked during build: #245 has merged, and `jk` has max 11 with `NEW_PROJECT_SINCE_VERSION` 11.
- S5, the snapshot size: `snapshotMessages` keeps the list under `LIST_BUDGET_BYTES` and fits the transcript with `fitPage` against `MAX_PLAINTEXT_BYTES`, after `cards` are in the base. So a bounded queue in the base is safe; an unbounded one is not.
- S6, the boundary: `scripts/check-host-boundary.test.mjs` fails when main imports from `apps/desktop/src`. `annotation-prompt.ts` imports nothing, so it can move to `contracts`.
- S7, the demo's run length: the demo ticks every 400 ms and streams 3 words per tick (`WORDS_PER_TICK`). `demo-1`'s reply ends about 11 s after the demo starts, too soon for a UI test that types. 20 copies of `words()` give about 560 ticks, near 4 minutes.
- S8, the checks fail when no test matches: `playwright test ... -g "no such test name"` exited 1. `ios.mjs test` fails with "xcodebuild ran no test." and `check-cargo-test.mjs` fails when no test of that name ran.

## Review bar

The scenario checks prove:

- The protocol: the JSON of the three actions and of `queue` in a snapshot and a change, the range 1 to 12 and `QUEUE_SINCE_VERSION` 12.
- The desktop, in unit tests: the preview, flags and caps of projected items; that the phone view sends the open thread's queue in the snapshot and sends a change when it changes; that the three commands run the desktop's actions on a real conversation owner with a fake driver, refuse a gone message, a command text and an item that cannot be edited, and leave the desktop composer and its edit state alone.
- The core, with the fake shell and fake desktop: the queue from snapshots and changes, the action gate (version, stale, read-only, pending), the commands sent, the edit's fill, re-queue, cancel and its end when the item leaves.
- iOS, on the simulator in the demo: the list, Steer, Delete, Edit with re-queue, Cancel with the draft restored, and Edit hidden for an item that cannot be edited.

They leave out (accepted risk):

- The real Electron app, a live relay and a real phone. No check runs main's wiring in `main.ts` or a real store emit; the unit tests drive `PhoneView` and `handlePhoneCommand` with fake hosts.
- The real pi delivery of a queued message at turn end. The desktop's existing tests cover it; this change only reads the queue.
- How the queue list looks, and screenshots.
- The other UI tests that read the demo's thread list are not run as scenario checks; tasks run the ones that might see `demo-19`.

## Risks / Trade-offs

- An item edited on the desktop and the phone at once: the last queue wins (decision 4).
- More than 8 queued items: the phone shows the first 8 only.
- A refused Steer on the desktop's side (a driver error) shows on the desktop thread, and the phone gets ok. This is the desktop action's existing behaviour.
- Another change that takes version 12 first would force a renumber; task 0.1 says how.
