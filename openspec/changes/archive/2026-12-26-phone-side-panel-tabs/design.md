## Context

- The desktop side panel (the workbench) has a pinned Intent tab first in every thread and a pinned Workflow tab second in a workflow thread (`withPinnedTabs` in `apps/desktop/src/features/workbench/workbench-state.ts`). A workflow thread with no saved layout opens on Workflow. This came from the merged change `openspec/changes/archive/2026-12-24-thread-intent-tab/`, which this change follows as its pattern.
- The desktop board is `WorkflowBoard` in `apps/desktop/src/features/workflows/workflow-board.tsx`. Two pieces of its state logic live in that renderer file: `nodeState` (the status kind and text of a row) and `designApprovals` (the open "Approve design: " confirm cards of running leads). The rest is in `apps/desktop/contracts/`: `workflowSteps`, `sharedBlockers`, `directBlockers`, `milestoneName` (`workflow-order.ts`), `workflowNodeKind` and `workflowCounts` (`workflow-progress.ts`), `leadCardsForUser` (`workflow-cards.ts`). The attention list, the slots count, the step progress and the fold rule are computed inline in the component.
- The phone gets data from `PhoneView` (`apps/desktop/electron/remote/phone-view.ts`). Every store change and every extension UI update runs `refresh()`, which builds a `PhoneProjection` (`phone-projection.ts`). `diffProjection` sends only what changed. `intent` is the precedent for an optional field of `StateSnapshot` and `StateChange` that needs no new protocol version.
- The phone already answers a lead's confirm card: a `command` with `thread` set to the card's owner and `answer` with option 0 goes through `answerCardFromPhone` to `respondToCard` with `confirmed: true`. That is the same response the desktop board's approve button sends (`respondToHostUiRequest` with `confirmed: true`). The `desktop-remote-api` scenario "A card answer from the phone takes the window's path" already covers a confirmation titled "Approve design: Kept".
- The phone core (`crates/pi-remote-core`) mirrors the projection (`mirror.rs`), builds the view (`app.rs::view`, types in `view.rs`) and holds the demo (`demo.rs`). The demo already has the workflow thread "Run epic TASK-30" (`demo-8`) with the subtask lead "Add a pricing page" (`demo-5`, pill "TASK-30.1", marked needs you). The lead "Plan the docs site" (`demo-12`) also runs a workflow; it gets no board in this change, because no scenario opens it.
- iOS: `ThreadScreen.swift` shows an "Intent" toolbar button only when `thread.intent != nil`. It opens `IntentSheet.swift`, which reads `core.view.thread?.intent` itself, so it follows live changes.

## Goals / Non-Goals

**Goals:** a side panel button on every phone thread screen; a sheet whose first tab is always Intent; a Workflow tab in workflow threads with the desktop board's content; one desktop function that computes the board for both apps; approving designs from the phone; live updates.

**Non-Goals:** changes to the desktop side panel or its look; the phone pill row; transcripts and cards; other desktop tabs on the phone; the desktop board's hover highlight of related rows (the phone has no hover); remembering the phone's fold and step toggles across sheet openings.

## Spikes and assumptions

All spikes ran outside the worktree, in a clone at `/tmp/pspt/repo` with `pnpm install --offline --frozen-lockfile --ignore-scripts`.

- **The board logic can live in `contracts/` and run in main.** Checked: a spike file `apps/desktop/contracts/workflow-board.ts` that imports `DESIGN_APPROVAL_TITLE_PREFIX` from `plugins/lifecycle/src/approval-title.ts`, `workflowSteps` and `workflowCounts`, used from `electron/remote/phone-projection.ts`. `pnpm --dir apps/desktop typecheck` (renderer and electron configs) exited 0. `node scripts/check-renderer-boundary.mjs` passed ("Renderer boundary passed") and `node scripts/check-host-boundary.mjs` passed. The renderer boundary only forbids contracts from importing renderer or main code; the plugin file is neither.
- **Main has what the board needs.** Checked: `DesktopAppState` has `workflows: readonly WorkflowView[]` and `sessionExtensionUiBySession` (`contracts/desktop-state.ts`), and `PhoneView.refresh()` already passes that state to `threadCards`. The board can be computed synchronously in `refresh()`.
- **Approving needs no new protocol message.** Checked in `phone-commands.ts` and `app-store-composer.ts`: an `answer` to a confirm card with option 0 maps to "Confirm" and `respondToCard({ requestId, confirmed: true })`. The command handler checks the answer before the read-only check, so a workflow lead (read-only on the phone) can be answered. The core already sends answers to a card's own thread (`Card.thread`).
- **Protocol version.** Checked: decoders ignore unknown fields, and `intent` and `limits` were added the same way, so `workflow` needs no version bump. Adding a field to `StateSnapshot` and `StateChange` breaks every struct literal; the implementer finds them with `rg "StateSnapshot \{|StateChange \{" crates`.
- **Type names.** Checked: `scripts/remote-protocol-types.test.mjs` fails when a desktop file declares an interface, type or enum with a generated protocol type name. The desktop already declares `WorkflowNodeKind`, `DesignApproval` and `NodeState`. The protocol names in Decision 3 (`WorkflowBoard`, `BoardNodeKind`, `BoardRow`, `BoardStep`, `BoardAttention`, `BoardApproval`) are not declared on the desktop. The renderer's `WorkflowBoard` is a function, which the test does not count.
- **The empty line.** Checked: the desktop's `projectIntent` already sends `{ kind: empty }` for a thread with no user message, and the core shows the note `INTENT_EMPTY`. The phone's view has no intent only when the desktop sent none (an older desktop, or before the first snapshot). Making the view's intent always present gives the Intent tab a line in every case, from the core's existing constant.
- **A demo thread with no user message.** Checked: every demo thread's transcript starts with a user entry (`history` and `install_history` in `demo.rs`). "Ship the docs" (`demo-18`) is only used by `DemoTests+Archive.swift` for its list row, so its transcript can become one assistant entry.
- **Unit test commands.** Checked in the clone: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-progress.spec.ts` passed (1 passed). The same command with `-g "no such test xyz"` exited 1, so a `Verified by` line fails while its test does not exist. `scripts/check-cargo-test.mjs` exits 1 unless exactly the named test ran and passed.
- **iOS UI tests here.** Checked: `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentSheetMarksAnUnconfirmedTaskAndShowsAPlainThread` ran headless in this worktree and passed: it built the Rust core for the simulator, generated the Swift types, printed "TEST EXECUTE SUCCEEDED" and exited 0 (the test case took 64 seconds; the first build took several minutes). Its build outputs are git-ignored; `git status` showed only this change folder afterwards.

## Decisions

### 1. One board function in contracts

New file `apps/desktop/contracts/workflow-board.ts`. Move `nodeState`, `NodeState`, `designApprovals` and `DesignApproval` into it from `workflow-board.tsx`, unchanged. Add:

```ts
import { DESIGN_APPROVAL_TITLE_PREFIX } from "../../../plugins/lifecycle/src/approval-title";
import type { ThreadRef } from "./workflow-cards";
import type { WorkflowNodeView, WorkflowView } from "./workflows";
import type { UiBySession, WorkflowCounts, WorkflowNodeKind } from "./workflow-progress";

