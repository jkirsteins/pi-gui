## 0. Start

- [x] 0.1 Merge `origin/jk` (never rebase). Read `design.md` first. Do not modify or delete any existing test; new cases go in new files, except the suite, its two surface files and the guard test.
- [x] 0.2 Open a draft pull request with `--base jk` at the first push. Commit after every group below.

## 1. The judge, before any rule moves

- [x] 1.1 Write `apps/desktop/tests/unit/thread-actions-parity.spec.ts` as design Decision 7 says, on the states of `tests/helpers/thread-list-states.ts` (unchanged). Store the digests of today's TypeScript in `apps/desktop/tests/fixtures/thread-actions-digests.json`. Run it with two values of `TZ`. Commit before any other change.
- [x] 1.2 Check that the digests notice a change: swap two menu entries, then make restore never open the thread. See the test fail each time, and undo it.

## 2. The rules in Rust

- [x] 2.1 `crates/pi-client-core/src/thread_actions.rs`: `Action`, `Change`, `change_of`, `edit`, `thread_menu`, `can_stop`, `can_fork`, `name_changes`, `archive_asks`, `question`, `pinned_order` and the selection rules. Add `archive_family` to `ThreadTree`. No new dependency.
- [x] 2.2 `crates/pi-client-core/tests/thread_actions.rs`: truth tables for the small rules, the exact question texts, and that `change_of` answers `None` for mark read, fork, remove project, remove worktree and Stop.
- [x] 2.3 `crates/pi-client-wasm/src/thread_actions.rs`: the JSON types and exports. Input that does not parse throws, as in `thread_list.rs`.

## 3. The desktop calls the core

- [x] 3.1 `apps/desktop/contracts/thread-action-facts.ts`: facts, calls and counters. Re-export the core functions from `contracts/client-core.ts`.
- [x] 3.2 Replace the bodies in `archive-family.ts`. Main's `setSessionPinned` uses `pinnedOrder`. Run the parity test.
- [x] 3.3 In `state-patches.ts`, build the five patches from `change_of` and `edit` with one table from field to value. The patches outside the nine actions stay. Run the parity test.
- [x] 3.4 `buildThreadActions` maps the names of `thread_menu` through a table. The sidebar's archive or restore button uses the same rule. Run the parity test.
- [x] 3.5 The hooks: `nameChanges` in both renames, `question` for the three questions, `canStop` in the composer hook and panel, `canFork` in `App.tsx`. Mark read, fork, remove project, remove worktree and Stop pass the answer of `change_of` on as `optimistic`; it is empty today.
- [x] 3.6 Write `apps/desktop/tests/unit/thread-actions-cost.spec.ts` as the cost scenario says.

## 4. The phone core

- [x] 4.1 `archive.rs`: `PendingArchive` holds the core's `Change`; `archive_asks` and `question` replace the local rule and text. `header.rs`: `name_changes` and `question`. `app.rs`: `can_stop` in `thread_allows`. A project rename still shows only after the desktop answers.
- [x] 4.2 Add the four action cases to the shared suite, to both surfaces and to `scripts/check-client-core-suite.mjs`.

## 5. The guard

- [x] 5.1 Add the `thread-actions` area as design Decision 9 says, and the test "thread action rules" with its five fixtures. See each fixture fail first. Lower the ratchet with `--write` and check in the diff that no count went up.

## 6. Checks

- [x] 6.1 Run these Core lane specs once, because CI does not run them: `archive`, `thread-hierarchy-archive`, `sidebar-archive-confirm`, `thread-menu`, `responsive-actions`, `visible-action-progress`, `unread-state`, `thread-stop`, `fork-from-message`, `worktrees`, `worktree-cleanup`. Compare any red test with `jk` and list it in the pull request.
- [x] 6.2 Run every `Verified by` command, `pnpm check`, `pnpm check:rust` and `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core`.

## Review fix round 1

