## Context

TASK-360.39 (OpenSpec change `phone-thread-list-worker-pills`, archived on `jk` at `openspec/changes/archive/2026-12-18-phone-thread-list-worker-pills`, merge commit `ce59debe`) gave the phone pill rows:

- A task lead's summary has `task_threads`: "Lead", workers in role order, helpers. A worker or helper has `task_lead`.
- A workflow thread's summary has `workflow_threads`: "Workflow" (its own pill), then one pill per subtask lead in node order. A subtask lead has `workflow_thread`.
- `Mirror::pills_view` in `crates/pi-remote-core/src/mirror.rs` builds the open thread's `pills`. `RemoteCore::view` in `src/app.rs` derives `selected_pill`, `first_waiting_pill` and `last_waiting_pill` from that list. `apps/ios/Pi/Views/TaskPillRow.swift` draws any `pills` list on one sideways-scrolling line, with the fade, scroll-into-view and edge needs-you dots.

One thread can be both a task lead and a workflow thread. Today `pills_view` returns `workflow_threads` whenever the open summary has them. So for such a thread, the lead's own workers and helpers have no pill on the phone. This change is TASK-360.44.

## Goals / Non-Goals

**Goals:**

- A task lead that also runs a workflow, and each of its workers and helpers, shows one row: the lead's `task_threads`, then its subtask lead pills.
- The lead appears once, as "Lead".
- Threads with only one role keep exactly today's rows.

**Non-Goals:**

- The desktop. The projection already sends both lists (see Spikes and assumptions).
- iOS views. They draw whatever `pills` the core gives.
- A divider between the two lists (user decision, 2026-12-18).
- The nesting list (TASK-360.42) and read-only subtask leads (TASK-228.1).

## Decisions

### 1. Core: one rule change in `Mirror::pills_view`

New rule, for the open summary `open`:

1. When `open` has `workflow_threads` and no `task_threads`: `pills` is `open.workflow_threads`. This is today's workflow row.
2. Else find the lead summary: `open` itself when it has `task_threads`, else the listed summary named by `open.task_lead`. When found: `pills` is the lead's `task_threads`, followed by each pill of the lead's `workflow_threads` whose `id` is not already in the row, in the sent order.
3. Else `pills` is empty.

Each pill keeps today's `selected` (`pill.id == open.id`) and `indicator` (`pill_indicator`).

Shape of the code (in `mirror.rs`):

```rust
pub fn pills_view(&self) -> Vec<PillView> {
    let Some(open) = self.open_summary() else {
        return Vec::new();
    };
    let mut pills: Vec<&TaskThread> = Vec::new();
    if open.task_threads.is_empty() && !open.workflow_threads.is_empty() {
        pills.extend(&open.workflow_threads);
    } else {
        let lead = if open.task_threads.is_empty() {
            open.task_lead
                .as_deref()
                .and_then(|id| self.threads.iter().find(|t| t.id == id))
        } else {
            Some(open)
        };
        if let Some(lead) = lead {
            pills.extend(&lead.task_threads);
            for pill in &lead.workflow_threads {
                if !pills.iter().any(|p| p.id == pill.id) {
                    pills.push(pill);
                }
            }
        }
    }
    pills
        .into_iter()
        .map(|pill| PillView { /* as today */ })
        .collect()
}
```

Why this shape:

- **The thread once.** The desktop's "Workflow" pill has the same id as the "Lead" pill (`ownPill(entry, key, ...)` in `phone-projection.ts`, both with the entry's own key and own marks). Skipping workflow pills whose id is already in the row drops it, and also guards the iOS row, which keys pills by id (`ForEach` and `.id(pill.id)` in `TaskPillRow.swift`).
- **Single-role rows do not change.** A plain lead or a subtask lead has no `workflow_threads`, so rule 2 gives its `task_threads`, as today. A plain workflow thread has no `task_threads`, so rule 1 gives today's row. A worker of a plain lead gets its lead's `task_threads`, as today.
- **Rule 1 keeps today's row for a worker that runs a workflow.** Such a summary has `task_lead` and `workflow_threads` but no `task_threads`. Rule 1 keeps showing its workflow row, as today. This case is out of scope, so its row does not change.
- **Indexes.** `selected_pill`, `first_waiting_pill` and `last_waiting_pill` are computed from `pills` in `RemoteCore::view`. They need no change.
- **Read-only.** `read_only` depends only on `task_lead`. The dual lead has none, so it stays writable. Its workers keep `read_only` with the lead's id.
- **Marks.** Every pill keeps the marks the desktop sent. The "Lead" pill has the lead's own marks. Subtask pills have the rolled-up marks of their nested row, as today.

### 2. Demo: a task lead that runs a workflow

In `crates/pi-remote-core/src/demo.rs`, add three threads in project `demo-website`, after `demo-11` (the last thread today). Build each with `task_summary` and override fields, as the existing `demo-5` to `demo-11` do. Each has `history(4)` as entries and no stream.

