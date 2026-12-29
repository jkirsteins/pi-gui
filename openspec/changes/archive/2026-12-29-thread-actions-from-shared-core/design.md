## Context

A window action has two parts. The general action tracker makes the call, disables the button and shows progress or an error. It serves every window action. The rules of the nine actions decide what is offered, when a click does nothing, what the user is asked, and what shows before the desktop answers. Only the rules move.

What shows early is a patch: a function that changes the last pushed state. It runs again on every pushed state while the action is pending, so its cost is on the window's hot path. React depends on row identity: a row that did not change must be the same object.

A spike in the scratch folder put the archive and restore rules in Rust and compared them with today's code.

| Question | Result |
| --- | --- |
| Is the result the same? | Yes. 40,824 patch results on 200 random states had no difference, also when the state changed after the click or the thread was gone. The same rows stayed the same objects. |
| Is the family the same when the kept `ThreadTree` finds it? | Yes. 2,808 archives that take other threads along had no difference. |
| Do the lookups of the next thread agree? | Yes. The selection moved in 3,517 cases, with no difference. |

Time, median ms. The machine was heavily loaded (load average above 200), so the numbers are a guide.

| Threads | One pushed state, one archive pending: today / core | The same, 11 threads archived: today / core | The click: today / core, fastest run |
| --- | --- | --- | --- |
| 100 | 0.0010 / 0.0028 | 0.0078 / 0.0088 | 0.006 / 0.17 |
| 300 | 0.0010 / 0.0028 | 0.0087 / 0.0103 | 0.016 / 0.40 |
| 1,000 | 0.0015 / 0.0033 | 0.0150 / 0.0170 | 0.026 / 1.43 |
| 3,000 | 0.0030 / 0.0050 | 0.0327 / 0.0341 | 0.072 / 4.23 |

The core adds about 0.002 ms for each pending action on each pushed state, whatever the number of threads. The click costs more, because it sends the order of all threads once. The median click at 1,000 threads was 22 ms under that load. The limit in TASK-473 is 100 ms.

The spike did not cover pin, rename, the menu, Stop, the questions or the phone. Decision 7 covers them.

## Goals / Non-Goals

**Goals:** one copy of each rule, in Rust; the same behaviour on both surfaces; no hot-path cost that grows with the number of threads; a place where TASK-473.16, .19 and .22 change the core only.

**Non-Goals:** everything the proposal lists as not in this change.

## Decisions

### 1. An action's early result is a `Change`: data made at the click

`thread_actions.rs` has `change_of(action, facts) -> Option<Change>`. All nine actions go through it: archive, restore, mark read, pin, fork, rename, remove project, remove worktree and Stop.

A `Change` names the threads (or the project) it touches, the field it sets on them, and how the selection moves. The fields are: title, project name, pin time, archive pending, not archived. It holds no title and no app object.

`edit(change, live) -> Option<Edit>` runs on each pushed state. `live` holds only the selected project, the selected thread, the view, whether the target is in the state, and whether it is pinned. The answer says what to set, whether the selection moves, and whether the composer is cleared. `None` leaves the state as it is.

TypeScript applies the answer to its own objects through one table from field to value. So no row passes through the core, and untouched rows keep their identity.

| Action | Change today | Who shows it early today |
| --- | --- | --- |
| Archive | the family leaves the lists; the selection moves if the user has not moved it | desktop; the phone hides the one row |
| Restore | no longer archived; opens when the project has no open thread | desktop |
| Pin, unpin | the pin time and the pinned order | desktop |
| Rename thread | the title | desktop |
| Rename project | the name | desktop only |
| Mark read, fork, remove project, remove worktree, Stop | none | nobody |

Later tasks turn a "none" into a change, in Rust. The callers already pass the answer on, so no rule moves a second time.

Alternatives: keep the pending actions in the core. The window's patches run in start order together with patches outside the nine (select, collapse), so the core would have to own those too. Send whole states to the core: too slow on the hot path and it loses identity.

### 2. The window's action tracker stays

It is general: about every window action uses it. The design works without moving it. It keeps the patch that the `Change` gives, and drops it when main answers, as today. Restore still releases its button at once; that is a call to the tracker, not a rule.

The phone keeps its lifetime rules too, because they differ: a taken archive stays hidden until the desktop drops the thread. `PendingArchive` holds the core's `Change` in place of a thread ID, and a row is hidden when the change takes it away. Later tasks can hold other changes in the existing `PendingValues`, with the target as the key.

### 3. The menu is a list of names

`thread_menu(flags)` returns the entries in order: rename, restore, pin or unpin, archive, mark read, add or edit scheduled task, copy ID. Two entries are not among the nine actions, but it is one ordered list. `buildThreadActions` gives each name its title, icon, shortcut, key and handler from a table.

The sidebar's archive or restore button asks the core too. Folder menus stay: their entries depend on one fact each, such as whether the folder has a worktree.

### 4. Small rules

