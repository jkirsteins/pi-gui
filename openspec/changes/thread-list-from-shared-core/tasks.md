## 0. Start

- [x] 0.1 Merge `origin/jk` (never rebase). Read `design.md` first. Do not modify or delete any existing test file; new cases go in new files, except the suite macro, the guard test and the two suite surface files.
- [x] 0.2 Open a draft pull request with `--base jk` at the first push. Commit after every group below.

## 1. The judge, before any rule moves

- [x] 1.1 Write a seeded state generator in `apps/desktop/tests/helpers/thread-list-states.ts`: messy states with missing parents, link cycles, pinned and archived threads, removed worktrees, starts, script runs, wake-ups, merge queue lanes, open cards of every kind, decision settings, workflows with dependency cycles, equal titles and unreadable times. Build times from local dates.
- [x] 1.2 Write `apps/desktop/tests/unit/thread-list-parity.spec.ts` as design Decision 7 says, with one digest per state for 200 states in `apps/desktop/tests/fixtures/thread-list-digests.json`. Record the digests from today's TypeScript. Run the test with two values of `TZ`. Commit before any other change.
- [x] 1.3 Check that the digests notice a change: swap two marks in `threadIndicator`, see the test fail, and undo it.

## 2. The rules in Rust

- [x] 2.1 `thread_marks.rs` in `crates/pi-client-core/src`: the mark order with its source, the top-row rule, the activity rule, the finished stages and the rolled-up workers text. Port the rule tests to `crates/pi-client-core/tests`.
- [x] 2.2 `thread_tree.rs`: `ThreadTree` with the lookups of Decision 4 and the archive order.
- [x] 2.3 `thread_cards.rs`: the settings order, cards, routes, the notification target and a lead's cards for the user.
- [x] 2.4 `workflow_order.rs`: steps, blockers, queued, related tasks, milestones, plan shape, node kind, counts and progress text.
- [x] 2.5 `thread_list.rs`: folders, rows, nesting, order, recency sections, pinned order, preview limit, shortcut order and tree flattening.
- [x] 2.6 `crates/pi-client-wasm/src/thread_list.rs`: the JSON types and the exports. `pi-client-core` keeps no dependencies.

## 3. TypeScript calls the core

- [x] 3.1 `apps/desktop/contracts/thread-list-facts.ts`: facts, ranks, row building, the four kept trees and the counters.
- [x] 3.2 Marks and lookups: replace the bodies in `thread-groups.ts`, `task-threads.ts`, `archive-family.ts` and `stage-title.ts`. Run the parity test.
- [x] 3.3 Cards and order: replace the bodies in `workflow-cards.ts`, `lead-decisions.ts`, `workflow-order.ts`, `workflow-progress.ts` and `blockingDependencies`. Run the parity test.
- [x] 3.4 The list: replace `buildThreadSidebarModel` and `thread-recency.ts`. Delete the old code. Run the parity test.
- [x] 3.5 Write `apps/desktop/tests/unit/thread-list-cost.spec.ts`. Measure old and new side by side at 300 and 1,000 threads and put the numbers in the pull request. Stop and report if the new median is more than 1.25 times the old one.

## 4. The phone core

- [x] 4.1 Replace the copies in `mirror.rs`, `header.rs` and `archive.rs` as Decision 6 says.
- [x] 4.2 Add the three list cases to `client_core_suite!`, to both surfaces and to `scripts/check-client-core-suite.mjs`.

## 5. The guard

- [x] 5.1 Add the `thread-list` area, the ratchet files and the test "thread list rules" with its three fixtures. See each fixture fail first. Write the ratchet once with `--write` and check that no other count went up.

## 6. Checks