export interface BoardModelRow {
  readonly node: WorkflowNodeView;
  readonly state: NodeState; // nodeState(node, workflow, ui, step.shared)
}
export interface BoardModelStep {
  readonly number: number; // index + 1
  readonly name: string; // milestoneName(workflow.milestones, index)
  readonly shared: readonly string[]; // sharedBlockers(step, nodes)
  readonly done: number; // merged rows of the step
  readonly complete: boolean; // done === rows.length
  readonly hasFold: boolean; // done > 0 && done < rows.length
  readonly rows: readonly BoardModelRow[]; // ordinal order, as workflowSteps gives
}
export interface BoardModelAttention {
  readonly node: WorkflowNodeView;
  readonly kind: "failed" | "needs-you";
}
export interface WorkflowBoardModel {
  readonly title: string; // `Workflow: ${workflow.parentTask}`
  readonly counts: WorkflowCounts; // workflowCounts(workflow, ui)
  readonly slots: number; // nodes with status "running"
  readonly concurrency: number;
  readonly attention: readonly BoardModelAttention[]; // every failed node, then every needs-you node, each by ordinal
  readonly steps: readonly BoardModelStep[];
  readonly approvals: readonly DesignApproval[]; // designApprovals(workflow, ui)
}
export function workflowBoard(workflow: WorkflowView, ui: UiBySession): WorkflowBoardModel;
```

`workflowBoard` holds exactly the rules the component computes inline today. The renderer's `WorkflowBoard` calls `workflowBoard(workflow, sessionExtensionUiBySession)` once per render and draws from it: the title, the summary counts and slots, the attention list, each step's name, shared hint, done count, complete flag, fold and rows. It keeps its own UI state (toggled steps, unfolded folds, hover and focus) and `relatedTasks` for the highlight. `isExpanded` becomes `toggled.get(number) ?? !step.complete`. `WorkflowPane` and the approve handler do not change. Every DOM element, test id and text stays the same; the existing board e2e tests are the regression check (tasks 1.4).

### 2. Phone projection of the board

`apps/desktop/electron/remote/phone-projection.ts`:

- `PhoneProjection` gains `readonly workflow?: PhoneBoard`, where `PhoneBoard` is the generated `WorkflowBoard` imported as `type WorkflowBoard as PhoneBoard`.
- New constants: `WORKFLOW_MAX_BYTES = 49152`, `BOARD_ERROR_MAX_BYTES = 512`, `APPROVAL_MESSAGE_MAX_BYTES = 8192`, `APPROVAL_MESSAGE_SHORT_BYTES = 1024`.
- New `const BOARD_KINDS: Record<WorkflowNodeKind, BoardNodeKind>` mapping `done`, `failed`, `needs-you`, `running`, `queued` and `waiting` one to one.
- New function:

  ```ts
  /** The open thread's board, or undefined when it runs no workflow or its board cannot fit. */
  export function projectWorkflow(
    state: DesktopAppState,
    ref: SessionRef,
    listed: ReadonlySet<string>,
  ): PhoneBoard | undefined;
  ```

  - Find the workflow whose `workspaceId` and `sessionId` equal `ref`. None gives `undefined`.
  - `model = workflowBoard(workflow, state.sessionExtensionUiBySession)`.
  - `lead` of a row or attention item: `sessionKey(node.lead)` when `node.lead` is set and `listed` has that key; otherwise left out.
  - Fields: `parent_task: cutTitle(workflow.parentTask)`; `total`, `merged`, `needs_you`, `running`, `failed` from `model.counts` (`total`, `merged`, `needsYou`, `running`, `failed`); `slots: model.slots`; `concurrency: model.concurrency`; `attention` from `model.attention` (`task_id: cutChars(taskId, LABEL_MAX_CHARS)`, `title: cutTitle(title)`, `kind`, `lead`); `steps` from `model.steps` (`name: cutTitle(name)`, `after: shared` with each ID cut by `cutChars(id, LABEL_MAX_CHARS)`, `rows`); a row is `task_id`, `title: cutTitle(title)`, `kind: BOARD_KINDS[state.kind]`, `label: cutChars(state.label, LABEL_MAX_CHARS)`, `error: trimJsonText(error, BOARD_ERROR_MAX_BYTES)` when the node has one, and `lead`; `approvals` from `model.approvals` (`thread: sessionKey(lead)`, `card: requestId`, `title: cutTitle(title.slice(DESIGN_APPROVAL_TITLE_PREFIX.length))`, `message: trimJsonText(message, APPROVAL_MESSAGE_MAX_BYTES)`).
  - When `jsonBytes(board) > WORKFLOW_MAX_BYTES`, build it again with `APPROVAL_MESSAGE_SHORT_BYTES`. When it is still too big, `console.error("[phone] workflow board does not fit and is left out")` and return `undefined`.
- `diffProjection` (`phone-view.ts`): `if (next.workflow && !sameJson(previous.workflow, next.workflow)) change.workflow = next.workflow;`
- `snapshotMessages`: try the snapshot with `intent` and `workflow`. When even the smallest snapshot is over `MAX_PLAINTEXT_BYTES`, try it with `intent` only and send `shell({ workflow })` right after it. When that is still too big, build it with neither and send `shell({ intent })`, then `shell({ workflow })`. Send each follow-up only when `messageBytes` of it is at most `MAX_PLAINTEXT_BYTES`; otherwise log an error and leave it out. Replace the current intent-only follow-up code with this; keep its log text for the intent.
- `PhoneView.refresh()`: in the open-session branch, compute `const workflow = projectWorkflow(state, open, new Set(list.threads.map((t) => t.id)))` synchronously, and add `...(workflow ? { workflow } : {})` to both pushes (the transcript success and the transcript failure). The thread-start branch and the no-thread branch get no board.

### 3. Protocol

`crates/pi-remote-protocol/src/envelope.rs`, each type with `#[typeshare]` and a doc comment:

