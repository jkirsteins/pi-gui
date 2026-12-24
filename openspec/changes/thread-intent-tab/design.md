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

The change has 23 scenarios: 10 desktop (`thread-intent`, `epic-workflow`) and 13 phone (`remote-protocol`, `desktop-remote-api`, `remote-client-core`, `ios-app`). The two halves meet only at `readThreadIntent` (Decision 1).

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

## Review fix round 1

### R1. JSON escaping makes the trimmed intent too big: accepted

The reviewer's repro is right. `trimText` counts UTF-8 bytes, but the wire carries JSON, where a control character such as ESC is `\u001b` (6 bytes). 16 KiB of ESC is about 98 KB on the wire. Then `snapshotMessages` and `changeMessage` send the intent-only follow-up without measuring it, and the bridge drops it.

Fix in `apps/desktop/electron/remote/phone-projection.ts`:
- `projectIntent` cuts `text` so that `Buffer.byteLength(JSON.stringify(text)) - 2` is at most `INTENT_MAX_BYTES`, on a character boundary (find the largest end by binary search over code-point positions, as `sectionMessage` does), then adds " [trimmed]". Leave `trimEntryText` as it is.
- With that bound, an intent-only change is at most about 16.5 KB, so it always fits. Still check the follow-up with `messageBytes` and, if it does not fit, log an error and leave the intent out rather than send an oversized frame.
- Contract: the `desktop-remote-api` requirement now says the cut is by JSON string size, and a new scenario "An intent of control characters is cut by its JSON size" covers the snapshot and a change. The existing scenario "A long intent is cut and every message still fits" missed this because "é" has no JSON escape.

### R2. An in-flight change puts the old thread's intent on the new thread: accepted

`Mirror::open_thread` clears `intent` but keeps `fresh` and `seq`, so a change for thread A that was already in flight passes the `base` check and sets `intent` while B is open. Cards avoid this with `cards_for_open`.

Fix in `crates/pi-remote-core/src/mirror.rs`: in `apply_change`, apply `change.intent` only when `self.cards_for_open` is true, like cards. Rename the flag to `open_snapshot_seen` with a doc comment that it guards cards and the intent. New scenario "An intent change for the old thread does not reach a newly opened one" in `specs/remote-client-core/spec.md`, test `an_intent_change_for_the_old_thread_does_not_reach_a_new_one` in `tests/intent.rs`.

### R3. Closing the last closable tab in a workflow thread selects Workflow: accepted

In `reduceWorkbench` `close-tool`, the neighbour of the closed tab can be the pinned Workflow tab. The requirement says closing the last closable tab selects Intent.

Fix in `apps/desktop/src/features/workbench/workbench-state.ts`: when every remaining tool is pinned (`tools.every(isPinnedTool)`), the selection becomes `{ kind: "tool", toolId: INTENT_TOOL_ID }`; otherwise keep the neighbour rule. Also replace the `tools.length === 0` chooser branch with this rule; keep the chooser only for a layout that has no tools at all (an un-pinned raw layout). The scenario "Layout rules put the Intent tab first" gains the workflow case ([intent, workflow, changes], close `changes`, expect selection `intent`).

### R4. A plain OpenSpec worktree thread counts as a task, and an unknown session gets the worktree's understanding: accepted

The implementation sets `inTask: Boolean(lead)`, where `taskLeadOf` only checks that the workspace is an OpenSpec worktree. Decision 1 says `inTask` means a lifecycle task state exists. It also reads the state for a session no workspace lists.

Fix in `apps/desktop/electron/workbench/thread-intent.ts`:
- When no workspace lists `ref`'s session, return `{ kind: "empty" }` before any read.
- `task = lead ? io.taskState(<lead's workspace path>) : undefined`; `inTask = task !== undefined`.
- The source of the first message is the lead only when `inTask`; otherwise it is `ref` itself.
- New scenario "Only a lifecycle task state makes a thread a task thread" in `specs/thread-intent/spec.md`, in `apps/desktop/tests/unit/thread-intent.spec.ts`. The requirement text now says the task state decides and an unknown thread gets the empty line.

### R5. Raised timeouts without a found race: accepted

`apps/desktop/tests/AGENTS.md` forbids raising timeouts to get a flaky test green, and no cause was found.

