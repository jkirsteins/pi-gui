## Context

`crates/pi-client-core` is shared by the phone core and, as WebAssembly, by the desktop. It has no dependencies. `contracts/client-core.ts` loads the module at import, and the main process loads that file already.

Today `buildThreadSidebarModel` runs in the window on every state push, and in main for each phone projection. It returns rows that hold the app's own `session` and dialog objects. React depends on row identity: an unchanged row must be the same object (TASK-473.10).

A spike in the scratch folder built the whole list in Rust and compared it with today's code.

| Question | Result |
| --- | --- |
| Is the result the same? | Yes. 400 of 400 random, messy states gave an equal model, equal `threadIndicator` marks and the same row objects on an unchanged rebuild. |
| Are single lookups the same? | Yes. `taskLeadOf` and `readOnlyEntryOf` had no difference for any thread at 300, 1,000 and 3,000 threads. |

Time for one changed thread. The machine was heavily loaded, so the fastest run is the better guide.

| Threads | Today, fastest / median ms | Core, fastest / median ms | Core, facts unchanged, median ms |
| --- | --- | --- | --- |
| 100 | 0.54 / 0.68 | 0.70 / 0.97 | 0.21 |
| 300 | 1.79 / 2.81 | 1.84 / 2.10 | 0.61 |
| 1,000 | 8.36 / 26.87 | 6.44 / 26.76 | 2.87 |
| 3,000 | 50.97 / 55.25 | 19.10 / 21.67 | 8.63 |

Marks for all rows at 1,000 threads took 0.79 ms today and 0.07 ms through the core (medians). The two lookups for every thread at 1,000 threads took 2.57 ms today, and 0.81 ms to build the kept object plus 1.46 ms to ask it (fastest runs).

Not covered by the spike: `quietMark`, `rolledUpWorkers`, the workflow order functions, and full card lists beyond "waits" and "quick answer". Decision 7 covers them.

## Goals / Non-Goals

**Goals:** one copy of each rule, in Rust; the same behaviour on both surfaces; no slower hot path; a guard that keeps the rules there.

**Non-Goals:** everything the proposal lists as not in this change.

## Decisions

### 1. TypeScript sends facts, the core returns positions, TypeScript builds the rows

`buildThreadSidebarModel` sends one JSON text of facts: ids, links, flags, ranks and settings. The core returns positions into the app's own arrays, flag bits, and the workflow progress texts. TypeScript puts the app's objects at those positions. It reuses the previous row when it is equal, as `sameEntry` does now.

The core sends no session or dialog back, so object identity stays. When the facts text equals the last one, the core is not called. A push that only changes a thread's run state takes this path, because the run state is not a list fact.

Alternatives: send whole sessions and get rows back (loses identity, much more data); keep the state in the core and send changes (a second state owner in main and window; too large for this slice).

JSON parsing stays in `pi-client-wasm`. `pi-client-core` gets plain Rust types and stays free of dependencies.

### 2. Text order and dates come in as facts

Today's order uses `localeCompare`. TypeScript sorts the distinct titles and times with the platform's collator and sends each one's rank; texts that compare equal get equal ranks. Rust compares numbers. Task ids get their rank from `localeCompare(…, "en", { numeric: true })` in the same way. This keeps today's order exactly and needs no Unicode library in the core.

No free text goes to the core where a rank or a place does the job. Titles are not facts: the core orders by title ranks, and for a card label it returns the place of the title in the app's own lists. A JSON input that does not parse makes the call throw. It never answers as if the input were empty.

TypeScript also sends the three local day limits (today, 7 and 30 days back) and each time in milliseconds, because the time zone belongs to the platform. A time that does not parse is sent as absent, and the core puts it in `older`.

### 3. Marks are a call with numbers

`threadMark(own flags, nested flags)` returns the mark and whether it is the row's own or rolled up. `threadIndicator`, `quietMark`, `ciSource`, `runningSource` and `folderActivity` read that answer. The core gets one flag for each fact, including "ready" and "in the merge queue" apart, so the whole order is in Rust.

The phone calls the same function with the facts it has. It has no paused, slot or unseen fact, so those marks cannot appear. It passes "finished" as false, so a "[Done]" row that needs the user still shows waiting there, as today. A phone pill passes "ready" as false, because pills have no ready mark today.

### 4. Single lookups ask a kept Rust object

`ThreadTree` holds the child links, the workflow leads and the task workspaces. `topThreadOf`, `workflowLeadOf`, `taskLeadOf`, `readOnlyEntryOf`, `taskThreadsOf`, `descendantThreads`, `workflowTreeOf`, `archiveOrderUnder`, `threadCards`, `cardRoute`, `notificationTarget` and `leadCardsForUser` ask it. The list build uses the same Rust type.

TypeScript keeps the last four trees. It finds one by the identity of the `childThreadLinks`, `workflows` and `workspaces` arrays it was built from, and calls `free()` on the oldest. App state is replaced, never changed in place, so identity is safe. A phone projection of 1,000 threads therefore builds one tree, not 1,000. `cardRoute` in main passes a new `workflows` array each time and builds a tree each time. That happens only while a card is open.

Card calls send the open dialogs and the decision settings with the call, because both are small.

### 5. Which helper rules move

