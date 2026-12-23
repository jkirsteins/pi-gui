## Context

- The desktop projects each thread to the phone as a `ThreadSummary` (`crates/pi-remote-protocol/src/envelope.rs`), built by `projectThreads` in `apps/desktop/electron/remote/phone-projection.ts`.
- Today `workflowFields` sets `workflow_thread` only on a started subtask lead that the sidebar nests under its workflow thread. Workers and helpers of a subtask lead have `task_lead` and no `workflow_thread`.
- The core (`crates/pi-remote-core`) builds the pill row in `Mirror::pills_view` (`src/mirror.rs`). It makes a thread read-only in `Model::thread_allows` and in `read_only` of `ThreadView` (`src/app.rs`), only from `task_lead`. `ReadOnlyView` (`src/view.rs`) has `notice` and `lead`. The iOS `ReadOnlyBox` (`apps/ios/Pi/Views/TaskPillRow.swift`) hard-codes the label "Chat with Lead".
- TASK-228.1 (change `workflow-subtasks-read-only`, in progress, no pull request yet) adds to `apps/desktop/contracts/task-threads.ts`:

  ```ts
  export interface ReadOnlyEntry {
    readonly kind: "workflow" | "lead";
    readonly thread: SessionRef;
  }
  export function readOnlyEntryOf(
    input: Pick<DesktopAppState, "workspaces" | "childThreadLinks" | "workflows">,
    ref: SessionRef,
  ): ReadOnlyEntry | undefined;
  ```

  Kind "workflow" means the thread's top thread (walking child links up) leads a node of a workflow; `thread` is the workflow thread. Its design says the phone must call it and not copy it, and that `workflow_thread` should carry `sessionKey(entry.thread)` for kind "workflow". Its desktop notice is "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." and its button is "Chat with Workflow".

## Goals / Non-Goals

Goals:

- A Workflow pill first in the pill row of a subtask lead and of each of its workers and helpers. It opens the workflow thread.
- The same threads are read-only on the phone, with the desktop's notice and a "Chat with Workflow" button. The same rule decides it, through `readOnlyEntryOf`.
- Workflow threads, task leads outside a workflow and plain threads keep the composer. No way to unlock.

Non-Goals:

- Any desktop UI change (TASK-228.1).
- The main process refusing user messages to read-only threads (TASK-228.2). A phone with an old build could still send to a subtask lead.
- A new wire field. `workflow_thread` already exists.
- Any change to the pill row's layout, scrolling, fade or needs-you dots.

## Decisions

### 1. The projection sets `workflow_thread` from `readOnlyEntryOf`

In `workflowFields` in `apps/desktop/electron/remote/phone-projection.ts`, replace the block from `const parent = entry.parentKey ? ...` up to `if (!entry.isWorkflow) return threadPart;` with:

```ts
const readOnly = readOnlyEntryOf(state, {
  workspaceId: entry.workspaceId,
  sessionId: entry.session.id,
});
const threadPart: Pick<ThreadSummary, "workflow_thread"> =
  readOnly?.kind === "workflow" ? { workflow_thread: sessionKey(readOnly.thread) } : {};
```

- Import `readOnlyEntryOf` from `../../contracts/task-threads` next to `taskLeadOf` and `taskThreadsOf`.
- The `workflow_threads` part (the pills of a workflow thread) stays as it is.
- `task_lead` stays as it is. A worker of a subtask lead carries both `task_lead` (for its pill row) and `workflow_thread`.
- No other desktop file changes. The desktop sends no read-only flag and no notice text: `workflow_thread` is the flag.
- Change the doc comment of `ThreadSummary::workflow_thread` in `crates/pi-remote-protocol/src/envelope.rs` to `/// The id of the workflow thread, when this thread is a subtask lead of an epic workflow or a worker or helper of one.` Then run `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated` to update `generated/pi-remote-protocol.ts` and `generated/PiRemoteProtocol.swift`. The JSON does not change.