```rust
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BoardNodeKind { Done, Failed, NeedsYou, Running, Queued, Waiting }

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardRow {
    pub task_id: String,
    pub title: String,
    pub kind: BoardNodeKind,
    /// The status text, worded by the desktop.
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// The lead's thread id, when the phone lists it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardStep {
    pub name: String,
    /// Blockers that every blocked row of the step shares.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub after: Vec<String>,
    pub rows: Vec<BoardRow>,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardAttention {
    pub task_id: String,
    pub title: String,
    /// `failed` or `needs_you`.
    pub kind: BoardNodeKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardApproval {
    /// The lead's thread; the answer goes to it.
    pub thread: String,
    /// The request id of the confirm card.
    pub card: String,
    /// The task name, without the "Approve design: " prefix.
    pub title: String,
    /// Markdown.
    pub message: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct WorkflowBoard {
    pub parent_task: String,
    pub total: u32,
    pub merged: u32,
    pub needs_you: u32,
    pub running: u32,
    pub failed: u32,
    /// Subtasks with a running lead, whether they need the user or not.
    pub slots: u32,
    pub concurrency: u32,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub attention: Vec<BoardAttention>,
    pub steps: Vec<BoardStep>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub approvals: Vec<BoardApproval>,
}
```

`StateSnapshot` and `StateChange` each gain `#[serde(default, skip_serializing_if = "Option::is_none")] pub workflow: Option<WorkflowBoard>` after `intent`, with the doc comments "The board of the subscribed workflow thread, when it is one." and "The new board of the subscribed workflow thread, when it changed.". Export the six types from `src/lib.rs`. Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. In the README's Projection list, after the Intent line, add: "- Workflow: `workflow` of a snapshot or change is the board of the subscribed workflow thread: the parent task, the counts and slots, the attention items, the steps with their rows (each with a status kind, the desktop's status text, an optional error and an optional lead thread) and the design approvals (each with its lead thread and card id). A change carries it only when it differs from the last one sent. It is optional and the protocol version does not change." New test target `crates/pi-remote-protocol/tests/workflow_board.rs`.

### 4. Size limits

The plaintext limit is `MAX_PLAINTEXT_BYTES` (65519). A board with the cuts of Decision 2 is about 0.7 KB per subtask with a full error, plus the approvals. 40 subtasks with full errors and 3 approvals at 8 KiB come to about 57 KB, over `WORKFLOW_MAX_BYTES`; the second build cuts the approvals to 1 KiB and lands near 36 KB. A board stays under the limit up to about 60 subtasks with full errors or about 250 with short titles and no errors. A bigger board is left out, and the phone then shows no Workflow tab for that thread, as with an older desktop. The snapshot rules of Decision 2 keep every message under the limit next to the 32 KiB thread list and the 16 KiB intent.

### 5. Core

`crates/pi-remote-core/src/mirror.rs`:

