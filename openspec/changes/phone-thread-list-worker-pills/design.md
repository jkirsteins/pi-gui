## Context

TASK-228 (OpenSpec change `worker-pills`, merged into `jk` as `610388fe`, PR #188) changed the desktop:

- The sidebar lists a task's lead only. Its workers and helpers have no row. The lead's row rolls up their running and waiting states.
- A rolled-up running mark is a neutral grey spinner (`--status-running-muted`, `data-running-source="rolled-up"`). A thread that runs itself has the green spinner. `runningSource(entry)` in `apps/desktop/contracts/thread-groups.ts` returns `"own"`, `"rolled-up"` or undefined.
- A pill row above the message box shows "Lead", one pill per worker role that has an unarchived thread, and one pill per unarchived helper.
- A worker or helper is read-only. The message box is replaced by the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." and a "Chat with Lead" button.
- `apps/desktop/contracts/task-threads.ts` holds the rules: `isTaskWorkspace`, `taskLeadOf(input, ref)` and `taskThreadsOf(input, ref)`. `taskThreadsOf` returns the pill list: the lead first with label "Lead", then workers in role order with their role labels, then helpers oldest first with their thread titles.
- Task members stay in `buildThreadSidebarModel(...).recencyOrder`, with `taskMember: true`.

Epic workflows (already on `jk`): `state.workflows[]` holds each workflow thread and its `nodes`. A node has `taskId`, `title`, `ordinal` and, once started, `lead` (the subtask lead's thread). `buildThreadSidebarModel` turns each `node.lead` into a link from the workflow thread to the lead (`workflowLinks`). So in the sidebar a subtask lead is nested under its workflow row (its entry has `parentKey` set to the workflow's key), and the workflow row has `isWorkflow: true`. The workflow row rolls up its subtask leads, and through them their workers.

Today the phone (`apps/desktop/electron/remote/phone-projection.ts`) sends one flat `ThreadSummary` per thread of `recencyOrder`. The Rust core (`crates/pi-remote-core`) shows them grouped by project. The iOS app only draws the core's view model.

This change makes the phone match the desktop, and adds a pill row for a workflow's subtask leads. It is backlog task TASK-360.39.

## Goals / Non-Goals

**Goals:**

- The phone's list shows task leads, workflow threads and other threads, but no task member and no workflow subtask lead.
- The open thread of a task shows the lead's pill row, in the desktop's order and with the desktop's labels.
- The open workflow thread shows a pill row: its own pill, then one pill per subtask lead. A subtask lead opens with its own task pills.
- A worker or helper is read-only on the phone, with the desktop's notice and "Chat with Lead". Workflow threads and subtask leads stay writable.
- A list row tells rolled-up running (grey) from own running (green), as the desktop does.
- All role, workflow and roll-up data comes from the desktop's contracts. The phone adds no rule of its own.
- Older phones keep working.

**Non-Goals:**

- The desktop UI (TASK-228, TASK-228.1).
- Refusing user messages to workers in the desktop, on any path (TASK-228.2).
- A "Chat with Workflow" button, and read-only subtask leads (TASK-228.1).
- An expand and collapse nesting list on the phone. The epic workflow thread files that in the backlog.
- Cards, pairing, transcript rendering, the iPad layout (TASK-360.28) and new threads from the phone (TASK-360.11).
- Nesting non-task child threads in the phone list. Today they are listed flat, and they stay so.

## Decisions

### 1. Protocol: optional fields on `ThreadSummary`

In `crates/pi-remote-protocol/src/envelope.rs`:

```rust
/// One pill of a pill row, as the desktop computes it.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TaskThread {
    /// The thread id.
    pub id: String,
    /// The label to show.
    pub label: String,
    /// The run state of the thread itself.
    pub status: ThreadStatus,
    /// Whether the pill shows the needs-you mark.
    pub needs_you: bool,
    /// Whether the pill shows the grey running mark: threads under it run, the thread itself does not.
    #[serde(default, skip_serializing_if = "is_false")]
    pub rolled_up_running: bool,
}

// New fields of ThreadSummary, after needs_you:
/// Whether the row shows the grey running mark: threads under it run, the thread itself does not.
#[serde(default, skip_serializing_if = "is_false")]
pub rolled_up_running: bool,
/// The id of the task's lead, when this thread is a worker or helper of a task.
#[serde(default, skip_serializing_if = "Option::is_none")]
pub task_lead: Option<String>,
/// The pills of the task, when this thread is a task's lead: the lead first, in the desktop's order.
#[serde(default, skip_serializing_if = "Vec::is_empty")]
pub task_threads: Vec<TaskThread>,
/// The id of the workflow thread, when this thread is a subtask lead of an epic workflow.
#[serde(default, skip_serializing_if = "Option::is_none")]
pub workflow_thread: Option<String>,
/// The pills of a workflow thread: its own pill first, then its subtask leads.
#[serde(default, skip_serializing_if = "Vec::is_empty")]
pub workflow_threads: Vec<TaskThread>,
```

Add a private `fn is_false(value: &bool) -> bool { !*value }` to the file. Regenerate both generated files with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.

Why these fields:

- The core needs to know which threads to hide and where "Chat with Lead" goes. `task_lead` and `workflow_thread` give both. They are separate because a worker is read-only and a subtask lead is not.
- Each pill list is sent ready-made, in the desktop's order and with labels. The core needs no role table and no ordering rule.
- **Grey spinner: a wire field, not a core rule.** The core could tell rolled-up running for a task lead from `task_threads` alone. It cannot for a workflow thread: a subtask lead is often idle while its own workers run, and those workers are not in the workflow's pills. A plain parent thread also rolls up its children on the desktop. So the desktop sends its own answer, `runningSource(entry) === "rolled-up"`, and the core copies no roll-up rule. The field is false and left out in every other case, so it costs nothing for most threads.

Members and subtask leads stay in the projected list as their own `ThreadSummary`. So `subscribe` to them works as it does today (`phone-view.ts` opens only listed threads), and the core has their title and status for the open thread.

Older phones: today's core decodes a `ThreadSummary` with unknown fields and drops them (spike 1). An older phone shows the list flat, as today, with no grey spinner.

### 2. Desktop projection

In `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`), build one `Map` from session key to entry over `model.recencyOrder` before the loop. Then for each entry, with `ref = { workspaceId: entry.workspaceId, sessionId: entry.session.id }`:

- `rolled_up_running: runningSource(entry) === "rolled-up"`. Leave it out when false.
- **Task fields.** `lead = taskLeadOf(state, ref)`. When `lead` is set and is not `ref` itself, set `task_lead: sessionKey(lead)`. When the thread is its own lead and `taskThreadsOf(state, ref)` is set and not empty, set `task_threads` to its entries mapped with the **own** marks of the pill thread's entry `e` (as the desktop pill draws them):
  - `id`: `sessionKey(pill)`, `label`: `cutTitle(pill.label)`.
  - `status`: `THREAD_STATUS[e.session.status]`.
  - `needs_you`: `threadIndicator({ ...e, children: undefined }) === "waiting"`.
  - `rolled_up_running`: false.
  - A pill thread with no entry gets `status` idle and `needs_you` false. TASK-228 draws "none" in that case too.
- **Workflow fields.** The parent of an entry is the entry named by `entry.parentKey`.
  - When the parent has `isWorkflow` and the entry is the `lead` of a node of that workflow (in `state.workflows`), set `workflow_thread` to the parent's id. This is the sidebar's own nesting, so it follows the sidebar's rules (an archived or pinned lead is not nested, so it gets no field and stays listed). A plain child thread of the workflow thread is not a node lead, so it stays listed, as today.
  - When the entry has `isWorkflow`, set `workflow_threads`: first the workflow's own pill (`label` "Workflow", own marks as for task pills). Then one pill per child of the entry (`entry.children`) that is a node lead of this workflow, ordered by node `ordinal`, then `taskId` with numeric compare. Export the comparator in `apps/desktop/contracts/workflow-order.ts` as `compareWorkflowNodes` and reuse it. Each subtask pill has `label`: the node's `taskId`, and the **rolled-up** marks of its nested row (as the desktop sidebar draws that row): `status` own, `needs_you: threadIndicator(child) === "waiting"`, `rolled_up_running: runningSource(child) === "rolled-up"`.
- Every other field keeps today's rule. A lead's `needs_you` keeps the rolled-up `threadIndicator(entry)`.

The fields add bytes, and `LIST_BUDGET_BYTES` already counts every summary, so the list may hold fewer threads.

### 3. Core: list, marks, pill row and read-only box

The core keeps the summaries as sent (`Mirror.threads`). In `crates/pi-remote-core/src/view.rs`:

