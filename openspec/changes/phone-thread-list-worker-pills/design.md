## Context

TASK-228 (OpenSpec change `worker-pills`, in build in another worktree, not merged yet) changes the desktop:

- The sidebar lists a task's lead only. Its workers and helpers have no row. The lead's row rolls up their running and waiting states.
- A pill row above the message box shows "Lead", one pill per worker role that has an unarchived thread, and one pill per unarchived helper.
- A worker or helper is read-only. The message box is replaced by the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." and a "Chat with Lead" button.
- A shared contract `apps/desktop/contracts/task-threads.ts` holds the rules: `isTaskWorkspace`, `taskLeadOf(input, ref)` and `taskThreadsOf(input, ref)`. `taskThreadsOf` returns the pill list: the lead first with label "Lead", then workers in role order with their role labels, then helpers oldest first with their thread titles. Each entry has `workspaceId`, `sessionId`, `role` and `label`. It returns undefined outside a task. `ChildThreadLink` gets `role?: WorkerRole`, which main fills from the child's brief.
- TASK-228 keeps task members in `buildThreadSidebarModel(...).recencyOrder` (its Decision 4). The phone projection reads that list today, so its output does not change under TASK-228.

Today the phone (`apps/desktop/electron/remote/phone-projection.ts`) sends one flat `ThreadSummary` per thread of `recencyOrder`. The Rust core (`crates/pi-remote-core`) shows them grouped by project. The iOS app only draws the core's view model.

This change makes the phone match TASK-228. It is backlog task TASK-360.39.

## Goals / Non-Goals

**Goals:**

- The phone's list shows task leads and other threads, but no task member.
- The open thread of a task shows the lead's pill row, in the desktop's order and with the desktop's labels.
- A worker or helper is read-only on the phone, with the desktop's notice and "Chat with Lead".
- All role data comes from TASK-228's contract. The phone adds no role logic.
- Older phones keep working.

**Non-Goals:**

- The desktop UI (TASK-228).
- Refusing user messages to workers in the desktop, on any path (TASK-228.2).
- Cards, pairing, transcript rendering, the iPad layout (TASK-360.28) and new threads from the phone (TASK-360.11).
- Nesting non-task child threads in the phone list. Today they are listed flat, and they stay so.

## Decisions

### 1. Protocol: two optional fields on `ThreadSummary`

In `crates/pi-remote-protocol/src/envelope.rs`:

```rust
/// One thread of a task, as the desktop's pill row shows it.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TaskThread {
    /// The thread id.
    pub id: String,
    /// "Lead", the worker's role label, or the helper's thread title.
    pub label: String,
    /// The run state of the thread itself.
    pub status: ThreadStatus,
    /// Whether the thread itself waits for the user.
    pub needs_you: bool,
}

// New fields of ThreadSummary, after needs_you:
/// The id of the task's lead, when this thread is a worker or helper of a task.
#[serde(default, skip_serializing_if = "Option::is_none")]
pub task_lead: Option<String>,
/// The pills of the task, when this thread is a task's lead: the lead first, in the desktop's order.
#[serde(default, skip_serializing_if = "Vec::is_empty")]
pub task_threads: Vec<TaskThread>,
```

Regenerate both generated files with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.

Why these two fields and no role field:

- The core needs to know which threads to hide and where "Chat with Lead" goes. `task_lead` gives both.
- The pill list is sent ready-made, in the desktop's order and with the desktop's labels. The core needs no role table and no ordering rule. The role enum would add a wire type that the phone does not use.
- The pill status is the thread's own state, without its children. This matches the desktop pill, which uses `threadIndicator({ ...entry, children: undefined })`. A member's own `ThreadSummary.needs_you` rolls up its helpers, so it is not the same value.

Members stay in the projected list as their own `ThreadSummary`. So `subscribe` to a member works as it does today (`phone-view.ts` opens only listed threads), and the core has the member's title and status for the open thread.

Older phones: today's core decodes a `ThreadSummary` with unknown fields and drops them (spike 1). An older phone shows the list flat, as today.

### 2. Desktop projection

In `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`), for each entry of `recencyOrder`, with `ref = { workspaceId: entry.workspaceId, sessionId: entry.session.id }`:

- `lead = taskLeadOf(state, ref)`. When `lead` is set and is not `ref` itself, set `task_lead: sessionKey(lead)`.
- `pills = taskThreadsOf(state, ref)`. When the thread is its own lead (`lead` equals `ref`) and `pills` is set, set `task_threads` to `pills` mapped to `TaskThread`:
  - `id`: `sessionKey(pill)`.
  - `label`: `cutTitle(pill.label)` (the same 120-character cut as titles).
  - `status`: `THREAD_STATUS[pillEntry.session.status]`, where `pillEntry` is the pill thread's entry in `model.recencyOrder`.
  - `needs_you`: `threadIndicator({ ...pillEntry, children: undefined }) === "waiting"`.
  - A pill thread with no entry in `recencyOrder` gets `status` idle and `needs_you` false. TASK-228 draws "none" in that case too.