- `Mirror` gains `pub workflow: Option<WorkflowBoard>` and `pub approval_blocks: Vec<(String, String, Vec<BlockView>)>` (card id, message, its blocks).
- `open_thread` sets `workflow = None`. `apply_snapshot` sets `workflow = snapshot.workflow`. `apply_change` sets it from `change.workflow.filter(|_| self.open_snapshot_seen)`, like cards and the intent; update the flag's doc comment to name the board.
- New `refresh_workflow_blocks()`: for each approval of `workflow`, keep the cached entry when its card and message are the same, else render `markdown::render(&message, false)`; drop the rest; empty when there is no board. `app.rs` calls it next to `refresh_intent_blocks()`.
- `images.rs::diagram_source` also searches `mirror.approval_blocks`.

`crates/pi-remote-core/src/view.rs`, each with `#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]` and doc comments; enums `Copy` and `#[repr(C)]` like `IntentKindView`:

```rust
pub enum BoardKindView { Done, Failed, NeedsYou, Running, Queued, Waiting }
pub struct BoardAttentionView { pub task_id: String, pub text: String, pub title: String, pub kind: BoardKindView, pub lead: Option<String> }
pub struct BoardRowView { pub task_id: String, pub title: String, pub kind: BoardKindView, pub status: String, pub error: Option<String>, pub lead: Option<String>, pub folded: bool }
pub struct BoardStepView { pub number: u32, pub name: String, pub after: Option<String>, pub progress: String, pub done: u32, pub total: u32, pub complete: bool, pub fold: Option<String>, pub rows: Vec<BoardRowView> }
pub struct BoardApprovalView { pub title: String, pub blocks: Vec<BlockView> }
pub struct BoardDesignsView { pub heading: String, pub approvals: Vec<BoardApprovalView>, pub button: Option<String>, pub approving: bool, pub error: Option<String> }
pub struct WorkflowBoardView { pub title: String, pub done: String, pub merged: u32, pub total: u32, pub counts: Vec<String>, pub slots: String, pub attention: Vec<BoardAttentionView>, pub steps: Vec<BoardStepView>, pub designs: Option<BoardDesignsView> }
pub const DESIGNS_HEADING: &str = "Designs ready for approval";
```

`ThreadView.intent` becomes `IntentView` (not optional) and `ThreadView` gains `pub workflow: Option<WorkflowBoardView>`.

Texts, built in a new `fn workflow_view(model: &Model) -> Option<WorkflowBoardView>` in `app.rs`; they match the desktop board word for word:

- `title`: `format!("Workflow: {parent_task}")`. `done`: `"{merged} of {total} done"`. `counts`: in this order and only when not zero, `"{n} needs you"`, `"{n} running"`, `"{n} failed"`. `slots`: `"{slots} of {concurrency} slots in use"`.
- Attention `text`: `"{task_id} failed"` for `failed`, `"{task_id} needs you"` for `needs_you`.
- Step `number`: index + 1. `after`: `Some(format!("after {}", after.join(", ")))` when `after` is not empty. `done`: rows of kind `Done`. `total`: the row count. `complete`: `done == total`. `progress`: `"{done} of {total} done"`. `fold`: `Some(format!("{done} done"))` when `0 < done < total`. A row is `folded` when the step has a fold and the row's kind is `Done`. A row's `status` is the protocol `label`.
- `designs`: `Some` when the board has approvals, or an approval command waits, or there is an approval error. `heading`: `DESIGNS_HEADING`. `approvals`: each approval's title and its cached blocks. `button`: `Some(format!("Approve {n} {}", if n == 1 { "design" } else { "designs" }))` when `n` approvals are listed and `n > 0`. `approving`: any pending command with `approval` set. `error`: `model.approval_error`.

`intent_view` returns the empty intent (kind `Empty`, note `INTENT_EMPTY`, no blocks) when `mirror.intent` is `None`.

Approving, in `app.rs`:

- `Event::ApproveDesigns` (no fields).
- `PendingCommand` gains `pub approval: bool`. `dispatch_command` gains a last parameter `approval: bool` and stores it; `send_command` and `uploads.rs` pass `false`.
- `Model` gains `pub(crate) approval_error: Option<String>`. `open_thread` clears it.
- New `fn approve_designs(&mut self) -> Cmd`: do nothing when there is no board, the view is stale, or any pending command has `approval` set. Otherwise clear `approval_error` and, for each approval in the board's order, send a command like `send_command` does (next id `c<N>`, `open` is the open thread) with `thread` = the approval's `thread`, `card` = `Some(card)`, `approval` = `true` and the action `ThreadAction::Answer { card, option: Some(0), text: None }`. Join the commands with `Command::all`.
- In the `command_result` handling, when the removed pending command has `approval` set: on a failure set `approval_error` to the error (or "The desktop refused the command." when none), and leave `composer_error` alone; on success change nothing. Other commands keep today's rule.

New test target `crates/pi-remote-core/tests/workflow_board.rs`. Update `tests/intent.rs`: the assertions `open_intent(&shell) == None` become checks for the empty intent, as the modified scenarios say.

### 6. iOS