- [x] 6.1 Run `sidebar-*`, `task-pills` and `epic-workflow` of the Core lane once, because CI does not run them. Compare any red test with `jk`. Red before this change on 2026-12-28: `sidebar-recency` "groups seeded Last 7 Days, …" and `task-pills` "the pills follow the task's live threads" failed in two runs of two. Under heavy load, two `epic-workflow` restart tests failed because the app did not exit within 120 s, and "a rolled-up spinner is muted" failed once and passed once.
- [x] 6.2 Run every `Verified by` command, `pnpm check`, `pnpm check:rust` and `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.

## Review fix round 1

- [x] R1.1 Titles are not facts, and bad JSON throws (finding 1, BLOCKING rule 1: a demonstrated defect). A title that the title generator cut inside an emoji ends in a lone surrogate. `JSON.stringify` writes it as `\ud83d`, `serde_json` refuses it, and `parse` in `crates/pi-client-wasm/src/thread_list.rs` silently returns an empty tree. The core reads titles only to pass them back as card labels, so stop sending them, and make every parse failure loud.
  - Core, `crates/pi-client-core/src/thread_tree.rs`: delete the `title` field from `Session`, `Link` and `WorkflowNode`. Give every indexed session a title place: its position when you count all sessions of `workspaces[0]` in order, then all of `workspaces[1]`, and so on. A link's title place is the total session count plus the link's index in the input list. Add `pub fn title_place(&self, thread: &ThreadRef) -> Option<usize>`: the session's place when the session is in the tree, else the place of `link_to(thread)`, else `None`.
  - Core, `crates/pi-client-core/src/thread_cards.rs`: replace `Source::Title(String)` with `Source::Title(usize)`, which holds the title place. `source_of` returns `Option<Source>`: `Role` when the link names a role, else `self.tree.title_place(thread).map(Source::Title)`. Pass the `Option` on as `from` in cards and routes, so a missing title gives no `from` (today it gives an empty label, which the window drops in the same way).
  - Wasm, `crates/pi-client-wasm/src/thread_list.rs`: delete `title` from `SessionInput`, `LinkInput` and `NodeInput`. `SourceOut` becomes `{ role?: number, title?: number }`, where `title` is the place. Replace `fn parse<T>(input: &str) -> T` with `fn parse<T: DeserializeOwned>(call: &str, input: &str) -> Result<T, JsError>`. It returns `JsError::new(&format!("{call}: the facts do not parse: {error}"))` on failure. Every export that parses now returns `Result<_, JsError>` and uses `?`. Name each call after its JS name, for example `"ThreadTree"`, `"checkMilestones"` and `"buildThreadList"`. wasm-bindgen turns the error into a thrown JS `Error`, so the TypeScript wrappers keep their signatures.
  - TypeScript, `apps/desktop/contracts/thread-list-facts.ts`: delete `title` from `workspaceFacts`, `linkFacts` and `nodeFacts`. Each kept tree entry gets an optional `titles: readonly string[]`. Add `export function treeTitles(source: TreeSource): readonly string[]`. It finds the kept entry exactly as `threadTree` does and builds `titles` once from that entry's own kept lists: every session title of `kept.workspaces` in order, then `copyOfLinks(kept.links).map((link) => link.title ?? "")`. It then stores the list on the entry.
  - TypeScript, `apps/desktop/contracts/workflow-cards.ts`: `Source` becomes `{ role?: number; title?: number }`. `labelOf(titles: readonly string[], { role, title }: Source)` returns the role label when `role` is set, else `titles[title!]!`. `cardRoute` and `threadCards` call `treeTitles` with the same source as `cardTree`, and only when the answer has a `from`.
  - The ratchet counts of `thread-list-facts.ts` and `workflow-cards.ts` must not go up. Two `??` leave with the node and link titles, and one comes back in `treeTitles`. Run `node scripts/check-client-core-owner.mjs --area ratchet --write` only if a count went down, and check that no count went up in the diff of `scripts/client-core-ratchet.json`.
  - Test, a new file `apps/desktop/tests/unit/thread-list-text.spec.ts`. Build the state by hand in the style of `apps/desktop/tests/unit/sub-thread-cards.spec.ts`: a task workspace with a lead, an implementer and a helper started by the lead. The helper's session title is `"Read the docs \uD83D"` and it has one pending `select` dialog.
    - Test "a title cut inside an emoji keeps task pills, read-only routing and card labels": `readOnlyEntryOf` of the implementer is the lead; `taskThreadsOf` of the lead lists lead, implementer and helper; `threadCards` of the lead has the helper's card with `from` equal to `"Read the docs \uD83D"`. It fails before the fix, because the tree is empty and `readOnlyEntryOf` returns `undefined`.
    - Test "facts that do not parse throw": `expect(() => new ThreadTree('{"workspaces":[{"id":"\\ud800"}]}')).toThrow(/ThreadTree: the facts do not parse/)`, with `ThreadTree` imported from `contracts/client-core.ts`. It fails before the fix, because the constructor returns an empty tree.
  - Run the parity test unchanged. Its digests must still match.

- [x] R1.2 One preview limit, in the core (finding 2, BLOCKING rule 5: `apps/desktop/AGENTS.md` says client logic goes in `crates/pi-client-core`, never in TypeScript, and the requirement says the core holds the only copy). `threadHistoryPreview` in `apps/desktop/contracts/thread-groups.ts` computes `overflow` from its own `THREAD_HISTORY_PREVIEW_LIMIT`, while `previewLength` uses `HISTORY_PREVIEW_LIMIT` in the core.
  - Core, `crates/pi-client-core/src/thread_list.rs`: add `#[must_use] pub fn preview_overflows(count: usize) -> bool { count > HISTORY_PREVIEW_LIMIT }`.
  - Wasm: export `#[wasm_bindgen(js_name = previewOverflows)] pub fn preview_overflows(count: u32) -> bool` beside `previewLength`. Re-export it from `apps/desktop/contracts/client-core.ts`.
  - TypeScript: delete `THREAD_HISTORY_PREVIEW_LIMIT` (it has no other users). `threadHistoryPreview` returns `overflow: previewOverflows(threads.length)`.
  - Guard: in `areas["thread-list"]`, add `...tsAbsentErrors(root, "apps/desktop/contracts/thread-groups.ts", ["THREAD_HISTORY_PREVIEW_LIMIT"])`.
  - Test: add `preview_overflows_only_past_the_limit` to `crates/pi-client-core/tests/thread_marks.rs`. It asserts `!preview_overflows(5)`, `preview_overflows(6)`, and that for every count from 0 to 12, `preview_overflows(n) == (preview_len(n, false) < n)`. It does not compile before the fix.

