## Context

The phone starts threads since TASK-360.11 (archived change `2026-12-18-phone-start-new-thread`). The phone composer sends attachments since TASK-360.34. This change brings both together and adds the model and thinking pickers.

Today:

- `handlePhoneStart` (`apps/desktop/electron/remote/phone-start.ts`) checks a `start_thread` and builds the input with `newThreadStartInput`. It always passes `attachments: []` and the values of `newThreadDefaults(runtime)`.
- `PhoneUploads` (`apps/desktop/electron/remote/phone-uploads.ts`) ties every upload to a command id and a thread. `start()` refuses an upload with no thread ("Invalid upload") and checks that the thread exists. `take(command, thread, ids)` gives the held uploads of that command and thread, links files into `remote-uploads/<thread folder>/`, and drops the command's other uploads. A new `upload_start` for another command drops the held uploads of earlier commands.
- The desktop New thread picker lists `buildModelOptions(runtime)` (`apps/desktop/src/features/conversation/composer-commands.ts`): available models whose scope is not off, sorted by provider rank and then label. The thinking picker lists `THINKING_OPTIONS` (same file): low, medium, high, xhigh, max. A touched picker adds `pickerFlags` (`apps/desktop/src/features/threads/picker-flags.ts`). All three are renderer files, and main code does not import from `src/`.
- The runtime is per workspace: `getEffectiveModelRuntime(state, workspace)`. So the model list is per project.
- The phone core (`crates/pi-remote-core/src/uploads.rs`) keeps the composer's drafts and one `Outgoing` send. Upload ids are `<command>-<index>`. The demo reports session version 2, so attaching is off in the demo.

## Goals / Non-Goals

**Goals:** the confirmed understanding: attachments, a model picker and a thinking picker on the phone New thread sheet, checked by the desktop like its New thread screen, and defaults when nothing is picked.

**Non-Goals:**

- Extension flag pickers on the phone.
- Changing the model or thinking level of an existing phone thread. The thread screen chips stay read-only.
- Any change to the desktop New thread screen, apart from importing the moved code.
- Removing phone files when a start fails after its uploads were taken (for example "git worktree add failed"). The files stay under `remote-uploads/new-thread/`. The composer path has the same gap.
- A model list that refreshes while the sheet is open. The desktop checks the pick at start and refuses a stale one.
- Per-model thinking levels. The desktop picker shows the same five levels for every model, so the phone does too.

## Decisions

### 1. Protocol version 6