- [x] R1.1 (Finding 1, rule 1: reproduced behaviour difference) Make `nameChanges` compare JavaScript strings code unit by code unit, so a lone surrogate is no longer turned into U+FFFD before the comparison.
  - `crates/pi-client-core/src/thread_actions.rs`: change the rule to `pub fn name_changes<T: PartialEq>(current: &[T], next: &[T]) -> bool { !next.is_empty() && next != current }`. Doc: "Whether a typed name is a change, compared unit by unit. The surface trims it first."
  - `crates/pi-remote-core/src/header.rs:180`: call `name_changes(current.as_bytes(), name.as_bytes())`. Byte equality of two `str` is the same as `str` equality, so the phone does not change.
  - `crates/pi-client-core/tests/thread_actions.rs` lines 30-34: pass `.as_bytes()` to each call. Keep the five asserts as they are.
  - `crates/pi-client-wasm/src/thread_actions.rs:62`: change the export to `pub fn name_changes(current: &[u16], next: &[u16]) -> bool { rules::name_changes(current, next) }`. wasm-bindgen gives it `Uint16Array` arguments.
  - `apps/desktop/contracts/client-core.ts`: import it as `nameChanges as coreNameChanges` and drop `nameChanges` from the re-export list. Add:
    `const utf16 = (text: string): Uint16Array => Uint16Array.from({ length: text.length }, (_, index) => text.charCodeAt(index));`
    `/** Whether a trimmed name is a change; JavaScript strings go to the core as UTF-16 code units. */ export function nameChanges(current: string, next: string): boolean { return coreNameChanges(utf16(current), utf16(next)); }`
    Both hooks keep their `nameChanges` import, so the guard's call check still holds.
  - Test: new `apps/desktop/tests/unit/thread-action-names.spec.ts`, test "a name that differs only in a lone surrogate is a change". It asserts `nameChanges("\uFFFD", "\uD83D")` is true, `nameChanges("\uD83D", "\uD83D")` is false, `nameChanges("Alpha", "")` is false and `nameChanges("Alpha", "Beta")` is true. Before the fix the first assert fails: wasm-bindgen turns `\uD83D` into U+FFFD, so both names look the same.
  - The `question` part of the finding is refuted below. Do not change `question`.

- [x] R1.2 (Finding 2, rule 5: the single-owner requirement "The thread and project action rules live in the core" and `apps/desktop/AGENTS.md`) Make the window's early pin result use the core's `pinned_order`, inside the one `edit` call. Do not add a second core call per pushed state.
  - `crates/pi-client-core/src/thread_actions.rs`: add `pub pinned_order: Vec<String>` to `Live`, with the doc "The pinned order of the pushed state, as thread keys `workspace:session`." In `Set::Pin`, replace `first: bool` with `order: Vec<String>`, doc "The pinned order after the change." `Set` loses `Copy` (keep `Clone`). In `edit`, for `Field::Pin { pinned }`, set `order` to `change.threads.first().map_or_else(|| live.pinned_order.clone(), |thread| pinned_order(live.pinned_order.clone(), &thread.key(), pinned))`. Do not index `threads[0]`: a change rebuilt from JSON can have no thread.
  - `crates/pi-client-wasm/src/thread_actions.rs`: `EditInput` gets `#[serde(default)] pinned_order: Vec<String>` (JSON `pinnedOrder`), passed into `Live`. It also gets `#[serde(default)] thread: Option<(String, String)>` (JSON `thread`, `[workspace, session]`), and the `Change` it builds sets `threads: input.thread.into_iter().map(|(workspace, session)| ThreadRef::new(workspace, session)).collect()` in place of `Vec::new()`. `edit_out` writes `order` (an array of strings) for a pin edit in place of `first`. Remove `first` from the output.
  - `apps/desktop/contracts/thread-action-facts.ts`: `editOf` takes `pinnedOrder: readonly string[]` in its `target` argument and sends it. It also always sends `thread: change.threads[0]`, the first thread only, for every field, with no branch. This keeps each call's size fixed: an archive family of 11 threads still sends one thread. A project change has no thread; `JSON.stringify` drops the `undefined`. `ThreadEdit` gets `order?: readonly string[]` and loses `first`.
  - `apps/desktop/src/app/actions/state-patches.ts`: `changePatch` passes `pinnedOrder: state.pinnedSessionOrder` to `editOf`. In `applyEdit`, replace the block at line 109 (the `filter` of the key and the conditional prepend) with `if (edit.set === "pin") next = { ...next, pinnedSessionOrder: [...edit.order!] };`.
  - Test through the window path: new `apps/desktop/tests/unit/thread-action-pin.spec.ts`, test "a pending pin takes its pinned order from the core". Build a state with project `w`, threads `a`, `b` and `c`, and `pinnedSessionOrder: ["w:a", "w:b"]`. Apply `pinSessionPatch({ workspaceId: "w", sessionId: "c" }, true)` and assert the order is `["w:c", "w:a", "w:b"]`. Then apply `pinSessionPatch({ workspaceId: "w", sessionId: "a" }, false)` to the first state and assert `["w:b"]`. Then apply the first patch to a later pushed state whose order is `["w:b"]` and assert `["w:c", "w:b"]`. This goes through `changePatch`, `editOf` and the wasm `edit`. It fails if the wasm `Change` has no thread: either the panic throws, or the order stays unchanged.
  - Test: add `a_pin_edit_gives_the_pinned_order_of_the_core` to `crates/pi-client-core/tests/thread_actions.rs`. Make a pin change for thread `w:c` with `change_of`. Call `edit` with `Live { pinned_order: vec!["w:a", "w:c"] ... }`, `present: true`. Assert `Set::Pin { order, .. }` has `order == ["w:c", "w:a"]`. Do the same for an unpin change and assert `["w:a"]`. Before the fix it does not compile: `Live` has no `pinned_order` and `Set::Pin` has no `order`. `thread-actions-parity.spec.ts` (unchanged digests) proves the window's pin result is the same.
  - The pinned order now goes into each `edit` call of a pin. The cost test's state has few pinned threads, so its limit of 1,024 bytes still holds. Run `thread-actions-cost.spec.ts` unchanged; it must pass.