| Rule | Desktop | Phone |
| --- | --- | --- |
| `can_stop(running, led)`: a running thread that no other thread leads | `stopCurrentRun`, the Stop button; `led` is `subThread` | `thread_allows`; `led` is a task member, a workflow lead or an archived workflow. "Not while stale" stays in the phone core. |
| `can_fork(running)` | the fork button of a message | none |
| `name_changes(current, next)`: not empty and not the same | thread and project rename | project rename |
| `archive_asks(finished)` | the sidebar button only; menus and shortcuts do not ask, as today | the archive swipe |
| `question(kind, name)` | the texts of `window.confirm` | the title of its question |

"Remove project" has two texts today: "from the sidebar" and "from the desktop app". Both stay, as two kinds in the core. The archive and worktree texts are the same on both surfaces and get one copy.

Each surface trims the typed name before it calls `name_changes`. JavaScript and Rust trim slightly different characters, and a JavaScript text with half an emoji changes when it passes through the core. So the text that is saved never comes from the core.

### 5. Archive family and selection

`archive_family` becomes a lookup of `ThreadTree`, on the tree that slice B keeps. `selection_after_archive` and `selection_after_held_archive` get facts from the new `thread-action-facts.ts`: IDs, links between folders, flags, and ranks for times and titles as in slice B. `archive-family.ts` keeps its exported names; the window, main and phone commands do not change their calls.

The pinned order ("the pinned thread goes first") has a second copy in main's `setSessionPinned`. Main calls the core's `pinned_order` for it. Main keeps the pin time, because it saves it.

### 6. What stays in main

`fallbackSelectionAfterWorkspaceRemoval` stays: only main uses it and no copy exists. TASK-473.19 needs this rule when it shows a removal early. It then writes it in the core and main calls it. The check for an empty project name in main also stays: it is a refusal with its own error text.

### 7. How we prove that nothing changed

Before any rule moves, a new test records what today's code returns, as slice B did. It uses the same 200 random states and stores one digest per state. A digest covers, for every thread:

- the menu entries with title, shortcut and key, for all 64 combinations of the six flags;
- the archive family, the next selection and the held selection, for three places of the selection;
- the result of the archive, restore, pin, unpin and both rename patches on the clicked state, on a later state, and on a state without the thread;
- which rows stayed the same objects.

The time of a new pin is replaced by a fixed word. The digests are committed first.

Stop, Fork, the name check and the questions are inside React hooks today, so the digest cannot reach them. Truth tables in Rust cover them, with the exact texts. The existing Core lane and phone tests show that the surfaces still use them in the same way.

### 8. The cost limit is a count

Time limits fail on a loaded machine. `thread-action-facts.ts` exports counters for calls and bytes. The check counts them for 100 pushed states with three pending actions.

### 9. The guard

- A new area `thread-actions` lists the moved functions per file: five in `archive-family.ts`, five patches in `state-patches.ts` and `buildThreadActions`. Each must return the result of a core call, checked as in slice B.
- `use-session-composer.tsx` and `composer-panel.tsx` must call `canStop`, `App.tsx` must call `canFork`, and both rename hooks must call `nameChanges`.
- The question texts must not appear in the TypeScript under `apps/desktop/src` or in `crates/pi-remote-core/src`.
- `pi-remote-core` must call `can_stop(`, `name_changes(`, `archive_asks(`, `question(` and `change_of(`.
- `thread-action-facts.ts` joins the ratchet with its comparisons. The counts of the changed files go down; no count goes up.

## Risks / Trade-offs

- [A rule changes a little in the port] -> The digests of Decision 7, and the existing tests unchanged.
- [The archive click costs 1 to 4 ms more at 1,000 to 3,000 threads] -> Accepted. It happens once per click, not per pushed state.
- [`change_of` answers "none" for five actions] -> This is on purpose. It is the place where the next three tasks work.
- [`jk` moved since this branch started and other pull requests change the same files] -> Merge `jk` first. A rule that `jk` gained goes into the core with a new digest from `jk`'s code.

## Size

One pull request, about 30 files and 2,500 added lines, of which about half are tests. Slice B planned 4,000 lines.

## Review bar

The scenario checks prove:

- The core returns what the TypeScript rules returned, for 200 stored random states and for every existing rule test.
- The phone and the window run the same archive, rename, Stop and question cases, and the phone's existing tests pass.
- Each pending action makes at most one small core call per pushed state, and untouched rows stay the same objects.
- The guard refuses a moved rule that comes back.
- The real window still archives, restores, pins, renames, stops and forks in the Core lane.

They leave out:

- Time in milliseconds. The table above is from one loaded machine.
- The rest of the Core lane. CI on `jk` pull requests does not run it, so the implementer runs the other specs that task 6.1 names once and lists every red test in the pull request.
- A moved rule that comes back with no new branch, comparison or text, for example as a lookup table in a new file under `contracts/`. A static guard cannot see it.
- The iOS app's drawing. The view the phone core gives it does not change.

A reviewer should block on: a behaviour or text difference on either surface, a new early result, a new phone action, a second copy of a moved rule, a changed or deleted existing test, a lost row identity, or a raised ratchet count. A reviewer should not block on names, on the exact shape of the facts, or on what Decisions 2 and 6 leave in place.