- `ThreadScreen.swift`: replace the intent toolbar item. Always add `ToolbarItem(placement: .topBarTrailing)` with `Button { showsPanel = true } label: { Image(systemName: "sidebar.right") }`, `.accessibilityLabel("Side panel")`, `.minTouchTarget()`, `.accessibilityIdentifier("side-panel-button")`. Rename `showsIntent` to `showsPanel`. Present `.sheet(isPresented: $showsPanel) { SidePanelSheet(core: core, isPresented: $showsPanel).environmentObject(core) }`.
- New `apps/ios/Pi/Views/SidePanelSheet.swift`:
  - `enum SidePanelTab { case intent, workflow }`; `@State private var tab: SidePanelTab?`.
  - It reads `core.view.thread` itself, so it follows live changes. `board = core.view.thread?.workflow`. The shown tab is `.workflow` when `tab == .workflow` and `board != nil`, else `.intent`. `.onAppear`: when `tab == nil`, set it to `.workflow` if `board != nil`, else `.intent`.
  - `NavigationStack` with a `VStack(spacing: 0)`: a tab row, then a `ScrollView` with `IntentPane` or `WorkflowPane`. Title: the shown tab's name ("Intent" or "Workflow"), inline. Toolbar: `ToolbarItem(placement: .confirmationAction) { Button("Done") { isPresented = false }.accessibilityIdentifier("side-panel-done") }`. `.accessibilityIdentifier("side-panel-sheet")` on the sheet's content.
  - Tab row: an `HStack` of buttons, "Intent" (`side-panel-tab-intent`) and, only when `board != nil`, "Workflow" (`side-panel-tab-workflow`). The selected one has a filled capsule background and `.accessibilityAddTraits(.isSelected)`. Each has `.minTouchTarget()`.
- `IntentSheet.swift` becomes `IntentPane.swift` with `struct IntentPane: View { let intent: IntentView }`: the note (`Text`, identifier `intent-note`, muted style) above `BlocksView(blocks: intent.blocks, imageHeight: 240)`, in a leading `VStack` with identifier `intent-pane`. It has no `NavigationStack` of its own.
- New `apps/ios/Pi/Views/WorkflowPane.swift`: `struct WorkflowPane: View { @ObservedObject var core: CoreShell; let board: WorkflowBoardView; let openLead: (String) -> Void }` with `@State private var toggled: [UInt32: Bool] = [:]` and `@State private var unfolded: Set<UInt32> = []`.
  - Title `Text(board.title)` (`workflow-title`). Summary: `Text(board.done)` (`workflow-done`), `ProgressView(value: Double(board.merged), total: Double(max(board.total, 1)))`, one `Text` per entry of `board.counts`, `Text(board.slots)` (`workflow-slots`).
  - Attention: one `Button` per item, `workflow-attention-<task_id>`, showing a status icon, `Text(item.text).bold()` and `Text(" - \(item.title)")`; `.accessibilityLabel("\(item.text) - \(item.title)")`; disabled when `item.lead == nil`; the action calls `openLead(lead)`.
  - Steps: for each step a toggle `Button`, `workflow-step-<number>`, showing the marker (a checkmark icon when `complete`, else the number), the name, the "after" text, the progress and a `ProgressView(value: Double(done), total: Double(max(total, 1)))`. `.accessibilityLabel` joins name, after (when set) and progress with ", "; `.accessibilityValue(expanded ? "expanded" : "collapsed")`, where `expanded = toggled[number] ?? !step.complete`. The tap flips `toggled[number]`.
  - When expanded: when `fold` is set, a `Button(fold)`, `workflow-done-fold-<number>`, with `.accessibilityValue` "expanded" or "collapsed", that flips `number` in `unfolded`. Then the rows where `!row.folded || unfolded.contains(number)`: a `Button`, `workflow-row-<task_id>`, showing a status icon, the task ID, the title and the status; `.accessibilityLabel("\(task_id) \(title)")`, `.accessibilityValue(row.status)`; disabled when `row.lead == nil`; the action calls `openLead(lead)`. Under a row with an error, `Text(error)` (`workflow-error-<task_id>`) in the error colour.
  - Designs: when `board.designs` is set, a `VStack` (`workflow-designs`, `.accessibilityElement(children: .contain)`) with `Text(designs.heading)`, then per approval `Text(title).bold()` and `BlocksView(blocks:imageHeight: 240)`, then when `button` is set `Button(button) { core.send(.approveDesigns) }` (`workflow-approve`, prominent style, disabled while `approving`), a `ProgressView("Approving...")` while `approving`, and `Text(error)` (`workflow-approve-error`) when set.
  - Status icons: SF Symbols, one per `BoardKindView`: done `checkmark.circle.fill`, failed `xmark.circle.fill`, needs you `circle.inset.filled`, running `circle.dotted`, queued `circle.dashed`, waiting `circle`, coloured from `Theme.Palette` where a matching colour exists. Rows, toggles, folds and the approve button use `.minTouchTarget()`.
  - `SidePanelSheet` passes `openLead: { id in isPresented = false; core.send(.openThread(thread: id)) }`.
- UI tests: rename and reword the three tests of `DemoTests+Intent.swift` to the new names in `specs/ios-app/spec.md`; `openIntent` taps `side-panel-button` and waits for `side-panel-sheet`; `closeIntent` taps "Done" and waits for `side-panel-sheet` to go; text lookups use `side-panel-sheet` or `intent-pane`. `testPlainThreadSidePanelHasOnlyTheIntentTab` replaces `testIntentSheetMarksAnUnconfirmedTaskAndShowsAPlainThread`. New `apps/ios/PiUITests/DemoTests+SidePanel.swift` holds the three workflow tests. `LayoutTests.swift` waits for `side-panel-button` instead of `intent-button`.

### 7. Demo

In `crates/pi-remote-core/src/demo.rs`:

- "Ship the docs" (`demo-18`): its transcript becomes one assistant entry, `entry(0, EntryKind::Assistant, "The docs are live.")`. Its intent is then `empty` by the existing `intent_for` rule.
- `DemoHost` gains `design_approved: bool` (false at start) and `fn board_for(&self, id: &str) -> Option<WorkflowBoard>`. Every `Subscribe` snapshot carries `workflow: self.board_for(open)`.
- "Run epic TASK-30" (`demo-8`): parent task "TASK-30", concurrency 1, slots 1.
  - Step "Plans and prices": TASK-30.1 "Add a pricing page", `needs_you` "Needs you", lead "demo-5" (after approval: `running` "Running"); TASK-30.2 "Store the plan data", `done` "Done", no lead; TASK-30.3 "Add plan badges", `failed` "Failed", error "The checks failed: 2 tests did not pass.", no lead.
  - Step "Checkout", no `after`: TASK-30.4 "Connect checkout", `waiting` "Waiting on TASK-30.1"; TASK-30.5 "Show plan badges at checkout", `waiting` "Blocked: TASK-30.3 ended without a merge"; TASK-30.6 "Send receipts", `queued` "Ready - queued". None has a lead.
  - Counts: total 6, merged 1, failed 1; before approval needs_you 1 and running 0, after approval needs_you 0 and running 1.
  - Attention: TASK-30.3 `failed` "Add plan badges", then (before approval only) TASK-30.1 `needs_you` "Add a pricing page" with lead "demo-5".
  - Approvals (before approval only): thread "demo-5", card `DESIGN_CARD = "demo-design"`, title "Add a pricing page", message `"**What changes**\n\nA pricing page with three plans and a link to checkout.\n\n**Acceptance criteria** (4 scenarios)"`.
  - These states follow the desktop rules of Decision 1 (`sharedBlockers` of step 2 is empty, so the waiting rows name their blockers).