- Leave both fields out otherwise. Every other field keeps today's rule. The lead's `needs_you` keeps the rolled-up `threadIndicator(entry)`.

Build one `Map` from session key to entry over `model.recencyOrder` before the loop. The fields add bytes, and `LIST_BUDGET_BYTES` already counts every summary, so the list may hold fewer threads.

### 3. Core: list, pill row and read-only box

The core keeps the summaries as sent (`Mirror.threads`). New view types in `crates/pi-remote-core/src/view.rs`:

```rust
/// One pill of the open task thread.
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
/// The pill row; empty when the thread is not part of a task.
pub pills: Vec<PillView>,
/// Set when the thread is a worker or helper.
pub read_only: Option<ReadOnlyView>,
```

Rules:

- **List.** `Mirror::projects_view` leaves out every summary with `task_lead` set. A project whose only threads are members has no row, as a project with no thread has none today. The row's `indicator` of a summary with `task_threads` is: `Waiting` when `needs_you`; else `Running` when its own status or any pill's status is running; else today's rule. This copies the desktop lead row's roll-up of running members. `ThreadRow.status` stays the thread's own status.
- **Pills.** For the open summary, the lead summary is the summary named by its `task_lead`, or the open summary itself when it has `task_threads`. `pills` is that lead summary's `task_threads`, in the sent order, each with `selected` equal to `pill.id == open id` and `indicator` from the existing `indicator` rule applied to the pill's `status` and `needs_you`. `pills` is empty when there is no lead summary, for example outside a task or when the lead is not listed.
- **Read-only.** `read_only` is set when the open summary has `task_lead`. Its `lead` is that id. Then `Model::allowed()` returns `[false; 4]`, so the composer allows nothing and `act` drops `Send`, `Steer`, `Queue` and `Stop`. A card on a member thread can still be answered: `Event::Send` with a shown card goes to `answer`, as today, because cards are out of scope.
- **Switching.** A pill tap and "Chat with Lead" send the existing `Event::OpenThread { thread }`. No new event exists.

### 4. iOS

`apps/ios/Pi/Views/ThreadScreen.swift` draws, from the core's `ThreadView`:

- When `pills` is not empty: a horizontal row of pills right above the composer. Each pill is a `Button` with `.accessibilityIdentifier("pill-\(pill.id)")`, its `label` shown with `Text(verbatim:)`, and `.accessibilityAddTraits(.isSelected)` when `selected`. It shows a spinner for `Running`, a dot for `Waiting`, and the selected style for `selected`. A tap sends `OpenThread` with the pill's `id`. Put the row in a new file `apps/ios/Pi/Views/TaskPillRow.swift`. Use the colours and fonts of `apps/ios/Pi/Theme/Theme.swift` (TASK-360.31).
- When `read_only` is set: in place of `ComposerBar`, a box with the `notice` text (`.accessibilityIdentifier("read-only-notice")`) and a "Chat with Lead" button that sends `OpenThread` with `read_only.lead`. The card bar stays as it is.

### 4a. A task in the demo

The UI tests run against the demo host inside the core (`crates/pi-remote-core/src/demo.rs`, started by "Try demo"), as every test in `apps/ios/PiUITests/DemoTests.swift` does. The demo gets one task in project `demo-website`, after `demo-4`, all idle and with no stream, so the demo timer does not change:

- `demo-5` "Add a pricing page", stage `build`, backlog task `TASK-20`, `task_threads`: `demo-5` "Lead", `demo-6` "Designer", `demo-7` "Implementer", each idle and not needing the user.
- `demo-6` "Designer: Add a pricing page" and `demo-7` "Implementer: Add a pricing page", each with `task_lead` `demo-5`.
- Each has `history(4)` as entries.

The `summary` helper of the demo sets `task_lead: None` and `task_threads: Vec::new()`. The three new threads set the fields after the call. The demo keeps answering commands for any thread. The core already drops composer actions on `demo-6` and `demo-7` (Decision 3).

Other demo tests: `testThreadListMirrorsTheSidebar` checks the four old rows and their relative order only (and is skipped, TASK-360.37). `LayoutTests` and the cargo demo tests open `demo-1` to `demo-3` only. So the new rows break no existing check.