### 2. The core: Workflow pill first

In `Mirror::pills_view` (`crates/pi-remote-core/src/mirror.rs`), keep the code that collects `pills`. Then build the result as the Workflow pill, when there is one, followed by today's pills:

```rust
let workflow = open.workflow_thread.as_deref().map(|id| PillView {
    id: id.to_owned(),
    label: "Workflow".to_owned(),
    selected: false,
    indicator: self
        .threads
        .iter()
        .find(|t| t.id == id)
        .and_then(|t| t.workflow_threads.iter().find(|p| p.id == id))
        .map_or(ThreadIndicatorView::None, pill_indicator),
});
workflow
    .into_iter()
    .chain(pills.into_iter().map(|pill| PillView { /* as today */ }))
    .collect()
```

- The Workflow pill's mark is the mark of the workflow thread's own pill (the pill in its `workflow_threads` with its id). When the phone has no such summary, the mark is `None`.
- It uses the open thread's own `workflow_thread`, not its lead's. Decision 1 sets it on workers too.
- `selected_pill`, `first_waiting_pill` and `last_waiting_pill` keep working unchanged, because `app.rs` computes them from the returned list. The shell's existing needs-you dot code reads these indexes.

### 3. The core: read-only

In `crates/pi-remote-core/src/view.rs`, change `ReadOnlyView` to:

```rust
pub struct ReadOnlyView {
    /// The notice to show.
    pub notice: String,
    /// The button's label: "Chat with Workflow" or "Chat with Lead".
    pub button: String,
    /// The thread the button opens with `Event::OpenThread`.
    pub target: String,
}
```

In `crates/pi-remote-core/src/app.rs`:

- Add `const WORKFLOW_READ_ONLY_NOTICE: &str = "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.";` next to `READ_ONLY_NOTICE`.
- In `thread_allows`, the first arm becomes `Some(thread) if thread.task_lead.is_some() || thread.workflow_thread.is_some() => [false; 4],`.
- In `view`, `read_only` becomes:

  ```rust
  read_only: match (&summary.workflow_thread, &summary.task_lead) {
      (Some(flow), _) => Some(ReadOnlyView {
          notice: WORKFLOW_READ_ONLY_NOTICE.into(),
          button: "Chat with Workflow".into(),
          target: flow.clone(),
      }),
      (None, Some(lead)) => Some(ReadOnlyView {
          notice: READ_ONLY_NOTICE.into(),
          button: "Chat with Lead".into(),
          target: lead.clone(),
      }),
      (None, None) => None,
  },
  ```

- Workflow wins over lead, as in `readOnlyEntryOf`.
- The core already sends no command when `thread_allows` says no, so send, steer, queue and stop send nothing.

### 4. iOS

- In `ReadOnlyBox` (`apps/ios/Pi/Views/TaskPillRow.swift`), replace `Button("Chat with Lead") { core.send(.openThread(thread: readOnly.lead)) }` with `Button(readOnly.button) { core.send(.openThread(thread: readOnly.target)) }`. Use `Button { ... } label: { Text(verbatim: readOnly.button) }` so the label is not looked up as a localized key. Keep its accessibility identifier as it is.
- In `ThreadScreen.swift`, the `PI_TEST_COMPOSER` read-only preview builds `ReadOnlyView(notice: <today's notice>, button: "Chat with Lead", target: "demo-1")`.
- The Swift types are generated from the core by `ios.mjs` (`generateCore`, run by `ios.mjs test`), and `apps/ios/generated` is not committed.
- `TaskPillRow` itself does not change. The Workflow pill is one more pill in the same row.

### 5. Demo

In `crates/pi-remote-core/src/demo.rs`, add `workflow_thread: Some("demo-8".into())` to `demo-6` ("Designer: Add a pricing page") and `demo-7` ("Implementer: Add a pricing page"). This is what the desktop now sends for workers of a subtask lead. `demo-5` and `demo-14` already have `workflow_thread`. `demo-13` is a worker of `demo-12`, a task lead that runs a workflow but is not a subtask, so it stays as it is.