```rust
// New variant of ThreadIndicatorView, after Ready:
/// Threads under this one run; it does not run itself. Drawn as the grey spinner.
RunningRolledUp,

/// One pill of the open thread's pill row.
pub struct PillView {
    /// The thread id; open it with `Event::OpenThread`.
    pub id: String,
    /// The label to show.
    pub label: String,
    /// Whether this pill is the open thread.
    pub selected: bool,
    /// The status mark.
    pub indicator: ThreadIndicatorView,
}

/// What a read-only worker or helper shows in place of the composer.
pub struct ReadOnlyView {
    /// "Subagents are read-only. The Lead Agent coordinates with them as necessary."
    pub notice: String,
    /// The lead's thread id; "Chat with Lead" opens it with `Event::OpenThread`.
    pub lead: String,
}

// New fields of ThreadView:
/// The pill row; empty when the thread has none.
pub pills: Vec<PillView>,
/// Set when the thread is a worker or helper.
pub read_only: Option<ReadOnlyView>,
```

Rules:

- **Mark.** The existing `indicator` rule in `src/mirror.rs` gets one step, in the desktop's order: `Waiting` when `needs_you`; `Running` when the status is running; `Ready` for a ready stage; `RunningRolledUp` when `rolled_up_running`; `Failed`; else `None`. The same rule makes list row marks and pill marks (a pill has no stage).
- **List.** `Mirror::projects_view` leaves out every summary with `task_lead` or `workflow_thread` set. A project whose only threads are hidden has no row, as a project with no thread has none today. `ThreadRow.status` stays the thread's own status.
- **Pills.** For the open summary:
  - When it has `workflow_threads`, `pills` is that list.
  - Else the lead summary is the summary named by its `task_lead`, or the open summary itself when it has `task_threads`. `pills` is that lead summary's `task_threads`.
  - Else `pills` is empty. This also covers a lead that is not listed.
  - Each pill keeps the sent order, has `selected` equal to `pill.id == open id`, and its `indicator` from the mark rule.
- **Read-only.** `read_only` is set only when the open summary has `task_lead`. Its `lead` is that id. Then `Model::allowed()` returns `[false; 4]`, so the composer allows nothing and `act` drops `Send`, `Steer`, `Queue` and `Stop`. A workflow thread and a subtask lead keep the normal composer. A card on a member thread can still be answered: `Event::Send` with a shown card goes to `answer`, as today, because cards are out of scope.
- **Switching.** A pill tap and "Chat with Lead" send the existing `Event::OpenThread { thread }`. No new event exists.

### 4. iOS

`apps/ios/Pi/Views/ThreadScreen.swift` draws, from the core's `ThreadView`:

- When `pills` is not empty: a horizontal row of pills right above the composer. Each pill is a `Button` with `.accessibilityIdentifier("pill-\(pill.id)")`, its `label` shown with `Text(verbatim:)`, and `.accessibilityAddTraits(.isSelected)` when `selected`. It shows the green spinner for `Running`, the grey spinner for `RunningRolledUp`, a dot for `Waiting`, and the selected style for `selected`. It sets `.accessibilityValue` to its mark: `running`, `running-rolled-up`, `waiting`, `ready`, `failed` or `none`. A tap sends `OpenThread` with the pill's `id`. Put the row in a new file `apps/ios/Pi/Views/TaskPillRow.swift`. Use the colours and fonts of `apps/ios/Pi/Theme/Theme.swift` (TASK-360.31).
- When `read_only` is set: in place of `ComposerBar`, a box with the `notice` text (`.accessibilityIdentifier("read-only-notice")`) and a "Chat with Lead" button that sends `OpenThread` with `read_only.lead`. The card bar stays as it is.
- `apps/ios/Pi/Views/ThreadRowView.swift` draws `.runningRolledUp` as `RunningSpinner` in the theme's muted colour (`Theme.Palette.mutedStrong`), with the mark label "Running in subthreads" (`.running` keeps the label "Running"). `RunningSpinner` (`ThreadRowView.swift`, line 134 on 2026-12-17) takes no colour today: its arc is hard-coded to `Theme.Palette.success`. Add a stored property `var color: Color = Theme.Palette.success` and stroke the arc with `color`. Existing callers keep the green default. The grey mark is `RunningSpinner(color: Theme.Palette.mutedStrong)`, in the list row and in `TaskPillRow.swift`.

