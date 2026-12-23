## Context

- The side panel is the workbench in `apps/desktop/src/features/workbench/`. Its layout is a `TaskWorkbenchTemplate` (`apps/desktop/contracts/workbench.ts`): `tools`, `selection`, `visibility`. TASK-244.3 added a pinned Workflow tab: `withWorkflowTab` and `effectiveWorkbenchView` in `workbench-state.ts` add it at render time, `use-workbench.ts` calls `effectiveWorkbenchView` (it needs no change, since that function now adds Intent), and `App.tsx` draws `WorkflowPane` for `activeTool.kind === "workflow"`.
- The lifecycle plugin writes the confirmed understanding to `understanding` in `<worktree>/.pi-gui/bundled-plugins/lifecycle/state.json` (`plugins/lifecycle/src/state.ts`, `readState(root)`). Main already imports `readState` (`electron/workflows/app-store-workflows.ts`). The renderer cannot read files.
- In `set_stage`, the plugin writes the state and then calls `nameLead`, which sets the lead's title from the new state (`[Discuss] …` becomes `[Design] …`). So a confirmed understanding always comes with a title change of the lead in `DesktopAppState`.
- The lead and its workers share one task worktree. `taskLeadOf(state, ref)` (`contracts/task-threads.ts`) gives the lead of any task thread.
- `DesktopAppStore.getThreadTranscript(ref)` gives a thread's cached transcript without selecting it. The phone view already uses it.
- The phone gets data from `PhoneView` (`electron/remote/phone-view.ts`): every store change runs `refresh()`, which builds a `PhoneProjection`, and `diffProjection` sends only what changed. `limits` is the precedent for an optional field in `StateSnapshot` and `StateChange` that needs no new protocol version.
- The core renders markdown to `BlockView`s (`markdown::render`), Mermaid fences become `BlockView::Diagram`, and `images.rs::diagram_source` finds a diagram's source by its key, today only in replies and question sections. iOS draws blocks with `BlocksView` and diagrams with `DiagramView`.

## Goals / Non-Goals

**Goals:** an Intent tab first in every desktop thread; one main function that computes the intent; the same intent on the phone in a sheet, live, with diagrams.

**Non-Goals:** model-written intents (dropped by the user); editing the intent; other tabs on the phone; changes to the lifecycle plugin.

## Spikes and assumptions

- **Understanding readable in main, not the renderer.** Checked: `readState` is a plain sync file read used by main today; the renderer has no file access. So main computes the intent and the renderer asks over IPC.
- **Live update trigger.** Checked in `plugins/lifecycle/extensions/lifecycle.ts`: `nameLead(place)` runs after `writeState` at the end of `set_stage`, so the lead's title changes after the understanding is on disk. The renderer refetches when the lead's title or `updatedAt` changes. The phone view refreshes on every store change.
- **A real confirm in e2e.** Checked: `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` scripts a model that calls `set_stage`, and the real lifecycle plugin shows the card. The new e2e does the same with `stage: "design"` and an `understanding`. The project has no backlog, so no backlog offer card shows first.
- **An empty thread.** Checked in pi's `SessionManager`: a session file is written once it has a user or an assistant message. So a seeded session with only an assistant message is a real thread with no user message.
- **Protocol.** Checked: decoders ignore unknown fields and `limits` was added the same way, so `intent` needs no version bump. Adding a field to `StateSnapshot`/`StateChange` breaks every struct literal; there are 9 (demo, crate tests, `pi-remote-node/tests/bridge.rs`).
- **Diagrams on the phone.** Checked: the core draws any `BlockView::Diagram` whose key `diagram_source` can find. The intent's blocks must be added to that search.
- **iOS UI tests here.** Checked: `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow` passed in this worktree ("TEST EXECUTE SUCCEEDED", exit 0). The first run builds the Rust core for the simulator and takes about 25 minutes on a loaded machine; later runs reuse the build.

## Decisions

### 1. Intent model and one computing function

`apps/desktop/contracts/thread-intent.ts` (pure, shared by main, renderer and tests). The desktop type is `IntentOfThread`, because a repo test forbids reusing a generated protocol type name (`ThreadIntent`):