### 6. Tests

- Desktop unit: change "a workflow lists its subtask leads as pills and rows flag rolled-up running" in `apps/desktop/tests/unit/phone-projection.spec.ts`. Add a helper `session("H1", "Helper one", 6)` to S1's workspace `wt1`, right after I1, and the link `link("h1", ["wt1", "S1"], ["wt1", "H1"])` right after the `i1` link. The ids `wt1:I1` and `wt2:D2` move from the "no `workflow_thread`" loop into the "`workflow_thread` is `main:F`" loop, and `wt1:H1` joins that loop. Nothing else in it changes. "a subtask lead that runs its own workflow keeps its workflow pills" keeps passing unchanged (spike below).
- Core: new test `workflow_subtask_shows_a_workflow_pill_and_is_read_only` in `crates/pi-remote-core/tests/task_threads.rs`, with the file's helpers `pill`, `lead`, `member`, `online`, `marks`. Change `workflow_pills_open_a_subtask_lead_with_its_own_pills` (drop its subtask lead half), `lead_that_runs_a_workflow_shows_both_lists_in_one_row` (its S1 step) and `worker_is_read_only_and_chat_with_lead_opens_the_lead` (`read_only.lead` becomes `read_only.target`, plus the button label) as their scenarios say.
- iOS: change `testTaskPillsAndReadOnlyWorker` in `apps/ios/PiUITests/DemoTests.swift` and `testLeadThatRunsAWorkflowShowsBothListsInOneRow` in `apps/ios/PiUITests/DemoTests+Pills.swift` as their scenarios say. Run each alone with `ios.mjs test --only`. `checkOverflowingPillRow` (the "Chat with Lead" path on `demo-9`) stays as it is.

## Order and dependency on TASK-228.1