The guardrails of TASK-360.20 apply: Swift 6, warnings as errors, SwiftLint and swift-format.

### 4a. A workflow and a task in the demo

The UI tests run against the demo host inside the core (`crates/pi-remote-core/src/demo.rs`, started by "Try demo"), as every test in `apps/ios/PiUITests/DemoTests.swift` does. The demo gets one workflow and one task in project `demo-website`, after `demo-4`, with no stream. The implementer runs, so the UI test can see a green and a grey mark that never change:

- `demo-8` "Run epic TASK-30", idle, no stage, `rolled_up_running` true, `workflow_threads`: `demo-8` "Workflow" (idle), `demo-5` "TASK-30.1" (idle, `rolled_up_running` true), neither needing the user.
- `demo-5` "Add a pricing page", idle, stage `build`, backlog task `TASK-30.1`, `rolled_up_running` true, `workflow_thread` `demo-8`, `task_threads`: `demo-5` "Lead" (idle), `demo-6` "Designer" (idle), `demo-7` "Implementer" (running), none needing the user.
- `demo-6` "Designer: Add a pricing page" (idle) and `demo-7` "Implementer: Add a pricing page" (running), each with `task_lead` `demo-5`.

These are the values the desktop would send for this tree (Decision 2): only `demo-7` runs itself, so `demo-5` and `demo-8` roll it up.

A running thread with no stream is safe in the demo. `DemoHost::tick` changes only threads that have a `stream` (`stream_tick` skips the rest), and `Model::on_demo_tick` sends the next timer in every case, whatever a thread's status. So `demo-7` stays running, its summary is never sent again, and the timer runs as before. The cargo demo tests wait only on `demo-1` and `demo-3`. The core drops every composer action on `demo-7`, so no stop can reach the demo.
- Each has `history(4)` as entries.

The `summary` helper of the demo leaves every new field empty or false. The new threads set their fields after the call. The demo keeps answering commands for any thread. The core already drops composer actions on `demo-6` and `demo-7` (Decision 3).

Other demo tests: `testThreadListMirrorsTheSidebar` checks the four old rows and their relative order only (and is skipped, TASK-360.37). `LayoutTests` and the cargo demo tests open `demo-1` to `demo-3` only. So the new rows break no existing check.

### 7. A pill row wider than the screen (pending approval: the user decided on 2026-12-17; the specs follow when design reopens)

The row is one line that scrolls sideways and never wraps, unlike the desktop, which wraps. The current `TaskPillRow` is already a horizontal `ScrollView` with an `HStack`, so it never wraps.

**Core** (`crates/pi-remote-core/src/view.rs`, `src/app.rs`). New fields of `ThreadView`, computed from `pills`:

```rust
/// The index in `pills` of the selected pill.
pub selected_pill: Option<u32>,
/// The lowest index in `pills` of a pill with the `Waiting` mark.
pub first_waiting_pill: Option<u32>,
/// The highest index in `pills` of a pill with the `Waiting` mark.
pub last_waiting_pill: Option<u32>,
```

These are the only rules the view needs. A needs-you dot shows at the leading edge when `first_waiting_pill` is lower than the lowest visible pill index. It shows at the trailing edge when `last_waiting_pill` is higher than the highest visible index. The view only measures which pills are visible.

**iOS** (`apps/ios/Pi/Views/TaskPillRow.swift`). All the APIs below are in the iOS 18.0 SDK, which is the app's deployment target (`apps/ios/project.yml`). I checked them in the installed SDK's SwiftUI and SwiftUICore interfaces: `onScrollVisibilityChange(threshold:_:)` and `onScrollGeometryChange(for:of:action:)` are iOS 18.0, `ScrollGeometry` has `visibleRect` and `contentSize`, and `ScrollViewProxy.scrollTo(_:anchor:)` is iOS 14.0. No screen in the app fades an edge or scrolls to an item today, so there is no local pattern to follow. These are the plain SwiftUI tools.