Plan:
1. Revert the five `timeout: 30_000` options from `8336186df` in `apps/desktop/tests/core/thread-intent.spec.ts`. Keep the default waits.
2. Find the race. The gate's check ledger keeps only exit codes, so reproduce it: run the scenario's `Verified by` command with `--repeat-each=15` (and once under load, with another e2e lane running) with Playwright's trace kept on failure, and read the trace of a failing run.
3. The suspect to confirm or rule out first: the test clicks the Designer pill and then clicks "Toggle side panel" at once. Thread selection is async, so the click can hit the lead's open panel and hide it; then the worker has no visible panel and `workbench-tab-intent` never shows. The kept `aria-selected` wait on the Designer pill fixes exactly this. A second suspect: the worker's `create_child_thread` run starts a turn whose title change refetches the intent while the assertion runs.
4. Fix the race found, with a wait on the state it depends on (for example the chat header showing the worker's title before the toggle), not a longer timeout. Write the cause in the commit message and in the review log reply.
5. Prove it: the scenario's `Verified by` command passes 15 times in a row with `--repeat-each=15` and default timeouts.

### Contract changes in this round

- Added: "Only a lifecycle task state makes a thread a task thread" (`thread-intent`), "An intent of control characters is cut by its JSON size" (`desktop-remote-api`), "An intent change for the old thread does not reach a newly opened one" (`remote-client-core`).
- Reworded: the `thread-intent` requirement "The Intent tab shows the thread's intent without a model" (task state decides, unknown thread gets the empty line); the `desktop-remote-api` requirement (cut by JSON size); "Layout rules put the Intent tab first" (adds the workflow close case); ios-app "The sheet shows the confirmed understanding with its diagram, the same in the lead and its worker" (opens "Run epic TASK-30" and taps the "TASK-30.1" pill, and checks `read-only-notice` after "Done", because the pricing-page lead is a read-only workflow subtask lead with no list row); core "The demo sends each kind of intent" (names the same path to "Add a pricing page").
- Removed: none.

## Review fix round 2

### R2-1. An already-open Intent tab misses a task state write: accepted

The reviewer is right. The renderer re-reads the intent only when the source thread's title or `updatedAt` changes, or when the tab opens. The lifecycle writes `state.json` at other times too: at the lead's session start (stage discuss, `lifecycle.ts` around line 777), for gate tries (line 2140), and for the backlog offer. None of these must change the title or `updatedAt`. So a tab that is already open can show `message` where it should show `unconfirmed`, or keep an old text. Adding another trigger would keep the ordering dependency, so the fix makes the state file itself the trigger.

Fix:
- New `apps/desktop/electron/workbench/task-state-watcher.ts`: `class TaskStateWatcher { constructor(onChange: (root: string) => void); sync(roots: readonly string[]): void; dispose(): void }`. For each root it watches, non-recursively, the deepest folder that exists along `root` → `.pi-gui` → `.pi-gui/bundled-plugins` → `taskDir(root)` (from `plugins/lifecycle/src/state.ts`). On any event in a parent folder it moves down to the deepest existing folder again. In `taskDir(root)` an event whose file name is `state.json` (or no name) calls `onChange(root)`, coalesced over 50 ms. `sync` starts watchers for new roots and closes the others. A watch error closes that watcher and retries on the next `sync`.
- `WorkspaceRecord` (`contracts/desktop-state.ts`) gains `taskStateRevision?: number`. `DesktopAppStore` gains `bumpTaskStateRevision(workspaceId)`, which increments it and publishes the state through the normal state path, so windows get it as a delta and `PhoneView` refreshes (it subscribes to the store).
- `main.ts` creates one watcher. On every store change it calls `watcher.sync(<paths of the workspaces for which isTaskWorkspace is true>)`, and `onChange(root)` calls `bumpTaskStateRevision` for each workspace with that path.
- `App.tsx`: the intent refresh key becomes `[record?.title, record?.updatedAt, leadWorkspace?.taskStateRevision, intentShown]`, where `leadWorkspace` is the workspace of `taskLeadOf(...) ?? workbenchTarget`.
- Phone: no extra code. The bump is a store change, so `PhoneView.refresh` reads the intent and `diffProjection` sends it when it differs.

Tests that prove it:
- "An open Intent tab follows task state writes that change no title" (new e2e in `tests/core/thread-intent.spec.ts`): the tab is open first, then the test writes the state file without any title change, and the tab follows. This is the already-open ordering the finding names.
- "The watcher reports a state file created in folders that did not exist" (new unit test `apps/desktop/tests/unit/task-state-watcher.spec.ts`): covers a state file that appears after the watch starts.
- "The phone follows a task state write that changes no title" (new unit scenario in `phone-view.spec.ts`).

### R2-2. Closing an unselected Review leaves Workflow selected: refuted as a code defect, contract wording fixed

The reproduction is right about the behaviour: Workflow is selected, the user closes the unselected Review, and Workflow stays selected. That behaviour is the intended one. The rule "Closing the last closable tab SHALL select it" was written to replace the empty chooser after the selected tab closes. It was never meant to move the user away from the Workflow board they are looking at because a tab in the background closed. Closing an unselected tab keeps the selection everywhere else in the strip, and the user did not ask for that to change. The requirement text was ambiguous, so the contract is reworded, and the code stays as it is.

- Requirement "Every thread's side panel has an Intent tab first" now says: "Closing the selected tab when no closable tab is left SHALL select it; closing an unselected tab SHALL keep the selection."
- The scenario "Layout rules put the Intent tab first" gains the case: [intent, workflow, changes] with Workflow selected, close `changes`, the result keeps the selection `workflow`. It proves the behaviour the reviewer saw and pins it down.

### Contract changes in this round

- Added requirement "The intent follows the task state file" (`thread-intent`) with the scenarios "The watcher reports a state file created in folders that did not exist" and "An open Intent tab follows task state writes that change no title".
- Added scenario "The phone follows a task state write that changes no title" (`desktop-remote-api`).
- Reworded: requirement "Every thread's side panel has an Intent tab first" (the close rule; the other sentences are shortened with the same meaning) and scenario "Layout rules put the Intent tab first" (the unselected-close case).
- Removed: none.

## Review fix round 3

### R3-1. A cancelled quit disposes the watcher for good: accepted

`main.ts` calls `taskStateWatcher.dispose()` on `before-quit`. Electron emits `before-quit` to every listener even when another listener calls `preventDefault()`. The quit prompt for running threads does exactly that (`main.ts`, `app.on("before-quit", …)` near line 1980), and "Cancel" keeps the app running. `dispose()` sets `disposed`, and `attach` returns early from then on, so later `sync` calls watch nothing until a restart.

Fix:
- `main.ts`: dispose the watcher only on `will-quit`. Electron emits it only after every window has closed and no `before-quit` listener prevented the quit. Remove the `before-quit` listener. The watchers are `unref()`ed, so they never hold the process open.
- `task-state-watcher.ts`: make `dispose()` final and harmless. It closes every watcher and clears the entries, and any later `sync` call does nothing and logs nothing. This is how it already behaves; it now runs only at the real quit.
- Test: the new e2e "A cancelled quit keeps the intent following the task state file" in `tests/core/thread-intent.spec.ts`. The scripted provider holds the reply to a chosen prompt (`{ hang: true }`, like `tests/core/app-quit.spec.ts`), so the thread is running. The test stubs `dialog.showMessageBox` to answer the index of "Cancel" in `["Pause and quit", "Quit now", "Cancel"]`, calls `app.quit()`, then writes the state file. It expects `taskStateRevision` to grow and the open Intent tab to show the new understanding. It fails today because the watcher is disposed.

### R3-2. The watcher misses the legacy `.pi/task` state file: accepted

`readState` and `writeState` use `taskDir(root)`. That gives the old `.pi/task` folder when the old folder has a lifecycle state and the new folder has no `state.json` and cannot take the old one's place, for example because it already holds `review-log.md`. The watcher hard-codes `TASK_DIR`, so it never sees writes there.

Fix in `task-state-watcher.ts`: watch both folders `taskDir` can return, each with its own folder chain: `TASK_DIR` and `OLD_TASK_DIR`, both exported by `plugins/lifecycle/src/state.ts`. A `state.json` event in either reports the root. `readThreadIntent` then reads through `readState`, which picks the live file with the lifecycle's own rule, so the watcher needs no copy of that rule.

Why not call `taskDir(root)` to find the one folder to watch: `taskDir` can move the old folder (`renameSync`) and change `.git/info/exclude`. A watcher must not change a worktree. Its answer can also change after a later write, which would need the same "move the watch" logic for a second reason. Watching both candidate folders covers every path `taskDir` can return, with no side effects.

Test: the new unit scenario "The watcher reports a write to the old task folder the lifecycle falls back to" in `apps/desktop/tests/unit/task-state-watcher.spec.ts`. It builds the reviewer's layout, writes with the real `writeState`, and checks that `taskDir` still names `.pi/task`, that `readState` sees the new understanding, and that the watcher reports the root.

### Contract changes in this round

- Reworded: the requirement "The intent follows the task state file" now names both task folders and says the watch lasts until the app really quits.
- Added: the scenarios "The watcher reports a write to the old task folder the lifecycle falls back to" (unit) and "A cancelled quit keeps the intent following the task state file" (e2e).
- Removed: none. The change now has 27 scenarios (13 desktop, 14 phone).

### Contract rewrite after the user's review of round 3

The user asked for specs at the level of user-visible behaviour. The specs no longer name the watcher, the task folders, `taskStateRevision`, functions or Electron events; those stay in this design. Changes to the scenarios:
- Dropped as scenarios, kept as unit tests in the code: "The watcher reports a state file created in folders that did not exist" and "The watcher reports a write to the old task folder the lifecycle falls back to" (`tests/unit/task-state-watcher.spec.ts`), and "Each kind of thread gets its intent" (`tests/unit/thread-intent.spec.ts`).
- Merged: "An intent of control characters is cut by its JSON size" into "A long intent is cut and every message still fits"; its check runs both unit tests.
- Reworded in behaviour terms, same tests: "Layout rules put the Intent tab first" became "Closing a tab moves to Intent only when nothing else is left"; "Only a lifecycle task state makes a thread a task thread" became "Only a lifecycle task shows the task's intent"; the two "follows the task state" scenarios and the cancelled-quit scenario; the phone scenarios.
- Requirement texts of `thread-intent`, `desktop-remote-api`, `remote-protocol`, `remote-client-core` and `ios-app` were tightened with the same approved behaviour.