- `demo-12` "Plan the docs site": idle, stage `build`, backlog task `TASK-40`.
  - `task_threads`: `demo-12` "Lead" (idle), `demo-13` "Designer" (idle).
  - `workflow_threads`: `demo-12` "Workflow" (idle), `demo-14` "TASK-40.1" (idle).
- `demo-13` "Designer: Plan the docs site": idle, `task_lead` `demo-12`.
- `demo-14` "Write the docs home page": idle, backlog task `TASK-40.1`, `workflow_thread` `demo-12`, `task_threads`: `demo-14` "Lead" (idle).

These are the values the desktop would send for this tree: nothing runs and nothing needs the user, so no roll-up flag is set. The list shows `demo-12` and hides `demo-13` and `demo-14`. No existing check counts the demo's threads or opens one after `demo-11` (cargo `tests/demo.rs` opens `demo-1` and `demo-3`, and reads `projects[0]`, the `demo-pi-gui` project; the UI tests open `demo-1` to `demo-9` by id).

### 3. UI test

New file `apps/ios/PiUITests/DemoTests+Pills.swift` with `extension DemoTests` and one test, `testLeadThatRunsAWorkflowShowsBothListsInOneRow`. A new file keeps `DemoTests.swift` within its SwiftLint length limits, as `DemoTests+Composer.swift` does. It uses the existing helpers `launchDemo()`, `openThread(_:id:)` and `app.element(_:)`.

The `demo-12` row is the last list row, so it may be below the screen. Before `openThread`, the test swipes the thread list up until `thread-demo-12-title` is hittable, at most 3 times.

Steps, matching the ios-app scenario:

1. Open `demo-12`. Pills `pill-demo-12` ("Lead"), `pill-demo-13` ("Designer"), `pill-demo-14` ("TASK-40.1") exist, in increasing `frame.minX`, with the same `frame.midY` (accuracy 1), and above the composer field. Only `pill-demo-12` is selected. `app.buttons["Workflow"]` does not exist.
2. Tap `pill-demo-13`. Within 10 seconds `pill-demo-13` is selected, `pill-demo-12` and `pill-demo-14` exist, "Chat with Lead" exists, and the composer field does not.
3. Tap `pill-demo-14`. Within 10 seconds the composer field exists, `pill-demo-14` has the label "Lead" and is selected, and `pill-demo-13` does not exist.

## Spikes and assumptions

All read with `git show origin/jk:<path>` on 2026-12-18 (`origin/jk` at `476c0f70`, which contains `ce59debe`).

1. **The desktop already sends both lists for a dual thread.** In `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`), `task_threads` is set when the thread is its own task lead and `taskThreadsOf` is not empty. `workflowFields` sets `workflow_threads` whenever the entry has `isWorkflow`. The two do not exclude each other. So no desktop change is needed.
2. **The "Workflow" pill has the lead's id.** `workflowFields` returns `[ownPill(entry, key, "Workflow"), ...pills]`, and the task "Lead" pill is `ownPill(entryByKey.get(key), key, pill.label)` with the same key. So the id check drops it.
3. **Today's core picks the workflow list.** `Mirror::pills_view` returns `&open.workflow_threads[..]` whenever it is not empty, before it looks at the lead. This is the bug.
4. **The indexes need no change.** `RemoteCore::view` in `src/app.rs` computes `selected_pill`, `first_waiting_pill` and `last_waiting_pill` with `position` over `pills_view()`.
5. **The iOS row draws any list.** `TaskPillRow.swift` draws `pills` in a horizontal `ScrollView` keyed by pill id. It has no rule about where pills come from.
6. **`--only` runs one test of an extension.** An extension's test belongs to the class `DemoTests`, so `--only PiUITests/DemoTests/<name>` selects it, as for `DemoTests+Composer.swift`.

No runtime spike was needed: every assumption is about code paths that the reading settles, and the scenario tests run them.

## Risks / Trade-offs

- A long combined row is common (Lead, four workers, helpers, subtask leads). The existing scrolling row, fade and edge dots handle it. The UI test checks the row on a short demo row only. The overflow behaviour is checked by TASK-360.39's test on its own demo task.
- From a subtask lead there is no pill back to the dual lead; the user goes back to the list. This is the same as today for a plain workflow (TASK-228.1).
- A worker that itself runs a workflow (rule 1) still shows only its workflow row. Nobody asked for it, and it is rarer than the dual lead.

## Review bar

The scenario checks prove:

- In the core: the combined row of a dual lead (ids, labels, order, no "Workflow" pill), its selected pill and needs-you indexes, the same row for its worker with that worker selected and read-only, a subtask lead from the row opening with only its own pills, and that the dual lead stays writable.
- Single-role rows stay as they are: the existing task row and workflow row tests run unchanged.
- In the iOS app, on the demo: the combined row on one line above the composer, no "Workflow" pill, a tap on a worker pill opening it read-only with the row kept, and a tap on a subtask pill opening that lead with its own pills.

They leave out:

- The look of the combined row. iOS views do not change.
- A worker that itself runs a workflow (rule 1 keeps today's row).
- The desktop projection. It does not change, and its own tests cover both lists.

These are accepted risks.