- [x] R1.3 The guard follows the core result to the return value, and checks the phone mark functions (finding 3, BLOCKING rule 3: a check gap shown by a run).
  - `scripts/check-client-core-owner.mjs`: replace `usesResultOf(body, backed)` with `returnsResultOf(body, backed)`. "Holds a backed call" means: the node or a node below it, nested functions included, is a call or `new` of a name in `backed`. `returnsResultOf` is true when one of these holds:
    - the body is an expression (an arrow with a concise body) and holds a backed call;
    - a `return` statement of the body (do not look inside nested function declarations, function expressions or arrows for `return` statements) has an expression that holds a backed call, or names a local identifier that is tainted.
    - A local identifier is tainted when a `const` or `let` declaration in the body binds it (a plain name or any name of a destructuring pattern) to an initializer that holds a backed call or names a tainted identifier. Repeat until nothing changes.
    - Keep `coreBacked` as it is, but make it call `returnsResultOf`.
  - Add `function rustMarkOrderErrors(root)`. For every file of `rustFiles(root, REMOTE_SRC)`, read the comment-free text with `rustSource`. Find every `fn <name>(...) -> ThreadIndicatorView {` with the regex `/\bfn\s+(\w+)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*->\s*ThreadIndicatorView\s*\{/g`, and take its body by counting braces from the opening `{`. The shared calls are `thread_mark(` and `<name>(` for every function the regex found in that file. Report `${file}: ${name} does not call the shared thread_mark; ${REMEDY}.` when the body holds none of them. Report `${file}: ${name} decides a mark before the shared thread_mark call; ${REMEDY}.` when the text before the first shared call holds `return` (as a word) or `ThreadIndicatorView::`. Add `...rustMarkOrderErrors(root)` to `areas["thread-list"]`.
  - `scripts/check-client-core-owner.test.mjs`: add a test named "thread list rules: a discarded core result or an early phone mark fails". The name matches the scenario's `--test-name-pattern`. Use the same `files`, `areaTree` and `fails` helpers as "thread list rules", moving them to the top level of the file. There are three fixtures:
    - In `thread-groups.ts`, replace `return rowMark(thread).indicator;` with `const ignored = rowMark(thread);\n  return "none";`.
    - In `mirror.rs`, replace `let found = thread_mark(own, nested);` with `if facts.needs_you {\n        return ThreadIndicatorView::Waiting;\n    }\n    let found = thread_mark(own, nested);`.
    - In `thread-groups.ts`, append `\nexport const THREAD_HISTORY_PREVIEW_LIMIT = 4;\n`.
    - Each fixture must fail with an error that names its file, and the unedited tree must pass. The first two fixtures pass the guard before this fix: the reviewer ran both.
  - If a real wrapper fails the new check, change the wrapper so it returns the core result. Do not loosen the check.

- [x] R1.4 Run `pnpm build:shared`, all `Verified by` commands, `apps/desktop/tests/unit/thread-list-text.spec.ts`, `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core` and `pnpm check`. Commit with message "Review fix round 1: titles are not facts, one preview limit, guard follows the result", and push.

No finding was refuted. The NOTE about `isTaskWorkspace` calls on the cached path is out of this round.

## Review fix round 2