Version 5 is taken: the change `phone-project-header-actions` (pull request #215, merged into `jk` first) added project header actions, script lists and run output with `PROJECT_ACTIONS_SINCE_VERSION = 5`. This change takes the next number.

`crates/pi-remote-protocol/src/lib.rs`: `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 6 }`. Add `pub const NEW_THREAD_OPTIONS_SINCE_VERSION: u16 = 6;` with the doc line "The first protocol version that has New thread options, start picks and start uploads." Export the new types.

`src/envelope.rs`:

```rust
/// A model, named by its provider and id.
pub struct ModelRef { pub provider: String, pub model: String }

/// A model the New thread picker offers.
pub struct ModelChoice { pub provider: String, pub model: String, pub label: String }
```

Both get `#[typeshare]` and `#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]`.

New `Message` variants, after `StartThread`:

```rust
/// Asks for a project's New thread options. Needs protocol version 6.
NewThreadOptionsRequest { project: String },
/// A project's New thread options. Needs protocol version 6.
NewThreadOptions {
    project: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] models: Vec<ModelChoice>,
    #[serde(default, skip_serializing_if = "Option::is_none")] default_model: Option<ModelRef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] thinking_levels: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] default_thinking_level: Option<String>,
},
```

`StartThread` gets, after `text`: `model: Option<ModelRef>`, `thinking_level: Option<String>` and `attachments: Vec<String>`, each with `#[serde(default, skip_serializing_if = ...)]` and the doc note "Needs protocol version 6."

`UploadStart.thread` becomes `Option<String>` with `#[serde(default, skip_serializing_if = "Option::is_none")]` and the doc "The thread the attachment is for; none for the attachments of a `start_thread`, whose id is the command." `Subscribe.thread` is already an optional field in an enum variant, so typeshare generates `thread?: string` in TypeScript and `thread: String?` in Swift.

The five documented JSON strings, in this order:

```json
{"type":"new_thread_options_request","content":{"project":"p"}}
{"type":"new_thread_options","content":{"project":"p","models":[{"provider":"anthropic","model":"claude-x","label":"Claude X"}],"default_model":{"provider":"anthropic","model":"claude-x"},"thinking_levels":["low","high"],"default_thinking_level":"high"}}
{"type":"new_thread_options","content":{"project":"p"}}
{"type":"start_thread","content":{"id":"c1","project":"p","environment":"local","kind":"spec","text":"","model":{"provider":"anthropic","model":"claude-x"},"thinking_level":"low","attachments":["c1-0","c1-1"]}}
{"type":"upload_start","content":{"upload":"c1-0","command":"c1","kind":"image","name":"a.png","size":3}}
```

The test `new_thread_options_and_start_uploads_have_the_documented_json` goes in `tests/new_thread.rs`. Update `tests/versions.rs` to the modified scenario. Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Add the two new message names to `README.md` (the `readme` test lists the names it checks; add them to its list too).

Compatibility: a version 5 or older phone never sends the new fields. A version 6 phone sends them only when the session is version 6 or higher. A version 5 or older desktop never gets them.

### 1a. What `jk` added since this change was first built

Read on `origin/jk` (2026-12-22). None of it changes a scenario of this change except the version numbers:

- Version 5, project header actions (`phone-project-header-actions`): new messages and `Project` fields, and `PROJECT_ACTIONS_SINCE_VERSION = 5`. This change's messages and fields do not overlap them.
- `Event::OpenNewThread { project }` and `NewThreadView.project` ("+" opens the sheet with its project chosen). The sheet starts on `newThread.project ?? newThread.projects.first?.id`. This change's `NewThreadProject` event still comes from the sheet on appear and on every project change, so the first one names that project. jk keeps its field in `self.header.new_thread_project`; this change's `Model.new_thread_project` (the project whose options are shown) is a separate field and stays.
- Instant start (TASK-281.24): main registers a phone start and answers before setup runs, then sends the first message with `input.attachments` when setup ends (`app-store-worktree.ts`). `PhoneStartHost.startThread(input): Promise<SessionRef>` keeps its shape, so decision 3 holds. `commandResult` now takes `{ thread }` as its third argument.

### 2. The shared picker lists and the options answer

New file `apps/desktop/contracts/model-options.ts`, pure, type-only imports:

- `export interface PickerModel { readonly providerId: string; readonly modelId: string; readonly label: string }`.
- `export function pickerModels(runtime: RuntimeSnapshot | undefined): readonly PickerModel[]`: the body of today's `buildModelOptions` filter and sort, with `providerRank` and `providerRankForId` moved here. `label` is today's label (provider name, the separator, model label).
- `export const THINKING_OPTIONS`, moved from `composer-commands.ts` unchanged, typed `readonly { readonly value: string; readonly label: string; readonly description: string }[]`.

`buildModelOptions` in `composer-commands.ts` becomes a map over `pickerModels` (`value` and `description` are `modelId`). The contract also exports `providerRank`, and `compareProviders` in `composer-commands.ts` imports it from there. Update the importers of `THINKING_OPTIONS` (`model-selector.tsx`, `use-slash-menu.tsx`) to the contract. Move `pickerFlags` into `apps/desktop/contracts/new-thread.ts` and delete `src/features/threads/picker-flags.ts`; update its importers.

New function in `phone-start.ts`:

```ts
export function newThreadOptionsMessage(raw: unknown, state: DesktopAppState): Message | undefined;
```

- `project` must be a non-empty string naming a folder of `buildThreadSidebarModel(state).folders`, else `undefined`.
- `runtime = getEffectiveModelRuntime(state, folder)`, `defaults = newThreadDefaults(runtime)`.
- `models`: `pickerModels(runtime)` as `{ provider: providerId, model: modelId, label: cutChars(label, 120) }`.
- `default_model`: `{ provider, model }` when `defaults.provider` and `defaults.modelId` are both set.
- `thinking_levels`: `THINKING_OPTIONS.map((option) => option.value)`. `default_thinking_level`: `defaults.thinkingLevel`.
- While `messageBytes(message) > MAX_PLAINTEXT_BYTES`, drop the last model.

`PhoneView.receive` handles `new_thread_options_request`: it sends the result when there is one.

### 3. Phone start with attachments and picks

`request-validation.ts`: `expectPhoneStartThread` also reads `model` (undefined, or a record with non-empty strings `provider` and `model`, else a `TypeError`), `thinking_level` (undefined or a string) and `attachments` with `expectPhoneAttachmentIds`. `PhoneStartInput` is the generated type, so it gets the fields from the regenerated bindings.

`PhoneUploads`:

- `Receiving.thread` and `Held.thread` become `string | undefined`.
- `start()`: a missing `thread` is allowed. A present `thread` must be a non-empty string, then the thread checks run as today. With no thread, the thread checks are skipped. The project is checked at start.
- `take(command, thread, ids)` keeps its signature and calls a private `takeInto(command, thread, ids, folder)` with `path.join(root, threadFolderName(thread))`.
- New `takeForStart(command: string, project: string, ids: readonly string[]): Promise<TakeResult>` calls `takeInto(command, undefined, ids, path.join(root, "new-thread", threadFolderName(project)))`. A held entry matches only when its `thread` is `undefined`.
- `dropHeld(command)` becomes public as `drop(command: string): void`.

`PhoneStartHost` gets `takeAttachments(command: string, project: string, ids: readonly string[]): Promise<TakeResult>` and `dropAttachments(command: string): void`. `PhoneView` fills both from its `PhoneUploads`, as it does for commands. `PhoneViewHost.start` becomes `Omit<PhoneStartHost, "takeAttachments" | "dropAttachments">`.

`handlePhoneStart` checks in this order. The first failure answers `ok` false with the text below, and every failure after the shape check also calls `dropAttachments(id)`:

1. Shape (validator), as today.
2. Unknown project: "Unknown project".
3. `text.trim() === ""` and no attachments: "The message is empty".
4. Text starting with `/` or `!`, worktree without git, Plan not offered: as today.
5. `model` set and not in `pickerModels(runtime)` (same `providerId` and `modelId`): "This model is not enabled on the desktop."
6. `thinking_level` set and not a value of `THINKING_OPTIONS`: "Unknown thinking level."
7. Attachments: `takeAttachments(id, folder.id, attachments)` when the list is not empty; an `error` answers with that error ("An attachment is missing. Send again." or "An attachment could not be saved.").

Then the input is:

```ts
newThreadStartInput({
  rootWorkspaceId: folder.id,
  environment,
  prompt: text,
  attachments: taken,
  provider: start.model?.provider ?? defaults.provider,
  modelId: start.model?.model ?? defaults.modelId,
  thinkingLevel: start.thinking_level ?? defaults.thinkingLevel,
  flags: {
    ...(state.extensionFlagsByWorkspace[folder.id] ?? {}),
    ...pickerFlags({ modelId: start.model?.model, thinkingLevel: start.thinking_level }),
  },
  plan: start.kind === "plan",
});
```

The handler becomes `async` for step 7. Its result stays `Message | Promise<Message> | undefined`.

The test fixture for the options scenario names the models so that `pickerModels` puts "claude-b" before "claude-x" (for example the labels "Claude B" and "Claude X" under one provider).

### 4. Phone core

`effects.rs`, new events:

- `NewThreadProject { project: String }`: the sheet's chosen project.
- `AttachToNewThread { kind: AttachKind, name: String, bytes: Vec<u8> }`.
- `RemoveNewThreadAttachment { id: u32 }`.
- `StartThread` gets `provider: Option<String>`, `model: Option<String>` and `thinking_level: Option<String>`.

`view.rs`, `NewThreadView` gets:

- `can_attach: bool`: online, fresh and version 6 or higher. False in the demo (the demo has no uploads).
- `attachments: Vec<ComposerAttachmentView>` and `upload: Option<UploadView>`.
- `models: Vec<NewThreadModelView>` with `NewThreadModelView { provider: String, model: String, label: String, default: bool }`.
- `thinking_levels: Vec<String>` and `default_thinking_level: Option<String>`.

`Model` keeps `new_thread_project: Option<String>` and `new_thread_options: Option<(String, NewThreadOptions fields)>`. On `NewThreadProject` the core stores the project, clears the stored options, and sends `new_thread_options_request` when `self.demo.is_some()` or the session version is at least `NEW_THREAD_OPTIONS_SINCE_VERSION`. It stores a `new_thread_options` answer only when its project is the chosen one. The view shows the stored options. `default` is true for the model equal to `default_model`.

`uploads.rs`:

- `Uploads` gets `new_thread_drafts: Vec<Draft>`. Ids come from the same `next_id`. `AttachToNewThread` checks `can_attach` of the New thread part and the 25 MB limit, like `attach`, and sets `start_error` for a too-large file.
- `Outgoing` replaces `thread: String` and `action: ThreadAction` with `target: Target`:

```rust
enum Target {
    Thread { thread: String, action: ThreadAction },
    Start { message: Message },
}
```

`Target::Start` holds the `StartThread` message without attachments. `upload_start` has `thread: None` for it. `finish_upload` sends the message with the upload ids for `Target::Start`, and the existing command dispatch for `Target::Thread`. `sending_from` matches only `Target::Thread`.

- `abort_upload` gives the drafts of a `Target::Start` back to `new_thread_drafts`, sets `start_error` to the message and clears `starting`.

`app.rs` `start_thread`:

- It adds `model: Some(ModelRef)` when `provider` and `model` are both set, and `thinking_level`, only when the session version is at least 5 or in the demo.
- With no `new_thread_drafts` it sends the message at once, as today. With drafts it needs `can_attach` and no running upload, else it does nothing. Then it takes the drafts, sets `starting` to the id, and starts the upload with `Target::Start`, using the same `command_counter`.
- Blank text is allowed when there are drafts.
- `NewThreadView.pending` stays `self.starting.is_some()`. `upload` comes from the outgoing upload when its target is `Start`.
- A successful start clears `new_thread_drafts`.

The connection loss path (`connection.rs`) already calls `abort_upload(NOT_SENT)` before it clears `starting`. Keep that order, so the lost upload shows "Not sent: the connection was lost." and not "Not confirmed".

Demo (`demo.rs`): it answers `new_thread_options_request` for each of its projects with the models `claude-bridge` / `claude-opus-5-5` "Claude Opus 5.5" (default) and `claude-bridge` / `claude-sonnet-5-5` "Claude Sonnet 5.5", the five thinking levels and the default "medium". A demo start sets the new summary's `model` to `<provider>:<model>` of the pick, else "claude-bridge:claude-opus-5-5", and `thinking_level` to the pick, else "medium".

### 5. iOS sheet

`NewThreadSheet.swift`:

- On appear and on every project change it sends `.newThreadProject(project:)`.
- Below the field, a row with `AttachMenu` and the attachment chips. `AttachMenu` gets `identifier: String` and `onPick: (PickedAttachment) -> Void` instead of `thread`; the composer passes `"composer-attach"` and its `.attach(thread:...)`, the sheet passes `"new-thread-attach"` and `.attachToNewThread(...)`. `ComposerAttachments` gets `onRemove: (UInt32) -> Void`; the sheet passes `.removeNewThreadAttachment(id:)`. Identifiers of chips stay `attachment-<id>` and `attachment-remove-<id>`.
- When `models` is not empty, a `Menu` with identifier `new-thread-model`: first "Default (<default label>)" (or "Default" when no model is marked), then each label. Its label is the chosen row's text. When `thinkingLevels` is not empty, a `Menu` `new-thread-thinking` the same way, with "Default (<level>)" and each level. Both reset to Default when the project changes.
- The upload progress line reads like the composer's ("Uploading 1 of 2 - 47%") with identifier `new-thread-upload`.
- `canSend` allows blank text when there is an attachment.
- Send passes `provider` and `model` of the picked row, or none for Default, and the picked level, or none.
- DEBUG seam, as in `ThreadScreen.swift`: when `PI_TEST_NEW_THREAD` contains "attachments", the sheet's view has `canAttach = true` and the two attachments `photo.jpg` (image, id 1) and `notes.txt` (file, id 2, 2048 bytes).

`CoreShell.swift` needs nothing new beyond the generated event cases.

The UI test `testNewThreadAttachmentsModelAndThinking` goes in `apps/ios/PiUITests/DemoTests+NewThread.swift`.

## Spikes and checks

- Upload binding (read): `PhoneUploads.start` refuses a missing thread today, `take` matches command and thread, and an `upload_start` for another command drops older held uploads (`phone-uploads.ts`). So a start's uploads need a no-thread binding, and a refused start must drop its own uploads. Decision 3 does both.
- Optional enum-variant field in typeshare (read): `Message::Subscribe { thread: Option<String> }` already generates in both bindings, so `UploadStart.thread: Option<String>` generates too.
- Main cannot import renderer code (read): no file in `apps/desktop/electron` imports from `src/`. So the picker lists move to `contracts/` (decision 2).
- The desktop New thread screen starts with attachments and blank text (`use-new-thread-controller.tsx`, `startThread`: `!prompt.trim() && attachments.length === 0` returns). Decision 3 matches it.
- `launchThread` (`app-store-worktree.ts`) sends `input.attachments` with the first message. So taken attachments reach the first message with no change there.
- Ran `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_sends_the_choices_and_opens_the_new_thread` in this worktree: "ok". The cargo command form works.
- Ran `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts` in the primary checkout: 3 passed. This worktree has no `node_modules`; the implementer runs `pnpm install` first.
- iOS: Xcode 27.0 and iPhone 17 simulators are installed, and the existing focused test command form `node apps/ios/scripts/ios.mjs test --only ...` is used by the current `ios-app` spec. Ran `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetAndProjectIcons` in this worktree: the first, cold run (about 10 minutes with the Rust build) failed with "Lost connection to the application"; the second run passed in 36 seconds. So the focused iOS UI test runs headless here, and a cold first run can flake once.

- Applied the deltas on top of `jk`'s main specs in a throwaway copy (`git archive origin/jk openspec`, then `openspec archive phone-new-thread-attachments-models --yes`): 6 requirements added and 1 modified, with no error. The synced protocol spec says versions 1 to 6 and keeps jk's version 5 requirement.

## Review bar

The checks prove:

- The protocol JSON of every new message and field, and that older JSON is unchanged.
- The desktop options answer: the models and levels match the desktop picker functions, the size cap, and no answer for a bad request.
- The desktop start: the exact start input with attachments, picks, defaults and picker flags, files saved under `new-thread/<project>`, and each refusal with its text, with no start and no file left.
- The core: the options request per project, the separate drafts, the upload order and ids with no thread, the `start_thread` with picks and ids, refused and lost uploads, and the behaviour below version 6.
- The iOS sheet: the attach button, chips, Send with no text, both pickers with their defaults, and that the picks reach a demo thread.

They leave out (accepted risk):

- The real photo and file pickers on iOS. The attachment chips are shown through the DEBUG seam, as for the composer.
- A real phone-to-desktop run over the relay, and the first message's attachments in a real pi session. The desktop unit test checks the start input, and `launchThread` already sends attachments.
- Layout and look of the new sheet controls.
- The renderer New thread picker after the move to `contracts/`; only typecheck and lint cover it.