```ts
export type IntentOfThread =
  | { readonly kind: "understanding"; readonly text: string }
  | { readonly kind: "unconfirmed"; readonly text: string }
  | { readonly kind: "message"; readonly text: string }
  | { readonly kind: "empty" };

export const INTENT_NOT_CONFIRMED = "Not confirmed yet.";
export const INTENT_EMPTY = "No intent yet. It shows the first message once there is one.";

/** inTask: the thread's lead has a lifecycle task state. firstMessage: the lead's (in a task) or the thread's own first user message. */
export function threadIntentOf(input: {
  readonly inTask: boolean;
  readonly understanding?: string;
  readonly firstMessage?: string;
}): IntentOfThread;
```

Rules: trim both texts. `inTask` and a non-empty understanding gives `understanding`. Else a non-empty first message gives `unconfirmed` in a task and `message` outside. Else `empty`.

`apps/desktop/electron/workbench/thread-intent.ts`:

```ts
export interface ThreadIntentIo {
  transcript(ref: SessionRef): Promise<readonly TranscriptMessage[] | undefined>;
  /** undefined when the folder has no lifecycle task state. */
  taskState(workspacePath: string): { readonly understanding?: string } | undefined;
}
export async function readThreadIntent(state: DesktopAppState, ref: SessionRef, io: ThreadIntentIo): Promise<IntentOfThread>;
```

- `lead = taskLeadOf(state, ref)`. When there is a lead, `task = io.taskState(<lead's workspace path>)`, and the source thread is the lead. Otherwise there is no task and the source is `ref`.
- `firstMessage` is the `text` of the first transcript item with `kind: "message"` and `role: "user"` of the source thread.
- Main wires `io` as `{ transcript: (r) => store.getThreadTranscript(r), taskState: (path) => readState(path) }`.
- Lead and workers use the lead's state and the lead's first message, so they get identical intents.

### 2. IPC

- `desktopIpc.getThreadIntent = "pi-gui:get-thread-intent"`, `PiDesktopApi.getThreadIntent(target: SessionRef): Promise<IntentOfThread>`.
- Preload like `getTaskWorkbenchTemplate`.
- `main.ts` builds one owner next to the other hosts: `const threadIntents = { read: (ref: SessionRef) => readThreadIntent(store.snapshot(), ref, { transcript: (r) => store.getThreadTranscript(r), taskState: (path) => readState(path) }) }`. `store.snapshot()` (`DesktopAppStore.snapshot`, `app-store.ts`) is the sync state the phone view already uses.
- `RegisterDesktopIpcOptions["owners"]` gains `threadIntent: { read(ref: SessionRef): Promise<IntentOfThread> }`; `main.ts` passes `threadIntent: threadIntents` in the `registerDesktopIpc({ owners: … })` call. `register-desktop-ipc.ts`: `handleMainFrame(desktopIpc.getThreadIntent, expectSessionTarget, (target) => owners.threadIntent.read(target))`.
- The `PhoneView` host in `main.ts` gets `threadIntent: (ref) => threadIntents.read(ref)` (Decision 5).
- An unknown thread gives `{ kind: "empty" }`.

### 3. Pinned tabs in the workbench

`contracts/workbench.ts`:

- `ToolRef` gains `{ readonly kind: "intent" }`. `toolRefId` gives `"intent"`.
- `decodeTaskWorkbenchTemplate` accepts `intent` like `workflow`. The length check becomes `MAX_WORKBENCH_TOOLS + 2`. The limit check counts tools that are not `intent` or `workflow`.
- Add `const PINNED_TOOL_KINDS = ["intent", "workflow"]` and `isPinnedTool(tool)`. Use it in the decoder, in `actionLimitError`, and in `workbench.tsx` to hide the close button.

`workbench-state.ts`:

```ts
export const INTENT_TOOL_ID = "intent";

/** Intent leads every strip; Workflow follows it in a workflow thread and is never shown elsewhere. */
export function withPinnedTabs(view, workflowThread): TaskWorkbenchTemplate {
  const others = view.tools.filter((tool) => !isPinnedTool(tool));
  const tools = [{ kind: "intent" }, ...(workflowThread ? [{ kind: "workflow" }] : []), ...others];
  // The selection falls back to the Intent tab when it named a tool that is no longer listed.
  // Return `view` itself when tools and selection are unchanged.
}

export function effectiveWorkbenchView(view, { workflowThread, hasSavedLayout }) {
  if (!hasSavedLayout)
    return withPinnedTabs(
      { ...view, selection: { kind: "tool", toolId: workflowThread ? WORKFLOW_TOOL_ID : INTENT_TOOL_ID } },
      workflowThread,
    );
  return withPinnedTabs(view, workflowThread);
}
```