- Row progress (needs `jk` merged, which brings PR #243's `workflow_progress`): the summary of "Run epic TASK-30" (`demo-8`) carries `workflow_progress` "1 of 6 merged - 1 needs you - 1 failed" before approval. `approve_design` sets it to "1 of 6 merged - 1 failed - 1 running" in the summary it sends in its change. These are the texts that the desktop's `workflowProgressText(workflowCounts(...))` gives for this board (merged 1, total 6, needs you 1, failed 1, running 0, then needs you 0 and running 1); the demo has no desktop, so it holds them as fixed strings next to the board. "Plan the docs site" (`demo-12`) keeps `jk`'s "0 of 1 merged - 1 running".
- `board_for` returns `None` for every other thread, "Plan the docs site" (`demo-12`) included, so those threads show no Workflow tab.
- Approving: in the command handler, before the existing card guard, a command for thread "demo-5" whose action is `Answer { card: DESIGN_CARD, option, .. }` is handled by a new `fn approve_design(&mut self, id, option)`: when `design_approved` is already set, refuse with "This card is already closed."; when `option != Some(0)`, refuse with "Unknown option."; otherwise set `design_approved`, set `needs_you` false on the "demo-5" pill in `demo-8`'s `workflow_threads`, answer `command_result` ok, and send `self.change(vec![demo-8's summary], None)` with `workflow` set to `self.board_for("demo-8")` when `demo-8` is open.

### 9. Workflow progress on the thread list

The user asked for full display parity, including the desktop sidebar's progress line on a workflow thread's row (TASK-352). Checked: PR #243 ("iOS workflow row badges", merged into `jk` on 2026-12-24) already delivers it, with specs and tests at each layer:
- Protocol: optional `ThreadSummary.workflow_progress`, no version bump (`remote-protocol`).
- Desktop: `projectThreads` sets it from `ThreadListEntry.workflowProgress` of `buildThreadSidebarModel`, which is `workflowProgressText(workflowCounts(workflow, ui))`. That is the same function the sidebar draws from, so there is no second copy of the counting rules. Covered by the `desktop-remote-api` scenario "A workflow thread carries the sidebar's progress text and it follows the workflow".
- Core: `ThreadRow.workflow_progress`, updated by every change that carries the thread (`remote-client-core`, "A thread row carries a workflow thread's progress text").
- iOS: `ThreadRowView` shows the "Workflow" tag and the progress line (`thread-<id>-progress`).

This branch was cut before that merge. So this change only (1) merges `jk`, and (2) makes the demo epic row agree with this change's demo board and follow the approval (Decision 7). `jk`'s demo row says "1 of 2 merged - 1 needs you", which the 6-subtask board contradicts. The `ios-app` requirement "A workflow row shows the Workflow tag and its progress line" is modified: its scenario gets the new demo text and an approval step, with the same test name. Adding desktop or core scenarios would test the same rule twice, so there are none. The desktop wording is "<merged> of <total> merged - <n> needs you - <n> failed - <n> running" with a separate "Workflow" tag. It is not "Workflow: TASK-30 - 2 of 6 done"; the phone follows the desktop.

### 10. Demo UI tests that failed on `jk`

Three demo tests failed on this branch and on clean `jk`. I ran them on this branch at `c1f7cfb9a` and read the result bundle:

- `testTaskPillsAndReadOnlyWorker` and `testWorkerPillsShowTheirModelMark` fail at `DemoTests.swift:284`, in `openWorkflowAndCheckPills`. It waits for the row `thread-demo-8-title` without scrolling. The thread list is a lazy list, so a row below the screen does not exist for the test. Two `jk` commits on 2026-12-25 added top-level demo rows above "Run epic TASK-30" (demo-8): `28fd61309` (the quiet-mark rows demo-19 to demo-22) and `b66a11e67` (the queue thread). That pushed demo-8 off the first screen.
- `testQuietMarksShowOnRowsAndPills` fails at `DemoTests+QuietMarks.swift:37`: `pill-demo-19` never shows. Its private `scrollTo` only swipes up, at most 3 times. After the loop reached demo-22, demo-19 was above the screen. `openThread` tapped the off-screen row anyway, and the tap landed on another row. The failure's UI hierarchy shows the thread "Refactor the router" open. `openThread` only waits for `composer-field`, which every writable thread has, so it did not notice the wrong thread.
- No app regression: the app opened the row that was tapped, and the merge `0a876a779` does not explain any of the three failures. The cause is in the tests. `openThread` taps rows without bringing them on screen and never checks which thread opened. Five private helpers (`openLowThread` in `+Intent`, `scrollTo` in `+QuietMarks`, `revealRow` and three inline loops in `+Pills`, one loop in `+Queue`) work around this with swipe-up-only loops that assume a row order.

Fix, in the tests only:
- New `func revealRow(_ app: XCUIApplication, id: String)` in `DemoTests.swift`. It returns at once when `thread-<id>-title` is hittable. Otherwise it swipes the list up, up to 6 times, until the row is hittable, then down, up to 12 times. Then it asserts `isHittable` with the message "<id> is on screen".
- `openThread(_:id:)` calls `revealRow` first, asserts that the row is hittable (XCUITest's `tap()` would otherwise scroll an off-screen row into view by itself and hide a broken reveal), and reads the row title's `label`. After the tap it waits up to 10 seconds for `app.navigationBars[label]`, and keeps the `composer-field` wait. A tap that opens another thread then fails at once, at the tap.
- `openWorkflowAndCheckPills` calls `revealRow(app, id: "demo-8")` before its existence and mark checks.
- Delete the private helpers named above. Every caller uses `revealRow` or `openThread`. Callers that open read-only threads, with no composer, use `revealRow`, tap the title, and keep their own read-only wait.

A second cause, found by the implementer during build and checked in `crates/pi-remote-core/src/demo.rs`: two demo threads share the id `demo-19`. One is the queue thread "Refactor the router" (around line 439, from PR #249). The other is the quiet-mark lead "Add a search box" (around line 470, from PR #248), whose pill, worker (`task_lead: Some("demo-19")`) and test also use `demo-19`. No other id repeats (ids demo-1 to demo-24; `demo-25` is free). Both rows carry the identifier `thread-demo-19-title`, and opening `demo-19` opens the first match, the queue thread. So the quiet-mark test fails at the new navigation bar check even with the row on screen. That is also why the old test's tap landed on "Refactor the router".

Fix: the queue thread gets the free id `demo-25`, in its summary and wherever the demo refers to it. `DemoTests+Queue.swift` opens `demo-25`. The quiet-mark lead keeps `demo-19`, so the quiet-mark test and its pills do not change. Guard: `DemoHost::new()` ends with `debug_assert!` that every thread's `summary.id` is unique, with the message "demo thread ids must be unique: <id>". Every core demo test builds the host in a debug build, so a repeated id fails `cargo test -p pi-remote-core` at once. The crate keeps its tests under `tests/`, and `DemoHost` is crate-private, so an assert is cheaper than a new test entry point.

Why `jk` CI did not catch it: the CI of `jk` (`.github/workflows/fork-ci.yml`) runs only `node apps/ios/scripts/ios.mjs lint`, on Linux. Nothing in CI builds the iOS app or runs the iOS UI tests. So Swift build warnings, broken merges and failing UI tests on `jk` show only when someone runs the tests on a Mac. Adding an iOS CI job is out of scope; the lead offers it to the user separately.

### 8. iOS test tooling

The iOS UI checks of this change hung during build. The worktree's simulator was stuck, so every `simctl` call hung. Parallel runs in one worktree also shared one simulator and one derived data folder. `apps/ios/scripts/ios.mjs` changes (commit 6315f9307), with no change to any check command:

- `ios.mjs test` takes a lock per worktree first: a kernel `flock` on the file `target/ios-test.flock`. Since review fix round 2, Node opens the file itself and locks that open file with `lockf -s 3` (the fd form of `/usr/bin/lockf`). It passes the same descriptor as fd 3 to every process the run starts. The lock then lives until the last holder ends: a SIGKILLed Node no longer frees it while its `xcodebuild` still runs. Round 1 had a `lockf` child that ended when its stdin pipe closed. A second run waits until the lock is free. The kernel frees the lock when its holder ends, also on SIGKILL, so there is no pid and no takeover. This replaced a folder holding a pid, which review fix round 1 showed could block forever (a folder with no pid) or let two runs in (two waiters taking a dead owner's lock).
- `run()` gets a `timeoutMs` option. The `simctl` calls that reset the app have a 60 second limit.
- A simulator that does not answer in time is shut down, deleted and replaced by a new one. When the old one cannot be deleted, or the new one does not answer either, the run fails with a clear error before any `xcodebuild` call.
- So the test can run fast and away from the real lock, two environment variables override the defaults: `PI_IOS_TEST_LOCK` sets the lock file, and `PI_IOS_SIMCTL_MS` sets the reset limit in milliseconds. This follows the existing `PI_IOS_FINISH_MS`.
- The main `ios-app` requirement "UI test runs reuse one simulator per worktree" said the script never shuts down or deletes the simulator. It now says so only for a simulator that answers. Its two scenarios do not change.

The test is `parallel test runs of one worktree take turns and a simulator that does not answer is replaced` in `apps/ios/scripts/ios.test.mjs`. It uses the file's fake `xcrun` and fake `xcodebuild`. The fake `xcrun` gets a mode that hangs on `simctl uninstall` for the first simulator or for every simulator, and the fake `xcodebuild` gets a mode that records its start and end and passes after 2 seconds.

The check command is `node --test --test-reporter=tap --test-name-pattern="^<name>$" apps/ios/scripts/ios.test.mjs | grep -Eq "^ok [0-9]+ - <name>$"`. Checked: `node --test --test-name-pattern` alone exits 0 when no test matches (Node 26.4.0 reports the file as one passing test). With the TAP reporter, a passing test prints `ok <n> - <name>` and a failing one prints `not ok <n> - <name>`. So the grep exits 0 only when the named test ran and passed. The command exited 0 for the existing "prune deletes only the simulators of removed worktrees", and 1 for a name that does not exist. With a throwaway test file it also exited 1 for a failing test and 0 for a passing one. Run now, before the test exists, the scenario's command exits 1.

## Risks / Trade-offs

- **The renderer refactor.** The board component changes how it gets its numbers, not what it draws. The existing e2e tests of the board (statuses, steps, summary and attention, fold, highlight, batch approval, step toggles, tab placement) are the regression check and must stay green unchanged.
- **The phone wording is built in two places.** The desktop computes every rule (status kinds, status texts, attention order, shared blockers, fold rule inputs, approvals). The core only turns numbers into fixed texts ("1 of 6 done", "Approve 2 designs"). A desktop wording change needs the same change in `app.rs`; the core scenario pins each text.
- **A board over the size limit** is left out, so that thread shows no Workflow tab. It needs more than about 60 subtasks with long errors.
- **The opening tab before the first snapshot.** If the user taps the button before the snapshot with the board arrives, the sheet opens on Intent and the Workflow tab appears when the board does.
- **Approval answers go through the phone's card path** (`answerCardFromPhone`), not the desktop board's `respondToHostUiRequest`. Both end in `respondToCard` with `confirmed: true`. The phone path also records the question's outcome, as a phone answer to the same card in the thread already does.

## Size

The change has 18 scenarios of its own: the 16 below, the modified `jk` scenario "Workflow rows show the tag and the progress line, other rows do not" (Decision 9), and "The pill and quiet-mark demo tests pass whatever the demo row order" (Decision 10). The 16 are: 1 protocol, 2 desktop projection, 5 core (3 of them the modified intent requirement, which keeps its 3 scenarios, 2 of them reworded), 7 iOS app (4 of them the reworded intent scenarios) and 1 iOS test tooling. The ios-app delta also carries the 2 scenarios of the modified requirement "UI test runs reuse one simulator per worktree" unchanged, because a modified requirement lists all its scenarios, so the delta files hold 20.

Decision: one change, one pull request, as the user chose. The pieces only work together: the board needs the protocol, the projection, the core and the iPhone sheet before a user sees anything, and the always-present button is the frame the Workflow tab lives in.

The split the designer offered, which the user did not take:

1. "Phone side panel button with the Intent tab": the always-present button, the sheet with the Intent tab, the core's always-present intent and the empty-line demo thread (4 iOS scenarios, 2 reworded core scenarios). Usable on its own.
2. "Workflow tab on the phone": the shared board function, the protocol field, the projection, the core board and approve, the demo board and the three workflow UI tests (9 scenarios). It waits on slice 1.

## Review bar

What the scenario checks prove:

- The wire form of the board round-trips and an old snapshot is unchanged.
- The desktop projection sends the board that the shared desktop function computes, with every status kind, status text, attention order, shared hint, lead rule and approval, live on a card change and silent when nothing changed; it cuts long texts and keeps every message within the frame limit, also for a board too big to send.
- The core mirrors the board, words every text like the desktop, folds done rows, ignores a change meant for the old thread, always has an intent, and sends one answer per listed approval to its own lead with the pending and error rules.
- The demo epic row's progress line matches its board and follows an approval (iOS against the demo). The desktop projection and the core row of the progress text are covered by `jk`'s existing scenarios (Decision 9).
- The demo UI tests open rows wherever they sit in the list and notice a tap that opens the wrong thread. The three tests that failed on `jk` pass, and the whole demo suite passes on this branch (Decision 10).
- The iOS test tooling: parallel runs of one worktree take turns, a lock of a dead owner is taken over, a simulator that does not answer is replaced once, and a second one that does not answer fails the run before `xcodebuild`, all with a fake `xcrun` and `xcodebuild`.
- The iOS app, against the demo: the button on every thread screen, the tab order and opening tab for plain and workflow threads, the empty line, the board's texts and states, the fold and step toggle, opening a lead from a row and from an attention item, approving designs with a live update of the open sheet, and the layout and touch rules for the button.

What they leave out (accepted risks):

- No test runs a real phone against a real desktop for the board. The bridge only forwards protocol messages; each side is tested at its edge, and the desktop side of an approval is the card path that "A card answer from the phone takes the window's path" already covers.
- The desktop board refactor has no new test; the existing board e2e tests cover it.
- Visual styling of the sheet and the board: icons, colours, progress bars, spacing. The layout probe and the 44-point touch check do not walk the sheet.
- Diagrams inside approval messages on the phone.
- The "Approving..." indicator on the phone (the demo answers at once).