- This change merges only after TASK-228.1 is merged into `jk`. The lead holds that order.
- Decision 1 needs `readOnlyEntryOf`, which exists only after TASK-228.1 is in `jk`. Build it last, after `git fetch origin jk && git merge origin/jk` brings it in.
- Decisions 2 to 5 (the Workflow pill, the core's read-only rule, iOS and the demo) do not depend on TASK-228.1. They work from `workflow_thread`, which the desktop already sends for subtask leads. They can be built and pushed at once.
- If TASK-228.1 changes the name, signature, notice text or button label of what is quoted above before it merges, follow TASK-228.1 and report the difference to the lead.

## Spikes and assumptions

- Spike 1, core (2026-12-21, in a copy of `crates/`, `spikes/` and the Cargo files in `/tmp/spike-360-48`): applied Decisions 2 and 3 (keeping the old field name `lead`) and a throwaway test. With workflow thread F (own pill waiting), subtask lead S1 (`workflow_thread` F, pills Lead and Implementer) and implementer I1 (`task_lead` S1, `workflow_thread` F): S1's pills were `[F "Workflow" Waiting, S1 "Lead" selected, I1 "Implementer"]` with `first_waiting_pill` 0; I1's pills were the same with "Implementer" selected; both had `read_only` pointing at F and allowed nothing; a send produced no frame; F kept `can_send`. Running all `pi-remote-core` tests with `--no-fail-fast` failed only `workflow_pills_open_a_subtask_lead_with_its_own_pills` and `lead_that_runs_a_workflow_shows_both_lists_in_one_row`, both because S1 now starts with "Workflow". Result: the core needs only the open summary's `workflow_thread`, and no other core test depends on subtask leads being writable.
- Spike 2, projection (2026-12-21, in a copy of `apps/desktop` in `/tmp/spike-360-48-desk` with the primary checkout's `node_modules`): added `topThreadOf` and the workflow half of `readOnlyEntryOf` exactly as TASK-228.1's design writes them, and Decision 1. In `phone-projection.spec.ts`, only "a workflow lists its subtask leads as pills and rows flag rolled-up running" changed result: it received `workflow_thread` "main:F" on a worker where it expected none. "a subtask lead that runs its own workflow keeps its workflow pills" (nested workflows: S1 -> F, T1 -> S1) still passed. Then I added the helper H1 of Decision 6 to that test and moved I1, D2 and H1 into the "`workflow_thread` is `main:F`" loop: it passed. Result: `readOnlyEntryOf` gives the same `workflow_thread` as today for every subtask lead in the tests, and adds it to workers and helpers.
- Spike 3, core (same copy as spike 1): a subtask lead S9 with `workflow_thread` X and no summary X showed the pills `[X "Workflow" no mark, S9 "Lead" selected]` and `read_only` pointing at X.
- Baseline: "the projection lists projects and threads with the mvp fields" fails in the spike copy before any change, and also in the primary checkout (`TypeError` at `limits.length` in `snapshotMessage`). It is not caused by this change and is not one of its checks.
- Checked in code: `projectThreads(state)` receives the full `DesktopAppState`, so it can pass `state` to `readOnlyEntryOf`.
- Checked in code: the core's thread list already hides every summary with `task_lead` or `workflow_thread` (`Mirror::projects_view`), so workers that now carry `workflow_thread` stay hidden as before.
- Checked in code: `apps/ios/generated` is not committed; `ios.mjs test` regenerates the Swift types, so renaming `ReadOnlyView.lead` needs no committed Swift change beyond the two view files.
- Checked in code: the protocol's committed generated files include doc comments, and `crates/pi-remote-protocol/tests/generated.rs` fails when they are stale.
- Checked in tests: the UI tests that expect a subtask lead to be writable are `testTaskPillsAndReadOnlyWorker` (via `demo-5`) and `testLeadThatRunsAWorkflowShowsBothListsInOneRow` (via `demo-14`). No other UI test opens `demo-5`, `demo-6`, `demo-7` or `demo-14`.

## Risks / Trade-offs

- The notice text lives twice: in the desktop composer (TASK-228.1) and in the core. The core already holds its own copy of the worker notice. Sending the text over the wire would add a protocol field for one string.
- A subtask lead that runs its own inner workflow is read-only on both desktop and phone, because `readOnlyEntryOf` says so. That is TASK-228.1's rule; the phone follows it.
- When the workflow thread is not in the phone's list (for example cut by the list budget), the Workflow pill still shows with no mark and opens that id. Opening it on a real desktop is not checked.
- Until TASK-228.2, the desktop still accepts a message to a read-only thread from an old phone build or another path.

## Size

Nine scenarios in the delta: one new (core), seven existing scenarios that change, and one existing scenario (`lead_and_worker_show_the_same_pills`) repeated unchanged because its requirement text changes. No size concern.

## Review bar

The checks prove:

- the projection: a subtask lead and its implementer, designer and helper carry the workflow thread's id, and the workflow thread, a plain child of it and an unrelated thread do not (desktop unit);
- the core: the Workflow pill first with the workflow thread's own mark and the waiting index; `read_only` with the exact notice, the button label and the target, for a subtask lead and its worker, idle and running; no frame for send, steer, queue or stop; the target opens the workflow thread with a working composer; a Workflow pill with no mark when the workflow thread is missing; a worker outside a workflow keeps "Chat with Lead"; a lead that runs a workflow keeps its combined row (cargo);
- on the simulator demo: the Workflow pill first on one line, the notice, the "Chat with Workflow" button, no composer field, and that both the pill and the button open the workflow thread with a composer field (one UI test per scenario).

The checks leave out, as accepted risk:

- the look of the read-only box and of the Workflow pill (unchanged styles);
- a phone against a real desktop or relay (epic rule: no end-to-end runs);
- user messages that reach a read-only thread without the phone's composer (TASK-228.2).