- `withWorkflowTab` is replaced by `withPinnedTabs`. Its callers and its unit test move to the new name.
- `reduceWorkbench`: `activate-tool` for `intent` opens it like `workflow`. `close-tool` for `intent` returns the same view. When the close removes the last tool that is not pinned and the view still has the Intent tab, the selection becomes `intent`; the chooser shows only through `show-chooser`.
- Keyboard Delete/Backspace on a pinned tab does nothing (`workbench.tsx`, like Workflow today).
- `initialWorkbenchView` stays as it is. The Intent tab exists only through `withPinnedTabs`, so old saved layouts need no migration. A save after a user action writes the effective layout, Intent included; that is fine, the decoder accepts it.
- Tab label "Intent", the existing `TaskSummaryIcon` from `src/ui/icons.tsx`, test id `workbench-tab-intent` from the existing `workbench-tab-${toolId}` rule.

### 4. Intent panel in the renderer

- `src/features/workbench/use-thread-intent.ts`: `useThreadIntent(api, target, refreshKey)` calls `api.getThreadIntent(target)` when `target` or `refreshKey` changes and keeps the last answer per target. A late answer for an old target or key is dropped.
- `refreshKey` is built in `App.tsx` from the snapshot: `JSON.stringify([source.title, source.updatedAt])`, where `source` is the session of `taskLeadOf(snapshot, ref) ?? ref`. A new first message changes `updatedAt`; a confirmed understanding changes the lead's title.
- `src/features/workbench/intent-panel.tsx`:
  - root `<section data-testid="intent-panel" data-intent-kind={kind} className="intent-panel">`;
  - `unconfirmed`: `<p data-testid="intent-note" className="intent-panel__note">Not confirmed yet.</p>` above the text;
  - `understanding`, `unconfirmed`, `message`: `<MessageMarkdown text={text} />` from `features/conversation/message-markdown.tsx`, which already draws Mermaid (`mermaid-block`, `data-state="diagram"`);
  - `empty`: `<p data-testid="intent-empty">No intent yet. It shows the first message once there is one.</p>`;
  - before the first answer: nothing but an empty root; an IPC failure shows "Couldn't read the intent." with `role="status"`.
- `App.tsx` draws `<IntentPanel>` for `activeTool?.kind === "intent"`, next to the Workflow branch. The panel's container scrolls.

### 5. Phone projection

- `phone-projection.ts`: `PhoneProjection` gains `intent?: ThreadIntent` (the generated protocol type). Add `INTENT_MAX_BYTES = 16384` and `projectIntent(intent)`, which maps kinds one to one and cuts `text` with the same rule as `trimEntryText` but at `INTENT_MAX_BYTES`. Make the cut a shared helper of both.
- `PhoneViewHost` gains `threadIntent(ref: SessionRef): Promise<IntentOfThread>` (contracts type). Main wires it to `readThreadIntent(store snapshot, ref, io)`.
- `PhoneView.refresh()`: for a listed open thread, read the transcript and the intent together (`Promise.all`); the projection gets `intent`. On an intent failure, log and leave `intent` out.
- `diffProjection`: `if (!sameJson(previous.intent, next.intent) && next.intent) change.intent = next.intent;`
- `snapshotMessages`: put `intent` in `base`. When even the smallest snapshot (no transcript entries) is too big, build it without `intent` and push a follow-up `shell({ intent })` right after the snapshot.

### 6. Protocol

`crates/pi-remote-protocol/src/envelope.rs`:

```rust
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum IntentKind { Understanding, Unconfirmed, Message, Empty }

#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ThreadIntent {
    pub kind: IntentKind,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub text: String,
}
```