- [x] R2.1 Phone mark functions have a fixed shape (finding, BLOCKING rule 3: a check gap shown by a run). The round 1 check reads only the text before the first shared call, so an override after `let found = thread_mark(own, nested);` passes. Replace that check with a rule on the whole body. In `scripts/check-client-core-owner.mjs`, rewrite `rustMarkOrderErrors(root)`. Keep its file loop, its regex for `fn <name>(...) -> ThreadIndicatorView {` and its brace counting for the body. Then sort each function into one of two allowed shapes, and report everything else.
  - **Shape 1, a delegating function** (today `row_mark` and `pill_mark`). The trimmed body starts with `<mark fn>(`, where `<mark fn>` is another function the regex found in the same file. The parenthesis it opens closes at the last character of the trimmed body. The body holds no `return`, `if` or `match` as words, and no `ThreadIndicatorView::` or `Mark::`.
  - **Shape 2, the mapping function** (today `shown_mark`). Split the body at its last `match` keyword that stands at depth 0. Count `{` `}` `(` `)` `[` `]` for depth, and a closure without braces counts as depth 0. Call the text before that keyword the head, and the rest the final match.
    - The final match's block, from its first depth-0 `{` to the matching `}`, ends at the last character of the trimmed body.
    - The head holds no `return` as a word, and no `ThreadIndicatorView::` or `Mark::`.
    - The head binds the shared result exactly once, with `let <id> = thread_mark(` (no `mut`). The scrutinee, the text between `match` and `{`, names `<id>` as a word or holds `thread_mark(`.
    - Split the block at depth-0 commas and drop empty parts. Every arm then matches `/^([\s\S]*?)=>\s*ThreadIndicatorView::\w+$/`, and its pattern part (group 1) holds no `if` as a word.
  - Match `Mark::` and `ThreadIndicatorView::` with a word boundary in front (`/\bMark::/`), so `QuietMark` or `MarkFacts` never match.
  - Error texts: `${file}: ${name} must only map the shared thread_mark result to a view; ${REMEDY}.` for a function that fits neither shape, and `${file}: ${name} does not call the shared thread_mark; ${REMEDY}.` when no function in `pi-remote-core` has shape 2.
  - This closes the whole class "the phone picks a mark itself": a view value can only appear in the arms of the one match over the shared result, with no guard. Fact building in the head (the `quiet` closure and the `Facts` flags) stays allowed. That is the guard's limit, now written in the review bar.

- [x] R2.2 Comparisons count in the moved TypeScript files (same finding). The ratchet counts `if`, `?:`, `case`, loops, `catch`, `&&`, `||` and `??`, but not `<`, `>`, `<=` or `>=`. So `overflow: threads.length > 4` adds a rule with no counted decision. Count comparisons as a third ratchet number for the moved files.
  - `countLogic` also returns `compares`: the number of binary expressions whose operator is `<`, `>`, `<=` or `>=`.
  - `currentCounts` keeps `compares` only for files in `THREAD_LIST_FILES`, and deletes it from every other entry. The JSON of other files keeps its shape.
  - `ratchetErrors` also reports when `before.compares !== now.compares`. Add `comparisons ${before.compares} -> ${now.compares}` to the existing message.
  - Run `node scripts/check-client-core-owner.mjs --area ratchet --write` once. The diff of `scripts/client-core-ratchet.json` must add only `compares` keys, to the files of `THREAD_LIST_FILES`, and change no `decisions` or `state` number. On head they are: `archive-family` 1, `lead-decisions` 1, `stage-title` 0, `task-threads` 0, `thread-groups` 2, `thread-list-facts` 4, `thread-recency` 0, `workflow-cards` 0, `workflow-order` 0, `workflow-progress` 1.
  - This closes the class "a moved TypeScript wrapper compares again", which a length check is part of. The `THREAD_HISTORY_PREVIEW_LIMIT` ban from round 1 stays.

- [x] R2.3 Test. In `scripts/check-client-core-owner.test.mjs`, add a test named "thread list rules: a late phone mark or a TypeScript comparison fails". Use the `files`, `fails` and `replaced` helpers, and move `replaced` to the top level next to `fails`. Fixtures:
  - `mirror.rs`: replace `let found = thread_mark(own, nested);` with `let found = thread_mark(own, nested);\n    if facts.needs_you {\n        return ThreadIndicatorView::Waiting;\n    }`. This is the reviewer's case.
  - `mirror.rs`: replace `(Mark::Waiting, _) => ThreadIndicatorView::Waiting,` with `(Mark::Waiting, _) => ThreadIndicatorView::Waiting,\n        (_, _) if facts.needs_you => ThreadIndicatorView::Waiting,`.
  - `mirror.rs`: replace `let found = thread_mark(own, nested);` with `let mut found = thread_mark(own, nested);\n    found.mark = Mark::Waiting;`.
  - `thread-groups.ts`: replace `overflow: previewOverflows(threads.length),` with `overflow: threads.length > 4,`. This is the reviewer's case.
  - Each fixture must fail with an error that names its file. The unedited tree must pass, and `checkClientCoreOwner(repo, { area: "thread-list" })` must give no errors. See the first and the last fixture pass on head before the fix.

- [x] R2.4 Run `node --test scripts/check-client-core-owner.test.mjs`, `node scripts/check-client-core-owner.mjs` and `pnpm check`. Commit the guard, the test, the ratchet and the edited `design.md` review bar with the message "Review fix round 2: phone marks only map the shared result, comparisons count", and push.

No part of the finding is refuted.