| Helper | Choice | Why |
| --- | --- | --- |
| `descendantThreads`, `workflowTreeOf`, `archiveOrderUnder` | Move | Card routing walks the same tree. Where the selection goes after an archive stays; it belongs to TASK-473.26. |
| `resolveDecisions`, `resolvedValues` | Move the pin, project default, built-in order | Card routing needs it for an entry point that only the core knows. Labels and descriptions stay as text in TypeScript. |
| `blockingDependencies` | Move | "Queued" and the blockers need it. |
| `isFinishedStage` | Move | The phone core has a copy in `archive.rs`. |
| `splitStageTitle`, `shownStage` | Fact | One copy exists. The phone gets the finished stage from the desktop. |
| `cardDecisionType` | Fact | It only checks an unknown value against the type list. |
| `quickAnswerDialog`, `questionRequestIds` | Fact | One copy exists, and other views use it. The core decides whether the row may show the quick answer. |
| `mergeStatusByThread`, `scriptRunActivityAt` | Fact | They read a record's fields. |

Row keys, bucket labels, role labels and environment labels are text, not rules. They stay in TypeScript.

### 6. The phone core

`mirror.rs`: `indicator` and `pill_indicator` become calls to the shared mark. `projects_view` uses the shared "has a top row" rule (not a task member, not nested under a workflow). `header.rs` counts a folded project with the shared activity rule. `archive.rs` uses the shared finished-stage rule. The order of `pills_view` stays: the desktop sends that list ready made.

### 7. How we prove that nothing changed

Before any rule moves, a new test makes 200 fixed random states and stores one digest per state of what today's code returns. The result covers the list model, all marks and rolled-up texts, all lookups, cards and routes, and the workflow order functions. The digests are committed first. The same test must pass after the move. This keeps the old code as the judge after it is deleted.

The generator uses a fixed seed and builds times from local dates, so the time zone does not matter. The titles include equal titles, letter case, accents and numbers. They exclude characters whose order differs between ICU versions.

The existing unit, Core lane and phone tests stay as they are.

### 8. The speed limit is a count

Time limits fail on a loaded machine. The check counts work instead: core calls, tree builds and the size of the facts. `thread-list-facts.ts` exports these counters. The implementer also runs the old and new list build side by side at 300 and 1,000 threads on one machine and writes the numbers in the pull request. The new median must not be more than 1.25 times the old one.

### 9. The guard

- A new area `thread-list` lists the moved functions per file. Each one must use the result of an import from `client-core.ts` or of a function in `thread-list-facts.ts`.
- `pi-remote-core` must not define `quiet_indicator` or `pill_indicator` again, and must call the shared mark, top-row, activity and finished-stage functions.
- The count ratchet covers the six moved files, `archive-family.ts`, `lead-decisions.ts`, `stage-title.ts` and `thread-list-facts.ts`. Their counts are written once, after the move.
- `workflows.ts` gets no ratchet entry: most of it is main's plan editing. The area check still covers `blockingDependencies`.

Limit: a new file in `contracts/` is not counted. Putting all of `contracts/` under the ratchet would also block main-process validation code, so it is not part of this change.

## Risks / Trade-offs

- [A rule changes a little in the port] -> The digests of Decision 7, plus the existing tests unchanged.
- [At about 100 threads the fastest list build is 0.16 ms slower] -> Accepted. The path with unchanged facts is faster at every size.
- [Main keeps up to four trees in WebAssembly memory] -> They are freed when they leave the four slots.
- [Other open pull requests change the same files] -> Merge `jk` first. A rule that `jk` gained since goes into the core with a new digest from `jk`'s code.

## Size

One pull request, about 45 files and 4,000 added lines, of which about half are tests. Four earlier slices of TASK-473 that were merged as one pull request added 2,200 to 4,300 lines (#274, #275, #287, #291). A split is possible after the list rules, but the card and order rules feed the list (waiting rows and progress texts), so the first part would need facts that the second part deletes again.

## Review bar

The scenario checks prove:

- The core returns what the TypeScript rules returned, for 200 stored random states and for every existing rule test.
- The phone and the window run the same mark, row and activity cases, and the phone's existing row, pill, folding and archive tests pass.
- The list makes one core call or none per build, its facts stay small, and single lookups do not build one object per thread.
- The guard refuses a moved rule that comes back as a new branch or a new comparison in the moved TypeScript files, or as a mark that a phone mark function picks outside a plain mapping of the shared result.
- The real window still draws rolled-up marks, sections, card rows and pills in the Core lane.

They leave out:

- Time in milliseconds. The pull request holds a measurement from one machine.
- Titles with characters whose order differs between ICU versions.
- The rest of the Core lane. CI on `jk` pull requests does not run it, so the implementer runs the sidebar, pill and epic workflow specs once and lists every red test in the pull request.
- New files in `contracts/`, which the ratchet does not count.
- A moved rule that comes back with no new branch, comparison or mark value, for example as arithmetic, a lookup table, or a changed fact that the phone hands to the shared mark. A static guard cannot see these. The parity test, the unit tests and the phone tests catch a changed result.
- The iOS app's drawing. The view the phone core gives it does not change.

A reviewer should block on: a behaviour difference on either surface, a second copy of a moved rule, a changed or deleted existing test, a lost row identity, or a raised ratchet count outside the moved files. A reviewer should not block on names, on the exact shape of the facts, or on rules that design Decision 5 leaves as facts.