`StateSnapshot` and `StateChange` each gain `#[serde(default, skip_serializing_if = "Option::is_none")] pub intent: Option<ThreadIntent>`. Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Add a line to the README's Projection list next to Limits. New test target `crates/pi-remote-protocol/tests/intent.rs`.

### 7. Core

- `Mirror` gains `intent: Option<ThreadIntent>` and `intent_blocks: Option<(String, Vec<BlockView>)>` (text and its blocks, rendered once per text with `markdown::render(text, false)`). `open_thread` clears `intent`. `apply_snapshot` sets it from the snapshot (absent clears it). `apply_change` replaces it only when the change has one.
- `view.rs`: `IntentKindView` (Understanding, Unconfirmed, Message, Empty) and `IntentView { kind, note: Option<String>, blocks: Vec<BlockView> }`. `ThreadView` gains `intent: Option<IntentView>`. Add the two note texts as constants equal to the desktop's.
- `app.rs::view` fills `intent`. `images.rs::diagram_source` also searches `mirror.intent_blocks`.
- `demo.rs`: `DemoHost::intent_for(id)` builds the intent from Decision 8 and every `Subscribe` snapshot carries it.
- New test target `crates/pi-remote-core/tests/intent.rs`; the demo test goes in `tests/demo.rs`.

### 8. Demo data

- `demo-5` "Add a pricing page", `demo-6` its Designer and `demo-7` its Implementer: `understanding` with this text:

  ~~~text
  ## Pricing page

  Add a **pricing page** with three plans and a link to checkout.

  ```mermaid
  flowchart LR
    A[Visitor] --> B[Pricing page] --> C[Checkout]
  ```
  ~~~
- `demo-9` "Write the release notes": `unconfirmed` with the text of its first user entry.
- Every other thread: `message` with the text of its first `User` entry, or `empty` when it has none. "Add an offline banner" (`demo-1`) gives "Question 0".
- Live confirm: a `Command` that sends a message to `demo-9` sets `confirm_in = Some(15)` in `DemoHost` (once; later sends do nothing). Each `tick()` counts it down. At zero the demo stores the understanding `"## Release notes\n\nWrite the **2.0 release notes** from the merged pull requests."` for `demo-9` and its task threads (`demo-10`, `demo-11`), and, when the open thread is one of them, returns a `StateChange` (through the existing `change` helper) whose `intent` is that understanding. 15 ticks of 400 ms give the UI test 6 seconds to open the sheet before the change.

### 9. iOS

- `ThreadScreen.swift`: when `thread.intent != nil`, a `ToolbarItem(placement: .topBarTrailing)` with `Button("Intent")`, `accessibilityIdentifier("intent-button")`, and a `@State` flag that presents `.sheet`. Keep the button at least 44 x 44 points.
- New `apps/ios/Pi/Views/IntentSheet.swift`: `NavigationStack` with the title "Intent" and a "Done" button; a `ScrollView` with the note (`Text`, identifier `intent-note`, muted style) and `BlocksView(blocks:imageHeight:)`. It reads `core.view.thread?.intent` itself, not a copy passed in, so it follows live changes. Identifier `intent-sheet` on the sheet's content.
- New UI tests in `apps/ios/PiUITests/DemoTests+Intent.swift`, named as in `specs/ios-app/spec.md`. `testIntentSheetFollowsALiveChange` sends with the composer like `DemoTests+Composer.swift`, taps `intent-button` at once, checks the note, then waits up to 20 seconds for the note to go and the heading "Release notes" to show, without closing the sheet. Find the pills and threads like `DemoTests+Pills.swift` does (swipe until hittable).

## Risks / Trade-offs