- **Selected pill in view.** Wrap the `ScrollView` in `ScrollViewReader`. Give each pill `.id(pill.id)`. In `.onAppear` and in `.onChange(of: selectedPillId)`, call `proxy.scrollTo(selectedPillId, anchor: .center)`. The change uses `withAnimation`. `selectedPillId` is `pills[selected_pill].id`.
- **Visible pills.** Keep `@State private var visible: Set<Int>`. Give each pill `.onScrollVisibilityChange(threshold: 0.5) { shown in ... }`, which inserts or removes its index. A pill counts as out of view when less than half of it shows.
- **Fade.** Keep `@State private var fade: (leading: Bool, trailing: Bool)`. Fill it with `.onScrollGeometryChange(for: FadeEdges.self)`, where `FadeEdges` is a small `Equatable` struct: leading is `visibleRect.minX > 1`, and trailing is `visibleRect.maxX < contentSize.width - 1`. Draw the fade as a `.mask` on the `ScrollView`: a horizontal `LinearGradient` that goes from clear to black over `Theme.Space.xl` (24 pt) at each faded edge, and solid black elsewhere.
- **Needs-you dots.** In an `.overlay` at each edge, draw the dot the pill row already uses for `Waiting`: `Circle().fill(Theme.Palette.warning).frame(width: 8, height: 8)`. It has `.accessibilityLabel("Needs you")` and the identifier `pill-row-waiting-leading` or `pill-row-waiting-trailing`. It shows when the core rule above holds for the current `visible` set. No dot shows while `visible` is empty (before the first layout).
- **Test hooks.** The row's container gets `.accessibilityElement(children: .contain)`, the identifier `pill-row` and an `.accessibilityValue` naming the faded edges: `""`, `"fade-leading"`, `"fade-trailing"` or `"fade-leading fade-trailing"`. The children stay accessible.

**Demo** (`crates/pi-remote-core/src/demo.rs`). A task whose pills are wider than any iPhone, in project `demo-website`, after the existing threads:

- `demo-9` "Write the release notes", idle, needs the user (rolled up from `demo-11`), `task_threads`: `demo-9` "Lead" (idle), `demo-10` "Check every link in the release notes draft" (idle), `demo-11` "Spell check the release notes before they ship" (idle, needs the user).
- `demo-10` and `demo-11` with those titles, `task_lead` `demo-9`, idle, `history(4)`. `demo-11` needs the user.

The two helper labels are about 280 pt each in `Theme.Font.rowMeta` (footnote), so the row is over 600 pt wide. That is wider than every iPhone in portrait (430 pt at most). `ios.mjs` picks the first iPhone device type of the newest runtime (`newestPhone`). The threads have no stream, so the demo timer does not change (see Decision 4a). The new row needs the user, which is the existing `Waiting` row mark. No existing test opens or counts it.

### 5. No refusal in the desktop

The phone stays read-only at the core only. The desktop does not refuse phone commands to workers in this change. Reasons: TASK-228.2 adds refusal of user messages to workers in main on every path, and phone commands reach the same main paths (`phone-commands.ts` calls `host.commands`). A second refusal rule only for the phone would duplicate that rule and could drift from it. Until TASK-228.2 lands, an older phone or a hand-made client can still send to a worker. That is the same gap the desktop accepts until TASK-228.2.

### 6. Dependency on TASK-228

TASK-228 is merged into `jk` (`610388fe`). The implementer merges `jk` first. Nothing from TASK-228 is copied.

## Spikes and assumptions

1. **Today's core ignores unknown `ThreadSummary` fields.** In `/tmp/spike-summary-APf3`, a binary that depends on this worktree's `pi-remote-protocol` decodes a `state_snapshot` whose threads carry `task_threads` and `task_lead`. It decodes, and serializing it back drops both fields. No type in the crate uses `deny_unknown_fields`. So an older phone keeps working and shows the flat list.
2. **The phone opens only listed threads.** Code reading: `PhoneView.refresh` in `apps/desktop/electron/remote/phone-view.ts` projects a transcript only when the open thread is in the projected list. So hidden threads stay listed (Decision 1).
3. **The core's composer gate already drops actions.** Code reading: `Model::act` in `crates/pi-remote-core/src/app.rs` sends nothing when `allowed()` is false for the action. So read-only needs only the change to `allowed()`.
4. **The UI tests already have a host without a desktop.** Code reading: `DemoTests.launchDemo` taps "Try demo", and the core's `DemoHost` feeds its pushes through the same mirror as a desktop. `ios.mjs` passes `--only` to `xcodebuild` as `-only-testing:<Target/Class/test>` (`apps/ios/scripts/ios.mjs`, `runOnSimulator`), so `--only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker` runs that one test. Today `ios.mjs test` creates a new simulator per run and deletes it after; TASK-360.32 changes it to reuse one named simulator per worktree.
5. **TASK-228's code on `jk` (read with `git show origin/jk:...` on 2026-12-17).** `task-threads.ts` exports `isTaskWorkspace`, `taskLeadOf`, `taskThreadsOf`, `WORKER_ROLES` and `WORKER_ROLE_LABELS` as approved. `thread-groups.ts` exports `runningSource(entry)`, sets `taskMember` and `isWorkflow`, keeps task members in `recencyOrder`, and nests subtask leads under their workflow through `workflowLinks` built from `workflow.nodes[].lead` (so their entries have `parentKey`). `workflow-order.ts` orders nodes with a private `compareNodes` (ordinal, then `taskId` numeric). `WorkflowNodeView` has `taskId`, `title`, `ordinal` and `lead`.
6. **Why the core cannot derive the grey spinner.** In `threadIndicator`, a row's nested run comes from any thread nested under it at any depth. A workflow row's nested threads include its subtask leads' workers (nesting is recursive), and those workers are in no pill list the workflow sends. So the core cannot rebuild the answer from the pills (Decision 1).