The guardrails of TASK-360.20 apply: Swift 6, warnings as errors, SwiftLint and swift-format.

### 5. No refusal in the desktop

The phone stays read-only at the core only. The desktop does not refuse phone commands to workers in this change. Reasons: TASK-228.2 adds refusal of user messages to workers in main on every path, and phone commands reach the same main paths (`phone-commands.ts` calls `host.commands`). A second refusal rule only for the phone would duplicate that rule and could drift from it. Until TASK-228.2 lands, an older phone or a hand-made client can still send to a worker. That is the same gap the desktop accepts until TASK-228.2.

### 6. Dependency on TASK-228

The design uses TASK-228's approved contract (`worker-pills` design, Decision 2). That code is not in `jk` yet. The implementer first merges `jk` after TASK-228's pull request is merged. Nothing from TASK-228 is copied into this worktree. If the merged names differ from the approved contract, use the merged names; the behaviour of this change stays the same.

## Spikes and assumptions

1. **Today's core ignores unknown `ThreadSummary` fields.** In `/tmp/spike-summary-APf3`, a binary that depends on this worktree's `pi-remote-protocol` decodes a `state_snapshot` whose threads carry `task_threads` and `task_lead`. It decodes, and serializing it back drops both fields. No type in the crate uses `deny_unknown_fields`. So an older phone keeps working and shows the flat list.
2. **The phone opens only listed threads.** Code reading: `PhoneView.refresh` in `apps/desktop/electron/remote/phone-view.ts` projects a transcript only when the open thread is in the projected list. So members stay listed (Decision 1).
3. **The core's composer gate already drops actions.** Code reading: `Model::act` in `crates/pi-remote-core/src/app.rs` sends nothing when `allowed()` is false for the action. So read-only needs only the change to `allowed()`.
4. **The UI tests already have a host without a desktop.** Code reading: `DemoTests.launchDemo` taps "Try demo", and the core's `DemoHost` feeds its pushes through the same mirror as a desktop. `ios.mjs` passes `--only` to `xcodebuild` as `-only-testing:<Target/Class/test>` (`apps/ios/scripts/ios.mjs`, `runOnSimulator`), so `--only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker` runs that one test. Today `ios.mjs test` creates a new simulator per run and deletes it after; TASK-360.32 changes it to reuse one named simulator per worktree.
5. **Not checked: TASK-228's code.** `apps/desktop/contracts/task-threads.ts` does not exist yet in TASK-228's worktree (checked 2026-12-17). This design relies on its approved design: the exports and rules of its Decision 2, `ChildThreadLink.role`, and task members staying in `recencyOrder` (its Decision 4). Task 0.1 merges its code before anything else.

## Risks / Trade-offs

- A member whose lead does not fit the list budget is hidden, and its lead is not listed. The user cannot reach it from the phone. This needs more than 100 threads or 32 KB of summaries. The desktop sidebar has no budget, so it does not have this case.
- A pill whose thread did not fit the list budget shows, but opening it shows no transcript. Same cause, same rarity.
- Until TASK-228.2, the desktop accepts a phone command to a worker from an older phone (Decision 5).
- The list row of a lead shows its own status in `ThreadRow.status` and the rolled-up mark in `indicator`. The iOS row draws the mark, so this matches the desktop.

## Review bar

The scenario checks prove:

- The protocol fields round-trip, and a `ThreadSummary` without them reads and writes unchanged. The generated types match (existing check).
- The projection's task fields for a task in a worktree with OpenSpec: `task_lead` on workers and helpers (also a helper of a worker), the lead's `task_threads` ids and labels in the desktop's order, no archived member, each pill's own `status` and `needs_you`, the lead's rolled-up `needs_you`, and no task fields on threads outside a task.
- In the core: the list hides members, the lead row's rolled-up running mark, the pill row of the lead and of a member (order, labels, selected pill, marks), its update after a change, no pills outside a task, the read-only view and its notice text, the composer allowing nothing for a member, no command frame for send, steer, queue or stop on a member, and that opening the lead with `OpenThread` gives back the lead's composer.
- In the iOS app, on the demo task: no list row for the workers, the pills and their order above the composer field, the selected pill, a tap on a worker pill showing the read-only notice and "Chat with Lead" with no composer field, and "Chat with Lead" bringing back the lead and its composer field.

They leave out:

- The look of the iOS pill row and read-only box: colours, spacing, the spinner and dot, light and dark mode. The pill marks are checked in the core only.
- TASK-228's own rules (roles, order, archived threads, link cycles). TASK-228 checks them.
- The list budget cases of Risks.
- A card on a member thread.
- Desktop refusal of commands to workers (TASK-228.2).

These are accepted risks.