- **Size.** One desktop half and one phone half in one pull request, as the user chose (see Size). They share only `readThreadIntent`.
- **Existing tests move.** Checked against the test code. These assertions change, because they expect Review first or selected on a first open, or an empty chooser after closing every tab:
  - `tests/core/workbench-tabs.spec.ts`: in "adds singleton tool tabs, closes to a neighbor, and keeps an empty chooser", the first open selects Intent (line 130), the tab texts become ["Intent", "Review", "Files", "Terminal"] (line 155) and the count after the second Terminal add becomes 4; closing Review selects Intent, leaves the one tab "Intent" and shows no chooser (lines 164 to 169), and the test then opens Files with "Add tab"; rename the test to "…, and closes to the Intent tab". In "Cmd/Ctrl+T opens the Add tab chooser…", the tab texts become ["Intent", "Review"] and ["Intent", "Review", "Files"] (lines 219 and 230). In "restores each task's tabs…", the first open of TASK_B selects Intent (line 273). In "an invalid or orphaned task layout…", the tab texts become ["Intent", "Review", "Terminal"] (line 368). Add "Intent" to `type ToolName` (line 22). "closing the Terminal view preserves its live shell" keeps Review (its neighbour) and does not change.
  - `tests/core/side-panel-tab-shortcuts.spec.ts`: there are 4 tabs; slot 1 is Intent, Review is 2, Files 3, Terminal 4. Each `tabLabel(n)`, `+n` key press and `toHaveCount(3)` of `[data-tab-shortcut]` moves by one.
  - `tests/core/mentions-diff.spec.ts`, "toggles the diff panel from the keyboard shortcut…": after the first toggle, the Intent tab is selected and `.diff-panel` has count 0 (line 106); the Cmd/Ctrl+R step that follows still opens Review.
  - `tests/core/epic-workflow.spec.ts`: the two scenarios in `specs/epic-workflow/spec.md` (tab texts at line 1930 and the first open of the workflow thread).
  - `tests/core/side-panel-picker.spec.ts`: its tab count check becomes 4 instead of 3, because Intent is added.
  - `tests/unit/workbench-state.spec.ts`: `withWorkflowTab` becomes `withPinnedTabs`, as `specs/epic-workflow/spec.md` says.
- **Tests that do not change.** Checked: `selectSidePanel` (`tests/helpers/electron-app.ts:2048`) opens the panel, clicks the tab with the given name when it exists, else adds it from the chooser. Its names are only Files, Review and Terminal, and a new thread still lists Review, so it works unchanged. `tests/unit/side-panel-tab-shortcuts.spec.ts` only maps key chords to slot numbers and does not change. `instant-layout-toggles.spec.ts`, `runtime-process.spec.ts`, the extension view tests and `helpers/desktop-extension-fixture.ts` open the panel and then use "Add tab" or a named tab, so they do not change.
- **A trimmed intent on the phone** can cut a Mermaid fence in half; the core then shows it as code. 16 KiB is far above a normal understanding.
- **Refetch key.** The desktop tab refreshes on the source thread's title or `updatedAt`. An understanding written by anything other than `set_stage` would show only after the next change of those. Only `set_stage` writes it.

## Size

The change has 19 scenarios: 7 desktop (`thread-intent`, `epic-workflow`) and 12 phone (`remote-protocol`, `desktop-remote-api`, `remote-client-core`, `ios-app`). The two halves meet only at `readThreadIntent` (Decision 1).

Decision: one change, one pull request. The designer offered two slices (desktop, then iPhone); the user chose to keep one change. Tasks run desktop first (groups 1 to 3), then phone (groups 4 to 6), so the desktop half is complete and green before the phone work starts.

## Review bar

What the scenario checks prove:

- The tab order, the default selection, the saved-layout rule and that the Intent tab cannot be closed, through the real app (e2e) and through the pure layout functions (unit).
- The intent of each kind of thread: the pure rule (unit), a plain thread and an empty thread in the real app, and a real lifecycle confirm card that turns the lead's first message into the understanding with its diagram drawn, live, with the same content in a worker.
- That showing the intent makes no model request: the only model is a scripted provider whose request log stays empty.
- The phone path end to end in pieces: the desktop projection sends the intent and its live change (unit, with the real `readThreadIntent`), cuts long text and keeps every message in the frame limit; the wire form round-trips and stays compatible; the core mirrors, renders and draws the diagram; the demo sends each kind; the iOS sheet shows the understanding with a loaded diagram in the lead and the worker, the note for an unconfirmed task, and the first message of a plain thread; the open sheet follows a live change driven by the demo; the button keeps the layout and touch rules.

What they leave out:

- No test runs a real phone against a real desktop for the intent. The bridge only forwards protocol messages, and each side is tested at its edge.
- Refreshing on a change written to `state.json` by anything other than `set_stage` (see Risks).
- Visual styling of the panel and the sheet beyond the listed elements.
