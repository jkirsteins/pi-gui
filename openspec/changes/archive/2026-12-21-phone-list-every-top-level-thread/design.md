## Context

The phone mirrors the desktop's thread list. Main builds the list in `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`). Today it:

1. Takes the sidebar folders in order while their JSON fits `PROJECT_BUDGET_BYTES` (16384).
2. Walks `model.recencyOrder` (every unarchived thread, workers and helpers included) and stops at `MAX_THREADS` (100) rows or when the projects and threads pass `LIST_BUDGET_BYTES` (32768).

So the phone gets a newest-first slice. Rows the phone hides (`task_lead` or `workflow_thread` set) and projects with no thread use up the budget. A thread at the cut line drops off or comes back when recency or row sizes change.

`PhoneView` (`phone-view.ts`) keeps the last projection and diffs each new one against it (`diffProjection`). The `PushScheduler` numbers each push. `snapshotMessage` builds one `state_snapshot`. `changeMessage` builds one `state_change`, or a snapshot when the change is over `MAX_PLAINTEXT_BYTES` (65519).

The phone core (`crates/pi-remote-core/src/mirror.rs`) replaces its lists on a snapshot. It applies a change when `change.base == self.seq` (line 109), upserts `threads`, removes `removed_threads`, reorders by `thread_order`, appends rows not named in the order, and replaces `projects` when present. `projects_view` shows a project only when it is in `projects`, and hides rows with `task_lead` or `workflow_thread`. The new-thread picker lists every project in `projects` (`app.rs` `new_thread_view`).

## Goals / Non-Goals

**Goals:** every unarchived row reaches the phone, in the first push after `subscribe` and in every later push, whatever the number of workers, helpers, projects or row sizes. Needs-you and running rows come in the snapshot message itself. Every message stays within 65519 bytes. Phones already in use keep working.

**Non-Goals:**

- What the phone hides or shows as pills, the list order and look, the desktop sidebar.
- Protocol type changes and iOS changes.
- Hiding a project header whose only rows are hidden (`projects_view`, `mirror.rs:296`). It is a separate core change and does not fall out of this one. See "Left out".

## Decisions

### 1. The projection keeps every row

`projectThreads` builds a `ThreadSummary` for every `recencyOrder` entry whose folder exists, with no row cap and no byte budget. `MAX_THREADS` is removed. The row fields stay as they are.

Why: the cut is the bug. Keeping all rows in the projection also means the diff, the open-thread check in `PhoneView.refresh` (`list.threads.find(...)`) and paging see every row. A worker opened from a pill is now always listed, so its transcript is always sent.

### 2. Projects: owners first, within 16384 bytes

`projectThreads` picks projects in two passes over `model.folders`: first the folders that own a row, then the others, each pass in sidebar order. It stops at the first project that would make the JSON of the picked projects pass `PROJECT_BUDGET_BYTES`. It returns the picked projects in sidebar order.

Why: a row shows on the phone only when its project is listed, and an empty project must not push out one with threads. The other projects stay because the phone's new-thread picker lists them. The 16384-byte budget stays because `change.projects` replaces the whole list, so the projects must fit one message.

### 3. A snapshot is one message plus follow-up changes on the same `seq`

`snapshotMessage(seq, projection): Message` becomes `snapshotMessages(seq, projection): Message[]`:

1. The first message is the `state_snapshot`. Its `projects` are the projection's projects that own at least one projection row. Its rows are picked in rank order while the JSON of `{ projects, threads }` stays at most `LIST_BUDGET_BYTES`; picking stops at the first row that does not fit. Rank 0: visible rows (no `task_lead`, no `workflow_thread`) with `needs_you`, `status` running or `rolled_up_running`. Rank 1: other visible rows. Rank 2: hidden rows. Inside a rank, projection order. The snapshot lists the picked rows in projection order. Cards, limits and the transcript page are added as today (`fitPage`).
2. Then zero or more `state_change` messages with `seq` and `base` both equal to `seq`. Together they carry the rows not in the snapshot, in projection order, filled while each message is at most `MAX_PLAINTEXT_BYTES`. When the projects differ from the snapshot's, the first follow-up holds only `projects` (the full projection projects), so no row shares a message with up to 16384 bytes of projects. The last follow-up carries `thread_order` (all projection ids) when the phone's order after the follow-ups (snapshot ids, then the follow-up ids) differs from the projection order. When `thread_order` does not fit the last message, it goes in one more message of its own.

Row bytes are measured once per row: the JSON of an array is `2 + sum(row bytes) + (count - 1)`. So picking and filling cost one `JSON.stringify` per row and one per message shell.

`changeMessage(seq, base, change, projection): Message[]` returns `[change]` when it fits, else `snapshotMessages(seq, projection)`. `PhoneView`'s scheduler `send` hands every message of the array to `host.send` in order.

Why this shape:

- No protocol change. The protocol README already says a change's `base` is the `seq` of the desktop's last push, and the phone applies a change when `base` equals the `seq` of its last applied push. A follow-up with `seq == base == N` after snapshot `N` meets both. The scheduler's next delta is `N + 1` on `N`, which still applies. Spike 3 proves this on today's core.
- The snapshot alone already holds the rows that matter most. On the user's real state it holds every visible top-level row (spike 2).
- `diffProjection` stays the same. It diffs projections that hold every row, and the phone holds every row in projection order after the follow-ups, so later `thread_order` checks stay right.
- The 32768-byte list budget stays for the snapshot message. It leaves room for a 16384-byte card and at least one 8192-byte transcript entry under 65519 bytes, as today.

Alternatives rejected:

- Raise `LIST_BUDGET_BYTES`. The user's 36 visible rows already take 29720 bytes (spike 1). A few more threads and rows are cut again, and a bigger budget eats the card and transcript room.
- Leave thread-less projects out. The new-thread picker needs them.
- Send hidden rows in a compact form. It needs a protocol change, and visible rows alone can still pass the budget.
- A new paging message for the list. It needs a protocol change and new iOS and core code; old phones would not get the rows.

### 4. Test helper: a TypeScript phone mirror

The desktop tests need the list the phone holds after a push. `phone-projection.spec.ts` gets a helper `applyToPhone(phone, message)` that follows `mirror.rs` `apply_snapshot` and `apply_change`: a snapshot replaces `seq`, `projects` and `threads`; a change applies only when `base == phone.seq`, sets `seq`, replaces `projects` when present, upserts `threads` by id (new ones appended), drops `removed_threads`, and reorders by `thread_order` with unnamed rows appended. It throws when a change's `base` does not match, so a numbering error fails the test.

## Spikes

All spikes ran against the real code in this worktree. The user's state is a copy in `/tmp/phonespike` (`catalogs.json`, `ui-state.json`, `workflows.json`, `orchestration-children/`).

1. **Today's code, real state** (`/tmp/phonespike/spike.ts`): 231 folders, 113 unarchived rows, 36 visible top-level rows. Today 106 projects (16310 bytes, only 2 own a row) and 24 rows are sent; only 7 visible rows reach the phone. Visible rows take 29720 bytes in all (771 bytes on average; the epic row is 1137 bytes, ids are long worktree paths). `/tmp/phonespike/repro.ts` reproduces both crowding cases on today's code: 120 newer helpers push out `/p:top`, and 400 empty projects push out `/p`.
2. **The new picking, real state** (`/tmp/phonespike2/proj.ts`, `/tmp/phonespike2/burst.ts`): all 113 rows take 72549 bytes, so they never fit one message. Projects owners first: 106 projects, 16310 bytes, both owners included. A snapshot with the 2 owner projects (183 bytes) and rank order holds all 36 visible rows and 6 hidden rows (32638 bytes, under 32768). The other 71 rows (40119 bytes) and `thread_order` (113 ids, 15353 bytes, 136 bytes per id) fit one or two follow-up changes. Both repro cases pass with the new picking.
3. **Today's core accepts same-`seq` follow-ups** (`/tmp/phonespike2/repo`, a copy of `crates/`, test `spike_continuation.rs`): snapshot 7 with thread A, then change 7 on 7 adding B with order B, A, then change 8 on 7 adding C. The list shows B, A, C and the core sends no `subscribe`. Result: pass.
4. **Limits**: `CARD_MAX_BYTES` is 16384 and `ENTRY_MAX_BYTES` is 8192 (`phone-questions.ts`, `phone-projection.ts`), so a 32768-byte list in the snapshot leaves room under 65519 bytes, as today.

## Risks / Trade-offs

- A snapshot burst is several messages. The phone may draw between them for a moment. The snapshot carries needs-you, running and other visible rows first, so on real states the first message already holds every visible row.
- Projects that own a row but do not fit 16384 bytes are not listed, so their rows do not show. That needs about 100 owner projects with long names. Accepted.
- `thread_order` with all ids must fit one message: about 470 rows at 136 bytes per id. Past that the order message is still sent alone and could pass the limit. Accepted: far above real use (113 rows).
- One row bigger than one message (a workflow with hundreds of subtask pills) still cannot be sent. Unchanged from today.
- Parallel work: TASK-360.48 (Workflow pill, read-only subtask leads) and "Fix failing phone-projection unit test" touch the same files. The implementer merges `jk` when they land. The hidden-row rule here uses the same two fields as `projects_view`.

## Review bar

The checks prove, with fake hosts and a TypeScript mirror of the phone core:

- which rows and projects the snapshot message holds, and in which order;
- that the phone holds every row in recency order after each push, the first and later ones;
- the `seq` and `base` of every message, and that every message fits 65519 bytes;
- that today's Rust core lists every row of a snapshot continued by same-`seq` changes.

They leave out, as accepted risk:

- the real relay, encryption and the iOS app drawing the list (no UI or end-to-end test runs);
- whether the phone draws for a moment between the messages of one push;
- states past the limits under Risks.

## Left out

- Hiding a project header whose only rows are hidden (`projects_view` in `mirror.rs`): a separate core change, not asked by the user. Possible backlog task.
- A list paging protocol message: not needed, see Decision 3.

## Open Questions

None.