## Risks / Trade-offs

- A hidden thread whose lead or workflow thread does not fit the list budget is hidden, and its parent is not listed. The user cannot reach it from the phone. This needs more than 100 threads or 32 KB of summaries. The desktop sidebar has no budget, so it does not have this case.
- A pill whose thread did not fit the list budget shows, but opening it shows no transcript. Same cause, same rarity.
- From a subtask lead there is no pill back to its workflow; the user goes back to the list. "Chat with Workflow" is TASK-228.1.
- Until TASK-228.2, the desktop accepts a phone command to a worker from an older phone (Decision 5).
- A pinned or archived subtask lead is not nested on the desktop, so it is listed on the phone and has no pill, as on the desktop.

## Review bar

The scenario checks prove:

- The protocol fields round-trip, and a `ThreadSummary` without them reads and writes unchanged. The generated types match (existing check).
- The projection's task fields for a task in a worktree with OpenSpec: `task_lead` on workers and helpers (also a helper of a worker), the lead's `task_threads` ids and labels in the desktop's order, no archived member, each pill's own `status` and `needs_you`, the lead's rolled-up `needs_you`, and no task fields on threads outside a task.
- The projection's workflow fields and grey flag: `workflow_thread` on started subtask leads only, the workflow's pills in node order with "Workflow" first and task ids as labels, a subtask pill's rolled-up running and needs-you from its workers, `rolled_up_running` on the workflow row and on a lead row whose worker runs, and not on a thread that runs itself.
- In the core: the list hides members and subtask leads; the green, grey and needs-you list marks; the task pill row of the lead and of a member (order, labels, selected pill, marks), its update after a change, no pills outside a task; the workflow pill row and a subtask lead opening with its own task pills; the read-only view and its notice text, the composer allowing nothing for a member, no command frame for send, steer, queue or stop on a member, and that opening the lead with `OpenThread` gives back the lead's composer; workflow threads and subtask leads keep their composer.
- In the iOS app, on the demo workflow and task: the workflow row's grey mark (its label "Running in subthreads"), the subtask pill's `running-rolled-up` value against the implementer pill's own `running` value, no list row for the subtask lead or the workers, the workflow's pills, a tap on the subtask pill opening the lead with its task pills, the pills and their order above the composer field, the selected pill, a tap on a worker pill showing the read-only notice and "Chat with Lead" with no composer field, and "Chat with Lead" bringing back the lead and its composer field.

- Decision 7 (pending approval): in the core, `selected_pill`, `first_waiting_pill` and `last_waiting_pill` as the selection and the needs-you marks change. In the iOS app, on the overflowing demo task: one line, the `pill-row` fade value at each edge, the selected pill inside the window when the thread opens and after Chat with Lead, and the trailing needs-you dot showing and hiding.

They leave out:

- Decision 7: the look of the fade and of the edge dots, the scroll animation, the leading needs-you dot (the demo has no needs-you pill before the selected one in view), and rows on an iPad.

- The look of the iOS pill row, the read-only box and the marks: the actual colours of the green and grey spinners, spacing, the spinner and dot, light and dark mode. The marks are checked in the core only.
- TASK-228's own rules (roles, order, archived threads, link cycles) and the sidebar's nesting rules. TASK-228 and the sidebar tests check them.
- The list budget cases of Risks.
- A card on a member thread.
- Desktop refusal of commands to workers (TASK-228.2).

These are accepted risks.