- [x] R1.3 (Finding 3, rule 3: the guard misses a moved branch that comes back; the review bar covers "The guard refuses a moved rule that comes back") Check the phone's calls per file, not across the crate.
  - `scripts/check-client-core-owner.mjs`: add
    `const PHONE_ACTION_CALLS = { "crates/pi-remote-core/src/archive.rs": ["archive_asks", "question", "change_of"], "crates/pi-remote-core/src/header.rs": ["archive_asks", "name_changes", "question"], "crates/pi-remote-core/src/app.rs": ["can_stop"] };`
    and `function phoneActionCallErrors(root)`. For each file it reads `rustSource(root, file)` and, for each name that `new RegExp(\`\\b${name}\\s*\\(\`)` does not match, returns `` `${file}: does not call ${name}(; ${REMEDY}.` ``. A missing file gives `` `${file}: not found; ${REMEDY}.` ``. In `areas["thread-actions"]`, replace the `rustNameCallErrors(root, [...])` call with `...phoneActionCallErrors(root)`. Delete `rustNameCallErrors`; no other area uses it.
  - `scripts/check-client-core-owner.test.mjs`, test "thread action rules": the `header.rs` fixture now expects the error to name `crates/pi-remote-core/src/header.rs`. Add a sixth fixture: in `crates/pi-remote-core/src/archive.rs`, replace `!archive_asks(finished(&row))` with `finished(&row)` and remove `archive_asks, ` from its `use` line. `header.rs` stays as it is. Assert that the error names `crates/pi-remote-core/src/archive.rs`. Before the fix this fixture passes the guard (the reviewer's probe), so the new assert fails.
  - Commit the spec edit of this change (`specs/shared-client-core/spec.md`, the guard scenario) with this fix.

Refuted:

- Finding 1, `question` part (closest: rule 2, no material consequence). The text goes only into `window.confirm` and the phone's question title. It is never saved or sent. A lone surrogate cannot be drawn as itself, so it shows as U+FFFD both ways. The name used for the action does not pass through `question`.

## Review fix round 2

- [x] R2.1 (Finding: every pending patch sends the whole pinned order on every push. Rule 1, reproduced: 41,153 bytes per call with 1,000 pins. Rule 3 too: the cost check missed it because its state has no pinned thread.) The R1.2 plan caused this. Fix it so that the core needs no part of the live pinned order. The core decides the pin's change to the order at the click, as data: "drop this key, insert these keys at this place". TypeScript applies that data to its own array with no decision. Each call then has a fixed size, there is still one core call per pushed state, and no pin-only branch is added. The rule (where the pinned thread goes, and that it leaves the order when unpinned) lives only in the core.
  - `crates/pi-client-core/src/thread_actions.rs`:
    - Add `#[derive(Clone, Debug, PartialEq, Eq)] pub struct OrderEdit { pub drop: String, pub at: usize, pub insert: Vec<String> }`, with the doc "A change to an ordered list of keys: drop every entry equal to `drop`, then insert `insert` at `at`." Give each field a doc line.
    - Add `#[must_use] pub fn pin_order_edit(key: &str, pinned: bool) -> OrderEdit { OrderEdit { drop: key.to_owned(), at: 0, insert: pinned.then(|| key.to_owned()).into_iter().collect() } }`, with the doc "A pinned thread goes first in the pinned order; an unpinned one leaves it."
    - Add `#[must_use] pub fn apply_order_edit(order: Vec<String>, edit: &OrderEdit) -> Vec<String>`: keep the entries `!= edit.drop`, then `let at = edit.at.min(kept.len());` and `kept.splice(at..at, edit.insert.iter().cloned());`, then return `kept`.
    - Rewrite `pinned_order(order, key, pinned)` as `apply_order_edit(order, &pin_order_edit(key, pinned))`. Its signature stays, so main and the wasm export `pinnedOrder` do not change.
    - Remove `pinned_order` from `Live` (added in R1.2).
    - In `Set::Pin`, change `order: Vec<String>` to `order: OrderEdit`, with the doc "The change to the pinned order."
    - In `edit`, put `let pin_thread = change.threads.first();` above the `match change.field`. In the `Field::Pin { pinned }` arm, set `order: pin_order_edit(&pin_thread?.key(), pinned)`. The `?` returns `None` from `edit` when the change has no thread.
  - `crates/pi-client-wasm/src/thread_actions.rs`:
    - Remove `pinned_order` from `EditInput` and from the `Live` it builds.
    - `edit_out`: for `Set::Pin`, write `order` as an object `{ "drop": string, "at": number, "insert": string[] }`. Add a `#[derive(Serialize)] struct OrderEditJson { drop: String, at: usize, insert: Vec<String> }` built from `OrderEdit`, and make the `order` field `Option<OrderEditJson>`.
    - Keep the `thread` input from R1.2.
  - `apps/desktop/contracts/thread-action-facts.ts`:
    - Add `export interface OrderEdit { readonly drop: string; readonly at: number; readonly insert: readonly string[] }`. `ThreadEdit.order` becomes `order?: OrderEdit`.
    - Add `/** Applies a change to an ordered list that the core decided. */ export function applyOrderEdit(order: readonly string[], edit: OrderEdit): string[] { const kept = order.filter((entry) => entry !== edit.drop); return [...kept.slice(0, edit.at), ...edit.insert, ...kept.slice(edit.at)]; }`. It has no `if`, no ternary and no `&&`, `||` or `??`.
    - Remove `pinnedOrder` from the `target` argument of `editOf`.
  - `apps/desktop/src/app/actions/state-patches.ts`:
    - In `changePatch`, remove `pinnedOrder: state.pinnedSessionOrder`.
    - In `applyEdit`, the existing pin line becomes `if (edit.set === "pin") next = { ...next, pinnedSessionOrder: applyOrderEdit(next.pinnedSessionOrder, edit.order!) };`. It is the same `if` as today, so no branch is added.
  - Run `node scripts/check-client-core-owner.mjs --area ratchet`. If a count went down, run it with `--write` and check in the diff that no count went up.
  - Tests:
    - `crates/pi-client-core/tests/thread_actions.rs`: rewrite `a_pin_edit_gives_the_pinned_order_of_the_core` (added in R1.2, which this round replaces). `Live` has no `pinned_order`. For a pin of `w:c`, assert the edit's `order == OrderEdit { drop: "w:c", at: 0, insert: vec!["w:c"] }`, and `apply_order_edit(vec!["w:a", "w:c"], &order) == ["w:c", "w:a"]`. For an unpin, assert `insert` is empty and the result is `["w:a"]`. Also assert that `edit` of a pin change with `threads: Vec::new()` returns `None`. Keep `a_pinned_thread_goes_first_in_the_pinned_order` unchanged; it proves `pinned_order` is the same.
    - `apps/desktop/tests/unit/thread-action-pin.spec.ts` (R1.2) stays unchanged and must pass. It proves the window path gives the same order.
    - `apps/desktop/tests/unit/thread-actions-cost.spec.ts`, as the reworded cost scenario says. `stateOf(threads, pins)` sets `pinnedSessionOrder` to `pins` keys `P:t100` to `P:t124` (`Array.from({ length: pins }, (_, index) => \`P:t${100 + index}\`)`). `run(1000, 25)` is the large run, and `run(100, 0)` is the small one. The existing asserts stay: at most `3 * PUSHES` calls, `largestCallBytes <= 1024`, and `small.counted` equals `large.counted`. Add: in every large result, `shown.pinnedSessionOrder` equals `["P:t50", ...the 25 keys]`. On today's code (16403e916) this test fails. Each call sends the 25 keys, so `small.counted` differs from `large.counted` and the rename call grows by about 1,000 bytes, as the reviewer measured.
    - The parity test stays unchanged and must pass.
  - Commit the spec edit (the reworded cost scenario in `specs/shared-client-core/spec.md`) with this fix.
